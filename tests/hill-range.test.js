import {positionCrew} from '../src/range-crew.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import * as Three from 'three'
import {CombatRange,RANGE_ACCURACY,RANGE_COVER,ASSAULT_HILL,hillHeight,occupiedStance,terrainBlocks} from '../src/combat-range.js'
import {RangeGunView} from '../src/range-gun-view.js'
const [log,bank]=RANGE_COVER
const time=(g,t)=>{for(let i=0;i<Math.round(t*60);i++)g.tick(1/60)}
// A seeded roll, so a battle plays out the same way every time.
const rolls=seed=>{let s=seed>>>0;return()=>((s=(s*1664525+1013904223)>>>0)/4294967296)}
const living=(g,team,type)=>g.units.filter(u=>u.team===team&&u.type===type)

test('the hill fields veteran pikemen on both sides, one battery and red musketeers in cover',()=>{
  const g=new CombatRange('hill',()=>0)
  const shot=living(g,0,'musketeer').filter(u=>!u.variant),pikes=living(g,0,'pikeman'),guns=g.units.filter(u=>u.type==='fieldgun'),
    red=living(g,1,'musketeer'),reserve=living(g,1,'pikeman')
  assert.equal(shot.length,8);assert.equal(pikes.length,8);assert.equal(guns.length,3);assert.equal(red.length,8);assert.equal(reserve.length,8)
  assert.deepEqual(g.rangeInitial,[44,16])
  assert.ok(shot.every(u=>u.look==='next'&&u.accuracy===RANGE_ACCURACY))
  assert.ok(guns[0].team===0&&guns[0].look===undefined)
  // The pikemen are the engine's own, on open ground; a click on one resolves to his squad alone.
  assert.ok([...pikes,...reserve].every(u=>u.look==='next'&&u.variant==='veteran'&&!u.rangeCover&&g.nav.free(u.x,u.z)))
  assert.ok([...shot,...red,...guns].every(u=>u.variant===undefined))
  // Blue pikemen stand on the musketeers' northern flank, clear of the gun at z 45.
  assert.ok(Math.min(...pikes.map(u=>u.z))>Math.max(...shot.map(u=>u.z))+2)
  assert.deepEqual(g.squadSelection([pikes[3].id]),pikes.map(u=>u.id))
  assert.deepEqual(g.squadSelection([shot[3].id]),shot.map(u=>u.id))
  assert.ok(red.every(u=>u.look==='next'&&u.rangeCover?.group.cover===log))
  assert.equal(red.filter(u=>occupiedStance(u)==='kneel').length,8)
  // The red reserve waits behind the musketeers, on the crest, facing the blue side.
  assert.ok(Math.min(...reserve.map(u=>u.x))>Math.max(...red.map(u=>u.x))+2&&reserve.every(u=>Math.abs(u.angle+Math.PI/2)<1e-9))
  assert.ok(reserve.every(u=>hillHeight(u.x,u.z)>=hillHeight(log.x,log.z)-.05),'the reserve is not on the crest')
  assert.ok(red.every(u=>g.map.groundY(u.x,u.z)>g.map.groundY(guns[0].x,guns[0].z)+3.0))
  const centre=ASSAULT_HILL
  assert.ok(g.nav.free(centre.x-12,centre.z))
  assert.ok(terrainBlocks({x:48,z:57},{x:112,z:57},g.map.groundY))
})

for(const variant of ['jaeger','grenadier'])test('eight blue '+variant+'s move, fire and take casualties as their own squad',()=>{
  const g=new CombatRange('hill',()=>.97),squad=g.units.filter(u=>u.variant===variant)
  const muskets=g.units.filter(u=>u.rangeSquad==='0:musketeer'),red=living(g,1,'musketeer')[0]
  const gun=g.units.find(u=>u.type==='fieldgun')
  for(const u of g.guns)u.cd=1000
  assert.equal(squad.length,8)
  assert.ok(squad.every(u=>u.team===0&&u.type==='musketeer'&&u.look==='next'&&(variant==='jaeger'?u.accuracy>RANGE_ACCURACY:u.accuracy<RANGE_ACCURACY)))
  assert.ok(squad.every(u=>u.rangeSquad==='0:'+variant&&g.nav.free(u.x,u.z)))
  if(variant==='jaeger'){
    assert.ok(squad.every(u=>u.z>gun.z+3&&u.z<Math.min(...muskets.map(m=>m.z))-2))
  }else{
    assert.ok(squad.every(u=>u.x<Math.min(...muskets.map(m=>m.x))-3))
    assert.ok(squad.every(u=>g.units.every(v=>v===u||Math.hypot(v.x-u.x,v.z-u.z)>1)))
  }
  const ids=squad.map(u=>u.id)
  assert.deepEqual(g.squadSelection([ids[2]]),ids)
  g.orderSquads([ids[2]],63,51)
  assert.ok(squad.every(u=>u.task==='move'&&u.rangeMarch.length===8))
  const otherShooters=living(g,0,'musketeer').filter(u=>u.variant!==variant)
  assert.ok(otherShooters.every(u=>u.task==='idle'))
  g.orderSquads([ids[3]],red.x,red.z,red.id)
  assert.ok(squad.every(u=>u.rangeAttack.members.includes(red.id)))
  assert.ok(otherShooters.every(u=>!u.rangeAttack))
  time(g,17)
  assert.ok(g.events.some(e=>e.type==='shot'&&ids.includes(e.sourceId)))
  g.hit(squad[0],red,squad[0].hp)
  time(g,1/60)
  assert.equal(g.rangeBodies.find(u=>u.id===ids[0]).variant,variant)
  assert.deepEqual(g.squadSelection([ids[1]]),ids.slice(1))
})

test('the non-hill scenarios use the current musketeer on both teams',()=>{
  for(const scenario of ['free','open','fallen','bank','defence','reserve','continue']){
    const g=new CombatRange(scenario,()=>0)
    const blue=g.units.filter(u=>!u.team&&u.type!=='fieldgun'),red=g.units.filter(u=>u.team===1)
    assert.equal(blue.length,scenario==='continue'?4:8,scenario)
    assert.ok(blue.every(u=>u.type==='musketeer'&&u.look==='next'),scenario)
    assert.ok(red.length>0&&red.every(u=>u.look==='next'&&u.type==='musketeer'),scenario)
  }
})

test('the bare assault also uses veteran pikemen against the red musketeers',()=>{
  const bare=new CombatRange('hill',()=>0,'pikeman').units
  const pikes=bare.filter(u=>u.type==='pikeman')
  assert.equal(pikes.length,8);assert.ok(pikes.every(u=>!u.team&&u.look==='next'&&u.variant==='veteran'))
  assert.ok(!bare.some(u=>u.type==='musketeer'&&(!u.team||u.team===1&&u.x>82)))
})

test('fallen pikemen keep their model and team for the death animation',()=>{
  const g=new CombatRange('hill',()=>0)
  for(const team of [0,1]){
    const u=living(g,team,'pikeman')[0]
    g.hit(u,living(g,1-team,'musketeer')[0],u.hp)
  }
  time(g,1/60)
  assert.deepEqual(g.rangeBodies.map(u=>[u.team,u.type,u.look,u.variant]),[
    [0,'pikeman','next','veteran'],[1,'pikeman','next','veteran']
  ])
})

test('the red reserve joins a fight for the log instead of watching it',()=>{
  const g=new CombatRange('hill',rolls(12)),pikes=living(g,0,'pikeman'),red=living(g,1,'musketeer'),reserve=living(g,1,'pikeman'),
    posts=new Map(reserve.map(u=>[u.id,{x:u.x,z:u.z}]))
  g.orderSquads([pikes[2].id],red[0].x,red[0].z,red[0].id)
  const strikes=new Set()
  for(let i=0;i<60*30;i++){
    g.tick(1/60)
    for(const e of g.events.splice(0))if(e.type==='pike'&&e.team!==0)strikes.add(e.sourceId)
  }
  // Blue pikemen at the log are fighting the musketeers the reserve stands behind.
  assert.ok(reserve.some(u=>Math.hypot(u.x-posts.get(u.id).x,u.z-posts.get(u.id).z)>1.5),'the reserve kept its posts')
  assert.ok(strikes.size>=3,'reserve pikemen who struck: '+strikes.size)
})

test('a pikeman at his post joins a clinch beside him, strikes, and walks back when it is over',()=>{
  const g=new CombatRange('hill',()=>0)
  const guard=g.units.find(u=>u.team&&u.type==='pikeman'),foe=g.units.find(u=>!u.team&&u.type==='pikeman'),
    red=g.units.find(u=>u.team&&u.type==='musketeer'),post={x:102.3,z:120}
  for(const gun of g.guns)gun.cd=1000
  g.vacateCover(red)
  // A blue pikeman and the musketeer he is fighting, well away from everyone else.
  Object.assign(red,{x:95,z:120,homeX:95,homeZ:120});Object.assign(foe,{x:95.8,z:120,homeX:95.8,homeZ:120})
  Object.assign(guard,post,{homeX:post.x,homeZ:post.z})
  // Beyond the reach of his pike and nobody fighting: the post holds.
  assert.equal(g.enemy(guard),null)
  red.rangeDaggerTarget=foe.id
  assert.equal(g.enemy(guard),foe);assert.equal(guard.rangeSupport,foe.id)
  // Told to stand fast, he holds.
  guard.rangeHold=true
  assert.equal(g.enemy(guard),null);assert.equal(guard.rangeSupport,null)
  guard.rangeHold=false
  let struck=false,farthest=0,back=null
  for(let i=0;i<60*20;i++){
    g.tick(1/60)
    for(const e of g.events.splice(0))if(e.type==='pike'&&e.sourceId===guard.id&&e.targetId===foe.id)struck=true
    if(g.get(foe.id))farthest=Math.max(farthest,Math.hypot(guard.x-post.x,guard.z-post.z))
    // An idle soldier keeps within three metres of his post; that is where the engine leaves him.
    else if(guard.task==='idle'&&Math.hypot(guard.x-post.x,guard.z-post.z)<=3.05){back=true;break}
  }
  assert.ok(struck&&farthest>3.5,'the guard never came to the fight: '+farthest.toFixed(2))
  assert.ok(back,'the guard did not return to his post: '+guard.x.toFixed(1)+','+guard.z.toFixed(1)+' '+guard.task)
})

test('with pikemen on both sides a red attack still ends in a result',()=>{
  const g=new CombatRange('hill',rolls(14))
  g.setAdvance()
  let frames=0
  while(!g.rangeResult&&frames<60*420){
    g.tick(1/60);g.events.length=0;frames++
    for(const u of g.units)assert.ok(Number.isFinite(u.x+u.z)&&g.nav.free(u.x,u.z)||u.rangeCover,'unit '+u.id+' left the field')
  }
  assert.equal(g.rangeResult,'Синие победили')
})

test('front positions hug both covers while rear positions remain in reserve',()=>{
  const g=new CombatRange('free',()=>0),ids=g.units.filter(u=>!u.team).map(u=>u.id)
  for(const cover of [log,bank]){
    for(const dx of [-1,1]){
      const layout=g.coverLayout(ids,cover.x+dx,cover.z,cover.id)
      const front=layout.points.filter(p=>p.row===0),rear=layout.points.filter(p=>p.row===1)
      assert.equal(front.length,5);assert.equal(rear.length,3)
      for(const p of front){
        const gap=Math.abs(p.x-cover.x)-cover.w/2
        assert.ok(gap>=.34&&gap<.95)
        assert.equal(occupiedStance(p),cover.stance)
      }
    }
  }
})

test('same selected cannon refuses to move but can fire at a visible hill target, recoil, reload and fire again',()=>{
  const g=new CombatRange('hill',()=>0)
  const u=g.units.find(u=>u.type==='fieldgun')
  const start=[u.x,u.z]
  for(const m of g.guns)m.silent=true
  g.order([u.id],53,42);time(g,1)
  assert.deepEqual([u.x,u.z],start)
  const foe=g.units.find(t=>t.team&&!g.lane(u,t).blocked)
  assert.ok(foe)
  g.order([u.id],foe.x,foe.z,foe.id)
  time(g,6)
  assert.ok(Number.isFinite(u.rangeLastShot))
  assert.ok(foe.hp<foe.maxHp&&u.cd>0)
  // Jaegers can now fire independently while the gun is still reloading.
  const shots=()=>g.events.filter(e=>e.type==='shot'&&e.sourceId===u.id).length
  const first=shots();time(g,5);assert.equal(shots(),first)
  time(g,11);assert.ok(shots()>first)
})

test('pikemen move and close to melee without adding a musket shot',()=>{
  const g=new CombatRange('hill',()=>0,'pikeman'),u=g.units.find(o=>o.type==='pikeman'),t=g.units.find(o=>o.team)
  for(const e of g.units)e.cd=45
  u.cd=0
  g.vacateCover(t)
  Object.assign(u,{x:49,z:46,homeX:49,homeZ:46})
  Object.assign(t,{x:53,z:46,homeX:53,homeZ:46})
  g.order([u.id],t.x,t.z,t.id)
  time(g,4)
  assert.ok(t.hp<t.maxHp||!g.get(t.id))
  assert.equal(g.shots[0],0)
  assert.ok(g.events.some(e=>e.type==='pike'))
})

test('the graphical gun emits exactly three crew actors, changes pose on move and reload',()=>{
  const scene=new Three.Scene(),view=new RangeGunView(Three,scene)
  const u=new CombatRange('hill').guns[0]
  let actors=view.sync([u],0,.16,()=>0)
  assert.equal(actors.length,3)
  assert.equal(new Set(actors.map(o=>o.id)).size,3)
  u.anim='walk';u.z=5;positionCrew(u,1,.16);actors=view.sync([u],1,.16,()=>0)
  assert.ok(actors.every(o=>o.anim==='walk'&&o.crewPhase==='push'))
  u.anim='attack';u.rangeLastShot=2;u.cd=8.2;positionCrew(u,4.5,1);actors=view.sync([u],4.5,.16,()=>0)
  assert.ok(actors.every(o=>o.crewPhase==='clean'))
  assert.ok(view.muzzleFor(u.id).toArray().every(Number.isFinite))
  view.dispose()
})
