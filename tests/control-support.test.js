import test from 'node:test'
import assert from 'node:assert/strict'
import {ControlGame} from '../src/control.js'
import {SUPPORT,MAX_COMPANIES,COMPANY_SIZE} from '../src/control-rules.js'
import {rearArea,safeRoute,CART_CAPACITY,RECOVERY} from '../src/control-medical.js'
import {controlBot} from '../src/control-bot.js'
import {centre,distance,offset} from '../src/range-tactics.js'
import {GUN} from '../src/battery.js'
import {livingCrew,positionCrew} from '../src/range-crew.js'
import {applyFrame} from '../src/duel-client.js'
import {frame} from '../tools/duel-rooms.mjs'

const make=(roll=.1)=>new ControlGame({startingSupply:false,bots:[false,false],random:()=>roll})
function run(g,seconds){
  for(let i=0;i<Math.round(seconds*30);i++){g.tick(1/30);g.events.length=0}
}
function place(g,u,x,z){
  g.clearOrder(u)
  Object.assign(u,{x,z,homeX:x,homeZ:z,angle:0,silent:true,goalX:x,goalZ:z})
  if(u.crew)positionCrew(u,g.time,0)
  return u
}
function line(g,team=0,x=52,z=339,role='musketeer'){
  const group=g.muster(team,role)
  group.forEach((u,i)=>place(g,u,x+(i%7-3)*1.1,z+Math.floor(i/7)*1.2))
  return group
}
const fall=(g,u)=>g.hit(u,{team:1-u.team,type:'musketeer'},999)
const order=(g,cart,p,mode='auto')=>g.command(cart.team,{ids:[cart.id],action:'order',x:p.x,z:p.z,target:p.id,mode})
const action=(g,cart,action)=>g.command(cart.team,{ids:[cart.id],action})

test('support uses the same queue and stock, even with ten combat slots committed',()=>{
  const g=make(),s=g.stock[0]
  s.men=900;s.horses=9
  for(let i=0;i<MAX_COMPANIES-1;i++)g.muster(0,'hussar')
  assert.equal(g.recruit(0,'musketeer'),'')
  assert.match(g.recruit(0,'musketeer'),/Предел/)
  const before={...s}
  for(const role of Object.keys(SUPPORT)){
    assert.equal(g.recruit(0,role),'')
    for(const [k,n] of Object.entries(SUPPORT[role].cost))assert.equal(s[k],before[k]-n)
    assert.equal(g.cancelRecruit(0),'')
    assert.deepEqual(s,before)
  }
  for(const role of Object.keys(SUPPORT))assert.equal(g.recruit(0,role),'')
  run(g,55)
  assert.equal(g.army(0).length,10)
  assert.equal(g.army(0,true).length,14)
  assert.equal(g.camps[0].queue.length,0)
  s.men=0
  assert.match(g.recruit(0,'tow'),/Людские/)
})

test('carts have upkeep and can be destroyed, but cannot fight or capture',()=>{
  const g=make(),p=g.points[0],income=g.rates(0).men
  const [cart]=g.muster(0,'evac')
  assert.equal(g.rates(0).men,income-2)
  place(g,cart,p.x,p.z)
  order(g,cart,cart,'stop')
  run(g,14)
  assert.equal(p.owner,null)
  assert.equal(p.progress,0)
  assert.equal(g.enemy(cart),null)
  fall(g,cart)
  run(g,1)
  assert.equal(g.rates(0).men,income)
  assert.equal(g.wounded.length,0)
  assert.ok(!g.get(cart.id))
})

test('the 50% roll is made once on incapacitation, including for a gunner',()=>{
  const g=make(.49999),a=line(g),[gun]=g.muster(1,'fieldgun')
  const m=a[0],d=distance(m,g.camps[0])
  fall(g,m)
  place(g,gun,190,100)
  fall(g,gun.crew[1])
  g.random=()=>.5
  fall(g,a[1])
  run(g,.7)
  const [w,gunner]=g.wounded
  assert.equal(g.wounded.length,2)
  assert.equal(gunner.type,'gunner')
  assert.equal(livingCrew(gun).length,2)
  assert.equal(g.army(0)[0].length,COMPANY_SIZE-2)
  assert.ok(!g.get(m.id)&&g.get(w.id)===w)
  assert.deepEqual(g.selected([w.id]),[])
  assert.ok(!g.rangeBodies.some(u=>u.id===m.id))
  assert.equal(w.anim,'walk')
  run(g,11)
  assert.ok(distance(w,g.camps[0])<d-3)
  assert.ok(Number.isFinite(w.rangeDeadAt))
  assert.equal(w.task,'idle')
  assert.equal(w.hp,12)
  fall(g,w)
  run(g,.1)
  assert.ok(!g.get(w.id))
  assert.equal(g.wounded.length,1)
})

test('a standing opponent takes priority over a nearer casualty even during aim',()=>{
  const g=make(),a=line(g),b=line(g,1,52,364),u=a[3]
  place(g,b[2],52,343)
  fall(g,b[2])
  const [w]=g.wounded
  Object.assign(u,{silent:false,rangeFacing:0})
  assert.equal(g.enemy(u)?.id,w.id)
  u.focusId=u.strikeId=w.id;u.windup=.08
  const active=place(g,b[3],52,354)
  assert.equal(g.enemy(u)?.id,active.id)
  g.updateRangeUnit(u,.04)
  assert.notEqual(u.strikeId,w.id)
  assert.notEqual(u.focusId,w.id)
  place(g,active,52,380)
  u.silent=true
  assert.equal(g.enemy(u),null)
  u.silent=false
  const c=g.companies.get(u.rangeSquad),xp=c.xp
  g.resolveBullet({id:w.id,attackerId:u.id,hit:true,type:u.type,team:u.team,damage:60,
    baseDamage:60,origin:u,targetX:w.x,targetZ:w.z,squad:c.key})
  assert.equal(w.hp,0)
  assert.equal(c.xp,xp)
  assert.equal(g.wounded.filter(q=>q.hp>0).length,0)
})

test('all four orderlies walk out, treat distinct living soldiers and board again',()=>{
  const g=make(),a=line(g),[m]=g.muster(0,'medic')
  for(const u of a.slice(0,4))g.hit(u,{team:1,type:'pikeman'},45)
  fall(g,a[6])
  const low=a[0].hp
  assert.equal(order(g,m,a[1]),'')
  run(g,15)
  assert.equal(m.mode,'escort')
  assert.equal(m.staff.length,4)
  assert.equal(new Set(m.staff.filter(s=>s.treating&&!s.riding).map(s=>s.patient)).size,4)
  assert.ok(a[0].hp>low&&a[0].hp<a[0].maxHp)
  run(g,15)
  assert.ok(a.slice(0,4).every(u=>u.hp===u.maxHp))
  assert.ok(m.staff.every(s=>s.riding&&!s.patient))
  assert.equal(g.wounded.length,1)
  assert.equal(g.army(0)[0].length,20)
})

test('ambulance loads behind a victorious company, delivers, heals and returns the very same men for free',()=>{
  const g=make(),a=line(g),[cart]=g.muster(0,'evac'),h=g.hospitals[0]
  assert.ok(!g.nav.free(h.x,h.z)&&g.nav.free(h.entrance.x,h.entrance.z))
  for(const m of a.slice(0,5))fall(g,m)
  run(g,21)
  assert.equal(cart.cargo,5)
  assert.equal(g.wounded.length,0)
  assert.equal(h.reserve.length,0)
  for(let i=0;i<12&&!h.beds.length;i++)run(g,1)
  assert.equal(h.beds.length,5)
  assert.equal(h.reserve.length,0)
  assert.equal(g.records[0].rescued,5)
  assert.ok(h.beds.every(p=>p.until>g.time+RECOVERY-10&&p.squad===a[0].rangeSquad))
  run(g,RECOVERY)
  assert.equal(h.reserve.length,5)
  assert.equal(h.beds.length,0)
  const c=g.companies.get(a[5].rangeSquad),s=g.stock[0]
  for(const [i,m] of a.slice(5).entries())place(g,m,32+(i%4),373+Math.floor(i/4))
  c.nextReinforce=0
  for(const k in s)s[k]=0
  const before={...s},waiting=h.reserve[0]
  g.service()
  assert.deepEqual(s,before)
  const returned=g.army(0)[0].find(u=>u.soldierId===waiting.soldier)
  assert.ok(returned&&a.slice(0,5).some(u=>u.id===returned.soldierId))
  assert.equal(returned.rangeSquad,c.key)
  assert.equal(returned.hp,returned.maxHp)
  assert.equal(h.reserve.length,4)
  assert.equal(g.records[0].returned,1)
  assert.equal(g.army(0)[0].length,17)
})

test('auto evacuation respects the local front, danger at the patient and a newly exposed route',()=>{
  const g=make(),a=line(g),[cart]=g.muster(0,'evac')
  fall(g,a[0])
  run(g,6)
  const [w]=g.wounded
  assert.equal(cart.jobId,w.id)
  const zone=rearArea(g,0)
  assert.ok(zone.behind(w))
  assert.ok(!zone.behind({x:60,z:323}))
  assert.ok(!zone.behind({x:90,z:370}))
  const b=line(g,1,52,351,'jaeger')
  const threat=rearArea(g,0)
  assert.ok(g.canSee(0,b[1])&&threat.danger(w))
  assert.ok(!safeRoute(g,cart,w,threat))
  const old=distance(cart,g.camps[0])
  run(g,3)
  assert.ok(!cart.jobId&&!cart.cargo)
  assert.ok(distance(cart,g.camps[0])<old)
  for(const m of b)place(g,m,200,40)
  for(const m of a)m.retreating=true
  assert.ok(!rearArea(g,0).behind(w))
  const middle={behind:()=>true,danger:q=>q.z>359&&q.z<365}
  assert.ok(!middle.danger(w)&&!middle.danger(cart))
  assert.ok(!safeRoute(g,cart,w,middle))
})

test('only a direct pickup crosses an unsupported front, stop cancels, losing the cart loses its cargo',()=>{
  const g=make(),a=line(g),[cart]=g.muster(0,'evac')
  fall(g,a[0])
  for(const u of a.slice(1))place(g,u,30,369)
  run(g,15)
  const [w]=g.wounded
  assert.ok(!cart.jobId&&distance(cart,g.camps[0])<13)
  assert.equal(order(g,cart,w,'assist'),'')
  assert.equal(cart.mode,'pickup')
  assert.equal(order(g,cart,cart,'stop'),'')
  assert.equal(cart.mode,'hold')
  assert.equal(action(g,cart,'automatic'),'')
  assert.equal(cart.mode,'auto')
  order(g,cart,w)
  for(let i=0;i<14&&!cart.cargo;i++)run(g,1)
  assert.equal(cart.cargo,1)
  assert.equal(cart.mode,'home')
  fall(g,cart)
  run(g,32)
  assert.equal(g.hospitals[0].reserve.length,0)
  assert.equal(g.records[0].rescued,0)
})

test('two ambulances do not load the same patient, and each load is limited to six',()=>{
  const g=make(),a=line(g),[one]=g.muster(0,'evac'),[two]=g.muster(0,'evac')
  for(const u of a.slice(0,12))fall(g,u)
  let simultaneous=false,peak=0
  for(let n=0;n<170;n++){
    run(g,.5)
    if(one.jobId&&two.jobId){simultaneous=true;assert.notEqual(one.jobId,two.jobId)}
    peak=Math.max(peak,one.cargo,two.cargo)
    assert.ok(peak<=CART_CAPACITY)
  }
  assert.ok(simultaneous)
  assert.equal(g.records[0].rescued,12)
  assert.equal(g.hospitals[0].reserve.length,12)
})

test('a queued tow delivers the gun with all surviving gunners, including a single survivor',()=>{
  for(const n of [3,1]){
    const g=make(.8),[cart]=g.muster(0,'tow'),[gun]=g.muster(0,'fieldgun')
    for(const u of g.guns)place(g,u,38+(u.slot-1)*4.6,352)
    for(const m of gun.crew.slice(n))fall(g,m)
    const goal={x:112,z:283},crew=livingCrew(gun).map(u=>u.id)
    assert.equal(order(g,cart,gun),'')
    assert.equal(g.command(0,{action:'unlimber',ids:[cart.id],...goal,append:true}),'')
    run(g,28)
    assert.equal(cart.towing,gun.id)
    assert.equal(gun.towedBy,cart.id)
    assert.equal(g.enemy(gun),null)
    assert.ok(order(g,gun,{x:30,z:319}))
    assert.ok(distance(cart,gun)<4.4)
    run(g,100)
    assert.ok(!cart.towing&&!gun.towedBy)
    assert.ok(distance(gun,goal)<1)
    assert.deepEqual(livingCrew(gun).map(u=>u.id),crew)
    assert.ok(livingCrew(gun).every(m=>distance(m,gun)<2.5))
  }
})

test('a tow accepts only allied or neutral guns and releases on command or damage',()=>{
  const g=make(),[gun]=g.muster(0,'fieldgun'),[t]=g.muster(0,'tow'),[other]=g.muster(0,'tow')
  const [red]=g.muster(1,'fieldgun')
  for(const u of g.guns)place(g,u,(u.team?70:52)+(u.slot===0?0:u.slot===1?-4.6:4.6),339)
  place(g,t,52,341)
  assert.ok(order(g,t,red))
  assert.equal(order(g,t,gun),'')
  run(g,GUN.hitch+1.5)
  assert.equal(gun.towedBy,t.id)
  assert.ok(order(g,other,gun))
  assert.equal(action(g,gun,'release'),'')
  assert.ok(!gun.towedBy&&!t.towing)
  order(g,t,gun)
  run(g,GUN.hitch+1.5)
  assert.equal(gun.towedBy,t.id)
  fall(g,t)
  run(g,.1)
  assert.ok(!gun.towedBy&&gun.hp>0)
  assert.equal(livingCrew(gun).length,3)
  place(g,other,52,341)
  order(g,other,gun)
  run(g,GUN.hitch+1.5)
  assert.equal(gun.towedBy,other.id)
  for(const m of g.guns.filter(u=>u.team===0).flatMap(u=>u.crew))fall(g,m)
  run(g,.1)
  assert.ok(other.towing&&gun.abandoned)
  assert.equal(action(g,other,'release'),'')
  assert.equal(order(g,other,gun),'')
})

test('the two seats see their own hospital, workers, load and casualties, without enemy orders',()=>{
  const g=make(),client=make(),a=line(g,1,150,62)
  const [m]=g.muster(1,'medic'),[cart]=g.muster(1,'evac')
  place(g,cart,150,65)
  place(g,m,154,66)
  const patient=soldier=>({squad:a[0].rangeSquad,soldier})
  cart.passengers.push(patient(81),patient(82))
  g.hospitals[1].reserve.push(patient(90))
  g.hospitals[1].beds.push({...patient(91),until:21},{...patient(92),until:23})
  fall(g,a[2])
  run(g,.3)
  const [w]=g.wounded
  const copy=team=>JSON.parse(JSON.stringify({...frame(g,team),events:[]}))
  const hidden=copy(0)
  assert.ok(!hidden.units.length&&!hidden.wounded.length)
  assert.deepEqual(hidden.hospital.reserve,[])
  applyFrame(client,copy(1),1)
  assert.deepEqual(client.hospitals[0].reserve,g.hospitals[1].reserve)
  assert.deepEqual(client.hospitals[0].beds,g.hospitals[1].beds)
  assert.deepEqual(client.get(cart.id).passengers,cart.passengers)
  assert.equal(client.get(w.id).team,0)
  assert.equal(client.get(m.id).staff.length,4)
  assert.equal(client.get(cart.id).cargo,2)
  assert.equal(client.get(cart.id).team,0)
  line(g,0,150,77)
  const seen=copy(0),enemy=seen.units.find(u=>u.id===cart.id)
  assert.equal(seen.wounded[0].id,w.id)
  assert.equal(enemy.support,'evac')
  for(const key of ['cargo','passengers','mode','jobId','goalX','goalZ'])assert.ok(!(key in enemy))
  assert.ok(g.command(0,{action:'automatic',ids:[cart.id]}))
})

test('a hospital closes with the camp and wounded alone cannot hold a defeated side in play',()=>{
  const g=make(),a=line(g,1),h=g.hospitals[1]
  h.beds.push({until:1,squad:a[0].rangeSquad,soldier:9})
  h.reserve.push({squad:a[0].rangeSquad,soldier:10})
  for(const u of a)fall(g,u)
  const [cart]=g.muster(1,'evac')
  g.hit(g.camps[1],{team:0,type:'fieldgun'},9999)
  run(g,.2)
  assert.ok(!g.rangeResult)
  assert.ok(!h.beds.length&&!h.reserve.length)
  assert.ok(g.nav.free(h.x,h.z))
  fall(g,cart)
  run(g,.1)
  assert.ok(g.wounded.length>0)
  assert.equal(g.winner,0)
})

test('the bot pays for recovery and assigns orderlies to its own field force',()=>{
  const g=make(),a=line(g,1),s=g.stock[1]
  line(g,1,90,120)
  line(g,1,100,120)
  fall(g,a[0])
  g.hit(a[1],{team:0,type:'pikeman'},25)
  const initial=s.men
  controlBot(g,1)
  assert.equal(g.camps[1].queue[0].role,'evac')
  assert.equal(s.men,initial-SUPPORT.evac.cost.men)
  run(g,11)
  controlBot(g,1)
  assert.equal(g.camps[1].queue[0].role,'medic')
  run(g,13)
  controlBot(g,1)
  const cart=g.units.find(u=>u.support==='medic')
  assert.equal(cart.mode,'escort')
  assert.ok(g.companies.get(cart.escort).team===1)
})

test('a visible ambulance can be pursued and destroyed by ordinary musket fire',()=>{
  const g=make(.01),a=line(g),[cart]=g.muster(1,'evac')
  place(g,cart,51,354)
  order(g,cart,cart,'stop')
  assert.equal(g.command(0,{action:'order',mode:'attack',ids:[a[0].id],target:cart.id,x:cart.x,z:cart.z}),'')
  run(g,18)
  assert.ok(g.shots[0]>0)
  assert.ok(!g.get(cart.id))
  assert.equal(g.wounded.length,0)
})

test('a fresh threat during loading breaks off automatic rescue and sends the wagon away',()=>{
  const g=make(),a=line(g),[cart]=g.muster(0,'evac')
  fall(g,a[0])
  for(let i=0;i<175&&!cart.loading;i++)run(g,.1)
  assert.ok(cart.loading>0)
  const w=g.wounded[0]
  line(g,1,51,336,'jaeger')
  run(g,.6)
  assert.equal(cart.mode,'home')
  assert.equal(cart.cargo,0)
  assert.equal(cart.loading,0)
  assert.ok(g.get(w.id))
  assert.ok(cart.evading)
})

test('the bot can tow a rear gun toward its screening infantry',()=>{
  const g=make(),[t]=g.muster(0,'tow'),[gun]=g.muster(0,'fieldgun')
  line(g,0,96,310)
  place(g,gun,35,370)
  controlBot(g,0)
  assert.equal(t.mode,'hitch')
  assert.ok(t.delivery)
  const goal=t.delivery
  run(g,GUN.hitch+5)
  assert.equal(gun.towedBy,t.id)
  run(g,90)
  assert.ok(!t.towing&&!gun.towedBy)
  assert.ok(distance(gun,goal)<2)
})

test('an ordinary march heals and waits for the collected man without buying another rifle',()=>{
  const g=make(),a=line(g),camp=g.camps[0],stock=g.stock[0],[cart]=g.muster(0,'evac')
  fall(g,a[0])
  g.hit(a[1],{team:1,type:'musketeer'},39)
  for(let i=0;i<175&&!cart.cargo;i++)run(g,.1)
  assert.equal(cart.cargo,1)
  const start={...stock},at=g.time,rates=g.rates(0),p=offset(camp,camp.gateAngle,0,13)
  assert.equal(order(g,a[1],p,'move'),'')
  run(g,25)
  assert.ok(distance(centre(g.army(0)[0]),camp)<17)
  assert.equal(a[1].hp,a[1].maxHp)
  assert.equal(g.hospitals[0].beds.length,1)
  assert.equal(g.records[0].replaced,0)
  run(g,24)
  assert.equal(g.records[0].retreats,0)
  assert.equal(g.records[0].returned,1)
  const troops=g.army(0)[0]
  assert.equal(troops.length,COMPANY_SIZE)
  assert.deepEqual(new Set(troops.map(u=>u.soldierId)),new Set(a.map(u=>u.id)))
  for(const k of ['men','firearms','blades','armor','guns'])
    assert.ok(Math.abs(stock[k]-start[k]-rates[k]*(g.time-at)/60)<.001)
})

test('no other company can use a recovered soldier, including a second company of the same role',()=>{
  const g=make(),a=line(g),h=g.hospitals[0],b=line(g,0,31,370)
  const [cart]=g.muster(0,'evac')
  fall(g,a[0])
  run(g,60)
  assert.equal(h.reserve.length,1)
  assert.equal(h.reserve[0].squad,a[0].rangeSquad)
  assert.equal(cart.cargo,0)
  g.random=()=>.9
  g.stock[0].firearms=0
  fall(g,b[0])
  run(g,4)
  assert.equal(g.records[0].replaced,0)
  assert.equal(h.reserve.length,1)
  g.stock[0].firearms=3
  run(g,1)
  assert.equal(g.records[0].replaced,1)
  assert.equal(g.records[0].returned,0)
  assert.equal(h.reserve.length,1)
  g.stock[0].firearms=0
  assert.equal(action(g,a[1],'retreat'),'')
  run(g,26)
  assert.equal(h.reserve.length,0)
  assert.equal(g.records[0].returned,1)
  assert.equal(g.units.find(m=>m.soldierId===a[0].id).rangeSquad,a[0].rangeSquad)
})

test('a company already standing across the edge of camp heals and replaces while idle',()=>{
  const g=make(.9),a=g.muster(0,'pikeman'),camp=g.camps[0]
  for(const [i,u] of a.entries()){
    const p=offset(camp,camp.gateAngle,i-10,15.8)
    place(g,u,p.x,p.z)
  }
  assert.ok(a.some(u=>distance(u,camp)>18))
  fall(g,a[10])
  g.hit(a[0],{type:'musketeer',team:1},36)
  run(g,14)
  assert.equal(g.records[0].retreats,0)
  assert.equal(g.records[0].replaced,1)
  assert.ok(g.army(0)[0].every(m=>m.hp===m.maxHp))
})

test('a recovered gunner rejoins only his own crew for free and cannot overfill it',()=>{
  const g=make(),[gun]=g.muster(0,'fieldgun'),[cart]=g.muster(0,'evac'),s=g.stock[0]
  place(g,gun,52,340)
  const id=gun.crew[0].soldierId
  fall(g,gun.crew[0])
  assert.equal(order(g,cart,g.wounded[0],'assist'),'')
  run(g,60)
  assert.equal(g.hospitals[0].reserve[0].soldier,id)
  place(g,gun,34,371)
  g.companies.get(gun.rangeSquad).nextReinforce=0
  for(const key in s)s[key]=0
  g.service()
  assert.ok(livingCrew(gun).some(m=>m.soldierId===id))
  assert.equal(g.records[0].returned,1)
  assert.equal(livingCrew(gun).length,3)
  assert.ok(Object.values(s).every(n=>n===0))
})

test('a full company keeps its reserve for a vacancy, even after a wipe',()=>{
  const g=make(.8),a=line(g,0,33,370,'pikeman'),h=g.hospitals[0]
  const c=g.companies.get(a[0].rangeSquad),s=g.stock[0]
  h.reserve.push({squad:c.key,soldier:10002},{squad:c.key,soldier:10003})
  run(g,4)
  assert.equal(h.reserve.length,2)
  assert.equal(g.army(0)[0].length,21)
  s.men=s.blades=s.armor=0
  fall(g,a[1])
  run(g,3)
  assert.equal(g.records[0].returned,1)
  assert.equal(g.army(0)[0].length,21)
  assert.equal(h.reserve.length,1)
  for(const m of g.army(0)[0])fall(g,m)
  run(g,.5)
  assert.equal(h.reserve.length,1)
  assert.equal(h.lost[0].key,c.key)
  assert.ok(!g.companies.has(c.key))
})

const restore=(g,c,team=c.team)=>g.command(team,{action:'restore',squad:c.key})
function defeat(g,group,rank=5,patients=1){
  const c=g.companies.get(group[0].rangeSquad)
  c.rank=rank
  for(const [i,m] of group.entries()){
    g.random=()=>i<patients ? .1 : .8
    fall(g,m)
  }
  run(g,.5)
  return c
}

test('field, cart, hospital and reformation keep the original company, men and reduced veteran bonuses',()=>{
  const g=make(),a=line(g),[cart]=g.muster(0,'evac'),h=g.hospitals[0]
  const income=g.rates(0).men,c=defeat(g,a,5,2)
  assert.equal(g.army(0).length,0)
  assert.equal(g.rates(0).men,income+9)
  assert.equal(h.lost[0].key,c.key)
  assert.ok(restore(g,c))
  assert.equal(order(g,cart,g.wounded[0],'assist'),'')
  for(let i=0;i<13&&!cart.cargo;i++)run(g,1)
  assert.equal(cart.cargo,1)
  assert.ok(restore(g,c))
  run(g,14)
  assert.equal(h.beds.length,1)
  assert.ok(restore(g,c))
  run(g,25)
  assert.equal(h.reserve.length,1)
  assert.ok(restore(g,c,1))
  const saved=h.reserve[0].soldier
  const start={...g.stock[0]}
  assert.equal(restore(g,c),'')
  assert.deepEqual(g.stock[0],start)
  assert.ok(restore(g,c))
  const renewed=g.companies.get(c.key),[man]=g.army(0)[0]
  assert.equal(man.soldierId,saved)
  assert.equal(man.rangeSquad,c.key)
  assert.equal(renewed.rank,3)
  assert.equal(renewed.xp,3000)
  assert.equal(man.rank,3)
  assert.equal(man.accuracy,.78)
  assert.equal(h.lost.length,0)
  assert.equal(h.reserve.length,0)
  assert.equal(g.records[0].restored,1)
  assert.equal(g.rates(0).men,income)
  assert.equal(order(g,cart,g.wounded[0],'assist'),'')
  run(g,65)
  assert.equal(g.records[0].returned,2)
  assert.ok(g.army(0)[0].some(u=>u.soldierId===a[1].id))
  assert.equal(g.companies.get(c.key).rank,3)
  assert.equal(g.army(0)[0].length,21)
})

test('no restoration without a survivor, and a new wipe deducts exactly two more stars down to zero',()=>{
  const g=make(),a=line(g),h=g.hospitals[0]
  let c=defeat(g,a,4,3)
  const field=g.wounded.slice()
  for(const w of field){
    h.reserve.push(w.patient)
    g.byId.delete(w.id)
  }
  g.wounded=[]
  assert.equal(restore(g,c),'')
  assert.equal(g.army(0)[0].length,3)
  assert.ok(g.army(0)[0].every(u=>u.rank===2))
  for(const rank of [2,0]){
    const group=g.army(0)[0]
    c=defeat(g,group,rank,1)
    const [w]=g.wounded
    g.wounded=[];g.byId.delete(w.id);h.reserve.push(w.patient)
    assert.equal(restore(g,c),'')
    assert.equal(g.companies.get(c.key).rank,0)
    assert.equal(g.companies.get(c.key).xp,0)
  }
  c=defeat(g,g.army(0)[0],0,1)
  fall(g,g.wounded[0])
  run(g,.5)
  assert.equal(h.lost.length,0)
  assert.ok(restore(g,c))
})

test('restoration obeys the queue, survives lack of space and keeps other squads untouched',()=>{
  const g=make(),h=g.hospitals[0],a=line(g)
  const c=defeat(g,a,1,1),[w]=g.wounded
  g.wounded=[];g.byId.delete(w.id)
  h.reserve.push(w.patient)
  for(let i=0;i<MAX_COMPANIES-1;i++)g.muster(0,'hussar')
  g.recruit(0,'musketeer')
  assert.match(restore(g,c),/слот/)
  assert.equal(h.reserve.length,1)
  assert.equal(g.cancelRecruit(0),'')
  for(const k of Object.keys(g.stock[0]))g.stock[0][k]=0
  assert.equal(restore(g,c),'')
  assert.equal(g.army(0).length,MAX_COMPANIES)
  assert.equal(g.companies.get(c.key).rank,0)
  assert.equal(h.reserve.length,0)
  assert.ok(Object.values(g.stock[0]).every(n=>n===0))
})

test('a recovered artillery crew walks to the original abandoned piece without creating a new gun',()=>{
  const g=make(),[gun]=g.muster(0,'fieldgun'),[cart]=g.muster(0,'evac')
  for(const u of g.guns)place(g,u,52+(u.slot-1)*4.6,340)
  const c=defeat(g,g.guns.flatMap(u=>u.crew),5,1)
  assert.ok(gun.abandoned)
  assert.equal(order(g,cart,g.wounded[0],'assist'),'')
  run(g,60)
  assert.equal(restore(g,c),'')
  assert.equal(g.army(0)[0][0].type,'gunner')
  assert.equal(g.guns.length,3)
  assert.equal(g.enemy(g.army(0)[0][0]),null)
  run(g,30)
  const crew=g.army(0)[0]
  assert.equal(crew.length,9)
  assert.equal(order(g,crew[0],gun),'')
  run(g,32)
  assert.equal(g.guns.length,3)
  assert.ok(!gun.abandoned)
  assert.equal(gun.team,0)
  assert.equal(gun.rank,0)
  assert.equal(g.companies.get(c.key).xp,0)
  assert.equal(gun.rangeSquad,c.key)
  assert.equal(livingCrew(gun).length,3)
  assert.ok(gun.crew.every(m=>m.rank===0&&m.parentId===gun.id))
})

test('only the owner receives the list of lost units and the bot can reform its own veterans',()=>{
  const g=make(),client=make(),a=line(g,1,190,80,'grenadier')
  const c=defeat(g,a,3,1),h=g.hospitals[1],[w]=g.wounded
  g.wounded=[];g.byId.delete(w.id);h.reserve.push(w.patient)
  const packet=team=>JSON.parse(JSON.stringify({...frame(g,team),events:[]}))
  assert.equal(packet(0).hospital.lost.length,0)
  applyFrame(client,packet(1),1)
  assert.equal(client.hospitals[0].lost[0].key,c.key)
  assert.equal(client.hospitals[0].lost[0].team,0)
  assert.equal(client.hospitals[0].lost[0].rank,3)
  controlBot(g,1)
  assert.equal(g.records[1].restored,1)
  assert.equal(g.army(1)[0][0].rank,1)
  assert.equal(g.army(1)[0][0].variant,'grenadier')
  assert.equal(g.army(1)[0][0].rangeSquad,c.key)
})

test('automatic orderlies treat the closest damaged company first and move on without another order',()=>{
  const g=make(),a=line(g,0,50,339),b=line(g,0,51,314),[cart]=g.muster(0,'medic')
  place(g,cart,43,360)
  const first=a[3],next=b[10]
  first.hp-=24;next.hp-=55
  fall(g,a[5])
  assert.equal(cart.mode,'auto')
  run(g,.7)
  assert.equal(cart.mode,'auto')
  assert.equal(cart.jobId,first.id)
  run(g,16)
  assert.equal(first.hp,first.maxHp)
  assert.equal(next.hp,next.maxHp-55)
  run(g,29)
  assert.equal(next.hp,next.maxHp)
  assert.equal(cart.jobId,null)
  assert.equal(cart.task,'idle')
  assert.equal(cart.mode,'auto')
  assert.ok(cart.staff.every(s=>s.riding))
  assert.equal(g.wounded.length,1)
  assert.equal(g.hospitals[0].beds.length,0)
  first.hp-=20
  run(g,1)
  assert.equal(cart.jobId,first.id)
})

test('automatic medics ignore a dangerous approach, resume when clear, and accept immediate manual overrides',()=>{
  const g=make(),a=line(g),b=line(g,1,51,325,'jaeger'),[cart]=g.muster(0,'medic')
  place(g,cart,41,362)
  a[3].hp-=31
  assert.equal(cart.mode,'auto')
  run(g,.6)
  assert.equal(cart.jobId,null)
  assert.equal(cart.task,'idle')
  for(const [i,m] of b.entries())place(g,m,125+i,180)
  run(g,1)
  assert.equal(cart.jobId,a[3].id)
  assert.equal(cart.task,'move')
  assert.equal(action(g,cart,'automatic'),'')
  run(g,1)
  assert.equal(cart.mode,'hold')
  assert.equal(cart.jobId,null)
  for(const [cmd,expected] of [['stop','hold'],['move','move'],['escort','escort'],['home','home']]){
    assert.equal(action(g,cart,'automatic'),'')
    if(cmd==='home')action(g,cart,'retreat')
    else if(cmd==='escort')order(g,cart,a[0])
    else order(g,cart,{x:56,z:342},cmd)
    assert.equal(cart.mode,expected)
    assert.equal(cart.jobId,null)
  }
})

test('a guest sees its automatic medic task, a rival sees only the wagon',()=>{
  const g=make(),a=line(g,1,215,30),[m]=g.muster(1,'medic')
  place(g,m,246,30)
  Object.assign(g.balloons[0],{x:246,z:20,goalX:246,goalZ:20})
  a[1].hp-=25
  assert.equal(m.mode,'auto')
  run(g,.1)
  const client=make()
  applyFrame(client,JSON.parse(JSON.stringify({...frame(g,1),events:[]})),1)
  assert.equal(client.get(m.id).mode,'auto')
  assert.equal(client.get(m.id).jobId,a[1].id)
  const observed=frame(g,0).units.find(q=>q.id===m.id)
  assert.ok(observed&&!observed.jobId&&!observed.mode)
})
