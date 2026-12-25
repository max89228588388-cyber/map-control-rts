import test from 'node:test'
import assert from 'node:assert/strict'
import {makeMap,dist} from '../src/map.js'
import {Game} from '../src/sim.js'
import {sendCrew} from '../src/logistics.js'
import {validate} from '../src/saves.js'

function snapshot(g){
  return JSON.parse(JSON.stringify({...g.save(),ids:[],groups:{},camera:{...g.map.home,yaw:.33,span:36}}))
}
function run(g,duration,condition=()=>false){
  for(let i=0;i<duration*20;i++){
    g.tick(.05)
    if(condition(g))return true
  }
  return false
}
test('Six distinct settlements, watersheds, opening reserves and passable crossings',()=>{
  const keys=Array.from({length:4},()=>new Set())
  for(let chapter=0;chapter<6;chapter++){
    const m=makeMap(chapter),g=new Game(m)
    const totals=['wood','gold','stone','food'].map(k=>m.nodes.reduce((v,n)=>v+(n.type===k?n.amount:0),0))
    assert.ok(totals.every(n=>n>0))
    const local=m.nodes.map(n=>dist(n,m.home))
    assert.ok(local.some(d=>d<22)&&local.some(d=>d>=25))
    const profiles=[m.home,[m.river(35),m.halfWidth(40),m.river(70)],totals,m.buildings.filter(b=>!b.team).map(b=>[b.x-m.home.x,b.z-m.home.z])]
    profiles.forEach((value,i)=>keys[i].add(JSON.stringify(value)))
    assert.ok(m.buildings.every(b=>m.bank(b.x,b.z)>b.radius))
    for(const b of m.bridges){
      assert.equal(g.checkRoad(b.x-b.half,b.z,b.x+b.half,b.z),'')
      assert.ok(g.nav.free(b.x,b.z))
    }
    assert.ok(m.nodes.length<=1400)
    assert.deepEqual(m.nodes,makeMap(chapter).nodes)
  }
  assert.ok(keys.every(s=>s.size===6))
})

test('All original unversioned maps keep their terrain across two saves',()=>{
  for(let chapter=0;chapter<6;chapter++){
    const original=makeMap(chapter,1),legacy=snapshot(new Game(original))
    delete legacy.mapVersion;delete legacy.supply
    const g=new Game(makeMap(chapter),1,validate(legacy))
    assert.equal(g.map.version,1)
    assert.deepEqual(g.map.home,original.home)
    assert.deepEqual(g.map.bridges,original.bridges)
    assert.deepEqual(g.map.nodes,original.nodes)
    run(g,9)
    assert.equal(g.supply.loads.length,0)
    const second=new Game(makeMap(chapter),1,validate(snapshot(g)))
    assert.equal(second.map.version,1)
    assert.deepEqual(g.save(),second.save())
  }
})

test('Last sack of wood is credited only once after depletion and save/reload',()=>{
  const g=new Game(makeMap(0)),worker=g.units.find(u=>!u.team&&u.resource==='wood')
  const target=g.get(worker.targetId),start=g.res.wood
  for(const u of g.units)if(u!==worker&&!u.team)g.assign(u,'idle')
  target.amount=3
  assert.ok(run(g,40,g=>!g.get(target.id)))
  g.assign(worker,'idle')
  assert.equal(g.res.wood,start)
  assert.equal(g.city.harvest,0)
  assert.equal(g.supply.loads[0].cart,false)
  const reload=new Game(makeMap(0),1,validate(snapshot(g)))
  for(const s of [reload,g]){
    run(s,20)
    assert.equal(s.res.wood,start+3)
    assert.equal(s.city.harvest,3)
    assert.equal(s.supply.loads.length,0)
  }
  assert.deepEqual(snapshot(g),snapshot(reload))
})

for(const i of [1,4,5])test('Chapter '+(i+1)+' requires a paved route and delivers by cart after save/reload',()=>{
  const g=new Game(makeMap(i)),r=g.map.route,n=g.nodes.find(t=>t.remote)
  const workers=g.units.filter(u=>!u.team&&u.type==='worker')
  const supply=g.res.stone
  g.order([workers[0].id],n.x,n.z,n.id)
  assert.notEqual(workers[0].targetId,n.id)
  assert.ok(g.checkBuild('house',(r.x+r.x2)/2,(r.z+r.z2)/2))
  assert.equal(sendCrew(g),'')
  assert.equal(supply-g.res.stone,Math.ceil(Math.hypot(r.x2-r.x,r.z2-r.z)))
  run(g,12)
  const remaining=g.res.stone
  g.order(workers.map(u=>u.id),0,0,null,'stop')
  assert.equal(g.supply.open,false)
  assert.equal(sendCrew(g),'')
  assert.equal(remaining,g.res.stone)
  assert.equal(g.roads.length,1)
  assert.ok(run(g,100,s=>s.supply.loads.some(f=>f.remote&&f.gate===1&&f.travel>12)))
  const f=g.supply.loads.find(t=>t.remote)
  assert.ok(f.cart&&g.onRoad(f.x,f.z))
  assert.equal(g.supply.delivered,0)
  assert.equal(g.roads[0].progress,1)
  assert.equal(g.supply.open,true)
  const saved=validate(snapshot(g))
  const loaded=new Game(makeMap(i),1,saved)
  for(const sim of [g,loaded]){
    assert.ok(run(sim,25,s=>s.supply.delivered>0))
    assert.equal(sim.supply.delivered,f.amount)
    assert.ok(!sim.supply.loads.some(t=>t.id===f.id))
    assert.equal(sim.status,'playing')
  }
  assert.deepEqual(snapshot(g),snapshot(loaded))
})
test('Two ordinary road segments unlock the same deposit',()=>{
  const g=new Game(makeMap(4)),r=g.map.route
  const x=(r.x+r.x2)/2,z=(r.z+r.z2)/2
  const [a,b]=g.units.filter(u=>u.task==='idle')
  assert.equal(g.buildRoad([a.id],r.x,r.z,x,z),'')
  assert.equal(g.buildRoad([b.id],x,z,r.x2,r.z2),'')
  assert.ok(run(g,100,g=>g.supply.delivered>0))
})
