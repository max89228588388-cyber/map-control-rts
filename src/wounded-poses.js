import {Matrix4,Vector3} from 'three'
import {blend,solveArm} from './skeleton.js'

// Angles in radians. Each leg gives knee lift and turn outwards, each arm
// gives a wrist target from the waist and an elbow direction in torso space.
// Both infantry and the simpler crew rig use these same resting silhouettes.
const poses=[
  // Sitting, holding a raised knee.
  {seat:.155,hip:-.57,back:.20,roll:.04,nod:.47,look:.23,
    left:[.77,.12, .19,.37,.31, .52,-1,.1],
    right:[-.15,.24, .02,.34,.33, -.53,-1,.12]},
  // Leaning on one hand, the other pressed to the wound.
  {seat:.158,hip:-.85,back:-.68,roll:.12,nod:.52,look:-.34,
    left:[-.21,.24, .35,.058,-.075, .55,-1,-.3],
    right:[.47,.27, -.075,.23,.212, -.55,-1,-.32]},
  // Head in one hand, the other forearm across the lap.
  {seat:.149,hip:-.56,back:.35,roll:-.07,nod:.56,look:-.25,
    left:[.58,.35, .115,.24,.223, .85,-1,.1],
    right:[.72,.30, -.132,.61,.193, -.5,-.92,.84]},
  // On his back with a bent leg and one arm out.
  {seat:.132,hip:-1.53,back:-1.59,roll:.04,nod:.14,look:.54,
    left:[.58,.31, .058,.26,.245, .86,-1,-.07],
    right:[-.22,.19, -.62,.264,-.01, -.64,-.72,-.18]},
  // Curled to the side, protecting the torso.
  {seat:.196,hip:-1.32,back:-1.61,roll:.737,nod:.29,look:.38,
    left:[-.089,.88, .41,.392,.284, -.34,-.78,.82],
    right:[.194,-.89, .138,.191,.218, -.86,-1,.1]},
  // Reclined, forearm over the eyes.
  {seat:.133,hip:-1.56,back:-1.565,roll:-.035,nod:.11,look:-.16,
    left:[-.21,.31, .43,.047,.003, .85,-1,-.13],
    right:[-.185,.07, -.036,.665,.218, -.95,.61,.3]}
]

// The network and local renderers share the casualty id. Never draw random
// numbers from the simulation or re-roll an animation when an actor reappears.
export function waitingPose(id){
  return poses[Math.abs(id)%poses.length]
}

export function waitingMotion(id,time){
  const phase=id*2.39996, breath=Math.sin(time*(2.01+.13*(id%5))+phase)
  const stir=Math.sin(time*1.47+phase)*(.5+.5*Math.sin(time*.84-phase))**3
  const pose=waitingPose(id)
  return {pose,back:pose.back+.022*breath,nod:pose.nod+.038*breath+.11*stir,
    look:pose.look+.088*Math.sin(time*.89+phase),gesture:.055*stir}
}

// The shin meets the ground even with the knee raised. Its bind direction
// on the infantry rig is inclined slightly backwards.
export function shinPitch(kneeY,shin=.43){
  return -Math.acos(Math.min(1,Math.max(-1,(kneeY-.098)/shin)))
}

export function shoePitch(bend){
  return Math.min(0,-.91+1.87*bend)
}

const basis=new Matrix4(),turn=new Matrix4(),target=new Matrix4(),parent=new Matrix4()
const point=new Vector3(),shoulder=new Vector3(),wrist=new Vector3(),pole=new Vector3()
const arm={upper:new Matrix4(),lower:new Matrix4()}

// Interpolate the rotations as the man sits down. Reattach each joint to
// the already posed parent so the limbs never shorten during the transition.
function orient(skel,W,j,rotation,weight){
  const p=skel.parent[j]
  parent.multiplyMatrices(W[p],skel.inverse[p]).multiply(skel.bind[j])
  target.multiplyMatrices(rotation,skel.spin[j])
  blend(W[j],target,weight,W[j]).copyPosition(parent)
}

export function restInfantry(skel,W,unit,time,weight){
  const I=skel.index,{pose,back,nod,look,gesture}=waitingMotion(unit.id,time)
  basis.makeRotationX(pose.hip).multiply(turn.makeRotationY(pose.roll*.64))
  target.multiplyMatrices(basis,skel.spin[I.pelvis]).setPosition(0,pose.seat,-.47)
  blend(W[I.pelvis],target,weight,W[I.pelvis])
  basis.makeRotationX(back).multiply(turn.makeRotationY(pose.roll))
  for(const j of [I.spine_01,I.spine_02,I.spine_03,I.neck_01,I.clavicle_l,I.clavicle_r])
    orient(skel,W,j,basis,weight)
  basis.multiply(turn.makeRotationY(look)).multiply(turn.makeRotationX(nod))
  orient(skel,W,I.Head,basis,weight)

  for(const side of [-1,1]){
    const left=side>0, [bend,out,x,y,z,px,py,pz]=left?pose.left:pose.right
    const thigh=left?I.thigh_l:I.thigh_r,calf=left?I.calf_l:I.calf_r
    const foot=left?I.foot_l:I.foot_r,toe=left?I.ball_l:I.ball_r
    basis.makeRotationY(side*out).multiply(turn.makeRotationX(-Math.PI/2-bend))
    orient(skel,W,thigh,basis,weight)
    const knee=parent.multiplyMatrices(W[thigh],skel.inverse[thigh]).multiply(skel.bind[calf]).elements[13]
    basis.makeRotationY(side*out).multiply(turn.makeRotationX(shinPitch(knee)-.082))
    orient(skel,W,calf,basis,weight)
    basis.makeRotationY(side*(out+.09)).multiply(turn.makeRotationX(shoePitch(bend)))
    orient(skel,W,foot,basis,weight)
    orient(skel,W,toe,basis,weight)

    const upper=left?I.upperarm_l:I.upperarm_r,lower=left?I.lowerarm_l:I.lowerarm_r,hand=left?I.hand_l:I.hand_r
    parent.multiplyMatrices(W[skel.parent[upper]],skel.inverse[skel.parent[upper]]).multiply(skel.bind[upper])
    shoulder.setFromMatrixPosition(parent)
    basis.makeRotationX(back).multiply(turn.makeRotationY(pose.roll))
    wrist.set(x,y,z+(left?0:gesture)).applyMatrix4(basis).add(point.setFromMatrixPosition(W[I.pelvis]))
    pole.set(px,py,pz).transformDirection(basis)
    const lengths=left?skel.bone('upperarm_l','lowerarm_l','hand_l'):skel.bone('upperarm_r','lowerarm_r','hand_r')
    solveArm(side,shoulder,wrist,pole,lengths[0],lengths[1],arm)
    orient(skel,W,upper,arm.upper,weight)
    orient(skel,W,lower,arm.lower,weight)
    orient(skel,W,hand,arm.lower,weight)
  }
}
