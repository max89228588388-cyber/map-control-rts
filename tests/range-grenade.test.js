import test from 'node:test'
import assert from 'node:assert/strict'
import {CombatRange} from '../src/combat-range.js'
import {GRENADE, grenadeStatus, throwGrenade, launchGrenade, grenadePoint} from '../src/range-grenade.js'

const target={x:68,z:73}
function setup(){
  const g=new CombatRange('battle',()=>.999)
  g.redAdvance=false
  for(const u of g.units){g.clearOrder(u,true);u.silent=true;u.cd=100}
  const squad=key=>g.units.filter(u=>u.rangeSquad===key)
  const blue=squad('0:grenadier')
  return {g,blue,ids:blue.map(u=>u.id),red:squad('1:grenadier'),others:squad('0:musketeer')}
}
function place(g,u,x,z){
  u.x=x;u.z=z;g.clearOrder(u,true)
}
test('three distinct throwers per company, range checked before spending the 60 second cooldown',()=>{
  const {g,ids,others,red}=setup()
  const {origin}=grenadeStatus(g,ids)
  assert.equal(grenadeStatus(g,[others[0].id,red[0].id]),null)
  assert.ok(throwGrenade(g,[],target))
  assert.ok(throwGrenade(g,ids,{x:origin.x+16.01,z:origin.z}))
  assert.equal(g.inFlight.length,0)
  assert.equal(throwGrenade(g,[others[0].id,ids[0]],{x:origin.x+16,z:origin.z}),'')
  const [shot]=g.inFlight
  assert.equal(g.inFlight.length,3)
  assert.equal(new Set(g.inFlight.map(p=>p.attackerId)).size,3)
  assert.deepEqual([shot.targetX,shot.targetZ],[origin.x+16,origin.z])
  assert.ok(g.inFlight[1].targetZ>origin.z+3&&g.inFlight[2].targetZ<origin.z-3)
  assert.ok(ids.includes(shot.attackerId))
  assert.equal(grenadeStatus(g,ids).remaining,60)
  g.tick(0)
  assert.equal(grenadeStatus(g,ids).remaining,60)
  const survivor=ids.find(id=>id!==shot.attackerId)
  g.get(shot.attackerId).hp=0
  g.time=59.99
  assert.ok(throwGrenade(g,[survivor],target))
  assert.equal(g.inFlight.length,3)
  g.time=60
  assert.equal(throwGrenade(g,[survivor],target),'')
})

test('the fuse starts on landing and splash hits current occupants equally on either team',()=>{
  const {g,ids,blue,red}=setup()
  const p={...target}
  place(g,red[0],p.x,p.z)
  launchGrenade(g,blue.at(-1),p)
  const [shot]=g.inFlight
  p.x+=10
  const ground=g.map.groundY
  assert.deepEqual(grenadePoint(shot,ground,shot.release),shot.origin)
  assert.ok(grenadePoint(shot,ground,(shot.release+shot.land)/2).y>shot.origin.y)
  assert.deepEqual(grenadePoint(shot,ground,shot.land),{...target,y:ground(target.x,target.z)+.11})
  assert.ok(Math.abs(shot.time-shot.land-1.15)<1e-8)
  g.tick(shot.land+.001)
  assert.equal(g.events.filter(e=>e.type==='grenadeLand').length,1)
  g.tick(1.14)
  assert.equal(red[0].hp,red[0].maxHp)
  place(g,red[0],74,73)
  place(g,red[1],69,73)
  place(g,blue[0],67,73)
  place(g,blue[1],68,76)
  place(g,red[2],68,77.1)
  g.tick(.01)
  assert.equal(g.inFlight.length,0)
  assert.equal(g.events.filter(e=>e.type==='grenadeImpact').length,1)
  assert.equal(red[0].hp,red[0].maxHp)
  assert.equal(red[2].hp,red[2].maxHp)
  assert.equal(blue[0].maxHp-blue[0].hp,49)
  assert.equal(red[1].maxHp-red[1].hp,49)
  assert.equal(blue[1].maxHp-blue[1].hp,19)
})

test('a grenade dropped underfoot endangers its thrower too',()=>{
  const {g,ids,blue}=setup()
  assert.equal(throwGrenade(g,ids,blue[0]),'')
  const [shot]=g.inFlight
  assert.equal(shot.attackerId,blue[0].id)
  g.tick(shot.time+.001)
  assert.equal(blue[0].hp,Math.max(0,blue[0].maxHp-GRENADE.damage))
})

test('advancing infantry reacts after landing but cannot clear all three blasts before detonation',()=>{
  const {g,ids,red}=setup()
  for(const [i,u] of red.entries())place(g,u,70,73+(i-3.5)*1.2)
  throwGrenade(g,ids,target)
  const [shot]=g.inFlight
  g.time=shot.land+.74
  g.redAdvance=true
  g.nextTactics=shot.time+.01
  g.tick(.01)
  assert.ok(red.every(u=>!u.dodgeUntil))
  g.tick(.06)
  const lastBlast=Math.max(...g.inFlight.map(q=>q.time))
  assert.ok(red.every(u=>u.dodgeUntil===lastBlast&&u.task==='move'))
  g.nextTactics=g.time
  while(g.time<shot.time)g.tick(1/60)
  while(g.inFlight.some(u=>u.type==='grenade'))g.tick(1/60)
  assert.ok(red.some(u=>u.hp<u.maxHp))
})

for(const team of [0,1])test('a scattered musket ball hits one occupant of its landing cell regardless of team '+team,()=>{
  for(const friendly of [true,false]){
    const g=new CombatRange('open',()=>.999)
    const [source,ally]=g.units.filter(u=>u.team===team)
    const [aim,enemy]=g.units.filter(u=>u.team!==team)
    const victim=friendly?ally:enemy
    place(g,source,52,30)
    place(g,aim,66,30)
    g.strike(source,aim)
    const [shot]=g.inFlight
    assert.equal(shot.hit,false)
    assert.ok(shot.targetZ>aim.z+1)
    // A second soldier overlaps the edge from the next cell. The occupant
    // of the actual landing cell has priority even when slightly farther away.
    place(g,friendly?enemy:ally,65.82,31.5)
    place(g,victim,66.48,31.98)
    assert.equal(g.nav.cell(victim.x,victim.z),g.nav.cell(shot.targetX,shot.targetZ))
    assert.ok(Math.hypot(victim.x-shot.targetX,victim.z-shot.targetZ)>victim.radius)
    g.tick(shot.time+.001)
    assert.equal(victim.maxHp-victim.hp,source.damage)
    assert.equal(aim.hp,aim.maxHp)
    assert.equal(g.events.filter(e=>e.type==='hit').length,1)
    assert.equal(g.hits[team],1)
  }
})
