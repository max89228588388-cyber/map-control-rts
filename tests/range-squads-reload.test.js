import {positionCrew} from '../src/range-crew.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import * as Three from 'three'
import {CombatRange} from '../src/combat-range.js'
import {reloadStage,RELOAD_TIME} from '../src/range-reload.js'
import {RangeGunView} from '../src/range-gun-view.js'
const tick=(g,t)=>{for(let i=0;i<Math.round(t*60);i++)g.tick(1/60)}
test('a selected soldier resolves to the entire living squad and artillery remains separate',()=>{
  const g=new CombatRange('hill')
  const squad=g.units.filter(u=>u.rangeSquad==='0:musketeer'),gun=g.units.find(u=>u.type==='fieldgun'),red=g.units.find(u=>u.team)
  assert.deepEqual(g.squadSelection([squad[4].id]),squad.map(u=>u.id))
  assert.deepEqual(g.squadSelection([gun.id]),g.guns.map(u=>u.id))
  assert.deepEqual(g.squadSelection([red.id]),[])
  squad[5].hp=0
  assert.equal(g.squadSelection([squad[4].id,gun.id]).length,10)
  g.orderSquads([squad[4].id],50,50)
  assert.ok(squad.filter(u=>u.hp).every(u=>u.task==='move'&&u.rangeMarch?.length===7))
  assert.notEqual(gun.task,'move')
  g.orderSquads([squad[4].id],red.x,red.z,red.id)
  assert.ok(squad.filter(u=>u.hp).every(u=>u.task==='attack'&&u.rangeAttack?.members.length===8))
  g.orderSquads([squad[4].id],0,0,null,'stop')
  assert.ok(squad.filter(u=>u.hp).every(u=>u.task==='idle'&&!u.rangeAttack))
})
test('combined move keeps independent blocks and leading infantry paces a straggler',()=>{
  const g=new CombatRange('hill')
  const squad=g.units.filter(u=>u.rangeSquad==='0:musketeer'),gun=g.units.find(u=>u.type==='fieldgun')
  g.orderSquads([squad[0].id,gun.id],68,45)
  const records=squad[0].rangeMarch
  assert.ok(squad.every(u=>u.rangeMarch===records))
  assert.equal(gun.rangeMarch,null)
  const near=records.reduce((a,b)=>Math.hypot(a.x-gun.goalX,a.z-gun.goalZ)<Math.hypot(b.x-gun.goalX,b.z-gun.goalZ)?a:b)
  assert.ok(Math.hypot(near.x-gun.goalX,near.z-gun.goalZ)>3)
  for(const u of squad)u.lastStep=g.time
  const leader=squad[0],r=records.find(a=>a.id===leader.id)
  const d=Math.hypot(r.x-r.sx,r.z-r.sz)
  leader.x=r.x-(r.x-r.sx)/d;leader.z=r.z-(r.z-r.sz)/d
  g.updateMarch()
  assert.ok(leader.rangeCohesion<.8)
  assert.ok(squad.some(u=>u.rangeCohesion===1))
})
test('reloading has ordered continuous beats until aim, with separate props and crew',()=>{
  const scene=new Three.Scene(),view=new RangeGunView(Three,scene)
  const gun=new CombatRange('hill').guns[0]
  gun.rangeLastShot=0
  const at=(time)=>{gun.cd=RELOAD_TIME-time;return reloadStage(gun,time).id}
  assert.deepEqual([.2,2.1,4.7,7.1,8.8,10.4].map(at),['recoil','clean','powder','ball','seat','return'])
  const visible=[]
  for(const t of [2.1,4.7,7.1,8.8]){
    at(t);positionCrew(gun,t,1)
    const actors=view.sync([gun],t,.016,()=>0),mesh=view.cache.get(gun.id)
    assert.equal(actors.length,3)
    assert.equal(actors.filter(u=>u.crewGrip?.every(p=>p.toArray().every(Number.isFinite))).length,1)
    visible.push([mesh.rod,mesh.pouch,mesh.ball].map(p=>p.visible))
  }
  assert.deepEqual(visible,[[true,false,false],[false,true,false],[false,false,true],[true,false,false]])
  gun.cd=0;gun.windup=.40
  assert.equal(reloadStage(gun,13.6).id,'aim')
  view.dispose()
})
test('a rejected march and stop cannot reset an unfinished reload',()=>{
  const g=new CombatRange('hill',()=>0)
  const gun=g.guns[0]
  g.fireGun(gun,{x:gun.x+18,z:gun.z})
  tick(g,2)
  assert.ok(gun.cd>8)
  const p=[gun.x,gun.z]
  g.orderSquads([gun.id],48,42)
  tick(g,.8)
  const left=gun.cd
  assert.equal(reloadStage(gun,g.time).id,'clean')
  tick(g,1.2)
  assert.ok(Math.abs(gun.cd-left+1.2)<.001)
  g.orderSquads([gun.id],0,0,null,'stop')
  tick(g,1)
  assert.ok(gun.cd<left-2&&gun.cd>0)
  assert.deepEqual([gun.x,gun.z],p)
})
