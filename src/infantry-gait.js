import {Matrix4,Vector3} from 'three'
import {blend,mixPose,sample} from './skeleton.js'

const {min,max,cos,PI,exp}=Math
const clamp=x=>max(0,min(x,1))
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)}
const mix=(a,b,w)=>a+(b-a)*w
export const JOG_SPEED=1.83
export const charging=u=>!u.retreating&&!u.guard&&(!!u.bayonet||u.type==='pikeman'&&u.task==='attack')
// Ordinary infantry keep their walking clip even on a fast downhill stride.
export const running=(u,velocity,threshold=JOG_SPEED)=>u.marchSpeed!=null?
  !!(u.retreating||u.rushing||u.onTrack||u.type==='pikeman'&&u.formation==='column'||u.variant==='grenadier'&&u.bayonet&&u.task==='attack'):
  u.type==='musketeer'&&u.rangeSquad&&!u.review&&!u.retreating&&!u.bayonet&&u.speed<=2.2?false:velocity>=threshold

// A runner entering the camera's view is already mid-stride.
export function initialGait(u){
  const velocity=u.anim==='walk'?u.speed??0:0
  const jogging=u.anim==='walk'&&running(u,velocity)
  return {velocity,jogging,run:+jogging,effort:0,charge:+charging(u)}
}

// A cycle is two steps. Drive it by ground distance, including at accelerated
// game speed. Use the simulation velocity for the gait so duplicate render
// frames between ticks (or network packets) cannot alternate walk and run.
export function advanceGait(st,u,dt,distance,walkingStride){
  const moving=u.anim==='walk'&&!Number.isFinite(u.rangeDeadAt)
  const speed=moving?min(6.5,u.speed??(dt>0&&distance>0?distance/dt:0)):0
  const delta=min(.12,max(0,dt))
  st.velocity+=(speed-st.velocity)*(1-exp(-delta*18))
  // Avoid switching gait at every small change of slope or formation speed.
  st.jogging=moving&&running(u,st.velocity,st.jogging?1.61:JOG_SPEED)
  st.run+=(+st.jogging-st.run)*(1-exp(-delta*(moving?14:19)))
  if(st.run<.001)st.run=0
  if(st.run>.999)st.run=1
  st.effort=clamp((st.velocity-2)/3.65)
  // Faster infantry lengthen the stride as well as increasing cadence.
  const stride=1.54+.44*max(0,st.velocity-2)
  st.contact=(.65+.16*st.effort)/stride
  st.stride=mix(walkingStride,stride,st.run)
  // Moving the two samples apart for a profile view is not a step. The
  // studio follows the soldiers, so use only their choreographed travel.
  if(u.review)distance=speed*dt
  if(distance>0){
    if(moving&&dt>0)st.phase=(st.phase+distance/st.stride)%1
    st.x=u.x;st.z=u.z
  }
  st.bounce=-cos(4*PI*(st.phase-st.contact*.5))
}

// The supplied jog has very long airborne strides. Retain its hip rotation,
// counter-swing and forward lean, with a shorter vertical excursion for kit.
// Frame 3 is left mid-stance. The final frame is a duplicate of frame zero.
export function runBody(skel,st,t,q,scratchT,scratchQ){
  const clip=skel.clips.jog
  const phase=(st.phase-st.contact*.5+3/(clip.frames-1)+1)%1
  sample(clip,phase*(clip.frames-1)/clip.frames,scratchT,scratchQ)
  const pelvis=skel.index.pelvis*3+2
  const y=t[pelvis]
  mixPose(t,q,scratchT,scratchQ,st.run*(.43+.27*st.effort),t,q)
  t[pelvis]=mix(y,.840-.018*st.effort+st.bounce*(.032+.019*st.effort),st.run)
}

const ankle=new Vector3(),toe=new Vector3(),matrix=new Matrix4()
// In stance the ball of the foot is stationary on the ground while the heel
// rises. In flight the heel folds up first, then the knee drives forward and
// the leg extends. The landing foot is already travelling backwards at the
// speed of the ground. The regular leg solver then fits both boots to terrain.
export function runningStep(st,phase,out){
  const {effort,contact,stride}=st
  const front=.239+.059*effort,roll=.51+.25*effort
  const back=front-stride*contact+.149*(1-cos(roll))+.089*Math.sin(roll)
  let z,y,pitch,tip
  if(phase<contact){
    pitch=roll*smooth((phase/contact-.48)/.52)
    tip=0
    z=front-stride*phase+.149*(1-cos(pitch))+.089*Math.sin(pitch)
    y=.015+.089*cos(pitch)+.149*Math.sin(pitch)
  }else{
    const t=(phase-contact)/(1-contact),speed=stride*(1-contact)
    const rear=-.467-.16*effort,ahead=front+.064+.077*effort
    if(t<.21){
      const f=t/.21
      z=mix(back,rear,smooth(f))-speed*t*(1-f)**2
    }else if(t<.82){
      z=mix(rear,ahead,smooth((t-.21)/.61))
    }else{
      const f=(1-t)/.18
      z=mix(front,ahead,smooth(f))+speed*(1-t)*(1-f)**2
    }
    const push=.015+.089*cos(roll)+.149*Math.sin(roll)
    const heel=.314+.207*effort
    y=t<.3?mix(heel,push,(1-t/.3)**2):mix(heel,.104,((t-.3)/.7)**1.55)
    pitch=mix(roll,1.03+.36*effort,smooth(t/.25))*(1-smooth((t-.27)/.5))-
      .16*smooth((t-.58)/.21)*(1-smooth((t-.79)/.21))
    tip=pitch*smooth(t/.19)
  }
  out.set(z,y,pitch)
  return tip
}

export function runFoot(skel,st,leg,W,left){
  const tip=runningStep(st,(st.phase+(left?0:.5))%1,ankle)
  const {run}=st,pitch=ankle.z
  ankle.set((left?1:-1)*(.086+.022*st.effort),ankle.y,ankle.x)
  matrix.makeRotationX(pitch).multiply(skel.spin[leg.foot]).setPosition(ankle)
  blend(W[leg.foot],matrix,run,W[leg.foot])
  toe.set(0,-.089,.149).applyMatrix4(matrix.makeRotationX(pitch)).add(ankle)
  matrix.makeRotationX(tip).multiply(skel.spin[leg.toe]).setPosition(toe)
  blend(W[leg.toe],matrix,run,W[leg.toe])
  leg.ankle.setFromMatrixPosition(W[leg.foot])
}
