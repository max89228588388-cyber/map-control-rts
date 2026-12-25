import test from 'node:test'
import assert from 'node:assert/strict'
import {CombatRange,gunRoundPoint,gunImpactPoint,gunDispersion,RANGE_GUN_BLAST_RADIUS as blast} from '../src/combat-range.js'

function range(random){
  const g=new CombatRange('hill',random),gun=g.units.find(u=>u.type==='fieldgun'),blue=g.units.find(u=>!u.team&&u!==gun)
  const reds=g.units.filter(u=>u.team)
  for(const u of g.units){g.vacateCover(u);u.cd=100}
  bluesAway(g)
  Object.assign(gun,{x:24,z:35,homeX:24,homeZ:35})
  reds.forEach((u,i)=>Object.assign(u,{x:49,z:35+i*5,homeX:49,homeZ:35+i*5}))
  return {g,gun,blue,reds}
}
function bluesAway(g){
  g.units.filter(u=>!u.team).forEach((u,i)=>Object.assign(u,{x:12+i,z:15,homeX:12+i,homeZ:15}))
}
function rolls(...values){let i=0;return ()=>values[i++%values.length]}
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)

test('dispersion samples a disk around the aim point and grows with range',()=>{
  const {g,gun,reds:[t]}=range()
  const r=gunDispersion(gap(gun,t))
  assert.ok(gunDispersion(10)<r&&r<gunDispersion(43))
  for(let i=0;i<8;i++){
    const a=i/8*Math.PI*2,p=gunImpactPoint(gun,t,g.map,rolls(i/8,.25))
    assert.ok(Math.abs(p.x-t.x-Math.cos(a)*r/2)<1e-9)
    assert.ok(Math.abs(p.z-t.z-Math.sin(a)*r/2)<1e-9)
  }
  for(const q of [.1,.6,.99])assert.ok(gap(gunImpactPoint(gun,t,g.map,rolls(.39,q)),t)<r)
})

test('the rendered arc starts at the muzzle and ends at the actual ground impact',()=>{
  const {g,gun,reds:[t]}=range(rolls(.13,.85))
  g.strike(gun,t)
  const shot=g.events.find(e=>e.type==='shot'),ground=g.map.groundY
  const origin={x:gun.x+.89,z:gun.z,y:ground(gun.x,gun.z)+1.1}
  const flight={...shot,origin}
  assert.deepEqual(gunRoundPoint(flight,ground,0),origin)
  assert.deepEqual(gunRoundPoint(flight,ground,1),{x:shot.targetX,z:shot.targetZ,y:ground(shot.targetX,shot.targetZ)+.13})
  assert.ok(gunRoundPoint(flight,ground,.5).y>origin.y+1)
  assert.notEqual(shot.targetX,t.x)
})

test('splash resolves on arrival, with falloff, including allies but excluding targets outside the blast',()=>{
  const {g,gun,blue,reds:[t,close,edge,out]}=range(rolls(.125,.84))
  g.strike(gun,t)
  const [s]=g.inFlight,x=s.targetX,z=s.targetZ
  Object.assign(t,{x:x+8,z}) // original target moves away; not a homing shot
  Object.assign(close,{x:x+.1,z})
  Object.assign(edge,{x,z:z+blast-.25})
  Object.assign(out,{x,z:z+blast+.45})
  Object.assign(blue,{x:x-.75,z})
  g.tick(s.time-.025)
  assert.ok([t,close,edge,out,blue].every(u=>u.hp===u.maxHp))
  assert.ok(!g.events.some(e=>e.type==='gunImpact'))
  g.tick(.03)
  assert.ok(close.maxHp-close.hp>edge.maxHp-edge.hp && edge.hp<edge.maxHp)
  assert.ok([t,out].every(u=>u.hp===u.maxHp))
  assert.ok(blue.hp<blue.maxHp)
  assert.equal(g.hits[0],1)
  assert.equal(g.inFlight.length,0)
  const impact=g.events.filter(e=>e.type==='gunImpact')
  assert.equal(impact.length,1)
  assert.deepEqual([impact[0].x,impact[0].z],[x,z])
})

test('a shell hitting empty ground still explodes where it landed and counts as a miss',()=>{
  const {g,gun,reds:[t]}=range(rolls(.33,.86))
  g.strike(gun,t)
  const [shot]=g.inFlight
  t.x+=8
  g.tick(shot.time+.01)
  assert.equal(g.misses[0],1)
  assert.equal(g.hits[0],0)
  assert.equal(g.events.filter(e=>e.type==='gunImpact').length,1)
  assert.equal(g.events.filter(e=>e.type==='hit').length,0)
})
