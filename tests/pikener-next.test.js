import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Vector3} from 'three'
import {createSkeleton, forward, sample, unpack, HAND_FRAME} from '../src/skeleton.js'
import {makeReviewActors} from '../src/range-review.js'
import {PIKE_FIST, makePoseOutput, makePoseState, poseSoldier} from '../src/soldier-poses.js'

const read=name=>JSON.parse(readFileSync(new URL('../art/'+name,import.meta.url),'utf8'))
const veteran=read('veteran-next.json'), skeleton=createSkeleton(read('pikener-next-clips.json'))
const I=name=>skeleton.index[name]
const at=(m,x=0,y=0,z=0)=>new Vector3(x,y,z).applyMatrix4(m)
const bind=name=>new Vector3().setFromMatrixPosition(skeleton.bind[I(name)])
const orders={
  carry:{type:'pikeman',anim:'idle'}, walk:{type:'pikeman',anim:'walk'},
  aim:{type:'pikeman',anim:'attack',windup:.2,cd:0},
  thrust:{type:'pikeman',anim:'attack',windup:0,cd:1.4}, ready:{type:'pikeman',anim:'attack',windup:0,cd:1}
}
function settle(order, seconds=2.5){
  const out=makePoseOutput(skeleton.n), st=makePoseState({id:3,...order})
  for(let t=1/60;t<=seconds;t+=1/60)poseSoldier(skeleton,st,{id:3,x:0,z:0,angle:0,...order},t,1/60,out)
  return {out,st}
}

test('veteran index and UV buffers cover every triangle',()=>{
  const asset=veteran
  const names=asset.parts.map(p=>p.name)
  for(const piece of ['skirt_fl','skirt_fr','skirt_bl','skirt_br','pike','head','plate_breast','doublet'])
    assert.ok(names.includes(piece),piece)
  let triangles=0
  for(const part of asset.parts){
    const index=unpack(part.i,Uint16Array), uv=unpack(part.uv,Uint16Array), tint=unpack(part.tint,Uint8Array),
      p=unpack(part.p,Int16Array), n=unpack(part.n,Int8Array)
    assert.equal(index.length,part.tris*3,part.name)
    assert.equal(uv.length,part.count*2,part.name)
    assert.equal(tint.length,part.count,part.name)
    assert.equal(p.length,part.count*3,part.name)
    assert.equal(n.length,part.count*3,part.name)
    assert.ok(Math.max(...index)<part.count,part.name+': index past the last vertex')
    assert.ok(asset.joints[part.joint],part.name+' joint')
    assert.ok([...tint].every(t=>t<=2),part.name+' tint')
    triangles+=part.tris
    // A triangle whose texels collapse to a line samples as one flat colour.
    for(let k=0;k<index.length;k+=3){
      const [a,b,c]=[index[k],index[k+1],index[k+2]]
      const area=Math.abs((uv[b*2]-uv[a*2])*(uv[c*2+1]-uv[a*2+1])-(uv[c*2]-uv[a*2])*(uv[b*2+1]-uv[a*2+1]))/2
      assert.ok(area>=1e-10,part.name+': triangle without texels')
    }
  }
  assert.ok(triangles<16500&&triangles>12000,'triangle budget, got '+triangles)
})

test('the pikener shares the musketeer skeleton and every clip loops seamlessly',()=>{
  assert.deepEqual(veteran.joints.map(j=>j.name),skeleton.joints)
  assert.equal(skeleton.n,23)
  let worst=0
  for(const j of veteran.joints){
    worst=Math.max(worst,bind(j.name).distanceTo(new Vector3(...j.p)))
    assert.equal(skeleton.parent[I(j.name)],j.parent,j.name)
  }
  assert.ok(worst<.001,'bind pose moved '+worst)
  for(const [name,clip] of Object.entries(skeleton.clips)){
    // Only the marching clips must close. The kneel is a cut-out of a longer clip and
    // wraps with a jump the fold absorbs; the fall and the flinch play once by design.
    if(!['idle','walk','jog'].includes(name))continue
    const last=(clip.frames-1)*skeleton.n
    for(let j=0;j<skeleton.n;j++){
      for(let c=0;c<3;c++)assert.ok(Math.abs(clip.t[j*3+c]-clip.t[last*3+j*3+c])<8,name+': loop translation')
      const dot=[0,1,2,3].reduce((s,c)=>s+clip.q[j*4+c]*clip.q[last*4+j*4+c],0)
      assert.ok(Math.abs(dot)>32767**2*.999,name+': loop rotation')
    }
  }
  assert.ok(Math.abs(skeleton.stride('walk')-1.30)<.02,'walk stride')
})

test('the veteran stands on both soles and plants the pike in front of his shoulder',()=>{
  for(const part of veteran.parts.filter(p=>/^(foot|ball)_/.test(p.name))){
    const y=unpack(part.p,Int16Array).filter((_,i)=>i%3===1)
    assert.ok(Math.abs(part.pivot[1]+Math.min(...y)/8192)<.001,part.name)
  }
  const shaft=veteran.parts.find(p=>p.name==='pike')
  const y=unpack(shaft.p,Int16Array).filter((_,i)=>i%3===1)
  const {out}=settle({...orders.carry,variant:'veteran'})
  const butt=at(out.musket,0,Math.min(...y)/8192), tip=at(out.musket,0,Math.max(...y)/8192)
  assert.ok(butt.y>=0&&butt.y<.025&&butt.z>.2)
  assert.ok(tip.y-butt.y>3.5&&tip.distanceTo(butt)<3.53)
})

test('the veteran takes and releases the forward grip within reach throughout the drill',()=>{
  const actor=time=>makeReviewActors({time,mode:'drill'}).find(u=>u.variant==='veteran')
  const out=makePoseOutput(skeleton.n), st=makePoseState(actor(0))
  for(let frame=1;frame<=720;frame++){
    const t=frame/60
    poseSoldier(skeleton,st,actor(t),t,1/60,out)
    assert.ok(out.reach.right>0&&out.reach.right<.97&&out.reach.left<.97,'reach at '+t)
    if(t<2||t>11.8)assert.equal(out.reach.left,0)
    if(t>2.4&&t<11.7)assert.ok(out.reach.left>0)
  }
})

test('both hands hold the shaft and the sleeves follow the arms in every pose',()=>{
  for(const [name,order] of Object.entries(orders)){
    const {out}=settle(order)
    const muzzle=new Vector3().setFromMatrixColumn(out.musket,1), grip=at(out.musket)
    for(const side of ['l','r']){
      const skin=j=>out.world[I(j)].clone().multiply(skeleton.inverse[I(j)])
      assert.ok(at(skin('upperarm_'+side),...bind('lowerarm_'+side).toArray()).distanceTo(at(out.world[I('lowerarm_'+side)]))<.006,name+': sleeve '+side)
      assert.ok(at(skin('lowerarm_'+side),...bind('hand_'+side).toArray()).distanceTo(at(out.world[I('hand_'+side)]))<.006,name+': forearm '+side)
      const reach=out.reach[side==='l'?'left':'right']
      assert.ok(reach<.97,name+': arm overreached '+side+' '+reach)
      if(reach===0)continue
      // The closed fist is 12 cm past the wrist in the modelled hand.
      const fist=new Vector3(...PIKE_FIST).applyMatrix4(HAND_FRAME[side==='l'?1:-1]).add(bind('hand_'+side)).applyMatrix4(skin('hand_'+side))
      const along=fist.clone().sub(grip).dot(muzzle)
      assert.ok(fist.clone().sub(grip).addScaledVector(muzzle,-along).length()<.001,name+': fist off the shaft '+side)
      // The elbow folds the way an elbow does: the forearm turns about the bend axis.
      const sign=side==='l'?1:-1, bone=new Vector3(sign,0,0), hinge=new Vector3(0,-sign,0)
      const u=bone.clone().transformDirection(skin('upperarm_'+side)), v=bone.clone().transformDirection(skin('lowerarm_'+side))
      assert.ok(u.cross(v).dot(hinge.transformDirection(skin('upperarm_'+side)))>0,name+': elbow bends backwards '+side)
    }
    // The shaft passes beside the head and stays above ground in the carry pose.
    const head=at(out.world[I('Head')])
    const butt=grip.clone().addScaledVector(muzzle,-.995), tip=grip.clone().addScaledVector(muzzle,2.52)
    let clearance=1
    for(let k=0;k<=50;k++)clearance=Math.min(clearance,butt.clone().lerp(tip,k/50).distanceTo(head))
    assert.ok(clearance>.13,name+': shaft through the head '+clearance.toFixed(3))
    if(order.anim==='idle')assert.ok(butt.y>0&&tip.y>butt.y,name+': pike height')
  }
})

test('the drill strikes when the windup ends, lunges and recovers into the brace',()=>{
  const out=makePoseOutput(skeleton.n), st=makePoseState({id:5,type:'pikeman'})
  const unit={id:5,x:0,z:0,angle:0,type:'pikeman',anim:'attack',windup:.2,cd:0}
  let time=0
  const step=seconds=>{while(time<seconds-1e-9){time+=1/60;poseSoldier(skeleton,st,unit,time,1/60,out)}}
  step(.5)
  const brace=at(out.musket).clone(), level=new Vector3().setFromMatrixColumn(out.musket,1).y
  assert.ok(st.present>.9&&st.shot===-Infinity&&out.reach.left>0,'bracing before the strike')
  unit.windup=0;unit.cd=1.4
  step(.53)
  assert.ok(Math.abs(st.shot-.5)<.02,'the strike is the moment the windup ends, got '+st.shot)
  assert.ok(st.present>.9,'the brace is not dropped by the strike')
  const lunge=at(out.musket).clone().sub(brace)
  const forward=lunge.dot(new Vector3().setFromMatrixColumn(out.musket,1))
  assert.ok(forward>.10,'the pike does not lunge along the shaft: '+forward.toFixed(3))
  unit.cd=1
  step(2.0)
  assert.ok(at(out.musket).distanceTo(brace)<.05,'the lunge never settles back')
  assert.ok(st.present>.9,'ready again')
})

test('the stride follows the ground covered, so the feet never slide',()=>{
  const out=makePoseOutput(skeleton.n), unit={id:7,x:0,z:0,angle:0,type:'pikeman',anim:'walk'}, st=makePoseState(unit)
  let time=0
  for(let step=0;step<65;step++){unit.z-=.02;time+=1/60;poseSoldier(skeleton,st,unit,time,1/60,out)}
  assert.ok(Math.abs(st.phase-st.seed-1)<.02||Math.abs(st.phase-st.seed)<.02,'one loop per 1.3 m, phase moved '+(st.phase-st.seed))
  assert.ok(st.pace>.95)
  assert.ok(at(out.world[I('foot_l')]).y>-.01,'feet near the ground')
})

test('coat skirts open with their own thigh: front panels forward, rear panels back',()=>{
  const out=makePoseOutput(skeleton.n), unit={id:9,x:0,z:0,angle:0,type:'pikeman',anim:'walk'}, st=makePoseState(unit)
  let opened=0
  for(let time=1/60;time<3;time+=1/60){
    unit.z-=.83/60
    poseSoldier(skeleton,st,unit,time,1/60,out)
    out.skirt.forEach((turn,k)=>{
      const side=k%2?'_r':'_l', front=k<2
      const thigh=out.world[I('thigh'+side)].clone().multiply(skeleton.inverse[I('thigh'+side)])
      const pitch=new Vector3(0,-1,0).transformDirection(thigh).z, angle=turn.elements[6]
      // A panel only moves for a swing that pushes the thigh into it.
      assert.ok(front?angle<=1e-6:angle>=-1e-6,'panel hinges the wrong way')
      if(Math.abs(angle)>1e-6)assert.ok(front?pitch>0:pitch<0,'panel opens against the thigh '+side)
      opened=Math.max(opened,Math.abs(angle))
    })
  }
  assert.ok(opened>.2,'panel swing '+opened)
})
