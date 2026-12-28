import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {CombatRange} from '../src/combat-range.js'
import {RangeGunView} from '../src/range-gun-view.js'
import {GUN} from '../src/battery.js'
import {reloadStage} from '../src/range-reload.js'

function setup(){
  const game=new CombatRange('hill',()=>0),gun=game.guns[0]
  const foe=game.units.find(t=>t.team&&!game.lane(gun,t).blocked)
  for(const u of game.units)if(u!==gun)u.cd=500
  gun.angle=gun.rangeFacing=Math.atan2(foe.x-gun.x,foe.z-gun.z)
  return {game,gun,foe,kill:m=>game.hit(m,foe,m.hp)}
}
function tick(game,seconds){
  for(let i=0;i<Math.round(seconds*60);i++)game.tick(1/60)
}

test('crew are individually targetable, casualties preserve reload progress and leave bodies',()=>{
  const {game,gun,kill,foe}=setup()
  const [a,b,c]=gun.crew
  assert.equal(new Set([gun,a,b,c].map(u=>u.id)).size,4)
  assert.deepEqual(game.squadSelection([b.id]),game.guns.map(m=>m.id))
  assert.equal(game.get(b.id),b)
  game.inFlight.push({time:0,id:b.id,team:1,attackerId:foe.id,damage:b.hp,hit:true,type:'musketeer'})
  gun.rangeLastShot=0;gun.cd=11
  tick(game,1)
  assert.ok(Math.abs(gun.cd-(11-2/3))<1e-6)
  assert.equal(game.rangeBodies[0].id,b.id)
  assert.equal(gun.hp,gun.maxHp)
  kill(c);tick(game,1)
  assert.ok(Math.abs(gun.cd-10)<1e-6)
  kill(a);tick(game,20)
  assert.ok(!gun.abandoned) // the two other pieces are still manned
  assert.equal(gun.crew.filter(m=>m.hp>0).length,0)
  assert.equal(game.shots[0],0)
  assert.equal(game.rangeBodies.length,3)
})

test('two or one surviving men cannot roll or chase without a tow',()=>{
  const {game,gun,kill,foe}=setup()
  const [a,b]=gun.crew
  kill(a)
  game.orderSquads([gun.id],44,45)
  tick(game,2)
  assert.notEqual(gun.anim,'walk')
  assert.equal(gun.speed,0)
  kill(b)
  const start=[gun.x,gun.z]
  tick(game,1)
  game.orderSquads([gun.id],38,45)
  tick(game,1)
  Object.assign(foe,{x:110,z:45})
  game.orderSquads([gun.id],foe.x,foe.z,foe.id)
  tick(game,2)
  assert.deepEqual([gun.x,gun.z],start)
  assert.notEqual(gun.anim,'walk')
})

for(const index of [0,1,2])test('survivor '+index+' performs every task in a triple-length cycle',()=>{
  const {game,gun,kill}=setup()
  const view=new RangeGunView(T,new T.Scene()),man=gun.crew[index]
  for(const m of gun.crew)if(m!==man)kill(m)
  game.order([gun.id],gun.x+20,gun.z+8,null,'attack')
  const actions=new Set(),shots=[]
  for(let i=0;i<480&&shots.length<2;i++){
    const before=gun.rangeLastShot
    tick(game,.1)
    if(gun.rangeLastShot!==before)shots.push(gun.rangeLastShot)
    const phase=reloadStage(gun,game.time)
    if(phase.p>.42&&phase.p<.58&&['clean','powder','ball','seat'].includes(phase.id)){
      const actors=view.sync([gun],game.time,.1,()=>0)
      assert.deepEqual(actors.map(m=>m.id),[man.id])
      assert.equal(actors[0].crewGrip.length,2)
      actions.add(phase.id)
    }
  }
  assert.deepEqual([...actions],['clean','powder','ball','seat'])
  assert.equal(shots.length,2)
  assert.ok(Math.abs(shots[1]-shots[0]-3*(GUN.aim+GUN.recoil+GUN.load))<.1)
  view.dispose()
})

test('destroying the carriage spares the surviving men',()=>{
  const {game,gun,kill}=setup()
  kill(gun)
  tick(game,.1)
  assert.ok(gun.crew.every(m=>game.get(m.id)===m&&!m.parentId&&m.hp===m.maxHp))
  assert.equal(game.rangeBodies.length,1)
})
