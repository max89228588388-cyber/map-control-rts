import assert from 'node:assert/strict'
import test from 'node:test'
import {ControlGame} from '../src/control.js'
import {PracticeGame} from '../src/practice.js'
import {GUN,aimAt,canTraverse,dispersion,impact,emplace,batteryCrew,stepPiece} from '../src/battery.js'
import {distance,offset} from '../src/range-tactics.js'
import {companySize,INITIAL,CAMP_RADIUS} from '../src/control-rules.js'
import {frame} from '../tools/duel-rooms.mjs'
import {applyFrame} from '../src/duel-client.js'
const run=(g,s)=>{for(let i=0;i<Math.round(30*s);i++)g.tick(1/30)}
const make=()=>new ControlGame({random:()=>.82,bots:[false,false],startingSupply:false})
const order=(g,u,p,mode='auto',extra={})=>g.command(u.team,{action:'order',ids:[u.id],x:p.x,z:p.z,target:p.id,mode,...extra})
const cmd=(g,u,action,extra={})=>g.command(u.team,{action,ids:[u.id],...extra})
const at=u=>({x:u.x,z:u.z})
const damage=(g,u)=>g.hit(u,{team:1-u.team,type:'pikeman'},9999)
function setup(){
  const g=new PracticeGame(undefined,()=>.35)
  g.setAuto(1,false)
  const a=g.place({team:0,x:160,z:140,angle:0,role:'fieldgun'}).units
  return {g,a,u:a[0]}
}

test('each army starts with one free, crewed and immediately towable battery in camp',()=>{
  const g=new ControlGame({bots:[false,false]})
  for(const team of [0,1]){
    const camp=g.camps[team],a=g.guns.filter(u=>u.team===team)
    const carts=g.units.filter(u=>u.support&&u.team===team)
    assert.deepEqual(carts.map(c=>c.support).sort(),['supply','tow'])
    const tow=carts.find(c=>c.support==='tow')
    assert.equal(a.length,GUN.pieces)
    assert.equal(new Set(a.map(u=>u.batteryId)).size,1)
    assert.ok(a.every(u=>u.battery.phase==='ready'&&distance(u,camp)<=CAMP_RADIUS))
    const crew=batteryCrew(a)
    assert.equal(crew.length,9)
    assert.ok([...a,...crew,...carts].every(u=>g.nav.free(u.x,u.z)))
    assert.deepEqual(g.stock[team],INITIAL)
    assert.equal(g.rates(team).men,119)
    assert.equal(g.slotsUsed(team),0)
    assert.equal(g.records[team].raised,0)
    assert.deepEqual(camp.queue,[])
    assert.match(g.recruitError(team,'fieldgun'),/10:00/)
    const client=make()
    applyFrame(client,JSON.parse(JSON.stringify({...frame(g,team),events:[]})),team)
    assert.equal(client.guns.length,3)
    assert.equal(batteryCrew(client.guns).length,9)
    assert.ok(client.guns.every(u=>u.team===0))
    assert.equal(client.get(tow.id).team,0)
    assert.equal(order(g,tow,a[1]),'')
    assert.equal(cmd(g,tow,'unlimber',{...offset(camp,camp.gateAngle,0,48),angle:camp.gateAngle}),'')
  }
  run(g,28)
  for(const u of g.guns){
    const cart=g.get(u.towedBy)
    assert.ok(cart?.support==='tow'&&cart.team===u.team)
    assert.ok(distance(u,g.camps[u.team])>CAMP_RADIUS)
  }
  run(g,70)
  assert.ok(g.guns.every(u=>!u.towedBy&&u.battery.phase==='ready'&&Math.abs(distance(u,g.camps[u.team])-48)<2))
})

test('three independent 12 pounders form one immobile nine-man company',()=>{
  const {g,a,u}=setup(),start=a.map(at)
  assert.equal(companySize('fieldgun'),9)
  assert.equal(a.length,3)
  assert.equal(new Set(batteryCrew(a).map(m=>m.id)).size,9)
  assert.deepEqual(g.squadSelection([a[2].crew[1].id]),a.map(m=>m.id))
  assert.match(order(g,u,{x:176,z:151},'move'),/буксир/)
  assert.match(order(g,u,{x:160,z:250},'attack'),/дальности/)
  assert.equal(order(g,u,{x:160,z:166},'attack'),'')
  run(g,10)
  assert.equal(g.shots[0],3)
  assert.ok(a.every(m=>m.battery.phase==='load'&&m.battery.marks.length===1))
  assert.deepEqual(a.map(at),start)
  assert.ok(a.every(m=>!g.displace(m,1,0)))
  run(g,27)
  assert.ok(a.every(m=>m.battery.v===3&&m.battery.h===3))
  assert.deepEqual(a.map(at),start)
})

test('three remembered solutions keep separate range and direction corrections only until a move',()=>{
  const {g,u}=setup()
  const p=offset(u,0,0,32),q=offset(u,.44,0,32),r=offset(u,.44,0,49)
  const raw=dispersion(u,p)
  for(let i=0;i<4;i++)impact(g,u,p)
  const corrected=dispersion(u,p)
  assert.ok(Math.abs(corrected.along/raw.along-.343)<1e-8)
  assert.ok(Math.abs(corrected.across/raw.across-.343)<1e-8)
  aimAt(u,q);assert.deepEqual([u.battery.h,u.battery.v],[0,3])
  impact(g,u,q);aimAt(u,r)
  assert.deepEqual([u.battery.h,u.battery.v],[1,0])
  impact(g,u,r)
  assert.equal(u.battery.marks.length,3)
  assert.equal(cmd(g,u,'mark',{index:2}),'')
  assert.deepEqual([u.battery.h,u.battery.v],[3,3])
  assert.deepEqual(dispersion(u,p),corrected)
  emplace(u)
  assert.deepEqual(u.battery.marks,[])
  assert.deepEqual(dispersion(u,p),raw)
})

test('terrain blocks a long traverse, lever steps get slower on bare ground and rotating leaves the original bed',()=>{
  const {g,u}=setup()
  const p=offset(u,.6,0,30)
  assert.equal(order(g,u,p,'face'),'')
  run(g,.15);assert.equal(u.angle,0)
  run(g,.1);assert.ok(Math.abs(u.angle-GUN.turnStep)<1e-8)
  run(g,1.3);assert.equal(u.battery.platform,0)
  assert.ok(u.angle<.3)
  run(g,7);assert.ok(Math.abs(u.angle-.6)<.001)
  const slope={...g,map:{groundY:(x,z)=>x+z}}
  assert.equal(canTraverse(slope,u,2),false)
  const cramped={...g,nav:{line:()=>false}}
  assert.equal(canTraverse(cramped,u,2),false)
  assert.equal(canTraverse(cramped,u,u.angle+.07),true)
})

test('preparation, field expedient fire, drift and refitting preserve the reload clock',()=>{
  const {g,u,a}=setup()
  for(const m of a)emplace(m)
  run(g,GUN.deploy+.2)
  assert.equal(u.battery.phase,'prepare')
  assert.equal(cmd(g,u,'platform'),'')
  assert.equal(u.battery.phase,'ready')
  assert.equal(order(g,u,{x:160,z:160},'attack'),'')
  run(g,1.45)
  assert.equal(u.battery.phase,'recoil')
  assert.ok(u.battery.drift>0)
  assert.equal(cmd(g,u,'halt'),'')
  assert.equal(cmd(g,u,'platform'),'')
  run(g,9)
  assert.equal(u.battery.phase,'load')
  run(g,2);assert.equal(u.battery.phase,'prepare')
  run(g,GUN.prepare)
  assert.equal(u.battery.platform,1)
  assert.equal(u.battery.drift,0)
  assert.equal(u.battery.phase,'ready')
})

test('the timing of each carriage scales with its surviving crew',()=>{
  const {g,a}=setup()
  for(const [i,u] of a.entries()){
    emplace(u,2)
    for(const m of u.crew.slice(3-i))damage(g,m)
  }
  run(g,GUN.deploy+.2)
  assert.deepEqual(a.map(m=>m.battery.phase),['ready','deploy','deploy'])
  run(g,GUN.deploy/2)
  assert.deepEqual(a.map(m=>m.battery.phase),['ready','ready','deploy'])
  run(g,GUN.deploy*1.5);assert.ok(a.every(m=>m.battery.phase==='ready'))
})

test('canister covers a short fan, full shot penetrates files and a ricochet extends the damage line',()=>{
  for(const charge of ['ball','skip','grape']){
    const {g,u}=setup()
    assert.equal(cmd(g,u,'charge',{charge}),'')
    assert.ok(g.guns.every(m=>m.battery.charge===charge))
    const targets=[[0,10],[0,14],[0,17.7],[2.4,10],[5,10],[0,-5]].map(([x,z])=>{
      const m=g.addUnit('musketeer',1,u.x+x,u.z+z)
      m.rangeSquad='test';return m
    })
    g.explodeRound({type:'fieldgun',attackerId:u.id,origin:{...at(u),type:u.type},charge,team:0,targetX:u.x,targetZ:u.z+10,damage:51})
    assert.deepEqual(targets.map(m=>m.hp<m.maxHp),[true,true,charge==='skip',charge==='grape',false,false])
  }
})

test('a prepared site shortens deployment, a train cannot fire and stays on roads for the long haul',()=>{
  const g=make(),a=g.muster(0,'fieldgun'),[cart]=g.muster(0,'tow')
  const point={x:48,z:296}
  assert.equal(cmd(g,cart,'pad',point),'')
  run(g,55)
  assert.equal(g.gunPads.length,1)
  const pad=g.gunPads[0]
  assert.equal(order(g,cart,a[2]),'')
  assert.equal(cmd(g,cart,'unlimber',point),'')
  let loaded=false,k=0,road=0
  for(let i=0;i<3600;i++){
    g.tick(1/30)
    if(!cart.towing){if(loaded)break;continue}
    loaded=true
    if(cart.task==='move'){k++;if(cart.onTrack)road++}
    assert.ok(a.every(m=>m.towedBy===cart.id))
    g.fireGun(a[0],{x:40,z:302})
  }
  assert.ok(loaded&&road/k>.65)
  assert.equal(g.shots[0],0)
  assert.ok(distance(a[0],pad)<.3)
  assert.ok(a.every(m=>!m.towedBy&&m.battery.phase==='deploy'&&m.battery.platform===2))
  run(g,GUN.deploy+.2)
  assert.ok(a.every(m=>m.battery.phase==='ready'&&m.battery.platform===2))
})

test('a retreat leaves all three carriages and preserves the identity of every surviving gunner',()=>{
  const g=make(),a=g.muster(0,'fieldgun'),team=batteryCrew(a).map(m=>m.soldierId),start=a.map(at)
  assert.equal(cmd(g,a[1],'retreat'),'')
  assert.ok(a.every(m=>m.abandoned&&m.team===-1&&!m.crew.length))
  run(g,13)
  const crew=g.army(0)[0]
  assert.equal(crew.length,9)
  assert.ok(crew.every(m=>!m.retreating&&!m.parentId))
  assert.deepEqual(a.map(at),start)
  assert.equal(order(g,crew[0],a[2]),'')
  run(g,12)
  assert.ok(a.every(m=>m.team===0&&!m.abandoned))
  assert.deepEqual(batteryCrew(a).map(m=>m.soldierId).sort(),team.sort())
  assert.equal(g.guns.length,3)
})

test('a tow can collect an empty battery, and killing the horse team stops every carriage',()=>{
  const g=make(),a=g.muster(0,'fieldgun'),[cart]=g.muster(0,'tow')
  cmd(g,a[1],'retreat')
  assert.equal(order(g,cart,a[1]),'')
  assert.equal(order(g,cart,{x:48,z:296}),'')
  run(g,2*GUN.hitch+6)
  assert.ok(a.every(u=>u.towedBy===cart.id))
  damage(g,cart)
  const start=a.map(at)
  run(g,8)
  assert.ok(a.every(m=>m.abandoned&&!m.towedBy))
  assert.deepEqual(a.map(at),start)
})

test('a crew can leave a moving train without taking it home or halting its driver',()=>{
  const g=make(),a=g.muster(0,'fieldgun'),[cart]=g.muster(0,'tow')
  order(g,cart,a[0]);order(g,cart,{x:48,z:296})
  run(g,GUN.hitch+8)
  assert.equal(cart.towing,a[0].id)
  assert.equal(cmd(g,a[1],'retreat'),'')
  const start=at(cart)
  run(g,6)
  assert.ok(a.every(u=>u.towedBy===cart.id&&u.abandoned))
  assert.ok(distance(cart,start)>6)
  assert.ok(g.army(0)[0].every(m=>m.type==='gunner'&&!m.parentId))
})

test('both seats receive the battery, range marks and real crew IDs, an enemy cannot issue orders',()=>{
  for(const team of [0,1]){
    const g=make(),a=g.muster(team,'fieldgun'),u=a[0],client=make()
    assert.ok(g.command(1-team,{action:'charge',charge:'skip',ids:[u.id]}))
    assert.equal(cmd(g,u,'charge',{charge:'skip'}),'')
    assert.equal(order(g,u,offset(u,u.angle,0,25),'attack'),'')
    run(g,5)
    const snapshot=JSON.parse(JSON.stringify({...frame(g,team),events:[]}))
    applyFrame(client,snapshot,team)
    const local=client.get(u.id)
    assert.equal(local.team,0);assert.equal(local.battery.charge,'skip')
    assert.equal(local.battery.marks.length,1)
    assert.equal(batteryCrew(client.guns).length,9)
    assert.deepEqual(client.squadSelection([local.crew[0].id]),a.map(m=>m.id))
    assert.equal(frame(g,1-team).units.filter(m=>m.crew).length,0)
  }
})

function until(g,seconds,condition){
  for(let i=0;i<seconds*30&&!condition();i++)g.tick(1/30)
  assert.ok(condition(),'condition not met by '+g.time.toFixed(1)+' s')
}
test('march, stop, a second march and a queued placement keep one articulated train',()=>{
  const g=make(),a=g.muster(0,'fieldgun'),[cart]=g.muster(0,'tow')
  const point={x:48,z:296},site={x:48,z:296,angle:1.22}
  assert.equal(order(g,cart,a[2]),'')
  assert.equal(order(g,cart,point),'')
  until(g,8,()=>cart.hooking)
  run(g,GUN.hitch-1)
  assert.ok(!cart.towing&&a.every(m=>m.battery.phase==='hitch'))
  until(g,2,()=>cart.towing)
  run(g,23)
  for(const [i,u] of a.entries()){
    const front=a[i-1]??cart,dx=u.x-front.x,dz=u.z-front.z
    assert.ok(dx*Math.sin(u.angle)+dz*Math.cos(u.angle)>3,'muzzle toward rear')
  }
  const tail=a.at(-1)
  for(const m of batteryCrew(a)){
    const depth=(m.x-tail.x)*Math.sin(tail.angle)+(m.z-tail.z)*Math.cos(tail.angle)
    assert.ok(depth>1.8&&depth<6,'march behind the last cannon')
  }
  assert.equal(order(g,cart,cart,'stop',{target:null}),'')
  run(g,6)
  assert.ok(a.every(u=>u.towedBy===cart.id&&u.battery.phase==='limbered'))
  assert.equal(order(g,cart,point,'move'),'')
  until(g,75,()=>cart.mode==='hold')
  run(g,7)
  assert.ok(distance(cart,point)<.2&&a.every(u=>u.towedBy===cart.id))
  assert.ok(cmd(g,cart,'unlimber',{x:0,z:0,angle:1}))
  assert.equal(cart.mode,'hold')
  assert.equal(order(g,cart,{x:47,z:307},'move'),'')
  assert.equal(cmd(g,a[1],'unlimber',{...site,append:true}),'')
  assert.equal(g.companies.get(cart.rangeSquad).orders.at(-1).mode,'unlimber')
  until(g,45,()=>!cart.towing)
  assert.ok(distance(a[0],site)<.2)
  assert.ok(a.every(u=>u.angle===site.angle&&u.battery.phase==='deploy'))
  run(g,GUN.deploy+.4)
  assert.ok(a.every(u=>u.battery.phase==='prepare'))
  run(g,GUN.prepare-.8)
  assert.ok(a.every(u=>u.battery.phase==='prepare'&&u.rangeLastShot<0))
  run(g,.6)
  assert.ok(a.every(u=>u.battery.phase==='ready'&&u.battery.platform===1))
})

test('HQ pays per replacement for a wiped crew, even if the battery stays on its tow',()=>{
  const g=make(),a=g.muster(0,'fieldgun'),[cart]=g.muster(0,'tow'),key=a[0].rangeSquad
  Object.assign(g.companies.get(key),{rank:5,xp:6000})
  for(const u of [...a,...batteryCrew(a)])u.rank=5
  for(const m of batteryCrew(a))damage(g,m)
  run(g,1)
  assert.ok(a.every(u=>u.abandoned&&u.rank===0))
  assert.equal(order(g,cart,a[0]),'')
  assert.equal(order(g,cart,{x:48,z:296}),'')
  until(g,95,()=>cart.towing&&cart.mode==='hold')
  assert.ok(a.every(u=>u.abandoned))
  assert.equal(cmd(g,cart,'retreat'),'')
  until(g,90,()=>cart.mode==='hold')
  assert.ok(distance(cart,g.camps[0])<=CAMP_RADIUS)
  // Test resource accounting independently of the income clock.
  g.stock[0].men=0
  g.service()
  assert.ok(a.every(u=>u.abandoned))
  const weapons=g.stock[0].guns
  g.stock[0].men=9*36
  for(let n=1;n<=9;n++){
    g.service()
    assert.equal(batteryCrew(a).length,n)
    assert.equal(g.stock[0].men,36*(9-n))
    g.service()
    assert.equal(batteryCrew(a).length,n)
    g.time+=2.5
  }
  assert.equal(g.stock[0].guns,weapons)
  assert.ok(a.every(u=>u.towedBy===cart.id&&u.rangeSquad===key&&!u.abandoned&&u.team===0))
  assert.ok(batteryCrew(a).every(m=>m.rank===0&&g.get(m.id)===m))
  assert.equal(g.companies.get(key).xp,0)
  assert.equal(g.records[0].replaced,9)
  assert.equal(g.guns.length,3)
})

test('the homecoming battery reunites with the original survivors and keeps their experience',()=>{
  const g=make(),a=g.muster(0,'fieldgun'),[cart]=g.muster(0,'tow')
  const crew=batteryCrew(a),c=g.companies.get(a[0].rangeSquad)
  Object.assign(c,{rank:4,xp:3000})
  for(const m of [...crew,...a])m.rank=c.rank
  assert.equal(cmd(g,a[1],'retreat'),'')
  assert.equal(order(g,cart,a[0]),'')
  const camp=g.camps[0]
  assert.equal(cmd(g,cart,'unlimber',{...offset(camp,camp.gateAngle,0,15),angle:camp.gateAngle}),'')
  until(g,65,()=>a.every(m=>m.team===0&&!m.abandoned))
  assert.ok(!cart.towing)
  assert.equal(g.records[0].replaced,0)
  assert.deepEqual(batteryCrew(a).map(m=>m.id).sort(),crew.map(m=>m.id).sort())
  assert.ok(a.every(m=>m.rank===4&&m.crew.every(p=>p.rank===4&&p.parentId===m.id)))
  assert.equal(c.xp,3000)
})
