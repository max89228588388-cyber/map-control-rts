// Musket drill for the next musketeer. A pose is a row of numbers in character
// space (+Z faces the target, +X is the soldier's left). The musket leads: every
// pose places it, and both arms follow through the solver to touch the
// stock, packet or rod. Legs, spine sway and breathing come from the clips.
// In a battle the clips also carry a knee, a flinch and a fall, and the feet are
// set on the ground under them.
import {restInfantry} from './wounded-poses.js';
import {GRENADE} from './range-grenade.js';
import {MUSKET_RELOAD as RELOAD, musketElapsed} from './range-reload.js';
import {initialGait,advanceGait,charging,runBody,runFoot} from './infantry-gait.js';
import {Matrix4, Quaternion, Vector3} from 'three';
import {HAND_INVERSE, HAND_FRAME, blend, forward, mixPose, pivotTurn, reattach, sample, solveArm, solveJoint, turn} from './skeleton.js';

const {sin, cos, atan2, asin, exp, min, max} = Math;
// The range fires after a .27 s windup and reloads for the rest of this cooldown.
export {RELOAD}
// Barrel mouth of the musket in its own frame (muzzle along +Y).
export const MUZZLE=[0,1.17,-.048]
export const RIFLE_MUZZLE=[0,.8,-.048]
// Where the stock sits in the closed fist: back of the hand +X, fist axis +Y, knuckles +Z.
export const FIST=[-.01,0,.122]
// Ankle height of a flat sole, and how far up a foot may be to still count as standing.
const ANKLE=.104, LOOSE=.035;
// In the kneel the knee joint of the clip is 3 cm up; a gaiter of this model needs more room.
const KNEE=.11;
// The fall clip was recorded on a thin body: this coat, seat and hat would sink into the ground.
const LIE=.12;
// The veteran rests on the short doublet below the backplate; the jerkin musketeer has a
// thinner back brim and lies lower than the 1640s doublet.
const VETERAN_LIE=.077, FIRELOCK_LIE=.063, WIDE_BRIM_LIE=.076, JERKIN_LIE=.057;
// Where the shoe can touch the ground, counted from the ankle joint: heel and sole in the
// frame of the foot, the tip of the toe in the frame of the toe, which bends at the ball.
const SHOE=[[0,-.104,-.028,0],[0,-.104,.098,0],[0,-.052,-.028,0],[0,-.010,.098,0],[0,-.015,-.099,1],[0,-.011,.072,1],[0,.011,.072,1]];
// What the kneeling clip owns: the pelvis sinks and the legs fold. A flinch owns the rest.
const KNEELING=['pelvis','thigh_l','calf_l','foot_l','ball_l','thigh_r','calf_r','foot_r','ball_r'];

const pose=o=>[...o.grip,...o.dir,...o.top,o.body,o.torso,o.lean,o.head,o.support,
  ...o.elbowR,...o.elbowL,o.handR,o.handL];
export const POSES=Object.freeze({
  // The muzzle stands upright and the right hand holds the fore-end.
  carry:pose({grip:[-.33,1.28,.21],dir:[0,1,0],top:[-1,0,0],body:0,torso:0,lean:0,head:0,support:.36,
    elbowR:[-.55,-1,-.25],elbowL:[0,-1,0],handR:1,handL:0}),
  // Present: side-on stance, butt at the right shoulder, left hand ahead of the lock.
  present:pose({grip:[-.125,1.395,.215],dir:[0,.07,1],top:[0,1,0],body:0,torso:-.56,lean:.02,head:.56,support:.36,
    elbowR:[-.6,-.75,-.3],elbowL:[.25,-1,.25],handR:1,handL:1}),
  // Loading: firelock upright in front of the chest, muzzle up.
  load:pose({grip:[-.13,1.12,.2],dir:[-.16,1,.1],top:[0,0,-1],body:-.26,torso:-.3,lean:.05,head:.56,support:.36,
    elbowR:[-1,-.48,-.12],elbowL:[.76,-.7,.22],handR:1,handL:1})
});
// The veteran carries the pike in front and braces it at the right shoulder.
export const PIKENER=Object.freeze({
  carry:pose({grip:[-.305,1.395,.26],dir:[0,1,0],top:[1,0,0],body:0,torso:0,lean:0,head:0,support:0,
  elbowR:[-.42,-1,-.2],elbowL:[0,-1,0],handR:1,handL:0}),
  present:pose({grip:[-.26,1.30,.10],dir:[0,.07,1],top:[0,1,0],body:-.45,torso:-.55,lean:.02,head:1.0,support:.26,
    elbowR:[-.6,-.75,-.3],elbowL:[.25,-1,.25],handR:1,handL:1})
});
// Spearhead of the pike in its own frame (shaft along +Y).
export const PIKE_TIP=[0,2.52,0]
// The shaft passes through the closed fist on the fist axis, centred in the palm.
export const PIKE_FIST=[0,0,.122]
// g x,y,z | muzzle x,y,z | barrel top x,y,z | body, torso, lean, head turns | left-hand reach along the stock
// | elbow points R, L | how much of each arm the solver owns.
const GRIP=0, DIR=3, TOP=6, BODY=9, TORSO=10, LEAN=11, HEAD=12, SUPPORT=13,
  ELBOW_R=14, ELBOW_L=17, HAND_R=20, HAND_L=21;
// Pose numbers that name a point (the grip) or a direction in standing character space.
const PLACED=[[GRIP,true],[DIR,false],[TOP,false],[ELBOW_R,false],[ELBOW_L,false]];

const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
// Working poses use the same two-hand IK as the musket. A long shove
// into the bank is followed by a low scoop, hip turn and throw.
const digging=[
  [0,   -.25,1.37,.25, .23,-.78,.57,.13,-.22],
  [.16, -.21,1.47,.29, .23,-.86,.45,.09,-.12],
  [.33, -.14,1.01,.34, .17,-.96,.26,.48,-.09],
  [.49, -.17,.92,.24, .26,-.80,.55,.60,-.19],
  [.68, -.27,1.14,.22, .30,-.47,.81,.34,-.21],
  [.81, -.08,1.38,.38, .63,-.08,.77,.18,.36],
  [1,   -.25,1.37,.25, .23,-.78,.57,.13,-.22]
]
function workPose(p,st,time,install){
  const phase=(time*(install?1.34:.61+st.seed*.12)+st.seed)%1
  let i=1
  while(digging[i][0]<phase)i++
  const a=digging[i-1],b=digging[i],t=smooth((phase-a[0])/(b[0]-a[0]))
  const value=j=>a[j]+(b[j]-a[j])*t
  for(let j=0;j<6;j++)p[j]=value(j+1)
  p[BODY]=value(8)*.25;p[TORSO]=value(8);p[LEAN]=value(7);p[HEAD]=-p[TORSO]*.5
  p[TOP]=0;p[TOP+1]=1;p[TOP+2]=0
  p[SUPPORT]=.37;p[HAND_L]=p[HAND_R]=1
  if(install){
    const swing=.5-.5*cos(phase*Math.PI*2)
    p[GRIP]=-.13;p[GRIP+1]=1.32-.24*swing;p[GRIP+2]=.29+.13*swing
    p[DIR]=.12;p[DIR+1]=.82-swing;p[DIR+2]=.49
    p[SUPPORT]=.2;p[LEAN]=.13+.24*swing;p[TORSO]=-.24+.16*swing
  }
}
const flatGround=()=>0

// t, right hand xyz, angle of shaft from vertical, lateral cant, separation
// of fists, bend and twist. The head follows a circular arc on the downswing.
const chopping=[
  [0,  -.11,1.05,.39,1.96, .15,.26,.37, .16],
  [.2, -.22,1.14,.32,1.53, .19,.32,.25,-.16],
  [.46,-.32,1.49,.22, .29,-.06,.27,.04,-.46],
  [.60,-.28,1.58,.23,-.29,-.15,.23,.02,-.53],
  [.72,-.18,1.45,.33, .65, .02,.23,.13,-.24],
  [.83,-.11,1.04,.45,2.04, .19,.16,.42, .19],
  [.87,-.11,1.11,.42,1.89, .16,.18,.36, .15],
  [1,  -.11,1.05,.39,1.96, .15,.26,.37, .16]
]
const hammering=[
  [0,  -.09,1.05,.46,1.74,.16,.18,.42, .07],
  [.22,-.12,1.21,.36,1.31,.18,.2, .25,-.08],
  [.47,-.17,1.49,.27, .10,.16,.21,.06,-.20],
  [.60,-.15,1.48,.29, .22,.13,.20,.07,-.16],
  [.79,-.09,1.00,.47,1.97,.16,.16,.46, .09],
  [.86,-.09,1.12,.46,1.63,.16,.16,.36, .06],
  [1,  -.09,1.05,.46,1.74,.16,.18,.42, .07]
]
const levering=[
  [0,  -.07, .88,.64, .24, .28,.31,.58, .07],
  [.22,-.04, .91,.61, .28,-.15,.30,.55,-.14],
  [.41,-.08,1.02,.47,-.24, .17,.29,.30,-.04],
  [.51,-.06, .92,.57, .08, .28,.31,.46, .08],
  [.7, -.17,1.32,.24,-.52, .39,.28,-.07,-.30],
  [.82,-.21,1.34,.28,-.36, .35,.3, .02,-.33],
  [1,  -.07, .88,.64, .24, .28,.31,.58, .07]
]
export function woodPhase(seed,time,rate){
  return (seed+time*rate*(1+seed*.16))%1
}
function woodPose(p,st,time,unit){
  const chop=unit.anim==='chop',hammer=unit.anim==='stakes'&&!unit.planting
  const keys=chop?chopping:hammer?hammering:levering
  let phase=woodPhase(st.seed,time,chop?.74:hammer?1.14:.54)
  if(unit.planting)phase=1-phase
  let i=1
  while(keys[i][0]<phase)i++
  const a=keys[i-1],b=keys[i],t=smooth((phase-a[0])/(b[0]-a[0]))
  const value=j=>a[j]+t*(b[j]-a[j])
  const turn=value(4),twist=value(8)
  p[GRIP]=value(1);p[GRIP+1]=value(2);p[GRIP+2]=value(3)
  p[DIR]=value(5);p[DIR+1]=cos(turn);p[DIR+2]=sin(turn)
  p[TOP]=0;p[TOP+1]=sin(turn);p[TOP+2]=-cos(turn)
  p[SUPPORT]=value(6);p[BODY]=twist*.18;p[TORSO]=twist;p[LEAN]=value(7);p[HEAD]=-twist*.7
  p[ELBOW_R]=-.85;p[ELBOW_L]=.79;p[ELBOW_R+1]=p[ELBOW_L+1]=-.65
  p[HAND_R]=p[HAND_L]=1
}

// Each beat places the fore-end first. The stock slides in the supporting
// hand so the muzzle comes within reach of the other hand, even in cover.
// t | grip xyz | barrel xyz | left grip | slide | hip turn, chest, lean, gaze
const drill=[
  [.30, -.16,1.27,.29, -.22,.40,.86, .33,0,   -.08,-.48,.02,.04],
  [.85, -.09,1.06,.28, -.23,.96,.17, .24,.18, -.24,-.19,.08,.29],
  [1.23,-.05,1.03,.30, -.12,.99,.05, .22,.24, -.30,-.02,.14,.39],
  [1.82,-.02,1.12,.32, -.13,.98,.13, .17,.39, -.17,-.22,.03,.08],
  [2.15, .02,1.08,.32, -.18,.98,.03, .16,.46, -.16,-.24,.07,.17],
  [2.71, .04,1.03,.31, -.33,.94,-.04,.14,.63, -.23,-.10,.14,.19],
  [3.18, .05,1.00,.30, -.37,.93,-.08,.16,.67, -.28,-.08,.17,.27],
  [3.60, .02,1.08,.31, -.31,.95,.05, .13,.61, -.21,-.24,.10,.19],
  [4.04, .06,1.02,.31, -.43,.90,-.10,.14,.69, -.16,-.16,.02,.06],
  [4.57, .02,1.02,.32, -.34,.94,-.04,.17,.65, -.25,-.12,.10,.18],
  [6.17, .05,1.04,.32, -.36,.93,-.09,.14,.66, -.22,-.14,.07,.17],
  [6.73,-.02,1.09,.32, -.28,.95,.14, .17,.57, -.35,-.14,.18,.31],
  [7.20,-.08,1.14,.31, -.36,.56,.77, .28,.14, -.29,-.26,.12,.37],
  [7.58,-.12,1.19,.31, -.28,.42,.86, .32,.03, -.23,-.42,.08,.27],
  [8.16,-.14,1.28,.26, -.09,.23,.97, .34,0,   -.10,-.52,.04,.06]
]
const beat=new Float32Array(drill[0].length)
const envelope=(t,a,b,c,d)=>smooth((t-a)/(b-a))*(1-smooth((t-c)/(d-c)))
function reloadPose(p,t,weight,kneel){
  let i=1
  while(i<drill.length-1&&t>drill[i][0])i++
  const a=drill[i-1],b=drill[i],f=smooth((t-a[0])/(b[0]-a[0]))
  for(let j=1;j<a.length;j++)beat[j]=a[j]+(b[j]-a[j])*f
  // Two firm downstrokes. Raise the butt and cant the barrel across the
  // bent knee instead of driving it into the ground.
  const push=envelope(t,4.72,4.98,5.08,5.46)+envelope(t,5.47,5.74,5.85,6.18)
  const fold=kneel*envelope(t,.72,2.5,6.22,7.17)
  beat[2]+=.14*fold-.051*push+.024*push*fold
  beat[8]-=.17*kneel*envelope(t,.76,2.24,6.69,7.4)
  beat[3]-=.03*fold
  beat[4]-=.32*fold
  beat[5]-=.255*fold
  beat[6]-=.12*fold
  beat[11]+=.13*push
  beat[12]+=.08*push
  for(let j=0;j<6;j++)p[j]+=(beat[j+1]-p[j])*weight
  p[SUPPORT]+=(beat[7]-p[SUPPORT])*weight
  for(let j=0;j<3;j++)p[BODY+j]+=(beat[j+9]-p[BODY+j])*weight
  p[HEAD]+=(-beat[10]+.10-p[HEAD])*weight
  // Rotate the top of the barrel along with the stock.
  p[TOP]*=1-weight
  p[TOP+1]+=(beat[6]-p[TOP+1])*weight
  p[TOP+2]+=(-beat[5]-p[TOP+2])*weight
  for(let j=ELBOW_R;j<=ELBOW_L+2;j++)p[j]+=(POSES.load[j]-p[j])*weight
  return push
}
// Secure the weapon with both hands. The barrel follows the shoulder girdle
// with a little lag, while a charging soldier lowers the point to the front.
function carryAtRun(p,st,pike){
  const weight=st.run,charge=st.charge
  const swing=cos(2*Math.PI*(st.phase+.012)),pulse=st.bounce
  const brace=charge*(pike?.55:.34)
  const sway=(.037+.021*st.effort)*swing
  p[GRIP]+=(-.211+sway*.56+.015*charge-p[GRIP])*weight
  p[GRIP+1]+=(1.07+.012*charge+.034*pulse-.026*st.effort-.025*swing-p[GRIP+1])*weight
  p[GRIP+2]+=(.325-.087*charge-.037*swing-p[GRIP+2])*weight
  p[DIR]+=((pike?.34:.53)*(1-.65*charge)-sway-p[DIR])*weight
  p[DIR+1]+=((pike?.77:.43)-brace+.041*swing-.032*pulse-p[DIR+1])*weight
  p[DIR+2]+=((pike?.54:.74)+.22*charge+.024*swing-p[DIR+2])*weight
  p[TOP]*=1-weight
  p[TOP+1]+=(1-p[TOP+1])*weight
  p[TOP+2]+=(-.42-p[TOP+2])*weight
  const support=pike?.445:.37
  p[SUPPORT]+=(support+(.276-support)*charge-p[SUPPORT])*weight
  p[HAND_L]+=(1-p[HAND_L])*smooth(weight*1.4)
  p[ELBOW_R]+=(-.445-p[ELBOW_R])*weight
  p[ELBOW_L]+=(.34-p[ELBOW_L])*weight
  p[ELBOW_L+2]+=(.17-p[ELBOW_L+2])*weight
  p[BODY]*=1-weight
  p[TORSO]+=(-.14-p[TORSO])*weight
  p[HEAD]+=(.14-p[HEAD])*weight
  p[LEAN]+=(.036+.034*st.effort-p[LEAN])*weight
}

export function makePoseState(u){
  const seed=(Math.abs(u.poseId??u.id)*.6180339887498949%1);
  const gait=initialGait(u)
  return {x:u.x,z:u.z,yaw:u.angle||0,seed,phase:seed,idle:0,pace:gait.run,present:0,load:0,shot:-Infinity,wind:0,kneel:0,lift:0,
    ...gait,kind:u.type==='pikeman'?'pike':'musket'};
}

// Index lists for mixing one part of a clip into a pose; built once per skeleton.
let listsFor=null, kneeling=null, upper=null;
function jointLists(skel){
  if(listsFor!==skel){
    listsFor=skel;
    kneeling=KNEELING.map(name=>skel.index[name]);
    const folded=new Set(kneeling);
    upper=Array.from({length:skel.n},(_,j)=>j).filter(j=>!folded.has(j));
  }
  return {kneeling,upper};
}

// Ground height under a point of the character, counted from the ground under the soldier.
function relief(ground,u,yaw,base,x,z){
  return ground(u.x+x*cos(yaw)+z*sin(yaw),u.z-x*sin(yaw)+z*cos(yaw))-base;
}

const localT=new Float32Array(23*3), localQ=new Float32Array(23*4),
  walkT=new Float32Array(23*3), walkQ=new Float32Array(23*4),
  clipT=new Float32Array(23*3), clipQ=new Float32Array(23*4);
const down=new Vector3(0,-1,0), rise=new Vector3(0,1,0), across=new Vector3(1,0,0);
const grip=new Vector3(), muzzle=new Vector3(), top=new Vector3(), underside=new Vector3(), lockward=new Vector3(),
  columnX=new Vector3(), columnY=new Vector3(), columnZ=new Vector3(), wrist=new Vector3(), pole=new Vector3(),
  point=new Vector3(), heading=new Vector3();
const about=new Matrix4(), hingeTurn=new Matrix4(), back=new Matrix4(), skinA=new Matrix4(), skinB=new Matrix4(),
  skinC=new Matrix4(), handBasis=new Matrix4(), solved={upper:new Matrix4(),lower:new Matrix4()};
const spinA=new Quaternion(), spinB=new Quaternion(), none=new Quaternion();
const chest=new Matrix4(), standing=new Matrix4(), dropped=new Matrix4();
const pouch=new Vector3(), lips=new Vector3(), bore=new Vector3(), loadingHand=new Vector3();
const span=new Vector3(), joint=new Vector3(), boneAim=new Vector3(), shinAim=new Vector3(), jointAim=new Vector3(),
  slope=new Vector3(), hilt=new Vector3(), blade=new Vector3();
const skinD=new Matrix4();

// The left palm supports the weapon throughout. The right fist and the
// visible end of the ramrod share the same moving point on the bore axis.
function workFirelock(st,out,t,push,shoulder,lengths,tip){
  const load=st.load
  pouch.set(-.245,1.015,.09)
  lips.set(-.125,1.455,.182)
  if(st.kneel>.001){pouch.applyMatrix4(chest);lips.applyMatrix4(chest)}
  bore.fromArray(tip).applyMatrix4(out.musket)
  const take=envelope(t,.55,1.02,1.23,1.82)
  const bite=envelope(t,1.23,1.82,2.01,2.61)
  const pour=envelope(t,2.01,2.61,3.05,3.54)
  const returnRod=envelope(t,6.19,6.59,6.65,7.16)
  const ram=envelope(t,3.34,3.81,6.24,6.93)
  const draw=envelope(t,3.57,4.03,4.12,4.52)
  const extension=(.052+(.25+.036*draw)*smooth((t-3.62)/.44)-.24*push-.205*returnRod)*(1-.55*st.kneel)
  const offset=.066*envelope(t,3.32,3.56,4.06,4.41)+.06*returnRod
  // On a slope the raised barrel calls for a shorter stroke. Measure the
  // available travel along its axis, keeping a little bend in the elbow.
  const reach=lengths[0]+lengths[1]+FIST[2]-.023
  loadingHand.copy(bore).addScaledVector(underside,offset)
  point.setFromMatrixPosition(shoulder).sub(loadingHand)
  const along=point.dot(muzzle)
  const limit=max(.012,along+Math.sqrt(max(0,reach*reach-point.lengthSq()+along*along)))
  const length=min(extension,limit)
  loadingHand.addScaledVector(muzzle,length)
  // Reach up from the pouch, open the cartridge and tip it into the barrel.
  const hand=out.rightGrip
  hand.copy(grip).multiplyScalar(1-take-bite-pour)
    .addScaledVector(pouch,take).addScaledVector(lips,bite)
    .addScaledVector(bore,pour).addScaledVector(muzzle,pour*min(limit,.092-.066*smooth((t-2.66)/.35)))
  hand.lerp(loadingHand,ram)
  hand.addScaledVector(lockward,-.058*envelope(t,6.94,7.15,7.27,7.5))
  hand.lerp(grip,1-load)
  out.paper=load*envelope(t,1.07,1.21,2.83,3.08)
  if(out.paper>0){
    out.cartridge.makeRotationX(.54-.95*pour).setPosition(point.copy(hand).addScaledVector(rise,.054-.113*pour))
  }
  out.rod=load*ram
  if(out.rod>0){
    out.ramrod.copy(out.musket).scale(point.set(1,(length+.09)*out.rod,1))
      .setPosition(point.copy(bore).addScaledVector(underside,offset).addScaledVector(muzzle,-.02))
  }
}

// Find the elbow using the full reach to the stock, then place the wrist
// behind the grip. A rigid right angle to the barrel breaks the firing wrist.
const contact=new Vector3(), elbowGuide=new Vector3(), palmGuide=new Vector3();
function weaponGrip(side,shoulder,pole,lengths,aim){
  solveJoint(shoulder,contact,pole,lengths[0],lengths[1]+FIST[2],elbowGuide);
  columnZ.subVectors(contact,elbowGuide).normalize();
  // Allow a diagonal grip, keeping some clearance between wrist and stock.
  const dot=columnZ.dot(muzzle);
  if(side>0){
    if(Math.abs(dot)>.52){
      columnZ.addScaledVector(muzzle,-dot).normalize().addScaledVector(muzzle,Math.sign(dot)*.61).normalize();
    }
    columnX.crossVectors(muzzle,columnZ).normalize();
    columnY.crossVectors(columnZ,columnX);
    return;
  }
  // Ease the trigger hand into a diagonal grip instead of projecting onto
  // the barrel plane as the barrel sweeps through the forearm direction.
  palmGuide.set(-1,aim*.55,0);
  columnZ.lerp(span.set(.56,.63,.54),aim*.85).normalize();
  columnY.crossVectors(columnZ,palmGuide).normalize();
  columnX.crossVectors(columnY,columnZ);
}

const makeLeg=()=>({hip:new Vector3(),knee:new Vector3(),ankle:new Vector3(),original:new Vector3(),target:new Vector3(),
  ground:0,need:0,pitch:0,roll:0,planted:false,thigh:0,calf:0,foot:0,toe:0});
const legs=[makeLeg(),makeLeg()];

// How much a flat sole has to turn about the ankle to lie along the ground under it:
// [pitch about the soldier's X, roll about his Z]. It does not depend on where the toe points.
function grade(ground,u,yaw,base,x,z){
  return [-atan2(relief(ground,u,yaw,base,x,z+.12)-relief(ground,u,yaw,base,x,z-.12),.24),
    atan2(relief(ground,u,yaw,base,x+.12,z)-relief(ground,u,yaw,base,x-.12,z),.24)];
}

// Writes to leg.need the ankle height the shoe needs over its own ground in its current
// orientation: 10 cm for a flat sole, 26 cm for a toe standing on its tip, more where the
// ground rises under the toe.
function shoeReach(skel,W,leg,ground,u,yaw,base){
  jointAim.setFromMatrixPosition(W[leg.toe]).sub(joint.setFromMatrixPosition(W[leg.foot]));
  leg.need=0;
  for(const q of SHOE){
    const bone=q[3]?leg.toe:leg.foot;
    skinA.multiplyMatrices(W[bone],skel.inverse[bone]);
    span.set(q[0],q[1],q[2]).applyQuaternion(spinA.setFromRotationMatrix(skinA));
    if(q[3])span.add(jointAim);
    if(leg.pitch)span.applyAxisAngle(across,leg.pitch);
    if(leg.roll)span.applyAxisAngle(rise,leg.roll);
    leg.need=max(leg.need,relief(ground,u,yaw,base,leg.ankle.x+span.x,leg.ankle.z+span.z)-span.y);
  }
  return leg.need;
}

// Re-aims a leg so that the ankle reaches target. The knee keeps the side the clip
// gave it and every bone the twist the clip gave it, so on flat ground nothing moves.
// pitch and roll turn the sole about the ankle, to lie along a slope.
function setLeg(W, leg, bone, pitch, roll, run) {
  const {thigh,calf,foot,toe,target,hip,knee,original}=leg;
  boneAim.subVectors(knee,hip).normalize();
  span.subVectors(original,hip).normalize();
  pole.copy(boneAim).addScaledVector(span,-boneAim.dot(span));
  if(pole.lengthSq()<1e-6)pole.set(0,0,1);
  if(run)pole.normalize().lerp(heading.set(hip.x*.7,0,1),run*.94)
  solveJoint(hip,target,pole,bone[0],bone[1],joint);
  skinA.copy(W[calf]);skinB.copy(W[foot]);skinD.copy(W[toe]);
  shinAim.subVectors(original,knee).normalize();
  // The thigh turns about the hip; the shin about the knee of the clip, and then stands on the new knee.
  W[thigh].premultiply(pivotTurn(about,hip,spinA.setFromUnitVectors(boneAim,jointAim.subVectors(joint,hip).normalize())));
  W[calf].premultiply(pivotTurn(about,knee,spinA.setFromUnitVectors(shinAim,jointAim.subVectors(target,joint).normalize())))
    .setPosition(joint);
  // The sole keeps the angle the clip gave it, turned to the slope: the ankle takes the
  // difference to the shin. The toe keeps its angle to the foot.
  W[foot].makeRotationFromQuaternion(spinA.setFromRotationMatrix(skinB));
  if(pitch)W[foot].premultiply(turn(about,target,pitch,0,0));
  if(roll)W[foot].premultiply(turn(about,target,0,0,roll));
  W[foot].setPosition(target);
  reattach(skinC,skinB,W[foot],skinD);
  W[toe].copy(skinC);
}

// World matrices of every joint, the musket, the skirt hinges, and how high and how
// tilted the soldier stands, for one soldier. opts: ground(x,z) of the map, kneel
// (the soldier holds a kneeling cover), hitAt (time of the last round that struck).
export function poseSoldier(skel, st, unit, time, dt, out, opts={}) {
  const model=opts.model??unit.variant
  const distance=Math.hypot(unit.x-st.x,unit.z-st.z), advance=min(.12,max(0,dt)), k=1-exp(-advance*13);
  const facing=unit.angle||0;
  st.yaw+=atan2(sin(facing-st.yaw),cos(facing-st.yaw))*(1-exp(-advance*18));
  st.pace+=((unit.anim==='walk'?1:0)-st.pace)*k;
  advanceGait(st,unit,dt,distance,skel.stride('walk'))
  st.charge+=(+charging(unit)-st.charge)*k
  st.idle+=dt;
  const attack=unit.anim==='attack';
  const wood=unit.anim==='chop'||unit.anim==='stakes'||unit.anim==='dismantle'
  const working=wood||unit.anim==='dig'||unit.anim==='install'
  const windup=attack&&Number.isFinite(unit.windup)?unit.windup:0;
  const pike=st.kind==='pike', close=!unit.grenadeThrow&&(unit.bayonet||unit.rangeDaggerTarget);
  const elapsed=pike?-1:musketElapsed(unit)
  const cooldown=(attack||elapsed>=0)&&Number.isFinite(unit.cd)?unit.cd:0;
  if(time<st.shot)st.shot=-Infinity
  if(!pike&&Number.isFinite(unit.rangeLastShot))st.shot=unit.rangeLastShot
  else if(st.wind>0&&!(windup>0)&&cooldown>0)st.shot=time;
  st.wind=windup;
  const thrust=unit.bayonetWindup?smooth(1-(unit.bayonetWindup.at-time)/.24):
    1-smooth((time-((unit.bayonet?unit.bayonetAt:unit.rangeDaggerAt)??-Infinity))/.34);
  // Bring the weapon up within the windup (.27 s for guns, .40 s for pikes).
  // Hold it throughout the attack, including the transition to loading.
  const stationed=unit.fortReady&&unit.task!=='move'&&(unit.station!=null||unit.duty==='guard')
  const presenting=stationed||attack&&(close||windup>0||cooldown>0)||elapsed>=0||unit.bayonet&&(unit.anim==='walk'||unit.guard);
  // Limit the sweep of the free arm, especially when releasing the stock.
  st.present=presenting?min(1,st.present+advance/(pike ? .34 : .24)):max(0,st.present-advance/(unit.grenadeThrow ? .18 : pike ? .20 : .38));
  // Stagger intermediate gestures without shifting the instant of the shot.
  const drillTime=elapsed+(st.seed-.5)*.36*envelope(elapsed,.4,1.7,6.4,7.9)
  st.load=working?0:st.present*envelope(drillTime,.26,.85,7.57,8.16)
  const recoil=(1-smooth((time-st.shot)/(pike?.34:.26)))*(1-st.load);
  // A killed soldier hands the body over to the fall; one holding a kneeling cover folds the legs.
  const dead=Number.isFinite(unit.rangeDeadAt), since=dead?time-unit.rangeDeadAt:0, live=dead?1-smooth(since/.22):1;
  const casting=!dead&&unit.grenadeThrow;
  const throwTime=casting?time-casting.release:0;
  const toss=casting?smooth((throwTime+GRENADE.release-.13)/.2)*(1-smooth((throwTime-.08)/(GRENADE.recovery-.08))):0;
  st.kneel+=((opts.kneel&&!dead&&!casting&&unit.anim!=='walk'?1:0)-st.kneel)*(1-exp(-advance*7));

  const p=out.params, a=pike?PIKENER.carry:POSES.carry, b=pike||close?PIKENER.present:POSES.present;
  for(let i=0;i<a.length;i++)p[i]=a[i]+(b[i]-a[i])*st.present;
  // Wait until the shaft has tipped within reach of the guiding hand.
  p[HAND_L]=pike?smooth((st.present-.51)/.48):smooth((st.present-.36)/.63);
  if(!pike)p[SUPPORT]=close?.26:.34;
  const pushRod=st.load>0?reloadPose(p,drillTime,st.load,st.kneel):0
  // The shorter E23 fore-end ends below the old carrying hand. Slide
  // the grip down without changing the butt height, lock or aiming pose.
  const rifleDrop=model==='e23'&&!working?.25*(1-st.run)*(1-st.present)*(1-st.kneel):0
  p[GRIP+1]-=rifleDrop
  if(st.run)carryAtRun(p,st,pike)
  muzzle.set(p[DIR],p[DIR+1],p[DIR+2]).normalize();
  if(pike||close){
    const push=close?thrust*st.present:recoil;
    // The thrust slides the shaft through the bracing fist: the rear hand pushes the
    // pike forward, the guiding hand keeps its place on the shaft.
    for(let i=0;i<3;i++)p[GRIP+i]+=muzzle.getComponent(i)*.16*push;
    p[SUPPORT]-=.16*push;
    p[DIR+1]-=.06*push;
    p[LEAN]+=.06*push;
  }else{
    // Recoil throws the stock back from the shoulder and rocks the chest; loading sways.
    for(let i=0;i<3;i++)p[GRIP+i]-=muzzle.getComponent(i)*.074*recoil;
    p[GRIP+1]+=.02*recoil+.014*sin(st.idle*7.3)*st.load;
    p[DIR+1]+=.12*recoil+.05*sin(st.idle*3.1)*st.load;
    p[LEAN]-=.07*recoil;
  }

  if(wood)woodPose(p,st,time,unit)
  else if(working)workPose(p,st,time,unit.anim==='install')
  const idle=skel.clips.idle, walk=skel.clips.walk;
  sample(idle,st.idle/skel.duration('idle')+st.seed,localT,localQ);
  if(st.pace>.001){
    sample(walk,st.phase,walkT,walkQ);
    if(st.run)runBody(skel,st,walkT,walkQ,clipT,clipQ)
    if(st.pace<.999)mixPose(localT,localQ,walkT,walkQ,st.pace,localT,localQ);
    else{localT.set(walkT);localQ.set(walkQ)}
  }
  const W=out.world, I=skel.index, {kneeling,upper}=jointLists(skel);
  if(st.kneel>.001){
    // The pose numbers place the musket for the standing chest; the sunk pelvis carries the chest elsewhere.
    forward(localT,localQ,skel.parent,W,I.spine_03+1);
    standing.copy(W[I.spine_03]);
    sample(skel.clips.kneel,st.idle/skel.duration('kneel')+st.seed,clipT,clipQ);
    mixPose(localT,localQ,clipT,clipQ,st.kneel,localT,localQ,kneeling);
  }
  // A hit bends the chest; the legs are not its business.
  const struck=time-(opts.hitAt??-Infinity), flinch=!dead&&struck>=0&&struck<skel.duration('hit');
  if(!dead&&flinch){
    sample(skel.clips.hit,struck/skel.duration('hit'),clipT,clipQ);
    mixPose(localT,localQ,clipT,clipQ,min(1,struck/.04,(skel.duration('hit')-struck)/.08),localT,localQ,upper);
  }
  if(dead){
    sample(skel.clips.death,min(1,since/skel.duration('death')),clipT,clipQ);
    mixPose(localT,localQ,clipT,clipQ,1-live,localT,localQ);
  }
  forward(localT,localQ,skel.parent,W);
  const resting=unit.wounded&&dead?smooth((since-.62)/.59):0
  if(resting)restInfantry(skel,W,unit,time,resting)
  if(unit.wounded&&!dead){
    const pulse=.5+.5*sin(time*2.52+st.seed*5)
    p[LEAN]+=.31+.068*pulse
    point.setFromMatrixPosition(W[I.Head])
    W[I.Head].premultiply(turn(about,point,.13*pulse,.17*sin(time*1.73+st.seed),.07))
  }
  if(st.kneel>.001){
    chest.multiplyMatrices(W[I.spine_03],back.copy(standing).invert());
    for(const [at,isPoint] of PLACED){
      point.set(p[at],p[at+1],p[at+2]);
      if(isPoint)point.applyMatrix4(chest);else point.transformDirection(chest);
      p[at]=point.x;p[at+1]=point.y;p[at+2]=point.z;
    }
  }
  if(p[TORSO]||p[LEAN])for(const j of skel.subtree(I.spine_02)){
    if(j===I.spine_02){
      point.setFromMatrixPosition(W[j]);
      turn(about,point,p[LEAN]*live,p[TORSO]*live,0);
    }
    W[j].premultiply(about);
  }
  if(p[HEAD]||!pike){
    point.setFromMatrixPosition(W[I.Head]);
    const lookUp=.04*st.present+(!pike ? .13*(1-st.present) : 0)-(st.load>0?beat[12]*st.load:0);
    W[I.Head].premultiply(turn(about,point,-lookUp*live,p[HEAD]*live,0));
  }

  // The musket: muzzle along +Y, underside along +Z, +X away from the lock.
  muzzle.set(p[DIR],p[DIR+1],p[DIR+2]).normalize();
  grip.set(p[GRIP],p[GRIP+1],p[GRIP+2]);
  top.set(p[TOP],p[TOP+1],p[TOP+2]);
  underside.copy(top).multiplyScalar(-1).addScaledVector(muzzle,muzzle.dot(top)).normalize();
  lockward.crossVectors(muzzle,underside);
  out.musket.makeBasis(lockward,muzzle,underside).setPosition(grip);
  if(pike&&!working)out.musket.setPosition(point.copy(grip).addScaledVector(muzzle,-.383*(1-st.present)*(1-st.pace*.2)*(1-st.run)));
  if(!pike&&!working){
    // Lift clear of slopes and of the bent knee, slide back to the lock to fire.
    const hold=(1-st.present)*(1-st.load)*(1-st.run);
    const slide=.85-.22*st.pace-.54*st.kneel;
    const lower=st.load>0?beat[8]*st.load:0
    out.musket.setPosition(point.copy(grip).addScaledVector(muzzle,-slide*hold-lower+rifleDrop).addScaledVector(underside,.027*hold));
  }
  if(dead){
    // The firelock leaves the hands and lies flat beside the body, turned as it happens to fall.
    const drop=smooth((since-.03)/.45), turnAway=st.seed*1.2-.6;
    dropped.makeBasis(span.set(cos(turnAway),0,-sin(turnAway)),joint.set(sin(turnAway),0,cos(turnAway)),slope.set(0,-1,0))
      // The sitting and lying poses already include the height of the hips.
      // Rest the wider musket butt on the ground without the fall clip's lift.
      .setPosition(-.45,.05+(pike?0:.043*resting),-1.05);
    blend(out.musket,dropped,drop,out.musket);
  }

  // Feet on the ground. The clips assume a flat floor under the soldier; on a slope
  // each foot is set on the ground under it and the body settles between the feet.
  out.tilt.set(0,0,0,1);
  out.hanger.identity();
  const ground=opts.ground??(st.run?flatGround:null), hang=opts.hang;
  if(!ground){st.lift=0;out.lift=0}
  else{
    const base=ground(unit.x,unit.z), yaw=st.yaw+p[BODY];
    if(hang){
      // The scabbard hangs from its hilt. Where the hip carries its point into the
      // ground, it swings towards the horizontal instead, over the lower ground: the
      // point travels as it swings, so the ground is read under where it comes down.
      skinA.multiplyMatrices(W[I.pelvis],skel.inverse[I.pelvis]);
      hilt.copy(hang.at).applyMatrix4(skinA);
      blade.copy(hang.dir).transformDirection(skinA);
      const drop=hang.length*Math.hypot(blade.y,blade.z), lean=Math.atan2(blade.z,-blade.y), reach=hilt.x+blade.x*hang.length;
      // The ground under the point, and how far from the vertical the scabbard must stand, at that angle.
      const floor=angle=>dead?0:relief(ground,unit,yaw,base,reach,hilt.z+drop*sin(angle));
      const room=angle=>Math.acos(Math.max(-1,Math.min(1,(hilt.y-floor(angle)-.02)/drop)));
      if(Math.abs(lean)<room(lean)){
        // It keeps swinging the way it already leans unless the other side is clearly lower.
        const side=Math.sign(lean)||1;
        let swing=0, best=-Infinity;
        for(const way of [side,-side]){
          let angle=way*room(lean);
          for(let pass=0;pass<3;pass++)angle=way*max(Math.abs(angle),room(angle));
          const clear=hilt.y-drop*cos(angle)-floor(angle);
          if(clear>best+(swing?.03:0)){best=clear;swing=angle}
        }
        // The turn is about the posed hilt, in the soldier's own axes; the skin matrix would
        // carry a turn written before it somewhere else, so it is taken in between.
        out.hanger.copy(skinA).invert().multiply(turn(about,hilt,lean-swing,0,0)).multiply(skinA);
      }
    }
    if(dead){
      // The fallen body lies in the slope, not through it, and comes to rest on its thick parts.
      const settled=smooth((since-.5)/.5);
      st.lift+=(0-st.lift)*(1-exp(-advance*6));
      out.lift=st.lift*(1-settled)+LIE*settled;
      const step=.4, gx=(ground(unit.x+step,unit.z)-ground(unit.x-step,unit.z))/(2*step),
        gz=(ground(unit.x,unit.z+step)-ground(unit.x,unit.z-step))/(2*step);
      slope.set(-gx,1,-gz).normalize();
      out.tilt.slerpQuaternions(none.set(0,0,0,1),spinA.setFromUnitVectors(rise,slope),smooth((since-.45)/.9));
      // Settle onto the thinner doublet after the initial roll. Until then
      // the uphill foot can hit the slope before the torso tilts to match it.
      const rest=pike?VETERAN_LIE:model==='grenadier'||model==='jaeger'?FIRELOCK_LIE:model==='jerkin'?JERKIN_LIE:WIDE_BRIM_LIE;
      out.lift-=(LIE-rest)*smooth((since-1)/.35);
      out.lift*=1-resting;
      if(since<1.35){
        about.makeRotationFromQuaternion(out.tilt).multiply(back.makeRotationY(yaw));
        for(const bone of [I.foot_l,I.foot_r,I.ball_l,I.ball_r]){
          skinA.multiplyMatrices(W[bone],skel.inverse[bone]).premultiply(about);
          const toe=bone===I.ball_l||bone===I.ball_r;
          for(const q of SHOE)if(!!q[3]===toe){
            point.setFromMatrixPosition(skel.bind[bone]).add(span.set(q[0],q[1],q[2])).applyMatrix4(skinA);
            out.lift=max(out.lift,ground(unit.x+point.x,unit.z+point.z)-base-point.y);
          }
        }
      }
    }else{
      const folded=st.kneel>.5, bone=skel.bone('thigh_l','calf_l','foot_l');
      let count=0, sum=0, seat=-9, highest=-9;
      for(const [n,leg] of legs.entries()){
        const left=n===0;
        leg.thigh=left?I.thigh_l:I.thigh_r;leg.calf=left?I.calf_l:I.calf_r;leg.foot=left?I.foot_l:I.foot_r;leg.toe=left?I.ball_l:I.ball_r;
        leg.hip.setFromMatrixPosition(W[leg.thigh]);leg.knee.setFromMatrixPosition(W[leg.calf]);leg.ankle.setFromMatrixPosition(W[leg.foot]);
        leg.original.copy(leg.ankle)
        if(st.run)runFoot(skel,st,leg,W,left)
        leg.ground=relief(ground,unit,yaw,base,leg.ankle.x,leg.ankle.z);
        // In the kneel the right shin lies along the ground: its knee is what touches it.
        const down=folded&&!left;
        leg.pitch=0;leg.roll=0;
        leg.planted=down||leg.ankle.y-(shoeReach(skel,W,leg,ground,unit,yaw,base)-leg.ground)<LOOSE;
        if(!leg.planted)continue;
        // A shoe on the ground lies along the slope it stands on.
        [leg.pitch,leg.roll]=grade(ground,unit,yaw,base,leg.ankle.x,leg.ankle.z);
        shoeReach(skel,W,leg,ground,unit,yaw,base);
        count++;
        const touch=down?relief(ground,unit,yaw,base,leg.knee.x,leg.knee.z)+KNEE-leg.knee.y:leg.ground;
        sum+=touch;
        if(down)seat=max(seat,touch);else highest=max(highest,touch);
      }
      // A knee on the ground sets the height and the other foot bends to reach its own ground;
      // otherwise the body settles between the feet.
      // Follow the knee faster than a walking foot, so the shin clears the
      // uphill side of the ground as a soldier drops into cover.
      if(count)st.lift+=((folded?max(seat,highest):sum/count)-st.lift)*(1-exp(-advance*(folded?14:9)));
      out.lift=st.lift;
      // A leg that cannot reach its ground bends the knee instead: the whole body sinks a little.
      let sink=0;
      for(const leg of legs){
        leg.target.copy(leg.ankle);
        // A shoe on the ground follows the ground under it; a lifted one only stays above it.
        leg.target.y=(leg.planted?max(leg.ankle.y+leg.ground,leg.need):max(leg.ankle.y,leg.need))-out.lift;
        sink=max(sink,leg.hip.distanceTo(leg.target)-(bone[0]+bone[1]-.003));
      }
      out.lift-=sink;
      for(const leg of legs){
        leg.target.y+=sink;
        setLeg(W,leg,bone,leg.pitch,leg.roll,st.run);
      }
      if(!pike&&muzzle.y>.3&&(st.present<.5||st.load>0)){
        // Slide the stock through the supporting hand on uphill terrain.
        // Do this before solving the rod and working arm so both follow it.
        point.set(0,-.336,0).applyMatrix4(out.musket);
        const floor=relief(ground,unit,yaw,base,point.x,point.z)
        const lift=floor+(st.load>0?.025:.045)-point.y-out.lift;
        if(lift>0){
          const incline=relief(ground,unit,yaw,base,point.x+.25*muzzle.x,point.z+.25*muzzle.z)-floor
          const slide=lift/max(.3,muzzle.y-incline*4)
          out.musket.setPosition(point.setFromMatrixPosition(out.musket).addScaledVector(muzzle,slide));
        }
      }
    }
  }

  const lengths=skel.bone('upperarm_l','lowerarm_l','hand_l'), fist=pike?PIKE_FIST:FIST;
  out.paper=out.rod=0
  if(st.load>0)workFirelock(st,out,drillTime,pushRod,W[I.upperarm_r],lengths,model==='e23'?RIFLE_MUZZLE:MUZZLE)
  else out.rightGrip.copy(grip)
  out.openHand=toss?1-toss*(1-smooth((throwTime+.055)/.095)):1-p[HAND_L]*live;
  // Rest the arm like the other infantry. Reach for the satchel only
  // when the throw starts and close the hand before lifting the grenade.
  const armed=model==='g11'&&!!casting&&!working&&!unit.bayonet&&!unit.rangeDaggerTarget
  const pickup=armed?smooth((throwTime+GRENADE.release)/.115):0
  const ready=armed&&throwTime<0?pickup*(1-toss):0
  out.grenadeVisible=armed&&pickup>.88&&throwTime<0
  if(ready)out.openHand+=(.32-out.openHand)*ready
  for(const side of [1,-1]){
    const holding=side>0&&ready>0
    const throwing=side>0&&toss>0;
    const weight=holding?min(1,ready+toss+p[HAND_L]):throwing?toss:(side>0?p[HAND_L]:p[HAND_R])*live;
    if(weight<=0){
      out.reach[side>0?'left':'right']=0;
      continue;
    }
    const upperJoint=side>0?I.upperarm_l:I.upperarm_r, lower=side>0?I.lowerarm_l:I.lowerarm_r, hand=side>0?I.hand_l:I.hand_r;
    point.setFromMatrixPosition(W[upperJoint]);
    if(holding&&!throwing){
      contact.copy(point).add(span.set(.084,-.407,.161))
      pole.set(.87,-1,-.34)
      columnZ.set(.48,.16,.86).normalize()
      columnY.crossVectors(columnZ,span.set(0,-1,0)).normalize()
      columnX.crossVectors(columnY,columnZ)
    }else if(throwing){
      // The right hand keeps the musket. Guide the free fist over the shoulder
      // and let the wrist follow the forearm through release.
      const swing=smooth((throwTime+.18)/.26);
      contact.copy(point).add(span.set(.17-.08*swing,.24+.15*sin(Math.PI*swing)-.34*swing**4,-.18+.78*swing));
      if(holding)contact.lerp(span.set(.084,-.407,.161).add(point),ready)
      pole.set(.9,-.6,-.45);
      solveJoint(point,contact,pole,lengths[0],lengths[1]+fist[2],elbowGuide);
      columnZ.subVectors(contact,elbowGuide).normalize();
      columnY.crossVectors(columnZ,span.set(1,0,0)).normalize();
      columnX.crossVectors(columnY,columnZ);
    }else{
      const at=side>0?ELBOW_L:ELBOW_R;
      pole.set(p[at],p[at+1],p[at+2]);
      if(side>0)contact.copy(grip).addScaledVector(muzzle,p[SUPPORT])
      else contact.copy(out.rightGrip)
      // The rear grip is lower for a pike or a bayonet thrust.
      weaponGrip(side,point,pole,lengths,st.present*(1-st.load)*(pike||close ? .45 : 1));
    }
    wrist.copy(contact).addScaledVector(columnX,-fist[0]).addScaledVector(columnZ,-fist[2]);
    handBasis.makeBasis(columnX,columnY,columnZ).setPosition(wrist);
    solveArm(side,point,wrist,pole,lengths[0],lengths[1],solved);
    out.reach[side>0?'left':'right']=wrist.distanceTo(point)/(lengths[0]+lengths[1]);
    // The solver works in world axes; a joint matrix also carries the rest
    // orientation of its bone.
    solved.upper.multiply(skel.spin[upperJoint]);
    solved.lower.multiply(skel.spin[lower]);
    handBasis.multiply(HAND_INVERSE[side]).multiply(skel.spin[hand]);
    const transition=weight<1;
    if(transition){
      // Blend the wrist in forearm space, so the hand follows the same
      // rotation arc even when the arm sweeps through half a turn.
      skinB.copy(W[lower]).invert().multiply(W[hand]);
      skinC.copy(solved.lower).invert().multiply(handBasis);
    }
    blend(W[upperJoint],solved.upper,weight,W[upperJoint]);
    blend(W[lower],solved.lower,weight,W[lower]);
    if(transition){
      // Blending joint positions directly shortens the forearm while lifting.
      skinA.multiplyMatrices(W[upperJoint],skel.inverse[upperJoint]).multiply(skel.bind[lower]);
      W[lower].setPosition(point.setFromMatrixPosition(skinA));
      W[hand].multiplyMatrices(W[lower],blend(skinB,skinC,weight,skinA));
    }else blend(W[hand],handBasis,weight,W[hand]);
  }

  if(out.grenadeVisible){
    skinA.multiplyMatrices(W[I.hand_l],skel.inverse[I.hand_l]).multiply(HAND_FRAME[1]).copyPosition(W[I.hand_l])
    point.set(-.043,0,.113).applyMatrix4(skinA)
    out.grenade.makeRotationZ(-.06-.38*toss).setPosition(point)
    if(casting&&unit.review){
      st.lastRelease=casting.release
      ;(st.throwOrigin??=new Vector3()).copy(point)
    }
  }else if(armed&&unit.review&&throwTime>=0&&throwTime<.63&&Math.abs(st.lastRelease-casting.release)<.0001){
    // Only the model viewer needs its own projectile. A battle supplies
    // the grenade flight from the simulation after the palm lets go.
    point.copy(st.throwOrigin).add(span.set(-.29*throwTime,3.6*throwTime-4.905*throwTime**2,8.6*throwTime))
    out.grenade.makeRotationX(throwTime*10).setPosition(point)
    out.grenadeVisible=true
  }
  // Coat skirts swing with their thigh so the buff cloth does not cut through.
  skinB.multiplyMatrices(W[I.pelvis],skel.inverse[I.pelvis]);
  spinB.setFromRotationMatrix(skinB).invert();
  let panel=0;
  for(const [front,thigh] of [[true,I.thigh_l],[true,I.thigh_r],[false,I.thigh_l],[false,I.thigh_r]]){
    skinA.multiplyMatrices(W[thigh],skel.inverse[thigh]);
    heading.copy(down).applyQuaternion(spinA.setFromRotationMatrix(skinA).premultiply(spinB));
    // Thigh swing relative to the pelvis: forward swings open the front panels, backward the rear.
    const pitch=Math.sin(atan2(heading.z,-heading.y)), opens=front?Math.max(0,pitch):Math.max(0,-pitch), swing=asin(min(.9,.8*opens));
    // The short doublet hinges at the rim of the cuirass. Turning about the
    // centre of the waist would lift its buttons through the breastplate.
    const y=1.015, z=front ? .125 : -.125;
    out.skirt[panel].makeTranslation(0,y,z)
      .multiply(hingeTurn.makeRotationX(front?-swing:swing))
      .multiply(back.makeTranslation(0,-y,-z));
    panel++;
  }
  out.body=p[BODY];
  return out;
}

export function makePoseOutput(n){
  return {world:Array.from({length:n},()=>new Matrix4()),musket:new Matrix4(),
    rightGrip:new Vector3(),grenade:new Matrix4(),grenadeVisible:false,ramrod:new Matrix4(),cartridge:new Matrix4(),paper:0,rod:0,
    skirt:[new Matrix4(),new Matrix4(),new Matrix4(),new Matrix4()],hanger:new Matrix4(),params:new Float32Array(POSES.carry.length),
    reach:{left:0,right:0},openHand:0,body:0,lift:0,tilt:new Quaternion()};
}
