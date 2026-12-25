// Skeleton maths for the next musketeer: forward kinematics, clip sampling and a
// closed-form arm solver. Plain three.js maths only, so the tests run in Node.
import {Euler, Matrix4, Quaternion, Vector3} from 'three';

export const T_SCALE=16384, Q_SCALE=32767;

export function unpack(text, Type) {
  const raw=atob(text), bytes=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  return new Type(bytes.buffer);
}

const node=new Matrix4(), place=new Vector3(), spin=new Quaternion(), unit=new Vector3(1,1,1);

// Local transforms (t: three per joint, q: four per joint) to world matrices.
// With `upto`, only the first `upto` joints are solved: a chain from the root.
export function forward(t, q, parent, out, upto=parent.length) {
  for(let j=0;j<upto;j++){
    node.compose(place.set(t[j*3],t[j*3+1],t[j*3+2]),
      spin.set(q[j*4],q[j*4+1],q[j*4+2],q[j*4+3]).normalize(),unit);
    if(parent[j]<0)out[j].copy(node);else out[j].multiplyMatrices(out[parent[j]],node);
  }
}

// Local transforms of a clip at a phase. Quaternions are interpolated with a
// fixed sign so the shortest arc is always taken. A looping clip wraps around;
// a one-shot clip (a fall, a flinch) holds its last frame at phase 1.
export function sample(clip, phase, t, q) {
  const n=t.length/3, frames=clip.frames, once=clip.loop===false;
  const f=once?Math.min(frames-1,Math.max(0,phase)*(frames-1))
    :Math.min(frames-1e-3,Math.max(0,phase-Math.floor(phase))*frames);
  const a=Math.floor(f), b=once?Math.min(a+1,frames-1):(a+1)%frames, u=f-a;
  for(let j=0;j<n;j++){
    const ta=(a*n+j)*3, tb=(b*n+j)*3;
    for(let c=0;c<3;c++)t[j*3+c]=(clip.t[ta+c]+(clip.t[tb+c]-clip.t[ta+c])*u)/T_SCALE;
    const qa=(a*n+j)*4, qb=(b*n+j)*4;
    const flip=(clip.q[qa]*clip.q[qb]+clip.q[qa+1]*clip.q[qb+1]+clip.q[qa+2]*clip.q[qb+2]+clip.q[qa+3]*clip.q[qb+3])<0?-1:1;
    for(let c=0;c<4;c++)q[j*4+c]=(clip.q[qa+c]+(clip.q[qb+c]*flip-clip.q[qa+c])*u)/Q_SCALE;
  }
}

// Mixes two local poses. With `joints` (indices) only those joints move: the
// legs of a kneeling clip under the torso of another pose.
export function mixPose(ta, qa, tb, qb, w, t, q, joints=null) {
  const n=t.length/3;
  for(let k=0,count=joints?joints.length:n;k<count;k++){
    const j=joints?joints[k]:k;
    for(let c=0;c<3;c++)t[j*3+c]=ta[j*3+c]+(tb[j*3+c]-ta[j*3+c])*w;
    const dot=qa[j*4]*qb[j*4]+qa[j*4+1]*qb[j*4+1]+qa[j*4+2]*qb[j*4+2]+qa[j*4+3]*qb[j*4+3];
    const flip=dot<0?-1:1;
    for(let c=0;c<4;c++)q[j*4+c]=qa[j*4+c]+(qb[j*4+c]*flip-qa[j*4+c])*w;
  }
}

// A rotation about a point in the parent's space, as a matrix to premultiply.
const euler=new Euler(), turnMatrix=new Matrix4(), back=new Matrix4();
export function turn(out, pivot, x=0, y=0, z=0) {
  return out.makeTranslation(pivot.x,pivot.y,pivot.z)
    .multiply(turnMatrix.makeRotationFromEuler(euler.set(x,y,z,'YXZ')))
    .multiply(back.makeTranslation(-pivot.x,-pivot.y,-pivot.z));
}

// The same about a quaternion: turning a joint in place, whatever its clip twist.
export function pivotTurn(out, pivot, rotation) {
  return out.makeTranslation(pivot.x,pivot.y,pivot.z)
    .multiply(turnMatrix.makeRotationFromQuaternion(rotation))
    .multiply(back.makeTranslation(-pivot.x,-pivot.y,-pivot.z));
}

// A child joint after its parent moved elsewhere: the local transform the clip
// gave it is kept, so the foot keeps its angle when the shin is re-aimed.
const inverse=new Matrix4();
export function reattach(out, parentBefore, parentAfter, child) {
  return out.multiplyMatrices(parentAfter,inverse.copy(parentBefore).invert()).multiply(child);
}

const pa=new Vector3(), pb=new Vector3(), qa=new Quaternion(), qb=new Quaternion(), scale=new Vector3();
export function blend(a, b, w, out) {
  if(w<=0)return out.copy(a);
  if(w>=1)return out.copy(b);
  a.decompose(pa,qa,scale);b.decompose(pb,qb,scale);
  return out.compose(pa.lerp(pb,w),qa.slerp(qb,w),unit);
}

// Bind frames of the arm chains: the bone direction, the axis the elbow bends about,
// and their cross product. The sleeve keeps these axes, so it folds the way it was
// tailored instead of twisting on the shoulder.
const ARM=side=>new Matrix4().makeBasis(new Vector3(side,0,0),new Vector3(0,-side,0),new Vector3(0,0,-1));
const ARM_INVERSE={1:ARM(1).invert(),[-1]:ARM(-1).invert()};
// The hand was modelled in the frame of its limb: +X is the back of the hand, +Y runs
// through the closed fist, +Z points to the knuckles. These place that frame in the
// bind pose (character axes, +Z forward).
const HAND=side=>new Matrix4().makeBasis(new Vector3(0,1,0),new Vector3(0,0,side),new Vector3(side,0,0));
export const HAND_FRAME={1:HAND(1),[-1]:HAND(-1)}, HAND_INVERSE={1:HAND(1).invert(),[-1]:HAND(-1).invert()};
const span=new Vector3(), toward=new Vector3(), upper=new Vector3(), lower=new Vector3(), axis=new Vector3(), cross=new Vector3();
const frameA=new Matrix4(), frameB=new Matrix4();
// A chain never quite straightens: slack keeps an elbow away from a locked joint.
const spanOf=(first,second,length,slack=.004)=>Math.min(first+second-slack,Math.max(Math.abs(first-second)+slack,length));

// Where the middle joint of a two-bone chain lies when it reaches from base to
// target: the knee when a foot is set down on the ground. A leg may stand straight.
export function solveJoint(base, target, pole, first, second, out, slack=0) {
  span.subVectors(target,base);
  const reach=spanOf(first,second,span.length(),slack);
  span.normalize();
  const along=(first*first-second*second+reach*reach)/(2*reach), height=Math.sqrt(Math.max(0,first*first-along*along));
  toward.copy(pole).addScaledVector(span,-pole.dot(span)).normalize();
  return out.copy(base).addScaledVector(span,along).addScaledVector(toward,height);
}

// Two-bone solve. base is the shoulder, target the wrist, pole the direction the
// elbow points in. Fills the world matrices of the two segments.
export function solveArm(side, base, target, pole, first, second, out) {
  span.subVectors(target,base);
  const reach=spanOf(first,second,span.length());
  span.normalize();
  const along=(first*first-second*second+reach*reach)/(2*reach), height=Math.sqrt(Math.max(0,first*first-along*along));
  toward.copy(pole).addScaledVector(span,-pole.dot(span)).normalize();
  upper.copy(span).multiplyScalar(along).addScaledVector(toward,height);
  lower.copy(span).multiplyScalar(reach-along).addScaledVector(toward,-height);
  const elbowX=base.x+upper.x, elbowY=base.y+upper.y, elbowZ=base.z+upper.z;
  upper.normalize();
  lower.normalize();
  axis.crossVectors(pole,span).normalize();
  const bind=ARM_INVERSE[side];
  frameA.makeBasis(upper,axis,cross.crossVectors(upper,axis));
  out.upper.multiplyMatrices(frameA,bind).setPosition(base);
  frameB.makeBasis(lower,axis,cross.crossVectors(lower,axis));
  out.lower.multiplyMatrices(frameB,bind).setPosition(elbowX,elbowY,elbowZ);
}

// Bind matrices of every joint, the inverse that skins parts authored in world axes,
// and the decoded clips. Bind-pose forward kinematics of the rest transforms.
const subtrees=new Map(), bones=new Map();
export function createSkeleton(motion) {
  const joints=motion.joints, n=joints.length, parent=motion.parent;
  const index=Object.fromEntries(joints.map((name,i)=>[name,i]));
  const restT=unpack(motion.restT,Int16Array), restQ=unpack(motion.restQ,Int16Array);
  const rest={t:new Float32Array(n*3),q:new Float32Array(n*4)};
  for(let i=0;i<rest.t.length;i++)rest.t[i]=restT[i]/T_SCALE;
  for(let i=0;i<rest.q.length;i++)rest.q[i]=restQ[i]/Q_SCALE;
  const bind=Array.from({length:n},()=>new Matrix4());
  forward(rest.t,rest.q,parent,bind);
  return {joints,n,parent,index,rest,bind,inverse:bind.map(m=>m.clone().invert()),
    // Rest orientation of each bone alone, without where it sits.
    spin:bind.map(m=>new Matrix4().extractRotation(m)),
    clips:Object.fromEntries(Object.entries(motion.clips).map(([name,c])=>[name,
      {frames:c.frames,loop:c.loop,speed:c.speed,t:unpack(c.t,Int16Array),q:unpack(c.q,Int16Array)}])),
    fps:motion.fps,
    // Seconds and metres one loop covers; the last frame repeats the first.
    duration(name){const c=this.clips[name];return (c.frames-1)/this.fps},
    stride(name){const c=this.clips[name];return c.speed*(c.frames-1)/this.fps},
    // A joint and all of its children: what a turn at that joint moves.
    subtree(joint){
      const start=typeof joint==='string'?index[joint]:joint;
      if(!subtrees.has(start)){
        const found=[];
        const walk=j=>{found.push(j);for(let i=0;i<n;i++)if(parent[i]===j)walk(i)};
        walk(start);subtrees.set(start,found);
      }
      return subtrees.get(start);
    },
    // Lengths of a chain of joints, in bind pose.
    bone(...chain){
      const key=chain.join(' ');
      if(!bones.has(key))bones.set(key,chain.slice(1).map((name,i)=>
        new Vector3().setFromMatrixPosition(bind[index[name]])
          .distanceTo(new Vector3().setFromMatrixPosition(bind[index[chain[i]]]))));
      return bones.get(key);
    },
    length(a,b){return this.bone(a,b)[0]}};
}
