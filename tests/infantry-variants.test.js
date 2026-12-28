import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import {createSkeleton,unpack} from '../src/skeleton.js'
import {infantryCapacities,infantryModel,makeReviewActors} from '../src/range-review.js'
import {ControlGame} from '../src/control.js'
import {COMPANY_SIZE} from '../src/control-rules.js'
import {makePoseOutput,makePoseState,poseSoldier,MUZZLE,RIFLE_MUZZLE} from '../src/soldier-poses.js'

const read=name=>readFileSync(new URL('../art/'+name,import.meta.url))
const json=name=>JSON.parse(read(name+'.json'))
const sk=createSkeleton(json('musketeer-next-clips'))
const m12=json('m12-codex')
const byName=(m,name)=>m.parts.find(p=>p.name===name)
const variants=[
  ['g11','grenadier',MUZZLE,/^(head|hips|(thigh|upperarm|lowerarm)_[lr])$/],
  ['e23','jaeger',RIFLE_MUZZLE,/^(tunic|lowerarm_[lr])$/]
]

for(const [variant,base,tip,dyed] of variants){
  const model=json(variant+'-next')
  test(variant+' has a compatible rig, valid UVs and a painted uniform',()=>{
    assert.equal(model.version,2)
    assert.deepEqual(model.joints,m12.joints)
    assert.equal(new Set(model.parts.map(p=>p.name)).size,model.parts.length)
    assert.ok(model.parts.reduce((n,p)=>n+p.tris,0)<18000)
    for(const part of ['satchel','hatchet','tunic','head','belt','musket'])assert.ok(byName(model,part),part)
    assert.equal(!!byName(model,'grenade'),variant==='g11')
    for(const p of model.parts){
      const uv=unpack(p.uv,Uint16Array),idx=unpack(p.i,Uint16Array),tint=unpack(p.tint,Uint8Array)
      assert.ok(model.joints[p.joint],p.name)
      assert.equal(unpack(p.p,Int16Array).length,3*p.count,p.name)
      assert.equal(unpack(p.n,Int8Array).length,3*p.count,p.name)
      assert.equal(uv.length,2*p.count,p.name)
      assert.equal(idx.length,3*p.tris,p.name)
      assert.equal(tint.length,p.count,p.name)
      assert.ok(tint.every(v=>v===0||v===1),p.name)
      assert.equal(tint.includes(1),dyed.test(p.name),p.name)
      for(let i=0;i<idx.length;i+=3){
        const a=2*idx[i],b=2*idx[i+1],c=2*idx[i+2]
        assert.ok(Math.max(a,b,c)<uv.length,p.name)
        assert.notEqual((uv[b]-uv[a])*(uv[c+1]-uv[a+1])-(uv[c]-uv[a])*(uv[b+1]-uv[a+1]),0,p.name)
      }
    }
    for(const [role,size] of [['albedo',4096],['normal',2048],['orm',2048]]){
      const data=read(variant+'-next-'+role+'.webp')
      assert.equal(data.toString('ascii',8,16),'WEBPVP8 ')
      for(const offset of [26,28])assert.equal(data.readUInt16LE(offset)&0x3fff,size)
    }
  })

  test(variant+' places the muzzle on the barrel and the soles on the ground',()=>{
    const gun=byName(model,'musket'),xyz=unpack(gun.p,Int16Array)
    assert.equal(gun.joint,sk.index.hand_r)
    assert.ok(xyz.some((_,i)=>i%3===0&&tip.every((v,j)=>Math.abs(v-xyz[i+j]/8192)<.002)))
    for(const name of ['foot_l','foot_r','ball_l','ball_r']){
      const p=byName(model,name)
      const low=Math.min(...unpack(p.p,Int16Array).filter((_,i)=>i%3===1))/8192+p.pivot[1]
      assert.ok(Math.abs(low)<.002,name)
    }
  })

  test(variant+' comparison poses both versions alongside each other',()=>{
    assert.ok(makeReviewActors({}).every(u=>u.variant!==variant))
    for(const team of [0,1])for(const mode of ['idle','run','drill'])for(const time of [0,2.3,2.5,6.1]){
      const pair=makeReviewActors({textures:true,variant,team,mode,time})
      assert.deepEqual(pair.map(u=>u.variant),[variant,base])
      assert.ok(pair.every(u=>u.painted&&u.review&&u.team===team))
      for(const key of ['poseId','angle','anim','speed','windup','cd','rangeLastShot'])assert.equal(pair[0][key],pair[1][key])
    }
  })
}

test('E23 montero follows the temples and leaves the ears clear of loose curls',()=>{
  const xyz=unpack(byName(json('e23-next'),'head').p,Int16Array)
  let cap=0,temple=0,top=0,back=0,peak=0
  for(let i=0;i<xyz.length;i+=3){
    const x=Math.abs(xyz[i])/8192,y=xyz[i+1]/8192,z=xyz[i+2]/8192
    if(y<.073)temple=Math.max(temple,x)
    else cap=Math.max(cap,x)
    top=Math.max(top,y)
    back=Math.max(back,-z)
    peak=Math.max(peak,z)
  }
  assert.ok(temple<.092&&cap>temple&&cap<.101)
  assert.ok(top>.20&&top<.225)
  assert.ok(back<.125&&peak>.12&&peak<.135)
})

test('both armies deploy full M12, G11 and E23 companies and retain their combat roles',()=>{
  const game=new ControlGame({bots:[false,false],startingSupply:false})
  const field=infantryCapacities(1001),range=infantryCapacities()
  assert.deepEqual(field,{m12:1001,g11:1001,e23:1001,veteran:1001})
  for(const team of [0,1])for(const [role,kind] of [
    ['musketeer','m12'],['grenadier','g11'],['jaeger','e23'],['pikeman','veteran']
  ]){
    const men=game.muster(team,role)
    assert.equal(men.length,COMPANY_SIZE)
    assert.ok(men.every(u=>u.look==='next'&&infantryModel(u)===kind))
    if(role==='jaeger'){
      assert.ok(men.every(u=>u.variant==='jaeger'))
      assert.equal(infantryModel({type:'muzzle',variant:men[0].variant}),kind)
    }
    assert.ok(range[kind]>=men.length)
  }
})

test('the lineup uses the approved models and texture pairs keep their original counterparts',()=>{
  const range=infantryCapacities()
  assert.deepEqual(makeReviewActors({}).filter(u=>u.look==='next').map(u=>infantryModel(u)),
    ['m12','jerkin','e23','g11','veteran'])
  assert.equal(range.jaeger,2)
  for(const variant of ['m12','g11','e23','jaeger','grenadier',undefined]){
    const review={textures:true,wide:true,variant}
    for(const u of makeReviewActors(review)){
      const model=infantryModel(u,review)
      assert.equal(model,u.variant??'musketeer')
      assert.ok(range[model]>=2)
    }
  }
})

test('G11 shares M12 garment panels, limbs, belt and musket geometry',()=>{
  const model=json('g11-next')
  for(const original of m12.parts){
    if(['head','tunic','pouch'].includes(original.name))continue
    const part=byName(model,original.name)
    assert.ok(part&&part.p===original.p,original.name)
    assert.deepEqual(part.pivot,original.pivot)
  }
})

test('G11 rests its empty hand like M12, takes a grenade only for a throw and leaves flight to the battle',()=>{
  const out=makePoseOutput(sk.n)
  for(const review of [true,false]){
    const u={variant:review?'g11':'grenadier',type:'musketeer',anim:'idle',id:-2700,x:0,z:0,angle:0,review}
    const st=makePoseState(u)
    let i=0
    function advance(frames){
      for(let j=0;j<frames;j++)poseSoldier(sk,st,u,i++/30,1/30,out,{ground:()=>0,model:infantryModel(u)})
      return out.grenadeVisible
    }
    const other={...u,variant:'m12'}
    const rest=makePoseOutput(sk.n),state=makePoseState(other)
    for(let frame=0;frame<30;frame++)poseSoldier(sk,state,other,frame/30,1/30,rest,{ground:()=>0})
    const checkRelaxed=()=>{
      assert.equal(out.grenadeVisible,false)
      assert.equal(out.openHand,rest.openHand)
      for(const joint of ['upperarm_l','lowerarm_l','hand_l']){
        assert.ok(out.world[sk.index[joint]].equals(rest.world[sk.index[joint]]),joint)
      }
    }
    advance(30)
    checkRelaxed()
    u.grenadeThrow={release:1.46}
    assert.equal(advance(2),false)
    assert.equal(advance(10),true)
    assert.equal(advance(5),review)
    assert.equal(advance(20),false)
    u.grenadeThrow=null
    for(let frame=30;frame<i+10;frame++)poseSoldier(sk,state,other,frame/30,1/30,rest,{ground:()=>0})
    advance(10)
    checkRelaxed()
    u.anim='attack'
    u.windup=.2
    assert.equal(advance(15),false)
    u.anim='idle'
    u.variant='e23'
    assert.equal(advance(22),false)
  }
})
