import test from 'node:test'
import assert from 'node:assert/strict'
import {CombatRange,occupiedStance,shotAccuracy} from '../src/combat-range.js'
import {bearing,centre,distance,gunSight,inGunArc,reachFrom,squads} from '../src/range-tactics.js'

const rolls=seed=>()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296)
const squad=(g,role,team=0)=>g.units.filter(u=>u.rangeSquad===team+':'+role&&!u.parentId)
const ids=units=>units.map(u=>u.id)
function run(g,seconds){
  for(let i=0;i<Math.round(seconds*60)&&!g.rangeResult;i++)g.tick(1/60)
}
function position(u,x,z){
  Object.assign(u,{x,z,homeX:x,homeZ:z})
}
function duel(role,count,spacing,seed=3){
  const g=new CombatRange('battle',rolls(seed))
  const blue=squad(g,role).slice(0,count),red=squad(g,'jaeger',1)
  g.redAdvance=false
  for(const u of g.units)if(!blue.includes(u)&&!red.includes(u))g.hit(u,red[0],u.hp)
  for(const group of [blue,red])group.forEach((u,i)=>position(u,46+spacing*u.team,30+(i-(group.length-1)/2)*1.14))
  g.tick(1/60);g.events.length=0
  return {g,blue,red}
}
test('two armed sides have the same five formations, guns and three-man crews',()=>{
  const g=new CombatRange('battle')
  assert.deepEqual(g.rangeInitial,[44,44])
  for(const team of [0,1]){
    const side=g.units.filter(u=>u.team===team)
    assert.equal(squads(side).length,5)
    assert.ok(side.every(u=>g.nav.free(u.x,u.z)))
    for(const role of ['jaeger','musketeer','grenadier','pikeman'])assert.equal(squad(g,role,team).length,8)
    assert.equal(squad(g,'fieldgun',team).length,3)
    assert.ok(squad(g,'fieldgun',team).every(u=>u.crew.length===3))
  }
})
test('the drag preview matches assigned slots, angle and actual facing after a march around cover',()=>{
  const g=new CombatRange('battle',()=>.99)
  g.redAdvance=false
  const team=squad(g,'musketeer')
  for(const u of g.units)u.cd=300
  for(const [x,z,angle] of [[74,65,1.05],[62,55,-1.74],[49,46,0]]){
    const {points}=g.previewOrder(ids(team),x,z,null,angle)
    assert.equal(points.length,8)
    assert.ok(points.every((p,i)=>i===0||Math.abs(distance(p,points[i-1])-1.14)<1e-6))
    g.orderSquads([team[0].id],x,z,null,'auto',null,angle)
    for(const p of points){
      const u=g.get(p.id)
      assert.deepEqual([u.goalX,u.goalZ,u.rangeFacing],[p.x,p.z,p.angle])
    }
    run(g,20)
    for(const p of points){
      const u=g.get(p.id)
      assert.ok(g.nav.free(u.x,u.z)&&distance(p,u)<.3,'missed position '+u.id+' by '+distance(p,u))
      assert.ok(Math.cos(u.angle-angle)>.999)
    }
  }
})
test('multiple squads never share deployment slots, including at a map edge',()=>{
  const g=new CombatRange('battle')
  const all=ids(g.units.filter(u=>!u.team&&!u.parentId))
  for(const p of [[80,70,.5],[2,2,-1.1],[68,65,Math.PI/2]]){
    const {points}=g.previewOrder(all,p[0],p[1],null,p[2])
    assert.equal(points.length,32)
    assert.equal(new Set(ids(points)).size,32)
    for(const point of points)assert.ok(g.nav.free(point.x,point.z)&&points.every(q=>q===point||distance(point,q)>1))
  }
})
test('an uphill assault forms across the target, never detouring to the house',()=>{
  const g=new CombatRange('hill',()=>.99)
  const team=squad(g,'musketeer'),enemy=squad(g,'pikeman',1)[0]
  g.orderSquads([team[0].id],enemy.x,enemy.z,enemy.id)
  const first=new Map()
  for(let i=0;i<60*16;i++){
    g.tick(1/60)
    assert.ok(team.every(u=>u.z<66&&u.z>50))
    for(const e of g.events.splice(0))if(e.type==='shot'&&team.some(u=>u.id===e.sourceId)&&!first.has(e.sourceId))first.set(e.sourceId,g.time)
  }
  assert.equal(first.size,8)
  assert.ok(Math.max(...first.values())-Math.min(...first.values())<1.8)
  assert.ok(team.every(u=>distance(u,u.rangeSlot)<.3))
})
test('a long approach past the fence and fallen tree ends in a single volley',()=>{
  const g=new CombatRange('battle',()=>.98),team=squad(g,'musketeer')
  g.redAdvance=false
  const target=squad(g,'musketeer',1)[0],shots=new Map()
  for(const u of g.units)if(!team.includes(u))u.cd=300
  g.orderSquads([team[0].id],target.x,target.z,target.id)
  for(let i=0;i<60*28&&shots.size<team.length;i++){
    g.tick(1/60)
    for(const e of g.events.splice(0))if(e.type==='shot'&&!shots.has(e.sourceId))shots.set(e.sourceId,g.time)
  }
  assert.equal(shots.size,8)
  assert.ok(Math.max(...shots.values())-Math.min(...shots.values())<.5)
  assert.ok(team.every(u=>shots.has(u.id)&&distance(u,u.rangeSlot)<.25))
})
test('each outdoor cover has reachable slots on both sides and only protects across the obstacle',()=>{
  const g=new CombatRange('battle'),team=squad(g,'musketeer')
  for(const cover of g.map.cover.filter(c=>c.id!=='house')){
    assert.equal(g.nav.free(cover.x,cover.z),false)
    for(const sign of [-1,1]){
      const {points}=g.coverLayout(ids(team),cover.x+sign,cover.z,cover.id)
      assert.equal(points.length,8)
      assert.ok(points.every(p=>g.nav.free(p.x,p.z)&&Math.sign(p.x-cover.x)===sign))
      const p=points[4],fire=x=>g.lane({x,z:p.z},p)
      assert.equal(fire(cover.x-6*sign).multiplier,cover.protection,cover.id)
      assert.equal(fire(cover.x+5*sign).multiplier,1,cover.id)
    }
  }
})
test('a cover order has a firing side and a bayonet order gets soldiers back on their feet',()=>{
  const g=new CombatRange('battle',()=>.98),team=squad(g,'grenadier')
  g.redAdvance=false
  for(const gun of g.guns)gun.silent=true
  g.orderSquads([team[0].id],67,81,null,'auto','trees68')
  run(g,14)
  assert.ok(team.every(u=>u.rangeCover&&distance(u,u.rangeCover.slot)<.3&&occupiedStance(u)==='kneel'))
  g.toggleBayonets([team[2].id])
  assert.ok(team.every(u=>occupiedStance(u)==='stand'))
  const red=squad(g,'jaeger',1)[0]
  g.orderSquads([team[1].id],red.x,red.z,red.id)
  assert.ok(team.every(u=>!u.rangeCover&&u.bayonet&&u.task==='attack'))
  g.orderSquads([team[1].id],0,0,null,'stop')
  assert.ok(team.every(u=>!u.rangeAttack&&u.task==='idle'))
})
test('focus fire from cover keeps assigned places even when the target withdraws',()=>{
  const g=new CombatRange('battle',()=>.99),blue=squad(g,'grenadier'),red=squad(g,'musketeer',1)
  g.redAdvance=false
  for(const u of g.units)if(!blue.includes(u))u.cd=300
  g.orderSquads([blue[0].id],67,81,null,'auto','trees68')
  run(g,14)
  const slots=blue.map(u=>u.rangeCover.slot)
  red.forEach((u,i)=>position(u,76,77+i*1.14))
  g.orderSquads([blue[0].id],76,77,red[0].id)
  run(g,1)
  assert.equal(g.shots[0],8)
  assert.ok(blue.every((u,i)=>u.rangeCover?.slot===slots[i]&&occupiedStance(u)==='kneel'))
  red.forEach((u,i)=>position(u,120,77+i*1.14))
  run(g,2)
  assert.ok(blue.every((u,i)=>!u.rangeAttack&&u.rangeCover?.slot===slots[i]&&distance(u,slots[i])<.25))
})
test('elevation changes firearm range, not pike reach, and a reverse slope masks the gun',()=>{
  const g=new CombatRange('battle')
  const top={x:80,z:50},bottom={x:53,z:50}
  for(const u of [squad(g,'musketeer')[0],g.guns[0]]){
    assert.ok(reachFrom(g.map,u,top,bottom)>u.range+2)
    assert.ok(reachFrom(g.map,u,bottom,top)<u.range-2)
  }
  const p=squad(g,'pikeman')[0]
  assert.equal(reachFrom(g.map,p,top,bottom),p.range)
  const gun=g.guns[0]
  position(gun,60,57)
  const shadow={x:95,z:57}
  assert.ok(g.lane(gun,shadow).blocked)
  assert.ok(gunSight(g,gun,bearing(gun,shadow)).spans.every(s=>s.far<distance(gun,shadow)))
})
test('a deployed gun respects its arc and a direct order traverses it to a new bearing',()=>{
  const g=new CombatRange('battle',()=>.99),gun=g.guns[0],foe=squad(g,'jaeger',1)[0]
  g.redAdvance=false
  position(gun,45,25);position(foe,45,37)
  for(const u of g.units)if(u!==gun)u.cd=100
  assert.ok(!inGunArc(gun,foe))
  run(g,2)
  assert.equal(gun.rangeLastShot,-Infinity)
  g.orderSquads([gun.id],foe.x,foe.z,foe.id)
  run(g,22)
  assert.ok(inGunArc(gun,foe)&&Number.isFinite(gun.rangeLastShot))
})
test('a gun keeps its loaded round if its target leaves the sector during aim',()=>{
  const g=new CombatRange('battle',()=>.99),gun=g.guns[0],target=squad(g,'jaeger',1)[0]
  g.redAdvance=false
  for(const u of g.units)if(u!==gun)u.cd=300
  position(gun,24,24);position(target,43,24)
  run(g,.5)
  assert.ok(gun.windup>0)
  position(target,24,40)
  run(g,1)
  assert.ok(!gun.windup&&gun.cd<=0)
  assert.equal(gun.rangeLastShot,-Infinity)
  position(target,43,24)
  run(g,2)
  assert.equal(g.shots[0],1)
})
test('jaegers shoot farther and more accurately, but muskets win a sustained firefight',()=>{
  const {g,blue,red}=duel('musketeer',8,20)
  assert.ok(red[0].range>blue[0].range)
  assert.ok(shotAccuracy(red[0],blue[0])>shotAccuracy(blue[0],red[0]))
  assert.ok(red[0].damage>blue[0].damage)
  run(g,120)
  assert.equal(g.rangeResult,'Синие победили')
})
for(const role of ['musketeer','grenadier'])test('four '+role+'s with bayonets rout a full jaeger line in close combat',()=>{
  for(const seed of [11,27,39]){
    const {g,blue,red}=duel(role,4,3,seed)
    g.toggleBayonets([blue[0].id])
    g.orderSquads([blue[0].id],red[0].x,red[0].z,red[0].id)
    run(g,26)
    assert.equal(g.rangeResult,'Синие победили')
    assert.equal(g.shots[0],0)
    assert.ok(g.events.some(e=>e.type==='bayonet'))
  }
})
test('changing weapons during an attack cancels the primed shot and retains the target squad',()=>{
  const {g,blue,red}=duel('musketeer',8,15)
  const u=blue[0],t=red[0]
  g.orderSquads([u.id],t.x,t.z,t.id)
  run(g,.15)
  assert.ok(blue.some(q=>q.windup>0))
  g.toggleBayonets([u.id])
  assert.ok(blue.every(q=>q.bayonet&&!q.windup&&q.rangeAttack.members.includes(t.id)))
  run(g,.35)
  assert.equal(g.shots[0],0)
  g.toggleBayonets([u.id])
  run(g,3)
  assert.ok(g.shots[0]>0)
})
test('a full engagement finishes with a covered line and a timed counterattack',()=>{
  const g=new CombatRange('battle',rolls(11))
  for(const [role,x,z,cover] of [['jaeger',67,50,'rocks68'],['musketeer',67,65,'fence68'],['grenadier',67,81,'trees68'],['pikeman',65,72]]){
    g.orderSquads([squad(g,role)[0].id],x,z,null,'auto',cover)
  }
  run(g,17)
  assert.ok(g.shots.every(n=>n>0))
  assert.ok(g.covered[0]>0)
  g.toggleBayonets(ids(g.units.filter(u=>!u.team)))
  // Suppress the grenadiers opposite the counterattack before leaving cover.
  const front=squad(g,'grenadier',1)[3]
  g.orderSquads([g.guns[0].id],front.x,front.z,front.id)
  assert.ok(g.guns.filter(u=>!u.team).every(u=>u.battery.point?.id===front.id))
  run(g,6)
  for(let i=0;i<45&&!g.rangeResult;i++){
    for(const group of squads(g.units.filter(u=>!u.team&&!u.parentId&&!u.abandoned))){
      if(group.some(u=>u.rangeAttack))continue
      const targets=g.units.filter(u=>u.team&&!u.abandoned&&u.type!=='gunner')
      const p=centre(group)
      const t=targets.sort((a,b)=>distance(a,p)-distance(b,p))[0]
      if(t)g.orderSquads(ids(group),t.x,t.z,t.id)
    }
    run(g,3)
  }
  assert.equal(g.rangeResult,'Синие победили')
  assert.ok(g.hits.every(n=>n>0))
  assert.ok(g.units.every(u=>Number.isFinite(u.x+u.z)))
})
