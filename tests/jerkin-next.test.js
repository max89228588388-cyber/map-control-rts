import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Matrix4, Quaternion, Vector3} from 'three'
import {createSkeleton, unpack, HAND_FRAME} from '../src/skeleton.js'
import {FIST, makePoseOutput, makePoseState, poseSoldier} from '../src/soldier-poses.js'
import {makeReviewActors} from '../src/range-review.js'

// The jerkin musketeer (tools/jerkin-blender.py): a second look of the base musketeer on the
// same skeleton, clips and musket frame, shown in the line-up first. Everything the current
// musketeer can play has to play on him too.
const read=name=>JSON.parse(readFileSync(new URL('../art/'+name,import.meta.url),'utf8'))
const model=read('jerkin-next.json'), base=read('musketeer-next.json'), skeleton=createSkeleton(read('musketeer-next-clips.json'))
const I=name=>skeleton.index[name]
const at=(m,x=0,y=0,z=0)=>new Vector3(x,y,z).applyMatrix4(m)
const bind=name=>new Vector3().setFromMatrixPosition(skeleton.bind[I(name)])
const SKIRTS=['skirt_fl','skirt_fr','skirt_bl','skirt_br']

test('jerkin export: every triangle joins its own vertices and has texture coordinates',()=>{
  for(const j of model.joints){
    assert.ok(bind(j.name).distanceTo(new Vector3(...j.p))<.001,j.name)
    assert.equal(skeleton.parent[I(j.name)],j.parent,j.name)
  }
  const names=model.parts.map(p=>p.name)
  for(const piece of [...SKIRTS,'musket','head','neck','tunic','belt','hips','pouch','hand_l','hand_r'])
    assert.ok(names.includes(piece),piece)
  let triangles=0
  for(const part of model.parts){
    const index=unpack(part.i,Uint16Array), uv=unpack(part.uv,Uint16Array), tint=unpack(part.tint,Uint8Array),
      p=unpack(part.p,Int16Array), n=unpack(part.n,Int8Array)
    assert.equal(index.length,part.tris*3,part.name)
    assert.equal(uv.length,part.count*2,part.name)
    assert.equal(tint.length,part.count,part.name)
    assert.equal(p.length,part.count*3,part.name)
    assert.equal(n.length,part.count*3,part.name)
    assert.ok(Math.max(...index)<part.count,part.name+': index past the last vertex')
    assert.ok(model.joints[part.joint],part.name+' joint')
    assert.ok([...tint].every(t=>t<=2),part.name+' tint')
    triangles+=part.tris
    for(let k=0;k<index.length;k+=3){
      const [a,b,c]=[index[k],index[k+1],index[k+2]]
      const area=Math.abs((uv[b*2]-uv[a*2])*(uv[c*2+1]-uv[a*2+1])-(uv[c*2]-uv[a*2])*(uv[b*2+1]-uv[a*2+1]))/2
      assert.ok(area>=1e-10,part.name+': triangle without texels')
    }
  }
  assert.ok(triangles<16000&&triangles>10000,'triangle budget, got '+triangles)
  // The soles stand on the floor in the bind pose, like every other soldier.
  let low=Infinity
  for(const part of model.parts)if(/^(foot|ball)_/.test(part.name)){
    const p=unpack(part.p,Int16Array)
    for(let i=1;i<p.length;i+=3)low=Math.min(low,part.pivot[1]+p[i]/8192)
  }
  assert.ok(Math.abs(low)<.002,'soles '+low)
})

test('the jerkin shares the skeleton, the clips and the weapon frame of the current musketeer, so every animation replays',()=>{
  assert.deepEqual(model.joints,base.joints)
  assert.deepEqual(Object.keys(skeleton.clips).sort(),['death','hit','idle','jog','kneel','walk'])
  // Parts the pose engine addresses by name: skirts on their hinges, the prop, the hands with their open shape.
  for(const part of base.parts)if(SKIRTS.includes(part.name)||/^(musket|head|neck|hand_[lr]|thigh_[lr]|calf_[lr]|foot_[lr]|ball_[lr]|upperarm_[lr]|lowerarm_[lr]|hips)$/.test(part.name))
    assert.ok(model.parts.some(p=>p.name===part.name),'missing '+part.name)
  // Only the left hand opens: the right one keeps the firelock.
  assert.ok(model.parts.find(p=>p.name==='hand_l').relaxed,'open left hand')
  assert.equal(model.parts.find(p=>p.name==='musket').joint,I('hand_r'))
})

test('jerkin holds the firelock upright, lifts it on slopes and brings both arms within reach for the volley',()=>{
  for(const ground of [()=>0,x=>-.34*x]){
    const out=makePoseOutput(skeleton.n)
    let st
    for(let f=0;f<=750;f++){
      const time=f/60,unit=makeReviewActors({time,mode:'drill'}).find(u=>u.type==='musketeer'&&u.variant==='jerkin')
      assert.ok(unit,'the line-up drill shows the jerkin')
      st??=makePoseState(unit)
      poseSoldier(skeleton,st,unit,time,1/60,out,{ground})
      assert.ok(out.reach.left<.97&&out.reach.right<.97,'arm overreached at '+time)
      if(f===144)assert.ok(out.reach.left>0&&out.musket.elements[6]>.98)
    }
    const {out:rest}=live({anim:'idle',variant:'jerkin'},2,{ground})
    const butt=at(rest.musket,0,-.336,0)
    const height=butt.y+rest.lift-ground(butt.x,butt.z)
    assert.ok(rest.musket.elements[5]>.999&&height>.03&&height<.11,'butt height '+height)
  }
})

test('jerkin thumbs oppose one another and the free hand can open',()=>{
  for(const [side,sign] of [['l',1],['r',-1]]){
    const hand=model.parts.find(part=>part.name==='hand_'+side)
    const closed=unpack(hand.p,Int16Array), frame=HAND_FRAME[sign].clone().invert(), axis=[]
    for(let i=0;i<closed.length;i+=3)
      axis.push(sign*new Vector3().fromArray(closed,i).multiplyScalar(1/8192).applyMatrix4(frame).y)
    assert.ok(Math.max(...axis)+Math.min(...axis)>.004,side+' thumb on wrong side')
    if(side==='l'){
      const open=unpack(hand.relaxed,Int16Array)
      assert.equal(open.length,closed.length)
      assert.ok(open.some((v,i)=>Math.abs(v-closed[i])>200))
    }
  }
})

test('jerkin wrists stay aligned with the sleeves through the entire drill',()=>{
  const out=makePoseOutput(skeleton.n), previous={}
  let st
  for(let f=0;f<=730;f++){
    const time=f/60, unit=makeReviewActors({time,mode:'drill'}).find(u=>u.type==='musketeer'&&u.variant==='jerkin')
    st??=makePoseState(unit)
    poseSoldier(skeleton,st,unit,time,1/60,out)
    if(f===120)assert.equal(out.openHand,1)
    if(f===144)assert.equal(out.openHand,0)
    for(const [side,sign] of [['l',1],['r',-1]]){
      const hand=I('hand_'+side), lower=I('lowerarm_'+side), wrist=at(out.world[hand])
      const cuff=at(skeleton.bind[hand]).applyMatrix4(skeleton.inverse[lower]).applyMatrix4(out.world[lower])
      assert.ok(wrist.distanceTo(cuff)<.006,'detached wrist '+side+' at '+time)
      const frame=out.world[hand].clone().multiply(skeleton.inverse[hand]).multiply(HAND_FRAME[sign])
      const forearm=wrist.clone().sub(at(out.world[lower])).normalize()
      assert.ok(forearm.dot(new Vector3().setFromMatrixColumn(frame,2))>.75,'bent wrist '+side+' at '+time)
      const rotation=new Quaternion().setFromRotationMatrix(frame)
      if(previous[side])assert.ok(rotation.angleTo(previous[side])<Math.PI/4,'wrist snapped '+side+' at '+time)
      previous[side]=rotation
      if(side==='r'||out.openHand===0){
        const grip=new Vector3().fromArray(out.params)
        if(side==='l')grip.addScaledVector(new Vector3().setFromMatrixColumn(out.musket,1),out.params[13])
        else if(st.load>0)grip.copy(out.rightGrip)
        const center=at(frame.setPosition(wrist),...FIST)
        assert.ok(center.distanceTo(grip)<.001,'missed grip '+side+' at '+time)
      }
    }
  }
})

function live(order, seconds, opts, each){
  const out=makePoseOutput(skeleton.n), unit={id:11,type:'musketeer',variant:'jerkin',x:0,z:0,angle:0,...order}, st=makePoseState(unit)
  let time=0
  while(time<seconds-1e-9){
    time+=1/60
    if(order.speed){unit.x+=Math.sin(unit.angle)*order.speed/60;unit.z+=Math.cos(unit.angle)*order.speed/60}
    poseSoldier(skeleton,st,unit,time,1/60,out,opts)
    if(each)each(time,out,st,unit)
  }
  return {out,st,unit,time}
}
// Lowest vertex of every part above the ground, with the soldier placed as the renderer places him.
function grounded(out, st, unit, ground){
  const root=new Matrix4().makeRotationY(st.yaw+out.body), tilt=new Matrix4()
  if(out.tilt.w<.99999)root.premultiply(tilt.makeRotationFromQuaternion(out.tilt))
  root.setPosition(unit.x,ground(unit.x,unit.z)+out.lift,unit.z)
  const local=new Matrix4(), pivot=new Matrix4(), v=new Vector3(), lows={}
  for(const part of model.parts){
    if(part.name==='musket')local.copy(out.musket)
    else{
      local.multiplyMatrices(out.world[part.joint],skeleton.inverse[part.joint])
      if(SKIRTS.includes(part.name))local.multiply(out.skirt[SKIRTS.indexOf(part.name)])
      local.multiply(pivot.makeTranslation(...part.pivot))
    }
    local.premultiply(root)
    const p=unpack(part.p,Int16Array)
    let low=Infinity
    for(let i=0;i<p.length;i+=3){v.set(p[i]/8192,p[i+1]/8192,p[i+2]/8192).applyMatrix4(local);low=Math.min(low,v.y-ground(v.x,v.z))}
    lows[part.name]=low
  }
  return lows
}
const soles=['foot_l','foot_r','ball_l','ball_r']
const SLOPES=[['across',(x,z)=>.34*z,0],['uphill',x=>.34*x,Math.PI/2],['downhill',x=>-.34*x,Math.PI/2],['diagonal',(x,z)=>.22*x+.2*z,.6]]

test('jerkin stands and marches on the ground under him and nothing of him goes through the slope',()=>{
  const flat=()=>0
  const still=live({anim:'idle'},3,{ground:flat})
  const lows=grounded(still.out,still.st,still.unit,flat)
  for(const sole of soles)assert.ok(Math.abs(lows[sole])<.003,sole+' '+lows[sole])
  for(const [name,ground,angle] of SLOPES){
    const {out,st,unit}=live({anim:'idle',angle},3,{ground})
    const lows=grounded(out,st,unit,ground)
    for(const sole of soles)assert.ok(Math.abs(lows[sole])<.012,name+': '+sole+' '+lows[sole].toFixed(3))
    let lowest=Infinity, worst=''
    live({anim:'walk',angle,speed:2.05},2,{ground},(time,o,s,u)=>{if(Math.round(time*60)%5)return;const all=grounded(o,s,u,ground);for(const [part,low] of Object.entries(all))if(low<lowest){lowest=low;worst=part}})
    assert.ok(lowest>-.02,name+': '+worst+' '+lowest.toFixed(3))
  }
})

test('behind low cover the jerkin kneels with a free hand, and the boot cuff stays out of the ground',()=>{
  const flat=()=>0
  for(const [name,order] of Object.entries({aim:{anim:'attack',windup:.2,cd:0},load:{anim:'attack',windup:0,cd:7.5}})){
    const {out,st,unit}=live(order,3,{ground:flat,kneel:true})
    assert.ok(st.kneel>.95,name+': kneel weight '+st.kneel)
    assert.ok(at(out.world[I('Head')]).y+out.lift<1.12&&at(out.world[I('Head')]).y+out.lift>.85,name+': head height')
    for(const [part,low] of Object.entries(grounded(out,st,unit,flat)))assert.ok(low>-.03,name+': '+part+' '+low.toFixed(3))
    assert.ok(out.reach.left<.97&&out.reach.right<.97,name+': arm overreached kneeling')
    // The working hand follows the ramrod while the left palm keeps the fore-end.
    const muzzle=new Vector3().setFromMatrixColumn(out.musket,1), grip=at(out.musket)
    for(const side of ['l','r']){
      const skin=out.world[I('hand_'+side)].clone().multiply(skeleton.inverse[I('hand_'+side)])
      const fist=new Vector3(...FIST).applyMatrix4(HAND_FRAME[side==='l'?1:-1]).add(bind('hand_'+side)).applyMatrix4(skin)
      const along=fist.clone().sub(grip).dot(muzzle)
      if(name==='load'&&side==='r')assert.ok(fist.distanceTo(out.rightGrip)<.001&&out.paper>0)
      else assert.ok(fist.clone().sub(grip).addScaledVector(muzzle,-along).length()<.001,name+': fist off the stock kneeling '+side)
    }
  }
})

test('a killed jerkin falls with the clip, lies on the ground and drops the firelock beside him',()=>{
  for(const [name,ground,angle] of [['flat',()=>0,0],...SLOPES]){
    let lowest=Infinity
    const {out,st,unit,time}=live({anim:'idle',angle,rangeDeadAt:1},6,{ground},(t,o,s,u)=>{
      if(t>3.5)for(const low of Object.values(grounded(o,s,u,ground)))lowest=Math.min(lowest,low)
    })
    assert.ok(at(out.world[I('Head')]).y<.35,name+': head '+at(out.world[I('Head')]).y)
    const before=at(out.world[I('Head')]).clone()
    poseSoldier(skeleton,st,unit,time+2,2,out,{ground})
    assert.ok(at(out.world[I('Head')]).distanceTo(before)<1e-6,name+': the body moves after the fall')
    assert.ok(lowest>-.04,name+': body in the ground '+lowest.toFixed(3))
    assert.ok(lowest<.012,name+': the body hangs above the ground '+lowest.toFixed(3))
    const lows=grounded(out,st,unit,ground)
    assert.ok(lows.musket>-.02&&lows.musket<.12,name+': firelock height '+lows.musket)
  }
})

test('the bayonet thrust keeps both arms within reach',()=>{
  const unit={id:5,x:0,z:0,type:'musketeer',variant:'jerkin',bayonet:true,angle:0,cd:5}
  const st=makePoseState(unit),out=makePoseOutput(skeleton.n)
  for(let i=0;i<150;i++){
    const t=i/60
    unit.anim=t<1?'walk':'attack'
    if(t<1)unit.z+=.048
    unit.bayonetWindup=t>=1&&t<1.27?{at:1.27}:null
    if(t>=1.27)unit.bayonetAt=1.27
    poseSoldier(skeleton,st,unit,t,1/60,out,{ground:()=>0})
    assert.ok(out.reach.left<.97&&out.reach.right<.97)
    if(i===76)assert.ok(out.reach.left>0&&out.reach.right>0)
  }
})

test('the jerkin runs uphill at full speed and charges home with the bayonet, then stops',()=>{
  const ground=x=>.34*x
  for(const charge of [false,true]){
    let ran=0, lowest=Infinity, worst=''
    const {st}=live({anim:'walk',speed:4.2,bayonet:charge?true:undefined,angle:Math.PI/2},2.6,{ground},(t,o,s,u)=>{
      if(t>1.8){u.anim='idle';return}
      assert.ok(o.reach.left<.97&&o.reach.right<.97,'arm overreached at '+t)
      assert.ok(Math.abs(s.charge-(charge?1:0))<.1,'charge weight '+s.charge)
      if(s.run>.95)ran++
      if(Math.round(t*60)%5)return
      for(const [part,low] of Object.entries(grounded(o,s,u,ground)))if(low<lowest){lowest=low;worst=part}
    })
    assert.ok(ran>60,'never reached the jog: '+ran)
    assert.ok(lowest>-.02,'charge '+charge+': '+worst+' '+lowest.toFixed(3))
    assert.ok(st.run<.05,'the jog goes on after the stop: '+st.run)
  }
})

test('a hit bends the chest and the jerkin recovers within half a second',()=>{
  let before=null, deepest=0
  live({anim:'idle'},1.2,{ground:()=>0,hitAt:.5},(time,o)=>{
    const z=at(o.world[I('Head')]).z
    if(time<.49)before=z
    if(time>.5&&time<.85)deepest=Math.min(deepest,z)
  })
  assert.ok(deepest<before-.06,'flinch '+(before-deepest).toFixed(3))
})

test('the line-up shows the jerkin beside the current musketeer with the same drill',()=>{
  const lineup=makeReviewActors({time:4,mode:'drill'})
  const jerkin=lineup.find(u=>u.variant==='jerkin'), musketeer=lineup.find(u=>u.type==='musketeer'&&!u.variant)
  assert.ok(jerkin&&jerkin.look==='next'&&jerkin.review&&jerkin.type==='musketeer')
  assert.equal(jerkin.anim,'attack')
  assert.ok(jerkin.cd>0&&jerkin.rangeLastShot>0,'reloads after the volley like the others')
  assert.equal(jerkin.team,musketeer.team)
  assert.ok(Math.hypot(jerkin.x-musketeer.x,jerkin.z-musketeer.z)<2,'stands in the same row')
})
