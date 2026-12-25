import test from 'node:test'
import assert from 'node:assert/strict'
import {Game,DEFS} from '../src/sim.js'
import {makeMap} from '../src/map.js'
import {CombatRange,makeCombatRange,RANGE_COVER,RANGE_SQUAD_SIZE,RANGE_DEFENCE_LEASH,firingLane,shotAccuracy} from '../src/combat-range.js'
const [log,bank,house]=RANGE_COVER
const makeRange=(scenario='free')=>new CombatRange(scenario,()=>0)
const advance=(g,t)=>{for(let i=0;i<Math.round(t*60);i++)g.tick(1/60)}
const squad=(g,team=0)=>g.units.filter(u=>u.team===team)
const hp=(g,team)=>squad(g,team).reduce((sum,u)=>sum+u.hp,0)
test('polygon uses the native Game and Navigation without campaign economy or workers',()=>{
  const g=makeRange(), campaign=new Game(makeMap(0))
  assert.ok(g instanceof Game)
  assert.deepEqual(squad(g).map(u=>u.type),Array(RANGE_SQUAD_SIZE).fill('musketeer'))
  assert.equal(squad(g,1).length,RANGE_SQUAD_SIZE)
  assert.equal(g.buildings.length,1)
  assert.ok(!g.nav.free(log.x,log.z))
  assert.ok(!g.nav.free(bank.x,bank.z))
  assert.ok(!g.nav.free(house.x,house.z))
  const before=structuredClone(g.res)
  advance(g,28)
  assert.deepEqual(g.res,before)
  assert.equal(g.wave,0)
  assert.equal(g.city.earned,0)
  assert.equal(campaign.units.some(u=>u.type==='musketeer'),false)
  assert.equal(campaign.status,'playing')
})
test('native projectiles show lower damage behind fallen tree and wall',()=>{
  const open=makeRange('open'), sheltered=makeRange('fallen'), banked=makeRange('bank')
  advance(open,1.8);advance(sheltered,1.8);advance(banked,1.8)
  assert.ok(open.shots.every(x=>x>0))
  assert.ok(sheltered.covered[0]>0)
  assert.ok(banked.covered[0]>0)
  const t={x:75,z:57},s={x:92,z:57}
  assert.equal(firingLane(s,t).multiplier,.62)
  assert.equal(firingLane({x:98,z:95},{x:65,z:95}).blocked,true)
  assert.equal(firingLane({x:98,z:95},{x:80,z:95,rangeRoom:true}).multiplier,.38)
  assert.ok(hp(sheltered,0)>hp(open,0))
  assert.equal(hp(sheltered,1),hp(open,1))
})
test('movement and repeat use the native formation',()=>{
  const g=makeRange()
  const ids=squad(g).map(u=>u.id)
  const starting=squad(g).map(u=>[u.x,u.z])
  g.order(ids,57,42)
  advance(g,16)
  assert.ok(squad(g).every(u=>Math.hypot(u.x-57,u.z-42)<7))
  assert.deepEqual(squad(makeRange()).map(u=>[u.x,u.z]),starting)
})
test('order the house, occupy it, fire from it, then leave it',()=>{
  const g=makeRange()
  const ids=squad(g).map(u=>u.id)
  g.order(ids,house.x,house.z,g.buildings[0].id)
  advance(g,22)
  assert.equal(squad(g).filter(u=>u.rangeRoom).length,RANGE_SQUAD_SIZE)
  const red=squad(g,1)[0]
  Object.assign(red,{x:89,z:95,homeX:89,homeZ:95})
  const before=red.hp
  advance(g,1.9)
  assert.ok(before>red.hp)
  g.order(ids,64,101)
  advance(g,11)
  assert.ok(squad(g).every(u=>!u.rangeRoom&&Math.hypot(u.x-64,u.z-101)<7))
})
test('enemy attack toggle, reset and fire obstruction',()=>{
  const g=makeRange()
  g.setAdvance()
  assert.ok(squad(g,1).every(u=>u.task==='patrol'))
  g.setAdvance()
  assert.ok(squad(g,1).every(u=>u.task==='idle'))
  const u=squad(g)[0], t=squad(g,1)[0]
  Object.assign(u,{x:65,z:house.z})
  Object.assign(t,{x:94,z:house.z})
  g.strike(u,t)
  assert.equal(g.inFlight.length,0)
  assert.equal(DEFS.musketeer.range,22)
})

test('eight preview slots switch sides and match the destinations issued',()=>{
  const g=makeRange()
  const ids=squad(g).map(u=>u.id)
  for(const cover of [log,bank]){
    const left=g.coverLayout(ids,cover.x-1,cover.z,cover.id)
    const right=g.coverLayout(ids,cover.x+1,cover.z,cover.id)
    assert.equal(left.points.length,8)
    assert.equal(right.points.length,8)
    assert.ok(left.points.every(p=>p.x<cover.x))
    assert.ok(right.points.every(p=>p.x>cover.x))
    g.order(ids,cover.x+1,cover.z,null,'auto',cover.id)
    for(const p of right.points){
      const u=g.get(p.id)
      assert.equal(u.goalX,p.x)
      assert.equal(u.goalZ,p.z)
    }
    assert.ok(g.coverLayout(ids,cover.x+cover.w/2+1.5,cover.z)?.points.length)
  }
  const inside=g.coverLayout(ids,house.x,house.z,house.id)
  assert.equal(inside.points.length,8)
  assert.ok(inside.points.every(p=>p.x<house.x))
  assert.equal(g.coverLayout([],log.x,log.z,log.id),null)
})

test('musketeers have a full 9.5 second reload rather than a rapid volley',()=>{
  const g=makeRange('fallen')
  advance(g,2)
  assert.deepEqual(g.shots,[8,8])
  advance(g,6.9)
  assert.deepEqual(g.shots,[8,8])
  advance(g,1.8)
  assert.deepEqual(g.shots,[16,16])
})

test('dead musketeers stay on the terrain for sixty game seconds, including after victory',()=>{
  const g=makeRange()
  const red=squad(g,1)
  for(const [i,t] of red.entries())g.hit(t,{type:'musketeer',team:0},100)
  advance(g,1/60)
  assert.equal(g.rangeResult,'Синие победили')
  assert.equal(g.rangeBodies.length,RANGE_SQUAD_SIZE)
  assert.ok(red.every(t=>!g.get(t.id)))
  advance(g,59.95)
  assert.equal(g.rangeBodies.length,RANGE_SQUAD_SIZE)
  advance(g,.05)
  assert.equal(g.rangeBodies.length,0)
})

test('slower walking and distinct impact materials are confined to the range',()=>{
  assert.equal(DEFS.musketeer.speed,2.05)
  assert.equal(DEFS.archer.speed,3.55)
  const from={x:95,z:57}
  assert.equal(firingLane(from,{x:76,z:57}).surface,'wood')
  assert.equal(firingLane({x:95,z:76},{x:76,z:76}).surface,'earth')
  assert.equal(firingLane({x:95,z:95},{x:80,z:95,rangeRoom:true}).surface,'stone')
  assert.equal(firingLane({x:95,z:40},{x:76,z:40}).surface,'cloth')
})

test('a hit draws rear ranks into firing range without moving the whole squad forward',()=>{
  const g=makeRange('defence')
  const blue=squad(g), red=squad(g,1)
  const origin=new Map(blue.map(u=>[u.id,{x:u.x,z:u.z}]))
  assert.equal(blue.filter(u=>red.some(t=>Math.hypot(t.x-u.x,t.z-u.z)<u.range+t.radius)).length,4)
  advance(g,1)
  assert.ok(g.rangeDefence[0])
  assert.equal(blue.filter(u=>u.rangeDefenceSlot).length,4)
  advance(g,3.5)
  assert.ok(blue.every(u=>red.some(t=>Math.hypot(t.x-u.x,t.z-u.z)<=u.range+t.radius)))
  assert.ok(blue.every(u=>Math.hypot(u.x-origin.get(u.id).x,u.z-origin.get(u.id).z)<=RANGE_DEFENCE_LEASH+.12))
  assert.equal(blue.some(u=>u.task==='attack'),false)
})

test('withdrawal cancels the one-time reform and subsequent hits cannot kite it',()=>{
  const g=makeRange('defence')
  const blue=squad(g), red=squad(g,1)
  advance(g,.8)
  assert.ok(blue.some(u=>u.rangeDefenceSlot))
  const initial=g.rangeDefence[0]
  for(const e of red){e.x+=36;e.homeX=e.x}
  advance(g,.2)
  assert.ok(blue.every(u=>!u.rangeDefenceSlot))
  const stopped=blue.map(u=>[u.x,u.z])
  for(let i=0;i<5;i++){
    g.returnFire(0,red[0])
    advance(g,1)
  }
  assert.equal(g.rangeDefence[0],initial)
  blue.forEach((u,i)=>assert.ok(Math.hypot(u.x-stopped[i][0],u.z-stopped[i][1])<.12))
  g.order(blue.map(u=>u.id),58,47)
  assert.equal(g.rangeDefence[0],null)
})

test('defensive reaction never abandons a garrison or overrides a movement order',()=>{
  const g=makeRange()
  const blue=squad(g), foe=squad(g,1)[0]
  const u=blue[0],mover=blue[1]
  u.rangeRoom=true;u.x=house.x;u.z=house.z
  g.assign(mover,'move',null,42,58)
  g.returnFire(0,foe)
  assert.equal(u.rangeRoom,true)
  assert.equal(u.rangeDefenceSlot,undefined)
  assert.equal(mover.goalX,42)
  assert.equal(mover.goalZ,58)
})

test('an actual miss preserves HP while triggering the bounded defence and a visible smoke event',()=>{
  const g=new CombatRange('open',()=>.999)
  const u=squad(g,1)[0],t=squad(g)[0],before=t.hp
  for(const e of g.units)e.cd=5
  g.strike(u,t)
  assert.ok(g.events.some(e=>e.type==='muzzle'&&e.duration>3&&e.sourceId===u.id))
  const tracer=g.events.find(e=>e.type==='shot')
  assert.equal(tracer.targetId,null)
  assert.ok(Math.hypot(tracer.targetX-t.x,tracer.targetZ-t.z)>.7)
  advance(g,.4)
  assert.equal(t.hp,before)
  assert.equal(g.hits[1],0)
  assert.equal(g.misses[1],1)
  assert.equal(g.rangeDefence[0]?.enemyId,u.id)
  assert.ok(g.events.some(e=>e.type==='roundMiss'))
})
test('accuracy falls with distance and successful rounds resolve as hits, not just attempts',()=>{
  const g=makeRange('open')
  const u=squad(g,1)[0],t=squad(g)[0]
  assert.ok(shotAccuracy(u,{...t,x:u.x-4,z:u.z})>shotAccuracy(u,t))
  assert.ok(shotAccuracy(u,t)>.35&&shotAccuracy(u,t)<.72)
  for(const e of g.units)e.cd=5
  g.strike(u,t)
  assert.equal(g.shots[1],1)
  assert.equal(g.hits[1],0)
  advance(g,.4)
  assert.equal(g.hits[1],1)
  assert.equal(g.misses[1],0)
  assert.ok(t.hp<t.maxHp)
})
test('a rear-rank soldier takes a fallen front seat with a clear shot without leaving the cover group',()=>{
  const g=makeRange('reserve'),blue=squad(g),red=squad(g,1)
  const front=blue.find(u=>u.rangeCover.slot.row===0)
  const frontSlot=front.rangeCover.slot
  const reserve=blue.filter(u=>u.rangeCover.slot.row===1)
  assert.ok(reserve.every(u=>!g.canFireFrom(u,u,red)))
  for(const e of g.units)e.cd=12
  g.hit(front,{team:1,type:'musketeer'},100)
  advance(g,3)
  const replace=g.get(frontSlot.id)
  assert.ok(reserve.includes(replace))
  assert.ok(g.canFireFrom(replace,replace,red))
  assert.ok(Math.hypot(replace.x-frontSlot.x,replace.z-frontSlot.z)<.38)
  assert.ok(replace.rangeCover.group.cover===bank)
  assert.equal(g.replacements,1)
  assert.equal(g.rangeBodies[0].id,front.id)
})
test('two simultaneous losses reserve different replacements',()=>{
  const g=makeRange('reserve')
  const slots=squad(g).filter(u=>u.rangeCover.slot.row===0).slice(0,2)
  const spots=slots.map(u=>u.rangeCover.slot)
  const before=squad(g).filter(u=>u.rangeCover.slot.row===1).map(u=>u.id)
  for(const e of g.units)e.cd=12
  for(const u of slots)g.hit(u,{team:1,type:'musketeer'},100)
  advance(g,4)
  assert.ok(spots.every(s=>before.includes(s.id)))
  assert.notEqual(spots[0].id,spots[1].id)
  assert.equal(g.replacements,2)
})
test('house reserve switches to a vacant front window without leaving the building',()=>{
  const g=makeRange(),blue=squad(g),red=squad(g,1)
  g.order(blue.map(u=>u.id),house.x,house.z,g.buildings[0].id)
  advance(g,27)
  const [foe]=red
  for(const e of g.units)e.cd=64
  Object.assign(foe,{x:103,z:95,homeX:103,homeZ:95})
  const casualty=blue.find(u=>u.rangeCover.slot.row===0),slot=casualty.rangeCover.slot
  g.hit(casualty,{team:1,type:'musketeer'},100)
  advance(g,.6)
  const replacement=g.get(slot.id)
  assert.ok(replacement.rangeRoom)
  assert.equal(replacement.x,slot.roomX)
  assert.ok(g.canFireFrom(replacement,replacement,red))
  assert.equal(g.replacements,1)
})

test('three survivors per side resume after both sole front shooters fall, then finish without orders',()=>{
  const g=makeRange('continue')
  assert.deepEqual(g.rangeInitial,[4,4])
  advance(g,.6)
  assert.deepEqual([squad(g).length,squad(g,1).length],[3,3])
  const before=[...g.shots]
  assert.deepEqual(before,[1,1])
  assert.ok(g.exchange)
  assert.deepEqual(squad(g).filter(u=>g.canFireFrom(u,u,squad(g,1))),[])
  assert.deepEqual(squad(g,1).filter(u=>g.canFireFrom(u,u,squad(g))),[])
  const arena=g.exchange
  advance(g,8)
  assert.ok(g.shots.every((n,i)=>n>before[i]))
  assert.ok(g.reformations>0)
  assert.equal(g.exchange,arena)
  advance(g,80)
  assert.ok(g.rangeResult)
  assert.equal(squad(g).length===0||squad(g,1).length===0,true)
})

test('manual withdrawal cancels all exchange moves and the other squad does not chase it',()=>{
  for(const team of [0,1]){
    const g=makeRange('continue')
    advance(g,1.1)
    assert.ok(g.units.some(u=>u.rangeExchangeSlot))
    const opponents=squad(g,1-team).map(u=>[u,u.x,u.z])
    if(team===1)g.retreatEnemy()
    else g.order(squad(g).map(u=>u.id),39,40)
    assert.equal(g.exchange,null)
    assert.ok(g.units.every(u=>!u.rangeExchangeSlot))
    advance(g,9)
    assert.ok(opponents.every(([u,x,z])=>Math.hypot(u.x-x,u.z-z)<.30))
    assert.equal(g.exchange,null)
  }
})

test('one-sided fire does not trigger an automatic duelling advance',()=>{
  const g=new CombatRange('continue',()=>.99)
  const [u]=squad(g),[t]=squad(g,1)
  for(const e of g.units)e.cd=45
  g.strike(u,t)
  advance(g,1)
  g.hit(u,{type:'musketeer',team:1},100);g.hit(t,{type:'musketeer',team:0},100)
  const homes=g.units.filter(v=>v.hp>0).map(v=>[v,v.x,v.z])
  advance(g,6)
  assert.equal(g.exchange,null)
  assert.ok(homes.every(([v,x,z])=>Math.hypot(v.x-x,v.z-z)<.30))
})
