import test from 'node:test'
import assert from 'node:assert/strict'
import {makeReviewActors,REVIEW_YAW} from '../src/range-review.js'
import {CombatRange} from '../src/combat-range.js'

test('review shows only the current infantry alongside the three original roles without changing the game',()=>{
  const range=new CombatRange('hill')
  const snapshot=()=>range.units.map(u=>[u.id,u.type,u.x,u.z,u.look,u.variant])
  const before=snapshot()
  const lineup=makeReviewActors({time:0})
  assert.deepEqual(lineup.map(u=>u.type),['worker','guard','archer','musketeer','musketeer','musketeer','musketeer','pikeman'])
  assert.deepEqual(lineup.slice(3).map(u=>u.variant),[undefined,'jerkin','jaeger','grenadier','veteran'])
  assert.ok(lineup.slice(3).every(u=>u.look==='next'&&u.painted))
  assert.equal(range.units.filter(u=>u.variant==='veteran').length,16)
  assert.equal(lineup.filter(u=>u.highlight).length,1)
  assert.equal(new Set(lineup.map(u=>u.team)).size,1)
  assert.ok(lineup.every(u=>u.id<0&&!range.get(u.id)))
  assert.deepEqual(snapshot(),before)
})

test('running in the studio keeps both uniforms in step without a shot or attack',()=>{
  for(const variant of [undefined,'jerkin','jaeger','grenadier','veteran']){
    const review={textures:true,variant,mode:'run',turn:1}
    const pair=makeReviewActors({...review,time:0})
    const later=makeReviewActors({...review,time:3})
    assert.deepEqual(pair,later)
    assert.ok(pair.every(u=>u.anim==='walk'&&u.speed>3&&u.running&&!u.cd&&!u.windup&&u.rangeLastShot==null))
    assert.equal(pair[0].poseId,pair[1].poseId)
  }
})

test('wide view spaces labels out and the drills show marching, aim and reload',()=>{
  const close=makeReviewActors({time:0})
  const wide=makeReviewActors({time:0,wide:true})
  const width=a=>Math.abs(a[4].x-a[0].x)/Math.cos(REVIEW_YAW)
  assert.ok(width(wide)>2*width(close))
  for(const compact of [false,true]){
    assert.ok(makeReviewActors({time:1,mode:'drill'},compact).every(o=>o.anim==='walk'))
    assert.ok(makeReviewActors({time:2.31,mode:'drill'},compact).slice(3).every(o=>o.anim==='attack'&&o.windup>0&&o.cd===0))
    // The musketeers reload for the rest of the cooldown; the pikener already aims
    // again — his blows come every 1.95 s.
    const drill=makeReviewActors({time:4,mode:'drill'},compact)
    assert.ok(drill.filter(u=>u.type==='musketeer').every(o=>o.anim==='attack'&&o.windup===0&&o.cd>0))
    assert.ok(drill.filter(u=>u.type==='pikeman').every(u=>u.anim==='attack'&&u.windup>0&&u.cd===0))
    const resting=makeReviewActors({time:2.8,mode:'drill'},compact).filter(u=>u.type==='pikeman')
    assert.ok(resting.every(u=>u.windup===0&&u.cd>0))
  }
})

for(const variant of [undefined,'jerkin','jaeger','grenadier','veteran'])test((variant??'musketeer')+' texture comparison keeps both regiments synchronized',()=>{
  for(const team of [0,1])for(const turn of [0,1,2,3])for(const time of [0,1,2.31,4,11.8]){
    for(const options of [{},{detail:true},{wide:true}]){
      const pair=makeReviewActors({textures:true,variant,mode:'drill',team,turn,time,...options},true,6)
      assert.equal(pair.length,2)
      const [a,b]=pair
      assert.notEqual(a.id,b.id)
      assert.ok(!a.painted&&b.painted)
      assert.ok(pair.every(u=>u.review&&u.team===team&&u.type===(variant==='veteran'?'pikeman':'musketeer')&&u.look==='next'&&u.variant===variant))
      for(const k of ['poseId','angle','anim','windup','cd','rangeLastShot'])assert.equal(a[k],b[k])
      const profile=variant!=='veteran'&&turn%2===1
      const spacing=options.wide?8:options.detail?1.04:profile?3.12:1.72
      assert.ok(Math.abs(Math.hypot(a.x-b.x,a.z-b.z)-spacing)<1e-6)
    }
  }
})
