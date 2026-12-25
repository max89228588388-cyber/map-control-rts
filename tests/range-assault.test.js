import test from 'node:test'
import assert from 'node:assert/strict'
import {CombatRange,RANGE_DAGGER_DAMAGE,uphillSpeed} from '../src/combat-range.js'
import {DEFS} from '../src/sim.js'
const frames=(g,n)=>{for(let i=0;i<n;i++)g.tick(1/60)}

test('an uphill segment slows real movement; downhill, crest and other maps do not',()=>{
  const hill=new CombatRange('hill'),flat=new CombatRange('hill')
  for(const g of [hill,flat]){
    const u=g.units.find(u=>!u.team&&u.type!=='fieldgun')
    Object.assign(u,{x:61,z:57,angle:Math.PI/2})
    g.assign(u,'move',null,73,57)
  }
  flat.map.travelFactor=null
  frames(hill,100);frames(flat,100)
  const x=g=>g.units.find(u=>!u.team&&u.type!=='fieldgun').x
  assert.ok(x(hill)<x(flat)-.9)
  const ground=hill.map.groundY
  assert.ok(uphillSpeed(ground,63,57,1,0)<.8)
  assert.equal(uphillSpeed(ground,67,57,-1,0),1)
  assert.equal(uphillSpeed(ground,79,57,1,0),1)
  assert.equal(new CombatRange('open').map.travelFactor,null)
})

test('one attack order eliminates the entire entrenched squad and distributes targets',()=>{
  const g=new CombatRange('hill',()=>.97,'pikeman')
  const pikes=g.units.filter(u=>u.type==='pikeman'),reds=g.units.filter(u=>u.team)
  const first=reds[0]
  g.units.find(u=>u.type==='fieldgun').cd=1000
  g.order(pikes.map(u=>u.id),first.x,first.z,first.id)
  assert.ok(pikes.every(u=>u.rangeAttack?.members.length===8))
  assert.ok(new Set(pikes.map(u=>u.targetId)).size>=3)
  const activePikes=new Set(),counter=new Set()
  for(let i=0;i<60*65&&!g.rangeResult;i++){
    g.tick(1/60)
    for(const e of g.events.splice(0)){
      if(e.type==='pike')activePikes.add(e.sourceId)
      if(e.type==='dagger')counter.add(e.sourceId)
    }
  }
  assert.equal(g.rangeResult,'Синие победили')
  assert.ok(reds.every(r=>r.hp===0))
  assert.ok(activePikes.size>=6)
  assert.ok(counter.size>=3)
})

test('new move or Stop cancels the squad order',()=>{
  const g=new CombatRange('hill',Math.random,'pikeman'),units=g.units.filter(u=>u.type==='pikeman'),r=g.units.find(u=>u.team)
  g.order(units.map(u=>u.id),r.x,r.z,r.id)
  g.order([units[0].id],49,46)
  g.order([units[1].id],0,0,null,'stop')
  frames(g,60)
  assert.equal(units[0].rangeAttack,null)
  assert.equal(units[1].rangeAttack,null)
  assert.notEqual(units[0].task,'attack')
  assert.notEqual(units[1].task,'attack')
  assert.ok(units.slice(2).every(u=>u.rangeAttack))
})

test('melee cancels a primed shot, dagger hits for less and musket resumes once free',()=>{
  const g=new CombatRange('hill',()=>0,'pikeman'),r=g.units.find(u=>u.team),p=g.units.find(u=>u.type==='pikeman')
  for(const u of g.units)u.cd=100
  g.vacateCover(r)
  for(const [u,x] of [[r,43],[p,41.2]])Object.assign(u,{x,homeX:x,z:30,homeZ:30})
  r.windup=.01;r.strikeId=p.id;r.cd=0
  g.assign(p,'attack',r)
  p.cd=2
  frames(g,28)
  assert.ok(!g.events.some(e=>e.type==='shot'&&e.sourceId===r.id))
  assert.equal(r.rangeDaggerTarget,p.id)
  assert.equal(p.maxHp-p.hp,RANGE_DAGGER_DAMAGE)
  assert.ok(RANGE_DAGGER_DAMAGE<DEFS.pikeman.damage)
  assert.equal(r.strikeId,null)
  g.assign(p,'move',null,38,30)
  p.x=37;p.homeX=37
  frames(g,75)
  assert.equal(r.rangeDaggerTarget,null)
  assert.ok(g.events.some(e=>e.type==='shot'&&e.sourceId===r.id))
})
