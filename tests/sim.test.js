import assert from 'node:assert/strict'
import test from 'node:test'
import { Game, DEFS } from '../src/sim.js'
import { makeMap } from '../src/map.js'

const owned = (g,type) => g.buildings.filter(b => !b.team && b.type === type)
const workers = g => g.units.filter(u => !u.team && u.type === 'worker')
const army = g => g.units.filter(u => !u.team && u.type !== 'worker')
const advance = (g,seconds) => {
  for (let i=0; i<seconds*20 && g.status==='playing'; i++) g.tick(.05)
}
const json = obj => JSON.parse(JSON.stringify(obj))

test('Workers, construction, refunds, rally points and repair', () => {
  const g = new Game(makeMap(0))
  const h = g.halls[0], w = workers(g)[0]
  const start = {...g.res}
  assert.equal(w.task,'gather')
  advance(g,16)
  for (const k in g.res) assert.ok(g.res[k] > start[k],k)
  const before = {...g.res}
  assert.ok(g.build([w.id],'barracks',h.x,h.z))
  assert.ok(g.build([w.id],'barracks',0,0))
  assert.ok(g.build([army(g)[0].id],'barracks',h.x+11,h.z+4))
  assert.deepEqual(g.res,before)
  assert.equal(g.build([w.id],'barracks',h.x+11,h.z+4),'')
  const [b] = owned(g,'barracks')
  assert.equal(b.progress,0)
  assert.ok(g.train(b.id,'guard'))
  advance(g,35)
  assert.equal(b.progress,1)
  assert.equal(b.hp,b.maxHp)
  assert.equal(w.task,'idle')
  assert.ok(g.upgrade(b.id))
  const stocked = {...g.res}
  assert.equal(g.train(b.id,'guard'),'')
  assert.equal(g.reserved,1)
  g.cancel(b.id,0)
  assert.equal(g.reserved,0)
  assert.deepEqual(g.res,stocked)
  g.order([b.id],h.x,h.z+13)
  assert.equal(g.train(b.id,'guard'),'')
  const initial = g.pop
  advance(g,12)
  assert.equal(g.pop,initial+1)
  assert.equal(g.reserved,0)
  assert.equal(army(g).at(-1).task,'move')
  b.hp -= 130
  g.order([w.id],b.x,b.z,b.id)
  assert.equal(w.task,'repair')
  advance(g,10)
  assert.equal(b.hp,b.maxHp)
  assert.equal(w.task,'idle')
})

test('Upgrades change active production, recruitment stats and population', () => {
  const g = new Game(makeMap(1))
  const h = g.halls[0], [b] = owned(g,'barracks')
  const [house] = owned(g,'house'), [farm] = owned(g,'farm')
  const before = {cap:g.cap,food:g.foodRate}
  assert.equal(g.upgrade(h.id),'')
  assert.ok(g.upgrade(h.id))
  advance(g,31)
  assert.equal(h.level,2)
  assert.equal(g.cap,before.cap+4)
  for (const t of [house,farm,b]) assert.equal(g.upgrade(t.id),'')
  assert.equal(g.train(b.id,'guard'),'')
  advance(g,16)
  assert.equal(g.cap,before.cap+7)
  assert.equal(g.foodRate,before.food+1)
  assert.ok(b.queue[0].time < DEFS.guard.time)
  advance(g,10)
  assert.ok(army(g).at(-1).damage > DEFS.guard.damage)
})

test('Movement detours through the bridge, with no clipping through water', () => {
  const m = makeMap(1)
  m.units = m.units.filter(u => !u.team && u.type !== 'worker')
  m.buildings = m.buildings.filter(b => !b.team || b.type === 'hall')
  const g = new Game(m), group = army(g)
  const crossed = new Set()
  g.order(group.map(u => u.id),110,75)
  for (let i=0; i<1000; i++) {
    g.tick(.05)
    for (const u of group) {
      assert.equal(m.blocked(u.x,u.z),false)
      if (m.crossing(u.x,u.z)) crossed.add(u.id)
    }
  }
  assert.equal(crossed.size,group.length)
  for (const u of group) assert.ok(Math.hypot(u.x-110,u.z-75)<6)
})

test('A mixed hundred-strong formation crosses the ford and clears forest bottlenecks', () => {
  const m = makeMap(2)
  m.buildings = m.buildings.filter(b => !b.team || b.type === 'hall')
  m.units = Array.from({length:100},(_,i) => ({
    x:m.home.x+i%10-5,z:m.home.z+7+Math.floor(i/10),team:0,type:i%6===0?'rider':'guard'
  }))
  const g = new Game(m)
  g.order(g.units.map(u=>u.id),122,85)
  for (let n=0; n<1800; n++) {
    g.tick(.05)
    if (n%10===0) assert.ok(g.units.every(u => !m.blocked(u.x,u.z)))
  }
  assert.equal(army(g).length,100)
  assert.ok(army(g).every(u => u.task === 'idle' && u.x > m.river(u.z)))
})

test('Enemy raids consume gathered supplies, with a fallback militia for an empty treasury', () => {
  const map = makeMap(1), g = new Game(map)
  const initial = {...g.enemyRes}
  advance(g,119.9)
  assert.ok(g.enemyRes.gold > initial.gold)
  assert.ok(g.enemyRes.food > initial.food)
  const snapshot = g.save()
  snapshot.enemyRes = {wood:0,food:0,stone:0,gold:0}
  const starved = new Game(map,1,snapshot)
  const food = g.enemyRes.food
  advance(g,.25)
  advance(starved,.25)
  assert.ok(g.enemyRes.food < food)
  assert.equal(starved.units.filter(u => u.raid).length,1)
  assert.ok(g.units.filter(u => u.raid).length > 1)
  assert.ok(Object.values(starved.enemyRes).every(v=>v>=0))
})

test('Training reserves population immediately and cancelling frees it', () => {
  const m = makeMap(0)
  m.buildings = m.buildings.filter(b => b.team || b.type !== 'house')
  const g = new Game(m), h = g.halls[0]
  while (g.pop+g.reserved < g.cap) assert.equal(g.train(h.id,'worker'),'')
  const stock = g.res.food
  assert.ok(g.train(h.id,'worker'))
  assert.equal(g.res.food,stock)
  g.cancel(h.id,0)
  assert.equal(g.train(h.id,'worker'),'')
  advance(g,36)
  assert.equal(g.pop,g.cap)
  assert.equal(g.reserved,0)
})

test('JSON save during a battle preserves in-flight arrows and deterministic outcomes', () => {
  const g = new Game(makeMap(1))
  for (let i=0; i<4000 && !g.inFlight.length; i++) g.tick(.05)
  assert.ok(g.inFlight.length)
  assert.ok(g.events.some(e => e.type === 'wave'))
  assert.equal(g.train(g.halls[0].id,'worker'),'')
  const snapshot = json(g.save())
  const copy = new Game(makeMap(1),0,snapshot)
  assert.equal(copy.difficulty,1)
  advance(g,40)
  advance(copy,40)
  assert.deepEqual(json(copy.save()),json(g.save()))
  assert.notEqual(snapshot.time,g.time)
  assert.ok(g.events.some(e => e.type==='hit'))
  assert.ok(g.events.some(e => e.type==='death'))
})

test('Undefended town falls and the simulation stops', () => {
  const g = new Game(makeMap(2),2)
  advance(g,900)
  assert.equal(g.status,'lost')
  assert.equal(g.halls[0],null)
  const time = g.time
  g.tick(.05)
  assert.equal(g.time,time)
})

// Play through the three actual maps via the same commands as the human UI.
// No resource grants, hidden health edits, instant recruitment or skipped raids.
function play(mission) {
  const g = new Game(makeMap(mission),1)
  const h = g.halls[0]
  let objective = null, attacking = false
  const build = (type,dx,dz) => {
    const w = workers(g).find(u => u.task === 'idle') || workers(g)[0]
    if (!w) return
    for (let r=0; r<=22; r++) for (let x=-r; x<=r; x++) for (let z=-r; z<=r; z++) {
      if (Math.max(Math.abs(x),Math.abs(z)) !== r) continue
      const px = h.x + dx + x, pz = h.z + dz + z
      if (!g.checkBuild(type,px,pz) && !g.build([w.id],type,px,pz)) return
    }
  }
  for (let s=0; s<1500 && g.status==='playing'; s++) {
    if (!owned(g,'barracks').length) build('barracks',11,4)
    if (mission) {
      if (h.level <= mission) g.upgrade(h.id)
      if (!owned(g,'smithy').length && s>25 && g.res.wood>=110) build('smithy',-3,13)
      if (mission===2) {
        const farms = owned(g,'farm'), barracks = owned(g,'barracks')
        if (s>210 && farms.length<3 && g.res.wood>=160 && farms.every(b=>b.progress===1)) build('farm',-8,20)
        if (s>300 && barracks.length<2 && g.res.wood>=220 && barracks.every(b=>b.progress===1)) build('barracks',10,-20)
      }
      if (g.cap<65 && g.cap-g.pop<=4 && g.res.wood>=65 && owned(g,'house').every(b=>b.progress===1)) build('house',13,12)
      for (const type of ['barracks','smithy','farm'])
        for (const b of owned(g,type)) if (b.level<h.level) g.upgrade(b.id)
    }
    const soldiers = army(g)
    for (const b of owned(g,'barracks'))
      if (soldiers.length+g.reserved < [6,33,55][mission] && b.queue.length<3) g.train(b.id,'guard')
    if (mission && soldiers.length >= [0,26,43][mission]) attacking = true
    if (mission===2 && soldiers.length < 15) attacking = false
    if (attacking) {
      const target = g.buildings.filter(b => b.team && b.type==='tower').sort((a,b)=>b.z-a.z)[0] || g.halls[1]
      if (target.id !== objective || s%(mission===2 ? 60 : 30)===0) {
        objective = target.id
        if (mission === 1) g.order(soldiers.map(u=>u.id),target.x,target.z,target.id)
        else g.order(soldiers.map(u=>u.id),target.x,target.z,null,'attack')
      }
    }
    advance(g,1)
    g.events.length = 0
    assert.ok(Object.values(g.res).every(r => r>=0 && Number.isFinite(r)))
  }
  return g
}

for (let mission=0; mission<3; mission++) test('Campaign victory, chapter '+(mission+1), () => {
  const g = play(mission)
  assert.equal(g.status,'won','Chapter '+(mission+1)+' at '+Math.floor(g.time)+'s')
  assert.ok(g.objectives.every(o=>o.done))
  if (mission === 2) assert.equal(g.halls[1],null)
})

test('Лесопилка влияет только на дерево своей стороны, сохраняется и не суммируется',()=>{
  const game=new Game(makeMap(0))
  const hall=game.halls[0]
  const mill=game.addBuilding('sawmill',0,hall.x+10,hall.z+4,2,true)
  game.addBuilding('sawmill',0,hall.x-9,hall.z+13,1,true)
  game.refresh()
  assert.deepEqual(game.mills,[2,0])
  const restored=new Game(makeMap(0),1,json(game.save()))
  assert.deepEqual(restored.mills,[2,0])
  advance(restored,18)
  const wood=restored.events.filter(e=>e.type==='gather'&&!e.team&&e.resource==='wood')
  assert.ok(wood.length>0&&wood.every(e=>e.amount===6))
  assert.ok(restored.events.some(e=>e.type==='gather'&&e.team&&e.resource==='wood'&&e.amount===4))
  restored.hit(restored.get(mill.id),restored.units.find(u=>u.team),mill.maxHp)
  advance(restored,.3)
  assert.deepEqual(restored.mills,[1,0])
})
