import test from 'node:test'
import assert from 'node:assert/strict'
import {ControlGame} from '../src/control.js'
import {rng} from '../src/map.js'
import {RECRUITS,RESOURCES,RANKS,COMPANY_SIZE,flow,replacement,shotCost,CAMP_RADIUS,AMMO_CAP} from '../src/control-rules.js'
import {CAPTURE_RADIUS,CAPTURE_SECONDS} from '../src/control-map.js'
import {frontYaw,mapTransform,mapTarget,toggleFront} from '../src/control-camera.js'
import {coverPoint,coverSide,coverAlong} from '../src/cover-geometry.js'
import {firingLane} from '../src/combat-range.js'
import {distance,centre} from '../src/range-tactics.js'
import {livingCrew,positionCrew} from '../src/range-crew.js'
import {applyFrame} from '../src/duel-client.js'
import {frame} from '../tools/duel-rooms.mjs'
const make=()=>new ControlGame({startingSupply:false,bots:[false,false],random:rng(135)})
const run=(g,seconds,hz=30)=>{
  for(let i=0;i<Math.round(seconds*hz)&&!g.rangeResult;i++)g.tick(1/hz)
}
function place(g,group,x,z){
  group.forEach((u,i)=>{
    g.clearOrder(u)
    Object.assign(u,{x,homeX:x,z:z+i-(group.length-1)/2,homeZ:z+i-(group.length-1)/2,silent:true})
    if(u.crew)positionCrew(u,g.time,0)
  })
}
const keys=group=>group.map(u=>u.id)
test('control map is symmetric with neutral depots, connected paths, hills, cover and mirrored camps',()=>{
  const g=make(),m=g.map
  assert.ok(m.width*m.height>2*320*280&&m.nodes.length>=400)
  assert.equal(m.cover.length,22)
  assert.equal(m.houses.length,12)
  assert.equal(m.shelters.length,34)
  assert.ok(!m.cover.some(c=>c.id.startsWith('bank')))
  for(const [x,z] of [[148,287],[144,44],[232,184],[130,193]]){
    assert.ok(g.nav.free(x,z)&&g.nav.free(m.width-x,m.height-z))
  }
  assert.ok(g.points.length>=16&&g.points.every(p=>p.owner===null))
  assert.deepEqual(new Set(g.points.filter(p=>p.resource!=='victory').map(p=>p.resource)),new Set(Object.keys(RESOURCES).filter(k=>k!=='men')))
  assert.equal(g.units.length,0)
  for(const p of g.points){
    assert.ok(g.points.every(q=>p===q||distance(p,q)>75))
    assert.ok(g.points.some(q=>q.x===m.width-p.x&&q.z===m.height-p.z&&q.resource===p.resource))
    assert.ok(g.nav.free(p.x,p.z))
    for(const b of g.camps)assert.ok(g.nav.path(g.gate(b.team),p.x,p.z).length)
  }
  assert.ok(m.groundY(120,179)>5)
  assert.ok(g.camps.every(b=>b.hp>0))
})
test('both seats can put their own camp below the enemy and return to the original angle',()=>{
  const {map}=make()
  for(const seat of [0,1]){
    const [own,foe]=seat?[map.foe,map.home]:[map.home,map.foe]
    const sign=seat?-1:1
    const view={map,yaw:0,x:own.x+sign*32,z:own.z-sign*25,sy:.83,span:79,sees:()=>true,update(){}}
    assert.ok(toggleFront(view,seat))
    const c=Math.cos(view.yaw),s=Math.sin(view.yaw)
    const right=p=>(p.x-view.x)*c-(p.z-view.z)*s
    const down=p=>((p.x-view.x)*s+(p.z-view.z)*c)*view.sy
    assert.ok(Math.abs(right(own)-right(foe))<1e-8)
    assert.ok(down(own)>0&&down(own)<view.span*.32&&down(foe)<0)
    assert.equal(toggleFront(view,seat),false)
    assert.equal(view.yaw,0)
  }
})
test('map clicks recover the same world locations after rotation and skip empty corners',()=>{
  const {map}=make()
  for(const yaw of [0,frontYaw(map,0),frontYaw(map,1),.8,-1.56,3.4,Math.PI/2]){
    const m=mapTransform(map,yaw)
    for(const {x,z} of [...map.points,map.home,map.foe]){
      const u=(m.a*x-m.b*z+m.tx)/480,v=(m.b*x+m.a*z+m.ty)/420
      assert.ok(u>0&&u<1&&v>0&&v<1)
      assert.ok(distance(mapTarget(map,m,u,v),{x,z})<1e-8)
    }
  }
  assert.equal(mapTarget(map,mapTransform(map,frontYaw(map)),.02,.02),null)
})
test('one rank uses either side of a wall, with no protection beyond its ends',()=>{
  const g=make(),m=g.map,foot=g.muster(0,'musketeer')
  const dx=m.foe.x-m.home.x,dz=m.foe.z-m.home.z
  const frontal=m.cover.filter(c=>Math.abs(c.nx*dx+c.nz*dz)/Math.hypot(dx,dz)>=Math.cos(Math.PI/12))
  assert.ok(frontal.length>=m.cover.length*.75&&frontal.length<m.cover.length)
  assert.ok(m.cover.filter(c=>c.d>=24).length>=m.cover.length/2)
  assert.ok(m.cover.some(c=>c.d<=10))
  for(const c of m.cover){
    assert.ok(m.cover.some(b=>b.x===m.width-c.x&&b.z===m.height-c.z&&b.nx===c.nx&&b.nz===c.nz))
    const end=coverPoint(c,0,c.d/2-.6)
    assert.ok(m.blocked(end.x,end.z))
    assert.ok(!g.nav.free(end.x,end.z))
    for(const side of [-1,1]){
      const click=coverPoint(c,side*1.2,2)
      const {layout}=g.previewOrder(keys(foot),click.x,click.z)
      assert.equal(layout?.cover,c,c.id)
      assert.equal(layout.side,side)
      assert.equal(layout.points.length,COMPANY_SIZE)
      assert.ok(layout.points.every(p=>p.row===0))
      assert.ok(layout.points.every(p=>Math.abs(coverSide(c,p.x,p.z)-side*(c.w/2+1))<1e-6))
      assert.ok(layout.points.some(p=>p.protectedSlot))
      for(const p of layout.points){
        assert.ok(g.nav.free(p.x,p.z))
        assert.ok(coverSide(c,p.x,p.z)*side>c.w/2)
        const offset=coverAlong(c,p.x,p.z)
        const shot=d=>firingLane(coverPoint(c,d,offset),p,null,[c]).multiplier
        const safe=Math.abs(offset)<=c.d/2-.4
        assert.equal(p.protectedSlot,safe)
        assert.equal(shot(-side*15),safe?c.protection:1)
        assert.equal(shot(side*15),1)
      }
    }
  }
  const fence=m.cover.find(c=>c.id.startsWith('fence'))
  const goal=coverPoint(fence,-1)
  g.orderSquads(keys(foot),goal.x,goal.z)
  for(const u of foot){
    assert.equal(u.rangeCover.group.cover,fence)
    assert.ok(Math.abs(Math.sin(u.rangeFacing)-fence.nx)<1e-7&&Math.abs(Math.cos(u.rangeFacing)-fence.nz)<1e-7)
  }
})
test('the capture circle includes the ten metre boundary and excludes units just outside',()=>{
  const g=make(),p=g.points[0],a=g.muster(0,'musketeer'),b=g.muster(1,'pikeman')
  assert.equal(CAPTURE_RADIUS,10)
  place(g,a,p.x-10.01,p.z)
  g.capture(1)
  assert.equal(p.progress,0)
  place(g,a,p.x-10,p.z)
  g.capture(6)
  assert.equal(p.progress,.5)
  place(g,b,p.x,p.z+9.9)
  g.capture(1)
  assert.ok(p.contested)
  assert.equal(p.progress,.5)
})
test('capture is timed, disputed, retained after leaving, then neutralised before changing hands',()=>{
  const g=make(),p=g.points[0],base=g.rates(0)
  const a=g.muster(0,'musketeer'),b=g.muster(1,'jaeger')
  place(g,a,p.x,p.z)
  run(g,6)
  assert.equal(p.owner,null);assert.ok(Math.abs(p.progress-.5)<1e-6)
  place(g,b,p.x-4,p.z)
  run(g,5)
  assert.ok(p.contested);assert.ok(Math.abs(p.progress-.5)<1e-6)
  place(g,b,181,147)
  run(g,CAPTURE_SECONDS/2)
  assert.equal(p.owner,0)
  assert.equal(g.rates(0)[p.resource],base[p.resource]+RESOURCES[p.resource].bonus)
  place(g,a,130,160);run(g,10)
  assert.equal(p.owner,0)
  place(g,b,p.x,p.z);run(g,6)
  assert.equal(p.owner,null);assert.equal(g.rates(0)[p.resource],base[p.resource])
  run(g,12)
  assert.equal(p.owner,1)
})
test('manpower ignores flags and falls with standing companies, equipment and per-soldier prices match each arm',()=>{
  assert.equal(flow(5,[],0).men,81)
  assert.equal(flow(7,[],0).men,63)
  assert.equal(flow(10,[],0).men,40)
  const g=make()
  g.points.forEach(p=>p.owner=0)
  assert.equal(g.rates(0).men,g.rates(1).men)
  for(const [key,{cost}] of Object.entries(RECRUITS)){
    const n=key==='fieldgun'?9:COMPANY_SIZE
    assert.ok(replacement(key).men<cost.men/n)
    if(key==='pikeman')assert.ok(replacement(key).armor&&replacement(key).blades)
    else if(key!=='fieldgun')assert.ok(replacement(key).firearms)
  }
  const initial={...g.stock[0]}
  assert.equal(initial.ammo,8*COMPANY_SIZE)
  assert.equal(AMMO_CAP,12*COMPANY_SIZE)
  assert.equal(initial.firearms,2*RECRUITS.musketeer.cost.firearms)
  for(const role of ['pikeman','musketeer','jaeger','grenadier']){
    const {men,...gear}=RECRUITS[role].cost
    for(const [key,count] of Object.entries(gear))assert.equal(count,replacement(role)[key]*21)
  }
  assert.equal(g.recruit(0,'jaeger'),'')
  assert.equal(g.stock[0].men,initial.men-RECRUITS.jaeger.cost.men)
  assert.equal(g.stock[0].firearms,initial.firearms-RECRUITS.jaeger.cost.firearms)
  assert.ok(g.recruit(0,'musketeer'))
  assert.equal(g.cancelRecruit(0),'')
  assert.deepEqual(g.stock[0],initial)
  g.stock[0].armor=0
  assert.ok(g.recruit(0,'pikeman'))
  assert.equal(g.stock[0].blades,initial.blades)
})
test('same-type companies leave the camp separately and receive independent orders for either player',()=>{
  const g=make()
  for(const team of [0,1])for(let i=0;i<2;i++)assert.equal(g.recruit(team,'musketeer'),'')
  run(g,9)
  assert.equal(g.units.length,0)
  run(g,1)
  assert.ok(g.units.every(u=>distance(u,g.camps[u.team])<12&&u.formation==='column'&&u.look==='next'&&u.task==='move'))
  run(g,10)
  for(const team of [0,1]){
    const [a,b]=g.army(team),p=g.points[team?7:0]
    assert.equal(a.length,COMPANY_SIZE);assert.equal(b.length,COMPANY_SIZE)
    assert.notEqual(a[0].rangeSquad,b[0].rangeSquad)
    assert.equal(g.squadSelection([a[0].id],team).length,COMPANY_SIZE)
    assert.equal(g.squadSelection([a[0].id],1-team).length,0)
    assert.ok(g.command(1-team,{action:'order',ids:keys(a),x:p.x,z:p.z}))
    assert.equal(g.command(team,{action:'order',ids:[a[0].id],x:p.x,z:p.z}),'')
  }
  run(g,46)
  for(const team of [0,1]){
    const [a,b]=g.army(team),p=g.points[team?7:0]
    assert.equal(p.owner,team);assert.ok(distance(centre(a),p)<CAPTURE_RADIUS)
    assert.ok(distance(centre(b),g.camps[team])<CAMP_RADIUS)
  }
})
test('a visible round uses the actual lead and does not follow a turning target',()=>{
  const g=make(),a=g.muster(0,'musketeer'),b=g.muster(1,'grenadier')
  place(g,a,38,92);place(g,b,55,92)
  g.random=()=>0
  const t=b[0]
  Object.assign(t,{anim:'walk',speed:4,angle:0})
  g.strike(a[0],t)
  const shot=g.events.find(e=>e.type==='shot'),flight=g.inFlight[0]
  assert.equal(shot.targetZ,t.z+shot.duration*t.speed*.88)
  t.z+=3;t.angle=Math.PI
  assert.equal(shot.targetZ,flight.targetZ)
  assert.equal(shot.targetX,flight.targetX)
  assert.equal(shot.launchedAt+shot.duration,flight.time)
})
test('an aborted or dry volley does not overspend and bayonets still work without powder',()=>{
  const g=make(),a=g.muster(0,'musketeer'),b=g.muster(1,'grenadier'),s=g.stock[0]
  place(g,a,38,92);place(g,b,55,92)
  s.ammo=3
  for(const [i,u] of a.entries())g.strike(u,b[i])
  assert.equal(s.ammo,0);assert.equal(g.shots[0],3)
  g.strike(a[0],b[0]);assert.equal(g.shots[0],3)
  assert.deepEqual(g.events.filter(e=>e.type==='muzzle').map(e=>e.sourceId),keys(a.slice(0,3)))
  assert.deepEqual(a.filter(u=>u.rangeLastShot===g.time).map(u=>u.id),keys(a.slice(0,3)))
  place(g,b,39,92);const hp=b[0].hp
  g.toggleBayonets([a[0].id]);g.strike(a[0],b[0])
  assert.ok(b[0].hp<hp);assert.equal(s.ammo,0)
  g.stock[1].ammo=5
  assert.ok(g.command(1,{action:'grenade',ids:keys(b),x:38,z:92}))
  assert.equal(g.stock[1].ammo,5)
  g.stock[1].ammo=6
  assert.equal(g.command(1,{action:'grenade',ids:keys(b),x:38,z:92}),'')
  assert.equal(g.stock[1].ammo,0)
})
test('mixed army upkeep is identical for player and bot and never leaves less than 40 per minute',()=>{
  const g=new ControlGame({bots:[false,true],random:rng(71)})
  // Let the economy run without the bot placing additional orders.
  g.nextBot=Infinity
  for(const team of [0,1]){
    assert.equal(g.rates(team).men,119)
    assert.equal(g.recruit(team,'musketeer'),'')
    assert.equal(g.rates(team).men,119)
    g.cancelRecruit(team)
    for(const role of ['musketeer','pikeman','jaeger','grenadier','hussar','reiter','cuirassier'])g.muster(team,role)
    assert.equal(g.rates(team).men,56)
    g.muster(team,'fieldgun')
    assert.equal(g.rates(team).men,53)
    for(const role of ['medic','evac'])g.muster(team,role)
    assert.equal(g.rates(team).men,49)
  }
  g.muster(1,'pikeman')
  g.muster(1,'supply')
  assert.equal(g.rates(1).men,40)
  const start=g.stock.map(s=>s.men)
  run(g,6,10)
  for(const team of [0,1]){
    const rate=team===0?49:40
    assert.ok(Math.abs(g.stock[team].men-start[team]-rate/10)<1e-6)
    const client=make()
    applyFrame(client,JSON.parse(JSON.stringify({...frame(g,team),events:[]})),team)
    assert.equal(client.rates(0).men,rate)
  }
})
test('supplies count only uncontested points and split ticks at unlocks',()=>{
  const points=Object.keys(RESOURCES).filter(k=>k!=='men').map(resource=>({resource,owner:1}))
  points.push({resource:'blades',owner:1,contested:true})
  assert.deepEqual(flow(5,points,0,0),{men:81,firearms:3.5,blades:2,armor:2,ammo:18,guns:5,horses:.5})
  assert.deepEqual(flow(7,points,1,600),{men:63,firearms:6,blades:4.5,armor:4,ammo:32,guns:4.25,horses:.55})
  assert.equal(flow(0,points,1,301,2).horses,.65)
  assert.equal(flow(0,points,0,601,2).guns,4)
  const g=make()
  run(g,1200,5)
  for(const stock of g.stock){
    for(const [k,n] of Object.entries({men:3120,firearms:112,blades:61,armor:61,ammo:AMMO_CAP,guns:80,horses:12}))
      assert.ok(Math.abs(stock[k]-n)<1e-6,k)
  }
})
test('artillery is gated until ten minutes, even with both foundries, and rounds cost ammunition',()=>{
  const g=make()
  g.points.filter(p=>p.resource==='guns').forEach(p=>p.owner=1)
  run(g,599,5)
  assert.ok(g.stock[0].guns<50&&g.stock[1].guns<75)
  g.stock[1].guns=100
  assert.match(g.recruit(1,'fieldgun'),/10:00/)
  run(g,1,5)
  assert.ok(Math.abs(g.stock[0].guns-50)<1e-6)
  assert.match(g.recruit(0,'fieldgun'),/Пушки/)
  run(g,1000,5)
  assert.ok(Math.abs(g.stock[0].guns-100)<1e-6);assert.equal(g.stock[0].ammo,AMMO_CAP)
  assert.equal(g.recruit(0,'fieldgun'),'')
  const gun=g.guns[0]
  assert.equal(livingCrew(gun).length,3)
  const before=g.stock[0].ammo
  g.fireGun(gun,{x:52,z:352})
  assert.equal(g.stock[0].ammo,before-shotCost(gun))
  g.stock[0].ammo=0;g.fireGun(gun,{x:52,z:352});assert.equal(g.inFlight.length,1)
})
test('the three guns stay after their crew dies and either side can reman them',()=>{
  const g=make(),guns=g.muster(1,'fieldgun'),gun=guns[0]
  place(g,guns,40,92)
  for(const team of [0,1]){
    const group=g.muster(team,team?'jaeger':'pikeman')
    place(g,group,32,92)
    g.hit(gun,group[0],9999)
    for(const u of guns.flatMap(m=>m.crew))g.hit(u,group[0],9999)
    run(g,.4)
    assert.equal(gun.abandoned,true)
    assert.equal(g.rates(1-team).men,126)
    assert.equal(g.rates(team).men,117)
    assert.equal(g.guns.length,3)
    assert.ok(g.get(gun.id))
    assert.equal(g.command(team,{action:'order',ids:keys(group),x:40,z:92,target:gun.id}),'')
    run(g,5)
    assert.equal(gun.abandoned,false)
    assert.equal(gun.team,team)
    assert.equal(g.rates(team).men,114)
    assert.equal(livingCrew(gun).length,3)
    assert.equal(g.army(team).find(q=>q[0].rangeSquad===group[0].rangeSquad).length,COMPANY_SIZE-9)
    for(const m of gun.crew)assert.equal(m.parentId,gun.id)
    for(const u of group)if(g.get(u.id))g.hit(u,gun,999)
  }
})
test('only actual enemy HP lost counts towards the five promotions and their combat bonuses',()=>{
  const g=make(),a=g.muster(0,'musketeer'),c=g.companies.get(a[0].rangeSquad)
  const shot={squad:c.key,rank:0,type:'musketeer',team:0}
  g.hit(g.camps[1],shot,500)
  g.hit(a[1],shot,15)
  assert.equal(c.xp,0)
  assert.deepEqual(RANKS,[0,900,1900,3000,4200,5600])
  let enemies=[]
  function inflict(points){
    while(points>0){
      if(!enemies.length)enemies=g.muster(1,'pikeman')
      const target=enemies.pop()
      target.hp=Math.min(target.hp,points)
      points-=target.hp
      g.hit(target,shot,999)
    }
  }
  for(let rank=1;rank<RANKS.length;rank++){
    inflict(RANKS[rank]-RANKS[rank-1]-1)
    assert.equal(c.rank,rank-1)
    assert.equal(c.xp,RANKS[rank]-1)
    inflict(1)
    assert.equal(c.rank,rank)
    assert.ok(a.every(u=>u.rank===rank&&u.accuracy===.72+rank*.02))
  }
  const defenders=g.muster(1,'pikeman'),[target]=defenders
  g.form(a,null,false);g.form(defenders,null,false)
  g.hit(target,a[0],40)
  assert.equal(target.maxHp-target.hp,50)
  g.hit(a[0],target,40)
  assert.equal(a[0].maxHp-a[0].hp,34)
  assert.equal(c.xp,5600)
  assert.equal(c.rank,5)
  assert.equal(g.events.filter(e=>e.type==='dispatch'&&e.text.includes('ветеранство')).length,5)
})
test('retreat locks out orders, heals casualties and pays for replacements without erasing veterans',()=>{
  const g=make(),a=g.muster(0,'musketeer'),b=g.muster(1,'pikeman'),c=g.companies.get(a[0].rangeSquad)
  place(g,a,55,180);place(g,b,210,160)
  for(const u of b.slice(0,3))g.hit(u,a[0],999)
  assert.equal(c.rank,0)
  for(const u of b.slice(3,10))g.hit(u,a[0],999)
  assert.equal(c.rank,1)
  assert.ok(a.every(u=>u.rank===1&&u.accuracy>.72))
  for(const u of a.slice(0,3))g.hit(u,b[11],999)
  g.hit(a[4],b[11],38)
  run(g,.5)
  const s=g.stock[0],start={...s},rates=g.rates(0)
  assert.equal(g.retreat(0,keys(a)),'')
  assert.ok(g.command(0,{action:'order',ids:keys(a),x:140,z:81}))
  run(g,55)
  const group=g.army(0)[0],cost=replacement(c.role)
  assert.equal(group.length,COMPANY_SIZE)
  assert.ok(group.every(u=>u.hp===u.maxHp&&!u.retreating&&u.rank===1&&u.accuracy===.74&&distance(u,g.camps[0])<19))
  assert.equal(g.records[0].replaced,3)
  for(const k of ['firearms','men'])assert.ok(Math.abs(s[k]-(start[k]+rates[k]*55/60-cost[k]*3))<.01)
  assert.equal(g.command(0,{action:'order',ids:keys(group),x:40,z:90}),'')
  assert.ok(group.every(u=>u.task==='move'))
})
test('one surviving gunner can retreat for paid replacement crew with the same veteran rank',()=>{
  const g=make(),[gun]=g.muster(0,'fieldgun')
  place(g,g.guns,55,g.camps[0].z-58)
  const shot={squad:gun.rangeSquad,rank:0,team:0,type:'fieldgun'}
  for(const u of g.muster(1,'jaeger').slice(0,15))g.hit(u,shot,999)
  assert.equal(gun.rank,1)
  for(const man of g.guns.flatMap(u=>u.crew).slice(0,8))g.hit(man,{type:'pikeman',team:1},999)
  const start={x:gun.x,z:gun.z}
  g.retreat(0,[gun.id]);run(g,85)
  const crew=g.army(0)[0]
  assert.ok(distance(centre(crew),g.camps[0])<18)
  assert.ok(gun.abandoned&&distance(gun,start)<.01)
  assert.equal(crew.length,9)
  assert.ok(crew.every(u=>u.rank===1&&u.type==='gunner'&&!u.parentId))
  assert.equal(g.records[0].replaced,8)
})
for(const role of ['pikeman','musketeer','grenadier']){
  test(role+' squad pursues the escaping gun crew while the battery stays behind',()=>{
    const g=make(),guns=g.muster(1,'fieldgun'),group=g.muster(0,role)
    const crew=guns.flatMap(m=>m.crew)
    place(g,guns,188,31);place(g,group,181,31)
    if(role!=='pikeman')g.command(0,{action:'bayonet',ids:keys(group)})
    // Make gunners march after a voluntary dismount. Pursuit must target
    // the men who actually left the pieces, even when their IDs split.
    assert.equal(g.command(1,{action:'retreat',ids:[guns[0].id]}),'')
    for(const man of crew)man.retreating=false
    assert.equal(g.command(1,{action:'order',ids:[crew[0].id],x:270,z:31,mode:'move'}),'')
    assert.equal(g.command(0,{action:'order',ids:keys(group),x:188,z:31,target:crew[0].id}),'')
    const hits=new Map()
    for(let i=0;i<30*78&&crew.some(m=>m.hp>0);i++){
      g.tick(1/30)
      for(const e of g.events.splice(0))if(e.type==='pike'||e.type==='bayonet'){
        assert.ok(crew.some(m=>m.id===e.targetId))
        hits.set(e.sourceId,(hits.get(e.sourceId)??0)+1)
      }
    }
    assert.ok(crew.some(m=>m.x>190))
    assert.ok([...hits.values()].some(n=>n>=2))
    assert.ok(guns.every(m=>m.x===188&&m.hp===m.maxHp&&m.abandoned))
    assert.ok(crew.every(m=>!m.hp))
    run(g,.5)
    assert.ok(group.every(u=>!u.rangeAttack))
  })
}
test('stopping pursuit during a pike thrust cancels the strike and lets the crew escape',()=>{
  const g=make(),group=g.muster(0,'pikeman'),guns=g.muster(1,'fieldgun')
  place(g,guns,208,31);place(g,group,201,31)
  for(const u of group)u.silent=true
  const crew=guns.flatMap(u=>u.crew)
  g.command(1,{action:'retreat',ids:[guns[0].id]})
  g.command(0,{action:'order',ids:keys(group),x:crew[0].x,z:crew[0].z,target:crew[0].id})
  for(let i=0;i<30*12&&!group.some(u=>u.windup>0);i++)g.tick(1/30)
  assert.ok(group.some(u=>u.windup>0))
  const hp=crew.map(m=>m.hp)
  g.command(0,{action:'order',ids:keys(group),x:0,z:0,mode:'stop'})
  assert.ok(group.every(u=>u.windup===0&&!u.strikeId))
  run(g,.22)
  assert.deepEqual(crew.map(m=>m.hp),hp) // the original thrust was cancelled
  run(g,6)
  assert.ok(group.every(u=>!u.rangeAttack&&distance(u,centre(crew))>8))
  assert.ok(crew.every(m=>m.hp>0)) // adjacent pikes can still defend themselves after Stop
})
test('a camp repairs after 15 quiet seconds, pauses on renewed damage and never revives',()=>{
  const g=make(),a=g.muster(0,'pikeman'),b=g.camps[1],home=g.camps[0]
  g.muster(1,'jaeger')
  g.hit(b,a[0],1400)
  const damaged=b.hp
  run(g,14.9)
  assert.equal(b.hp,damaged)
  run(g,3)
  assert.equal(b.hp,damaged+30)
  g.hit(b,a[0],60)
  const again=b.hp
  run(g,14)
  assert.equal(b.hp,again)
  g.hit(home,{team:1,type:'fieldgun'},10000)
  run(g,80)
  assert.equal(home.hp,0)
  assert.equal(g.get(home.id),undefined)
  assert.equal(b.hp,b.maxHp)
})
test('a slow gun still besieging the camp prevents repairs between shots',()=>{
  const g=make(),[gun]=g.muster(0,'fieldgun'),b=g.camps[1]
  // Keep the last gunner outside the two forward garrisons' musket range.
  place(g,[gun],b.x-32,b.z+32)
  for(const m of gun.crew.slice(1))g.hit(m,{team:1,type:'pikeman'},999)
  assert.equal(g.command(0,{action:'order',ids:[gun.id],x:b.x,z:b.z,target:b.id}),'')
  run(g,6)
  const damaged=b.hp
  assert.ok(damaged<b.maxHp)
  run(g,24)
  assert.equal(b.hp,damaged)
  g.command(0,{action:'order',mode:'stop',ids:[gun.id],x:gun.x,z:gun.z})
  g.command(0,{action:'silence',ids:[gun.id]})
  run(g,18)
  assert.ok(b.hp>damaged)
})
test('destroying only a camp or only an army does not end play, abandoned guns never block victory',()=>{
  const g=make(),a=g.muster(0,'pikeman'),[gun]=g.muster(1,'fieldgun')
  run(g,.5);assert.equal(g.rangeResult,'')
  g.hit(g.camps[1],a[0],150000);run(g,.5)
  assert.equal(g.rangeResult,'');assert.ok(g.recruit(1,'jaeger'));assert.ok(g.retreat(1,[gun.id]))
  for(const man of g.guns.flatMap(u=>u.crew))g.hit(man,a[0],999)
  run(g,.5)
  assert.equal(g.winner,0);assert.equal(g.rangeResult,'Победа');assert.equal(g.guns.length,3)
  const t=g.time;run(g,2);assert.equal(g.time,t)
})
test('both clients see their own army as blue, with identical geometry, capture, crew and ending',()=>{
  const g=make(),client=make()
  g.muster(0,'musketeer')
  const [gun]=g.muster(1,'fieldgun')
  for(let wave=0;wave<5;wave++)for(const u of g.muster(0,'musketeer'))g.hit(u,gun,999)
  run(g,.5)
  g.points[0].owner=1
  const sync=()=>applyFrame(client,JSON.parse(JSON.stringify({...frame(g,1),events:[]})),1)
  sync()
  assert.equal(client.points[0].owner,0)
  assert.equal(client.camps[0].id,g.camps[1].id)
  assert.equal(client.get(gun.id).team,0);assert.equal(client.army(0).length,1)
  assert.equal(gun.speed,0)
  assert.equal(client.army(0)[0].length,3)
  assert.equal(client.get(gun.id).speed,gun.speed)
  assert.equal(livingCrew(client.get(gun.id)).length,3)
  assert.equal(client.get(gun.id).rank,5)
  assert.equal(client.companies.get(gun.rangeSquad).xp,5600)
  assert.ok(livingCrew(client.get(gun.id)).every(u=>u.rank===5))
  g.winner=1;g.rangeResult='Поражение';sync()
  assert.equal(client.rangeResult,'Победа')
})
test('AI takes supplies, withdraws hurt infantry, restores them and storms an undefended camp',()=>{
  // Start without the free batteries to exercise training and the original
  // elimination objective against an undefended camp.
  const g=new ControlGame({random:rng(123),startingSupply:false})
  for(const team of [0,1])g.muster(team,'supply')
  g.points=g.points.filter(p=>p.resource!=='victory')
  run(g,72,15)
  assert.ok(g.points.some(p=>p.owner===1))
  const group=g.army(1).find(([u])=>!u.crew)
  for(const u of group.slice(0,11))g.hit(u,{type:'musketeer',team:0},999)
  run(g,2,15)
  assert.ok(group.at(-1).retreating)
  run(g,480,15)
  assert.ok(g.records[1].replaced>=11)
  // The camp now survives the first infantry wave. The bot must train
  // artillery after the ten-minute gate and bring it to the siege.
  assert.ok(g.camps[0].hp>0)
  run(g,1400,15)
  assert.ok(g.guns.some(u=>u.team===1&&u.rangeLastShot>600))
  assert.equal(g.winner,1)
})

test('the bot scouts a defended camp and gets the starting battery into action on the flank',()=>{
  const g=new ControlGame({random:rng(123)})
  // Keep the opposing battery active. The score clock would end an
  // uncontested match before either side needs to storm the camp.
  g.points=g.points.filter(p=>p.resource!=='victory')
  const guns=g.guns.filter(u=>u.team===1)
  run(g,72,15)
  const infantry=g.army(1).find(([u])=>!u.crew)
  for(const u of infantry.slice(0,11))g.hit(u,{type:'musketeer',team:0},999)
  run(g,980,15)
  assert.ok(guns.some(u=>u.rangeLastShot>0&&distance(u,g.camps[0])<65))
  assert.equal(g.camps[0].hp,0)
  assert.equal(g.winner,1)
})
