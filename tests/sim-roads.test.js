import assert from 'node:assert/strict'
import test from 'node:test'
import { Game, DEFS } from '../src/sim.js'
import { makeMap } from '../src/map.js'

const builders = g => g.units.filter(u=>!u.team && u.type==='worker').map(u=>u.id)
const advance = (g,seconds) => {
  for (let i=0; i<seconds*20; i++) g.tick(.05)
}
const segment = [31,110,56,110]

test('Road planning allows bridges and fords but never open water', () => {
  for (let chapter=0; chapter<3; chapter++) {
    const map = makeMap(chapter), g = new Game(map)
    for (const b of map.bridges) {
      assert.equal(g.checkRoad(b.x-b.half,b.z,b.x+b.half,b.z),'')
    }
    const start = {...g.res}, x = map.river(80)
    assert.ok(g.buildRoad(builders(g),x-14,80,x+14,80))
    assert.ok(g.buildRoad(builders(g),10,10,10,10))
    assert.ok(g.buildRoad(builders(g),-4,10,22,10))
    const {x:hx,z:hz} = g.halls[0]
    assert.ok(g.buildRoad(builders(g),hx-7,hz,hx+7,hz))
    assert.deepEqual(g.res,start)
    assert.equal(g.roads.length,0)
  }
})

test('Stone cost, crew assignment, interrupted work and saved road progress', () => {
  const m = makeMap(0), g = new Game(m), [first] = builders(g)
  assert.deepEqual(g.roadCost(...segment),{stone:25})
  assert.deepEqual(g.roadCost(1,1,6,6),{stone:8})
  const starting = g.res.stone
  assert.ok(g.buildRoad([], ...segment))
  assert.equal(g.buildRoad([first], ...segment),'')
  assert.equal(g.res.stone,starting-25)
  const [road] = g.roads
  assert.equal(g.get(road.id),road)
  assert.equal(road.kind,'road')
  assert.equal(g.get(first).task,'road')
  assert.ok(g.checkRoad(56,110,31,110))
  assert.ok(g.checkBuild('house',43,110))
  let worked = false, walked = false
  for (let i=0; i<180; i++) {
    g.tick(.05)
    worked ||= g.get(first).anim==='work'
    walked ||= g.get(first).anim==='walk'
  }
  assert.ok(worked && walked)
  assert.ok(road.progress>0 && road.progress<1)
  assert.equal(g.onRoad(31,110),true)
  assert.equal(g.onRoad(56,110),false)
  assert.ok(g.events.filter(e=>e.type==='pave' && e.targetId===road.id).length>1)
  const partial = road.progress
  g.order([first],0,0,null,'stop')
  advance(g,2)
  assert.equal(road.progress,partial)
  const loaded = new Game(m,1,JSON.parse(JSON.stringify(g.save())))
  assert.equal(loaded.get(road.id),loaded.roads[0])
  const stone = loaded.res.stone
  loaded.order(builders(loaded),36,110,road.id)
  assert.equal(loaded.res.stone,stone)
  assert.ok(builders(loaded).every(id=>loaded.get(id).task==='road'))
  advance(loaded,25)
  assert.equal(loaded.get(road.id).progress,1)
  assert.equal(loaded.onRoad(56,110),true)
  assert.ok(builders(loaded).every(id=>loaded.get(id).task==='idle'))
  assert.equal(loaded.events.filter(e=>e.type==='pave' && e.completed).length,1)
  assert.equal(road.progress,partial)
})

test('Passing infantry run 30 percent faster on stone than beside the road', () => {
  const m = makeMap(0)
  m.units = [
    {x:31,z:108,team:0,type:'worker'},
    {x:32,z:110,team:0,type:'guard'},
    {x:32,z:113,team:0,type:'guard'}
  ]
  const g = new Game(m), [,fast,normal] = g.units
  assert.equal(g.buildRoad(builders(g),...segment),'')
  advance(g,45)
  assert.equal(g.roads[0].progress,1)
  g.order([fast.id],42,110)
  g.order([normal.id],42,113)
  advance(g,1)
  assert.ok(Math.abs(normal.speed-DEFS.guard.speed)<1e-8)
  assert.ok(Math.abs(fast.speed-normal.speed*1.3)<1e-8)
  assert.ok(fast.x>normal.x)
})

test('Older village saves have no roads and insufficient funds leave the crew untouched', () => {
  const m = makeMap(0), saved = new Game(m).save()
  delete saved.roads
  saved.res.stone = 24
  const g = new Game(m,1,saved)
  assert.deepEqual(g.roads,[])
  assert.ok(g.buildRoad(builders(g),...segment))
  assert.equal(g.res.stone,24)
  assert.ok(builders(g).every(id=>g.get(id).task==='gather'))
})
