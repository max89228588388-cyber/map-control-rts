import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import {Vector3} from 'three'
import {createSkeleton,unpack} from '../src/skeleton.js'
import {makeReviewActors} from '../src/range-review.js'
import {MUZZLE} from '../src/soldier-poses.js'

const json=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'))
const model=json('../art/m12-codex.json')
const skel=createSkeleton(json('../art/musketeer-next-clips.json'))
const byName=new Map(model.parts.map(p=>[p.name,p]))
const vertices=part=>unpack(part.p,Int16Array)

test('M12 fits the infantry rig and the 16k triangle budget',()=>{
  assert.equal(model.version,2)
  assert.equal(model.joints.length,skel.n)
  assert.equal(byName.size,model.parts.length)
  model.joints.forEach(({name,parent,p},i)=>{
    assert.equal(skel.index[name],i)
    assert.equal(skel.parent[i],parent)
    assert.ok(new Vector3().setFromMatrixPosition(skel.bind[i]).distanceTo(new Vector3(...p))<.001,name)
  })
  for(const name of ['head','tunic','skirt_fl','skirt_fr','skirt_bl','skirt_br','belt','musket','pouch']){
    assert.ok(byName.has(name),name)
  }
  assert.ok(model.parts.reduce((sum,p)=>sum+p.tris,0)<16000)
  for(const p of model.parts){
    assert.ok(model.joints[p.joint])
    const n=p.count,uv=unpack(p.uv,Uint16Array),indices=unpack(p.i,Uint16Array)
    assert.equal(vertices(p).length,n*3,p.name)
    assert.equal(unpack(p.n,Int8Array).length,n*3,p.name)
    assert.equal(uv.length,n*2,p.name)
    assert.equal(indices.length,p.tris*3,p.name)
    for(let k=0;k<indices.length;k+=3){
      const a=2*indices[k],b=2*indices[k+1],c=2*indices[k+2]
      assert.ok(Math.max(a,b,c)<2*n,p.name)
      assert.notEqual((uv[b]-uv[a])*(uv[c+1]-uv[a+1])-(uv[b+1]-uv[a+1])*(uv[c]-uv[a]),0,p.name+' UV '+k)
    }
    const tint=unpack(p.tint,Uint8Array)
    assert.equal(tint.length,n)
    assert.ok(tint.every(t=>t===0||t===1))
    assert.equal(tint.includes(1),/^(upper|lower)arm_[lr]$/.test(p.name),p.name)
  }
})

test('M12 has an asymmetric hat, grounded boots and an aligned firelock',()=>{
  function bounds(name,i){
    const p=byName.get(name),values=Array.from(vertices(p)).filter((_,j)=>j%3===i).map(v=>v/8192+p.pivot[i])
    return [Math.min(...values),Math.max(...values)]
  }
  const [lo,hi]=bounds('head',0)
  assert.ok(-lo>hi+.04)
  for(const s of ['l','r']){
    for(const part of ['foot_','ball_'])assert.ok(Math.abs(bounds(part+s,1)[0])<.002)
  }
  const hand=byName.get('hand_l')
  const open=unpack(hand.relaxed,Int16Array),closed=vertices(hand)
  assert.equal(open.length,closed.length)
  assert.ok(open.some((v,i)=>Math.abs(v-closed[i])>200))
  const gun=byName.get('musket')
  assert.equal(gun.joint,skel.index.hand_r)
  assert.ok(gun.pivot.every(v=>v===0))
  const p=vertices(gun),muzzle=new Vector3(...MUZZLE)
  let hits=0
  for(let i=0;i<p.length;i+=3){
    const v=new Vector3().fromArray(p,i).divideScalar(8192)
    if(v.distanceTo(muzzle)<.002)hits++
  }
  assert.ok(hits,'no muzzle vertex near the firing socket')
  assert.ok(Math.abs(bounds('musket',1)[0]+.336)<.001)
})

test('M12 model comparison is opt-in and keeps both finished models in sync',()=>{
  assert.ok(makeReviewActors({}).every(u=>u.variant!=='m12'))
  for(const team of [0,1])for(const wide of [false,true])for(const mode of ['idle','drill','run']){
    for(const time of [0,1,2.3,2.5,6.1,10]){
      const pair=makeReviewActors({textures:true,variant:'m12',team,wide,mode,time,turn:1})
      assert.deepEqual(pair.map(u=>u.variant),['m12','jerkin'])
      assert.notEqual(pair[0].label,pair[1].label)
      assert.notEqual(pair[0].id,pair[1].id)
      assert.ok(pair.every(u=>u.painted&&u.review&&u.look==='next'&&u.type==='musketeer'&&u.team===team))
      for(const key of ['poseId','angle','anim','speed','windup','cd','rangeLastShot'])assert.equal(pair[0][key],pair[1][key])
    }
  }
})

test('M12 supplies distinct comparison maps with the same aspect and double the resolution',()=>{
  for(const [role,side] of [['albedo',2048],['normal',1024],['orm',1024]]){
    for(const version of ['','painted-']){
      const path='../art/m12-codex-'+version+role+'.webp'
      const data=readFileSync(new URL(path,import.meta.url))
      assert.equal(data.toString('ascii',8,16),'WEBPVP8 ',path)
      const size=version?side*2:side
      assert.equal(data.readUInt16LE(26)&0x3fff,size,path)
      assert.equal(data.readUInt16LE(28)&0x3fff,size,path)
    }
  }
})
