import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Matrix4, Quaternion, Vector3} from 'three'
import {createSkeleton, forward, sample, unpack, HAND_FRAME} from '../src/skeleton.js'
import {FIST, MUZZLE, PIKE_FIST, makePoseOutput, makePoseState, poseSoldier, RELOAD} from '../src/soldier-poses.js'
import {makeReviewActors} from '../src/range-review.js'
import {GRENADE} from '../src/range-grenade.js'
import {occupiedStance} from '../src/combat-range.js'

const read=name=>JSON.parse(readFileSync(new URL('../art/'+name,import.meta.url),'utf8'))
const model=read('musketeer-next.json'), skeleton=createSkeleton(read('musketeer-next-clips.json'))
const I=name=>skeleton.index[name]
const at=(m,x=0,y=0,z=0)=>new Vector3(x,y,z).applyMatrix4(m)
const bind=name=>new Vector3().setFromMatrixPosition(skeleton.bind[I(name)])
const orders={
  carry:{anim:'idle'}, walk:{anim:'walk'},
  aim:{anim:'attack',windup:.2,cd:0}, load:{anim:'attack',windup:0,cd:RELOAD-1.5}, ready:{anim:'attack',windup:0,cd:1}
}
function settle(order, seconds=2.5){
  const out=makePoseOutput(skeleton.n), st=makePoseState({id:3,...order})
  for(let t=1/60;t<=seconds;t+=1/60)poseSoldier(skeleton,st,{id:3,x:0,z:0,angle:0,...order},t,1/60,out)
  return {out,st}
}

for(const name of ['musketeer','jaeger','grenadier'])test(name+' export: every triangle joins its own vertices and has texture coordinates',()=>{
  const model=read(name+'-next.json')
  for(const j of model.joints){
    assert.ok(bind(j.name).distanceTo(new Vector3(...j.p))<.001,j.name)
    assert.equal(skeleton.parent[I(j.name)],j.parent,j.name)
  }
  const names=model.parts.map(p=>p.name)
  for(const piece of ['skirt_fl','skirt_fr','skirt_bl','skirt_br','musket','head'])assert.ok(names.includes(piece),piece)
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
    // A triangle whose texels collapse to a line samples as one flat colour.
    for(let k=0;k<index.length;k+=3){
      const [a,b,c]=[index[k],index[k+1],index[k+2]]
      const area=Math.abs((uv[b*2]-uv[a*2])*(uv[c*2+1]-uv[a*2+1])-(uv[c*2]-uv[a*2])*(uv[b*2+1]-uv[a*2+1]))/2
      assert.ok(area>=1e-10,part.name+': triangle without texels')
    }
  }
  assert.ok(triangles<16000&&triangles>10000,'triangle budget, got '+triangles)
})

for(const variant of [undefined,'jaeger','grenadier'])test((variant??'musketeer')+' holds the firelock upright, lifts it on slopes and brings both arms within reach for the volley',()=>{
  for(const ground of [()=>0,x=>-.34*x]){
    const out=makePoseOutput(skeleton.n)
    let st
    for(let f=0;f<=750;f++){
      const time=f/60,unit=makeReviewActors({time,mode:'drill'}).find(u=>u.type==='musketeer'&&u.variant===variant)
      st??=makePoseState(unit)
      poseSoldier(skeleton,st,unit,time,1/60,out,{ground})
      assert.ok(out.reach.left<.97&&out.reach.right<.97,'arm overreached at '+time)
      if(f===144)assert.ok(out.reach.left>0&&out.musket.elements[6]>.98)
    }
    const {out:rest}=live({type:'musketeer',variant,anim:'idle'},2,{ground})
    const butt=at(rest.musket,0,-.336,0)
    const height=butt.y+rest.lift-ground(butt.x,butt.z)
    assert.ok(rest.musket.elements[5]>.999&&height>.03&&height<.11,'butt height '+height)
  }
})

for(const kind of ['musketeer','jaeger','grenadier','veteran']){
  test(kind+' thumbs oppose one another and the free hand can open',()=>{
    const {parts}=read(kind+'-next.json')
    for(const [side,sign] of [['l',1],['r',-1]]){
      const hand=parts.find(part=>part.name==='hand_'+side)
      const closed=unpack(hand.p,Int16Array), frame=HAND_FRAME[sign].clone().invert()
      // Only the thumb extends past the edge of the palm along the grip axis.
      const axis=[]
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

  test(kind+' wrists stay aligned with the sleeves through the entire drill',()=>{
    const pike=kind==='veteran'
    const rig=pike?createSkeleton(read('pikener-next-clips.json')):skeleton
    const variant=kind==='musketeer'?undefined:kind
    const out=makePoseOutput(rig.n), previous={}
    let st
    for(let f=0;f<=730;f++){
      const time=f/60, unit=makeReviewActors({time,mode:'drill'}).find(
        u=>u.look==='next'&&u.type===(pike?'pikeman':'musketeer')&&u.variant===variant)
      st??=makePoseState(unit)
      poseSoldier(rig,st,unit,time,1/60,out)
      if(f===120)assert.equal(out.openHand,1)
      if(f===144)assert.equal(out.openHand,0)
      for(const [side,sign] of [['l',1],['r',-1]]){
        const hand=rig.index['hand_'+side], lower=rig.index['lowerarm_'+side], wrist=at(out.world[hand])
        const cuff=at(rig.bind[hand]).applyMatrix4(rig.inverse[lower]).applyMatrix4(out.world[lower])
        assert.ok(wrist.distanceTo(cuff)<.006,'detached wrist '+side+' at '+time)
        const frame=out.world[hand].clone().multiply(rig.inverse[hand]).multiply(HAND_FRAME[sign])
        const forearm=wrist.clone().sub(at(out.world[lower])).normalize()
        assert.ok(forearm.dot(new Vector3().setFromMatrixColumn(frame,2))>.75,'bent wrist '+side+' at '+time)
        const rotation=new Quaternion().setFromRotationMatrix(frame)
        if(previous[side])assert.ok(rotation.angleTo(previous[side])<Math.PI/4,'wrist snapped '+side+' at '+time)
        previous[side]=rotation
        if(side==='r'||out.openHand===0){
          const grip=new Vector3().fromArray(out.params)
          if(side==='l')grip.addScaledVector(new Vector3().setFromMatrixColumn(out.musket,1),out.params[13])
          else if(st.load>0)grip.copy(out.rightGrip)
          const center=at(frame.setPosition(wrist),...(pike?PIKE_FIST:FIST))
          assert.ok(center.distanceTo(grip)<.001,'missed grip '+side+' at '+time)
        }
      }
    }
  })
}

test('the shared skeleton plays seamless loops',()=>{
  assert.equal(skeleton.n,23)
  for(const [name,clip] of Object.entries(skeleton.clips)){
    // The fall and the flinch end where they end; only the loops have to close.
    if(clip.loop===false)continue
    // Of the kneeling clip the engine only plays the pelvis and the legs; they have to close.
    const used=name==='kneel'?'pelvis thigh_l calf_l foot_l ball_l thigh_r calf_r foot_r ball_r'.split(' ').map(joint=>I(joint)):Array.from({length:skeleton.n},(_,j)=>j)
    const last=(clip.frames-1)*skeleton.n
    for(const j of used){
      // The pelvis of the kneeling clip sways by a millimetre between its ends.
      for(let c=0;c<3;c++)assert.ok(Math.abs(clip.t[j*3+c]-clip.t[last*3+j*3+c])<(name==='kneel'?32:8),name+': loop translation')
      const dot=[0,1,2,3].reduce((s,c)=>s+clip.q[j*4+c]*clip.q[last*4+j*4+c],0)
      assert.ok(Math.abs(dot)>32767**2*.999,name+': loop rotation')
    }
  }
  assert.ok(Math.abs(skeleton.stride('walk')-1.30)<.02,'walk stride')
  const t=new Float32Array(skeleton.n*3), q=new Float32Array(skeleton.n*4), world=skeleton.bind.map(m=>m.clone())
  let lowest=1
  for(let f=0;f<skeleton.clips.walk.frames;f++){
    sample(skeleton.clips.walk,f/skeleton.clips.walk.frames,t,q)
    forward(t,q,skeleton.parent,world)
    for(const foot of ['foot_l','foot_r'])lowest=Math.min(lowest,at(world[I(foot)]).y)
  }
  assert.ok(lowest>.09&&lowest<.12,'planted ankle height '+lowest)
})

test('the supporting hand holds the stock while the right hand can reach for a cartridge',()=>{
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
      const fist=new Vector3(...FIST).applyMatrix4(HAND_FRAME[side==='l'?1:-1]).add(bind('hand_'+side)).applyMatrix4(skin('hand_'+side))
      // The fore-end sits 27 mm above the lock axis in the carry pose.
      const axis=order.anim==='attack'?grip:at(out.musket,0,0,-.027)
      const along=fist.clone().sub(axis).dot(muzzle)
      if(name==='load'&&side==='r')assert.ok(fist.distanceTo(out.rightGrip)<.001&&out.paper>0)
      else assert.ok(fist.clone().sub(axis).addScaledVector(muzzle,-along).length()<.001,name+': fist off the stock '+side)
      // The elbow folds the way an elbow does: the forearm turns about the bend axis.
      const sign=side==='l'?1:-1, bone=new Vector3(sign,0,0), hinge=new Vector3(0,-sign,0)
      const u=bone.clone().transformDirection(skin('upperarm_'+side)), v=bone.clone().transformDirection(skin('lowerarm_'+side))
      assert.ok(u.cross(v).dot(hinge.transformDirection(skin('upperarm_'+side)))>0,name+': elbow bends backwards '+side)
    }
    // The stock passes beside the head (its radius is about 9 cm) and the musket stays above ground.
    const head=at(out.world[I('Head')])
    const butt=grip.clone().addScaledVector(muzzle,-.336), tip=grip.clone().addScaledVector(muzzle,1.17)
    let clearance=1
    for(let k=0;k<=50;k++)clearance=Math.min(clearance,butt.clone().lerp(tip,k/50).distanceTo(head))
    assert.ok(clearance>.13,name+': stock through the head '+clearance.toFixed(3))
    assert.ok(butt.y>.03&&tip.y>butt.y,name+': musket height')
  }
})

for(const kneel of [false,true])test('infantry finish loading after the target dies, '+(kneel?'kneeling':'standing'),()=>{
  for(const variant of [undefined,'jaeger','grenadier']){
    const unit={id:5,x:0,z:0,angle:0,type:'musketeer',variant,anim:'attack',windup:.2,cd:0}
    const st=makePoseState(unit),out=makePoseOutput(skeleton.n)
    const stroke=[]
    let packet=false,atMuzzle=false
    for(let i=-60;i<RELOAD*60;i++){
      const t=i/60
      if(i>=0)Object.assign(unit,{windup:0,rangeLastShot:0,cd:RELOAD-t,anim:'idle'})
      poseSoldier(skeleton,st,unit,t,1/60,out,{kneel,ground:()=>0})
      if(t<0)continue
      assert.ok(out.reach.right<.97&&out.reach.left<.97,'arm reach at '+t)
      assert.ok(at(out.musket,0,-.336).y+out.lift>0,'stock below ground at '+t)
      const tip=at(out.musket,...MUZZLE)
      if(out.paper>.95){
        if(t<1.7)packet=true
        if(out.rightGrip.distanceTo(tip)<.105)atMuzzle=true
        assert.ok(at(out.cartridge).distanceTo(out.rightGrip)<.07)
      }
      if(t>=4.5&&t<=6.16){
        assert.equal(out.rod,1)
        assert.ok(at(out.ramrod).distanceTo(tip)<.026)
        assert.ok(at(out.ramrod,0,1).distanceTo(out.rightGrip)<.075)
        stroke.push(out.rightGrip.distanceTo(tip))
      }
    }
    assert.ok(packet&&atMuzzle)
    const presses=stroke.filter((v,i)=>v<.085&&(i===0||stroke[i-1]>=.085))
    assert.equal(presses.length,2)
    assert.equal(out.paper+out.rod,0)
    assert.ok(st.present>.98&&st.load===0)
    for(const action of [{anim:'walk'},{bayonet:true},{rangeDaggerTarget:31},{retreating:true},{grenadeThrow:{release:6}}]){
      poseSoldier(skeleton,st,{...unit,cd:RELOAD-5,...action},5,1/60,out,{kneel})
      assert.equal(out.rod+out.paper,0)
    }
  }
})

test('the stock clears a slope while the working hand still follows the ramrod',()=>{
  const ground=x=>.36*x
  for(const kneel of [false,true])for(const angle of [0,Math.PI/6,Math.PI/3,Math.PI,Math.PI*1.5]){
    const unit={id:4,x:0,z:0,angle,type:'musketeer',anim:'attack',windup:.2,cd:0}
    const st=makePoseState(unit),out=makePoseOutput(skeleton.n)
    for(let i=-30;i<RELOAD*30;i++){
      const t=i/30
      if(i>=0)Object.assign(unit,{windup:0,rangeLastShot:0,cd:RELOAD-t})
      poseSoldier(skeleton,st,unit,t,1/30,out,{kneel,ground})
      if(t<0)continue
      const heel=at(out.musket,0,-.336),yaw=st.yaw+out.body
      assert.ok(heel.y+out.lift>ground(heel.x*Math.cos(yaw)+heel.z*Math.sin(yaw)))
      assert.ok(out.reach.right<1&&out.reach.left<1)
      if(out.rod===1)assert.ok(at(out.ramrod,0,1).distanceTo(out.rightGrip)<.075)
    }
  }
})

test('the drill fires when the windup ends, recoils, reloads and presents again',()=>{
  const out=makePoseOutput(skeleton.n), st=makePoseState({id:5})
  const unit={id:5,x:0,z:0,angle:0,anim:'attack',windup:.2,cd:0}
  let time=0
  const step=seconds=>{while(time<seconds-1e-9){time+=1/60;poseSoldier(skeleton,st,unit,time,1/60,out)}}
  step(.5)
  const level=new Vector3().setFromMatrixColumn(out.musket,1).y
  assert.ok(st.present>.9&&st.shot===-Infinity&&out.reach.left>0,'aiming before the shot')
  unit.windup=0;unit.cd=RELOAD
  step(.53)
  assert.ok(Math.abs(st.shot-.5)<.02,'the shot is the moment the windup ends, got '+st.shot)
  assert.ok(st.present>.9,'the aim is not dropped by the shot')
  assert.ok(new Vector3().setFromMatrixColumn(out.musket,1).y>level+.08,'muzzle climbs with the recoil')
  unit.cd=RELOAD-1.5
  step(2.5)
  assert.ok(st.load>.95&&out.body<-.1,'loading')
  unit.cd=1
  step(7.4)
  assert.ok(st.load<.05&&st.present>.9,'ready again')
  assert.ok(new Vector3().setFromMatrixColumn(out.musket,1).y<level+.02,'recoil has settled')
})

test('the stride follows the ground covered, so the feet never slide',()=>{
  const out=makePoseOutput(skeleton.n), unit={id:7,x:0,z:0,angle:0,anim:'walk'}, st=makePoseState(unit)
  let time=0
  for(let step=0;step<65;step++){unit.z-=.02;time+=1/60;poseSoldier(skeleton,st,unit,time,1/60,out)}
  assert.ok(Math.abs(st.phase-st.seed-1)<.02||Math.abs(st.phase-st.seed)<.02,'one loop per 1.3 m, phase moved '+(st.phase-st.seed))
  assert.ok(st.pace>.95)
  assert.ok(at(out.world[I('foot_l')]).y>-.01,'feet near the ground')
})

test('running alternates fixed toe contacts with flight, longer strides and a two-handed grip',()=>{
  let previous=0
  for(const [type,variant,speed,task] of [
    ['musketeer','jaeger',2.05,'move'],['pikeman','veteran',2.9,'attack'],
    ['musketeer','grenadier',3.24,'attack'],['musketeer',undefined,4.2,'move'],['pikeman','veteran',5.95,'move']
  ]){
    const unit={id:12,type,variant,task,speed,anim:'walk',retreating:speed>4,
      bayonet:variant==='grenadier',x:0,z:0,angle:0}
    const st=makePoseState(unit),out=makePoseOutput(skeleton.n)
    let flights=0,contacts=0,left=null
    for(let i=0;i<144;i++){
      unit.z+=speed/90
      poseSoldier(skeleton,st,unit,i/90,1/90,out,{ground:()=>0})
      assert.ok(st.run===1&&out.reach.right<.98&&out.reach.left<.98)
      const axis=new Vector3().setFromMatrixColumn(out.musket,1)
      if(task==='attack')assert.ok(axis.z>.90)
      for(const side of ['l','r']){
        const j=I('hand_'+side)
        const skin=out.world[j].clone().multiply(skeleton.inverse[j])
        const fist=new Vector3(...(type==='pikeman'?PIKE_FIST:FIST)).applyMatrix4(HAND_FRAME[side==='l'?1:-1]).add(bind('hand_'+side)).applyMatrix4(skin)
        assert.ok(fist.sub(at(out.musket)).cross(axis).length()<.001)
      }
      const a=at(out.world[I('ball_l')]),b=at(out.world[I('ball_r')])
      if(Math.min(a.y,b.y)+out.lift>.04)flights++
      if(st.phase<st.contact){
        if(left!==null)assert.ok(Math.abs(unit.z+a.z-left)<.002,'supporting toe slides at '+speed)
        left=unit.z+a.z;contacts++
      }else left=null
    }
    assert.ok(flights>0&&contacts>20&&st.stride>previous)
    previous=st.stride
  }
})

test('the two running uniforms remain in phase across a side-on drill and camera turns',()=>{
  const units=(mode,time,turn)=>makeReviewActors({textures:true,variant:'grenadier',mode,time,turn})
  const states=units('idle',0,1).map(makePoseState),out=states.map(()=>makePoseOutput(skeleton.n))
  for(const mode of ['drill','run'])for(let i=0;i<96;i++){
    const pair=units(mode,i/30,i<72?1:2)
    pair.forEach((u,j)=>poseSoldier(skeleton,states[j],u,i/30,1/30,out[j]))
    assert.equal(states[0].phase,states[1].phase)
    assert.ok(out[0].world[I('foot_l')].equals(out[1].world[I('foot_l')]))
  }
})

test('a march accelerates into a run, freezes on pause and settles after stopping',()=>{
  const u={id:7,type:'musketeer',anim:'walk',speed:1.2,x:0,z:0,angle:0}
  const st=makePoseState(u),out=makePoseOutput(skeleton.n)
  let time=0
  const frame=dt=>{time+=dt;u.z+=u.speed*dt;poseSoldier(skeleton,st,u,time,dt,out,{ground:()=>0})}
  for(let i=0;i<40;i++)frame(1/60)
  assert.equal(st.run,0)
  u.speed=4.2
  for(let i=0;i<5;i++)frame(1/60)
  assert.ok(st.run>0&&st.run<1)
  for(let i=0;i<50;i++)frame(1/60)
  const phase=st.phase,foot=out.world[I('foot_r')].clone()
  frame(0)
  assert.equal(phase,st.phase)
  assert.ok(foot.equals(out.world[I('foot_r')]))
  u.speed=0;u.anim='idle'
  for(let i=0;i<40;i++)frame(1/60)
  assert.equal(st.run,0)
  assert.equal(out.reach.left,0)
})

test('coat skirts open with their own thigh: front panels forward, rear panels back',()=>{
  const out=makePoseOutput(skeleton.n), unit={id:9,x:0,z:0,angle:0,anim:'walk'}, st=makePoseState(unit)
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

// ---- battle poses: the soldier on the ground of the map, as the range hands him to the renderer

const SKIRTS=['skirt_fl','skirt_fr','skirt_bl','skirt_br']
function live(order, seconds, opts, each){
  const out=makePoseOutput(skeleton.n), unit={id:11,type:'musketeer',x:0,z:0,angle:0,...order}, st=makePoseState(unit)
  let time=0
  while(time<seconds-1e-9){
    time+=1/60
    if(order.speed){unit.x+=Math.sin(unit.angle)*order.speed/60;unit.z+=Math.cos(unit.angle)*order.speed/60}
    poseSoldier(skeleton,st,unit,time,1/60,out,opts)
    if(each)each(time,out,st,unit)
  }
  return {out,st,unit,time}
}
// The scabbard's hang, as the renderer derives it from its part.
const hangerPart=model.parts.find(part=>part.name==='hanger')
const hang=hangerPart&&(()=>{const p=unpack(hangerPart.p,Int16Array),tip=new Vector3();for(let i=0;i<p.length;i+=3){const v=new Vector3(p[i]/8192,p[i+1]/8192,p[i+2]/8192);if(v.lengthSq()>tip.lengthSq())tip.copy(v)}return {at:new Vector3(...hangerPart.pivot),dir:tip.clone().normalize(),length:tip.length()}})()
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
      if(part.name==='hanger')local.multiply(out.hanger)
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

test('flat ground leaves the clip alone: the legs of the clip are already on the floor',()=>{
  const bare=live({anim:'idle'},2,{}).out
  const groundedPose=live({anim:'idle'},2,{ground:()=>0}).out
  for(const j of ['foot_l','foot_r','ball_l','ball_r','calf_l','calf_r','Head'])assert.ok(at(bare.world[I(j)]).distanceTo(at(groundedPose.world[I(j)]))<.005,j)
  const lows=grounded(groundedPose,live({anim:'idle'},0,{}).st,{x:0,z:0},()=>0)
  for(const sole of soles)assert.ok(Math.abs(lows[sole])<.003,sole+' '+lows[sole])
  assert.ok(lows.calf_l>.07&&lows.calf_r>.07,'the gaiters end above the shoe')
})

test('on a slope each sole stands on the ground under it, standing and marching',()=>{
  for(const [name,ground,angle] of SLOPES){
    const {out,st,unit}=live({anim:'idle',angle},3,{ground})
    const lows=grounded(out,st,unit,ground)
    for(const sole of soles)assert.ok(Math.abs(lows[sole])<.012,name+': '+sole+' '+lows[sole].toFixed(3))
    // At the speed of the game nothing of the soldier goes through the slope.
    let lowest=Infinity, worst=''
    live({anim:'walk',angle,speed:2.05},2,{ground},(time,o,s,u)=>{if(Math.round(time*60)%5)return;const all=grounded(o,s,u,ground);for(const [part,low] of Object.entries(all))if(low<lowest){lowest=low;worst=part}})
    assert.ok(lowest>-.02,name+': '+worst+' '+lowest.toFixed(3))
  }
})

test('behind low cover the soldier kneels with one foot planted and a free hand during reload',()=>{
  const flat=()=>0
  for(const [name,order] of Object.entries({aim:{anim:'attack',windup:.2,cd:0},load:{anim:'attack',windup:0,cd:7.5},carry:{anim:'idle'}})){
    const {out,st,unit}=live({...order,rangeCover:{group:{cover:{stance:'kneel'}},slot:{row:0}}},3,{ground:flat,kneel:true,hang})
    assert.equal(occupiedStance(unit),'kneel')
    assert.ok(st.kneel>.95,name+': kneel weight '+st.kneel)
    const pelvis=at(out.world[I('pelvis')]).y, knee=at(out.world[I('calf_r')]).y, ankle=at(out.world[I('foot_l')]).y
    assert.ok(pelvis<.5&&knee<.16&&Math.abs(ankle+out.lift-flat(0)-.104)<.012,name+`: pelvis ${pelvis.toFixed(2)} knee ${knee.toFixed(2)} ankle ${ankle.toFixed(2)}`)
    assert.ok(at(out.world[I('Head')]).y+out.lift<1.12&&at(out.world[I('Head')]).y+out.lift>.85,name+': head height')
    const lows=grounded(out,st,unit,flat)
    for(const [part,low] of Object.entries(lows))assert.ok(low>-.03,name+': '+part+' '+low.toFixed(3))
    if(order.anim!=='idle'){
      assert.ok(out.reach.left<.97&&out.reach.right<.97,name+': arm overreached kneeling')
      const muzzle=new Vector3().setFromMatrixColumn(out.musket,1), grip=at(out.musket)
      for(const side of ['l','r']){
        const skin=out.world[I('hand_'+side)].clone().multiply(skeleton.inverse[I('hand_'+side)])
        const fist=new Vector3(...FIST).applyMatrix4(HAND_FRAME[side==='l'?1:-1]).add(bind('hand_'+side)).applyMatrix4(skin)
        const along=fist.clone().sub(grip).dot(muzzle)
        if(name==='load'&&side==='r')assert.ok(fist.distanceTo(out.rightGrip)<.001&&out.paper>0)
        else assert.ok(fist.clone().sub(grip).addScaledVector(muzzle,-along).length()<.001,name+': fist off the stock kneeling '+side)
      }
    }
    if(hang)assert.ok(lows.hanger>-.03,name+': scabbard in the ground')
  }
})

test('the scabbard turns about its hilt and keeps off the ground when kneeling facing downhill',{skip:!hangerPart},()=>{
  // The hip is low and the ground falls away in front: the scabbard has to swing a long way.
  const ground=x=>-.34*x, pelvis=I('pelvis'), shift=new Matrix4()
  let lowest=Infinity, reach=0
  const {out}=live({anim:'attack',windup:.2,cd:0,angle:Math.PI/2},3,{ground,kneel:true,hang},(time,o,s,u)=>{
    const skin=o.world[pelvis].clone().multiply(skeleton.inverse[pelvis]), hilt=hang.at.clone().applyMatrix4(skin)
    shift.multiplyMatrices(skin,o.hanger).multiply(new Matrix4().makeTranslation(...hangerPart.pivot))
    const p=unpack(hangerPart.p,Int16Array)
    for(let i=0;i<p.length;i+=3)reach=Math.max(reach,at(shift,p[i]/8192,p[i+1]/8192,p[i+2]/8192).distanceTo(hilt))
    lowest=Math.min(lowest,grounded(o,s,u,ground).hanger)
  })
  // A turn taken before the skin matrix lands elsewhere: the scabbard then hangs below the ground it was aimed at.
  assert.ok(reach<hang.length+.001,'scabbard left its hilt: '+reach.toFixed(3))
  assert.ok(Math.abs(out.hanger.elements[5]-1)>.1,'the scabbard did not swing')
  assert.ok(lowest>-.01,'scabbard in the slope '+lowest.toFixed(3))
})

test('a killed soldier falls with the clip, lies still above the ground and drops the firelock beside him',()=>{
  const heights=[]
  for(const [name,ground,angle] of [['flat',()=>0,0],...SLOPES]){
    let lowest=Infinity
    const {out,st,unit,time}=live({anim:'idle',angle,rangeDeadAt:1},6,{ground,hang},(t,o,s,u)=>{
      heights.push(name==='flat'?at(o.world[I('Head')]).y:0)
      if(t>3.5){const all=grounded(o,s,u,ground);for(const low of Object.values(all))lowest=Math.min(lowest,low)}
    })
    // Standing at the moment of the shot, on the back a second and a half later, still ever after.
    assert.ok(heights[0]>1.4&&heights[89]>.9,name+': fell too early')
    assert.ok(at(out.world[I('Head')]).y<.35,name+': head '+at(out.world[I('Head')]).y)
    const before=at(out.world[I('Head')]).clone()
    poseSoldier(skeleton,st,unit,time+2,2,out,{ground,hang})
    assert.ok(at(out.world[I('Head')]).distanceTo(before)<1e-6,name+': the body moves after the fall')
    assert.ok(lowest>-.04,name+': body in the ground '+lowest.toFixed(3))
    assert.ok(out.lift>.05,name+': resting height '+out.lift)
    // The firelock lies flat beside the body, on top of the ground.
    const muzzle=new Vector3().setFromMatrixColumn(out.musket,1), grip=at(out.musket), lows=grounded(out,st,unit,ground)
    assert.ok(Math.abs(muzzle.y)<.05,name+': firelock not flat')
    assert.ok(lows.musket>-.02&&lows.musket<.12,name+': firelock height '+lows.musket)
    assert.ok(grip.distanceTo(at(out.world[I('pelvis')]))<1.2,name+': firelock left behind')
  }
})

test('a hit bends the chest and the soldier recovers within half a second',()=>{
  let before=null, deepest=0
  const {out}=live({anim:'idle'},1.2,{ground:()=>0,hitAt:.5},(time,o)=>{
    const z=at(o.world[I('Head')]).z
    if(time<.49)before=z
    if(time>.5&&time<.85)deepest=Math.min(deepest,z)
  })
  assert.ok(deepest<before-.06,'flinch '+(before-deepest).toFixed(3))
  assert.ok(Math.abs(at(out.world[I('Head')]).z-before)<.03,'the flinch did not pass')
})

test('the bayonet charge and thrust keep both arms within reach',()=>{
  for(const variant of [undefined,'grenadier']){
    const unit={id:5,x:0,z:0,type:'musketeer',bayonet:true,variant,angle:0,cd:5}
    const st=makePoseState(unit),out=makePoseOutput(skeleton.n)
    for(let i=0;i<150;i++){
      const t=i/60
      unit.anim=t<1?'walk':'attack'
      if(t<1)unit.z+=.048
      unit.bayonetWindup=t>=1&&t<1.27?{at:1.27}:null
      if(t>=1.27)unit.bayonetAt=1.27
      poseSoldier(skeleton,st,unit,t,1/60,out,{ground:()=>0})
      assert.ok(out.reach.left<.97&&out.reach.right<.97)
      const wrist=out.world[I('hand_r')], elbow=out.world[I('lowerarm_r')]
      const hand=wrist.clone().multiply(skeleton.inverse[I('hand_r')]).multiply(HAND_FRAME[-1])
      assert.ok(at(wrist).sub(at(elbow)).normalize().dot(new Vector3().setFromMatrixColumn(hand,2))>.75)
      if(i===76)assert.ok(out.reach.left>0&&out.reach.right>0)
    }
  }
})

test('the one-shot clips start standing and end where they end',()=>{
  const t=new Float32Array(skeleton.n*3), q=new Float32Array(skeleton.n*4), world=skeleton.bind.map(m=>m.clone())
  const head=(clip,phase,axis)=>{sample(clip,phase,t,q);forward(t,q,skeleton.parent,world);return at(world[I('Head')])[axis]}
  const death=skeleton.clips.death, hit=skeleton.clips.hit
  assert.equal(death.loop,false);assert.equal(hit.loop,false);assert.equal(skeleton.clips.idle.loop,true)
  assert.ok(head(death,0,'y')>1.4&&head(death,.5,'y')>.2&&head(death,1,'y')<.3&&head(death,1.7,'y')<.3,'death '+[0,.5,1,1.7].map(p=>head(death,p,'y').toFixed(2)))
  assert.ok(Math.abs(head(hit,0,'z')-head(hit,1,'z'))<.02&&head(hit,.08,'z')<head(hit,0,'z')-.1,'flinch does not return to neutral')
  // The legs of the kneeling clip are still: the torso on top of them is the engine's.
  const knee=skeleton.clips.kneel, leg=new Vector3()
  for(let f=0;f<knee.frames;f++){
    sample(knee,(f+.5)/knee.frames,t,q);forward(t,q,skeleton.parent,world)
    const p=at(world[I('calf_r')])
    if(f===0)leg.copy(p);else assert.ok(p.distanceTo(leg)<.002,'kneeling knee wanders')
  }
})


for(const [kind,pieces,minX,minY] of [
  ['musketeer',['head','upperarm_l','upperarm_r','lowerarm_l','lowerarm_r'],950,1340],
  ['grenadier',['head','pouch','tunic','upperarm_l','upperarm_r'],950,1310],
  ['jaeger',['pouch','tunic','upperarm_l','upperarm_r'],690,1340],
  ['veteran',['plate_breast','head'],700,1690]
])test(kind+' details use spare albedo space without splitting triangles',()=>{
  const model=read(kind+'-next.json'), extra=read(kind+'-painted-uv.json')
  for(const name of pieces)assert.ok(extra[name],name)
  for(const [name,encoded] of Object.entries(extra)){
    const part=model.parts.find(p=>p.name===name)
    const uv=unpack(encoded,Uint16Array), original=unpack(part.uv,Uint16Array), indices=unpack(part.i,Uint16Array)
    assert.equal(uv.length,part.count*2)
    const moved=i=>uv[2*i]!==original[2*i]||uv[2*i+1]!==original[2*i+1]
    assert.ok(indices.some(moved))
    for(let k=0;k<indices.length;k+=3){
      const triangle=indices.slice(k,k+3)
      assert.ok(triangle.every(i=>moved(i)===moved(triangle[0])),name)
      if(moved(triangle[0]))assert.ok(triangle.every(i=>uv[2*i]/65535*2048>minX&&(1-uv[2*i+1]/65535)*2048>minY))
    }
  }
})

test('the grenadier swings the free hand forward without separating or twisting the wrist',()=>{
  const unit={id:18,x:0,z:0,angle:0,anim:'attack',windup:.1,variant:'grenadier'}
  const st=makePoseState(unit),out=makePoseOutput(skeleton.n)
  for(let i=-100;i<0;i++)poseSoldier(skeleton,st,unit,i/100,.01,out)
  Object.assign(unit,{anim:'idle',windup:0,grenadeThrow:{release:GRENADE.release}})
  const hand=I('hand_l'),lower=I('lowerarm_l')
  let previous
  for(let frame=0;frame<=82;frame++){
    const t=frame/100
    poseSoldier(skeleton,st,unit,t,.01,out)
    const wrist=at(out.world[hand])
    const cuff=bind('hand_l').applyMatrix4(skeleton.inverse[lower]).applyMatrix4(out.world[lower])
    assert.ok(wrist.distanceTo(cuff)<.006,'detached wrist at '+t)
    const palm=out.world[hand].clone().multiply(skeleton.inverse[hand]).multiply(HAND_FRAME[1])
    const forearm=wrist.clone().sub(at(out.world[lower])).normalize()
    const dot=forearm.dot(new Vector3().setFromMatrixColumn(palm,2))
    assert.ok(dot>.75,'bent wrist at '+t+' dot '+dot)
    const rotation=new Quaternion().setFromRotationMatrix(palm)
    if(previous)assert.ok(rotation.angleTo(previous)<Math.PI/4,'wrist snapped at '+t)
    previous=rotation
    if(t===GRENADE.release){
      const p=at(palm.setPosition(wrist),...FIST)
      assert.ok(p.z>.3&&p.y>1.45,'hand at release '+p.toArray())
    }
  }
})

test('wounded men wait in three seated and three recumbent poses with planted legs and a moving upper body',()=>{
  const silhouettes=new Set()
  let sitting=0,lying=0
  for(let id=6;id<12;id++){
    const [,ground,angle]=SLOPES[id%SLOPES.length]
    const {out,st,unit,time}=live({id,anim:'idle',angle,wounded:true,rangeDeadAt:0},2,{ground,hang})
    const joint=name=>at(out.world[I(name)])
    const head=joint('Head'),ankle=joint('foot_l')
    if(head.y>.58)sitting++
    if(head.y<.41)lying++
    silhouettes.add(['Head','calf_l','calf_r','hand_l','hand_r'].flatMap(name=>joint(name).toArray().map(x=>Math.round(x*10))).join())
    for(const j of ['lowerarm_l','hand_l','lowerarm_r','hand_r','calf_l','calf_r','foot_l','foot_r']){
      const parent=skeleton.parent[I(j)]
      const length=at(skeleton.bind[parent]).distanceTo(bind(j))
      assert.ok(Math.abs(at(out.world[parent]).distanceTo(joint(j))-length)<1e-5,j)
    }
    const low=Math.min(...Object.values(grounded(out,st,unit,ground)))
    assert.ok(low>-.04&&low<.02,'ground contact '+id+' '+low)
    // Recreating an actor after a camera pan or a network update preserves the pose.
    const other=makePoseOutput(skeleton.n)
    poseSoldier(skeleton,makePoseState(unit),{...unit,team:1},time,0,other,{ground,hang})
    for(const j of ['Head','hand_l','hand_r','calf_l','calf_r'])
      assert.ok(joint(j).distanceTo(at(other.world[I(j)]))<1e-5)
    poseSoldier(skeleton,st,unit,time+.69,.69,out,{ground,hang})
    assert.ok(head.distanceTo(joint('Head'))>1e-5)
    assert.ok(ankle.distanceTo(joint('foot_l'))<1e-6)
  }
  assert.deepEqual([sitting,lying,silhouettes.size],[3,3,6])
})
