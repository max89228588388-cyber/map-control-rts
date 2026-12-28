import test from 'node:test'
import assert from 'node:assert/strict'
import {ControlGame} from '../src/control.js'
import {rng} from '../src/map.js'
import {PracticeGame} from '../src/practice.js'
import {replacement} from '../src/control-rules.js'
import {offset,distance} from '../src/range-tactics.js'
import {livingCrew,positionCrew} from '../src/range-crew.js'
import {frame} from '../tools/duel-rooms.mjs'
import {applyFrame} from '../src/duel-client.js'
import {miniOrderTarget} from '../src/control-markers.js'

const make=()=>new ControlGame({startingSupply:false,bots:[false,false],random:rng(135)})
const run=(g,sec)=>{for(let i=0;i<Math.round(sec*15);i++)g.tick(1/15)}
const strength=b=>b.guards.filter(u=>u.hp>0).length
function at(g,u,p){
  g.clearOrder(u,true)
  u.x=u.homeX=p.x;u.z=u.homeZ=p.z
  u.silent=true
  if(u.crew)positionCrew(u,g.time,0)
}

test('each camp has four fixed garrisons outside army, upkeep, selection and recruitment limits',()=>{
  const g=make()
  for(const team of [0,1]){
    const forts=g.redoubts.filter(b=>b.team===team)
    assert.equal(forts.length,4);assert.equal(g.army(team,true).length,0)
    assert.equal(g.slotsUsed(team),0)
    for(const b of forts){
      assert.ok(distance(b,g.camps[team])>17)
      assert.equal(b.guards.filter(u=>u.variant==='grenadier').length,6)
      assert.equal(b.guards.filter(u=>u.type==='pikeman').length,3)
      assert.equal(g.selected([b.id,...b.guards.map(u=>u.id)],team).length,0)
      assert.ok(g.command(team,{action:'order',x:96,z:310,ids:[b.id,b.guards[0].id]}))
      assert.ok(g.nav.occupied[g.nav.cell(b.x,b.z)])
    }
  }
  assert.deepEqual(new PracticeGame().redoubts,[])
})

test('a garrison shoots and throws a paid grenade at clustered raiders without leaving its posts',()=>{
  const g=make(),b=g.redoubts[0],before=g.stock[0].ammo
  const positions=b.guards.map(u=>[u.x,u.z])
  const a=g.muster(1,'musketeer')
  for(const [i,u] of a.slice(0,5).entries())at(g,u,offset(b,b.angle,i-2,12))
  run(g,1.6)
  assert.ok(g.shots[0]>0)
  assert.equal(g.inFlight.filter(s=>s.type==='grenade'&&s.squad===b.rangeSquad).length,1)
  assert.ok(Math.abs(g.stock[0].ammo-(before+1.6*.3-6-g.shots[0]))<.01)
  run(g,3)
  assert.ok(a.some(u=>u.hp<=0))
  assert.deepEqual(b.guards.map(u=>[u.x,u.z]),positions)
})

test('pikemen can protect the parapet without powder',()=>{
  const g=make(),b=g.redoubts[0],a=g.muster(1,'reiter'),u=a[0]
  g.stock[0].ammo=0
  at(g,u,offset(b,b.angle,0,4.9))
  run(g,1.25)
  assert.equal(g.shots[0],0);assert.ok(u.hp<u.maxHp)
  assert.ok(g.events.some(e=>e.type==='pike'&&e.targetId===u.id))
})

test('the garrison gets the first paid replacement, even when a field company is waiting at HQ',()=>{
  const g=make(),b=g.redoubts[0],a=g.muster(0,'grenadier'),cost=replacement('grenadier')
  run(g,8)
  g.random=()=>.98
  g.hit(a[0],{team:1,type:'musketeer'},999)
  g.hit(b,{team:1,type:'musketeer',x:b.guards[0].x,z:b.guards[0].z},95)
  assert.equal(strength(b),8)
  const c=g.companies.get(a[0].rangeSquad)
  c.nextReinforce=0
  Object.assign(g.stock[0],cost)
  g.time+=5;g.service()
  assert.equal(strength(b),9)
  assert.equal(g.stock[0].men,0);assert.equal(g.stock[0].firearms,0)
  assert.equal(g.records[0].replaced,0)
  Object.assign(g.stock[0],cost);g.service()
  assert.equal(g.records[0].replaced,1)
  assert.equal(b.hp,b.maxHp-95)
})

test('the cost follows the lost guard and a destroyed redoubt is permanently passable',()=>{
  const g=make(),b=g.redoubts[0],p=b.guards.at(-1),cost=replacement('pikeman')
  g.hit(b,{team:1,type:'musketeer',x:p.x,z:p.z},90)
  assert.equal(p.hp,0)
  g.stock[0].armor=0
  g.time+=5;g.service()
  assert.equal(p.hp,0)
  Object.assign(g.stock[0],cost);g.service()
  assert.equal(strength(b),9);assert.equal(g.stock[0].armor,0);assert.equal(g.stock[0].blades,0)
  g.hit(b,{team:1,type:'fieldgun'},999)
  run(g,12)
  assert.equal(strength(b),0);assert.equal(b.hp,0);assert.equal(g.get(b.id),undefined)
  assert.equal(g.nav.occupied[g.nav.cell(b.x,b.z)],0)
})

test('redoubts can be targeted manually, broken with artillery and cannot be followed by an unhitched march',()=>{
  const g=make(),b=g.redoubts[0],[gun]=g.muster(1,'fieldgun')
  for(const u of g.guns){at(g,u,offset(b,b.angle,(u.slot-1)*4.6,38));u.silent=false;u.angle=u.rangeFacing=b.angle+Math.PI}
  const start={x:gun.x,z:gun.z}
  g.balloons[1].x=g.balloons[1].goalX=b.x+9;g.balloons[1].z=g.balloons[1].goalZ=b.z
  assert.equal(g.command(1,{action:'order',ids:[gun.id],x:b.x,z:b.z,mode:'attack',target:b.id}),'')
  assert.ok(gun.rangeAttack.members.includes(b.id))
  assert.match(g.command(1,{action:'order',append:true,ids:[gun.id],x:102,z:368,mode:'move'}),/буксир/)
  run(g,8)
  assert.ok(b.hp<b.maxHp)
  run(g,24) // before the destroyed redoubt starts its automatic reconstruction
  assert.equal(livingCrew(gun).length,3)
  assert.equal(b.hp,0);assert.deepEqual({x:gun.x,z:gun.z},start)
})

test('a single cavalry company cannot ride past the perimeter and destroy a fresh camp',()=>{
  const g=make(),b=g.camps[0],a=g.muster(1,'hussar')
  for(const [i,u] of a.entries())at(g,u,{x:59+i%5,z:339+Math.floor(i/5)})
  g.command(1,{action:'order',mode:'attack',ids:[a[0].id],target:b.id,x:b.x,z:b.z})
  run(g,50)
  assert.ok(b.hp>b.maxHp/2);assert.ok(g.shots[0]>0);assert.equal(g.army(1).length,0)
})

test('two heavy cavalry companies rushing an intact perimeter meet concentrated fire',()=>{
  const g=make(),b=g.camps[0]
  for(let side=0;side<2;side++){
    const a=g.muster(1,'cuirassier')
    for(const [i,u] of a.entries())at(g,u,{x:54+side*10+i%5,z:334+side*10+Math.floor(i/5)})
    g.command(1,{action:'order',mode:'attack',ids:[a[0].id],target:b.id,x:b.x,z:b.z})
  }
  run(g,48)
  assert.ok(b.hp>0&&g.shots[0]>0)
  assert.ok(g.army(1).every(a=>a.length<=3&&a.every(u=>u.retreating)))
  assert.ok(g.redoubts.some(f=>f.guards.some(m=>m.attackRecovery===3.4)))
})

test('LAN hides enemy forts, remaps guards and removes a destroyed fort on the guest',()=>{
  const g=make(),client=make(),b=g.redoubts[0]
  const sync=()=>applyFrame(client,JSON.parse(JSON.stringify({...frame(g,1),events:[]})),1)
  sync()
  assert.equal(client.redoubts.length,4)
  assert.ok(client.redoubts.every(q=>q.team===0&&q.guards.every(u=>u.team===0)))
  assert.equal(client.get(b.id),undefined)
  const a=g.muster(1,'jaeger')
  at(g,a[0],offset(b,b.angle,0,16));sync()
  const seen=client.get(b.id)
  assert.equal(seen.team,1);assert.ok(seen.guards.every(u=>u.team===1))
  assert.equal(miniOrderTarget(client,[],seen,22,0).id,b.id)
  g.hit(b,{team:1,type:'fieldgun'},9999);sync()
  assert.equal(client.get(b.id),undefined);assert.equal(client.nav.occupied[client.nav.cell(b.x,b.z)],0)
})
