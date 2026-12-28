import test from 'node:test'
import assert from 'node:assert/strict'
import {ControlGame} from '../src/control.js'
import {controlBot} from '../src/control-bot.js'
import {CAPTURE_SECONDS} from '../src/control-map.js'
import {CAMP_RADIUS,MAX_COMPANIES,VICTORY_SCORE,isVictory,scoringTeam,equipmentWait,flow} from '../src/control-rules.js'
import {fortRange,garrison} from '../tools/fort-balance.mjs'
import {miniOrderTarget} from '../src/control-markers.js'
import {centre,distance} from '../src/range-tactics.js'
import {frame} from '../tools/duel-rooms.mjs'
import {applyFrame} from '../src/duel-client.js'

const make=()=>new ControlGame({bots:[false,false],startingSupply:false,random:()=>.2})
const stars=g=>g.points.filter(isVictory)
const company=(g,a)=>g.companies.get(a[0].rangeSquad)
function move(g,a,p){
  for(const [i,u] of a.entries()){
    g.clearOrder(u)
    const x=p.x+i%5-2,z=p.z+Math.floor(i/5)-2
    Object.assign(u,{x,z,homeX:x,homeZ:z,silent:true,goalX:x,goalZ:z})
  }
}
function run(g,seconds,hz=10){
  for(let i=0;i<Math.round(seconds*hz);i++)g.tick(1/hz)
}
const hit=(g,u)=>g.hit(u,{type:'musketeer',team:1-u.team},10000)

test('two mirrored neutral stars are additional to the 16 depots and never produce supplies',()=>{
  const g=make(),flags=stars(g),base=g.rates(0)
  assert.equal(g.points.length,18)
  assert.deepEqual(flags.map(p=>p.homeTeam),[0,1])
  assert.equal(scoringTeam(g.points),null)
  for(const p of flags){
    assert.equal(p.owner,null)
    assert.ok(distance(p,g.camps[p.homeTeam])<distance(p,g.camps[1-p.homeTeam]))
    assert.equal(miniOrderTarget(g,[],{x:p.x+12,z:p.z},10,0),p)
    p.owner=0
    assert.deepEqual(g.rates(0),base)
  }
  assert.equal(scoringTeam(g.points),0)
  for(const p of g.points)if(!isVictory(p))p.owner=0
  assert.deepEqual(g.rates(0),{men:126,firearms:13.5,blades:7,armor:6,ammo:74,guns:7.5,horses:1})
  assert.deepEqual(flow({troops:5,guns:2,carts:3},[],0),{men:69,firearms:3.5,blades:2,armor:2,ammo:18,guns:5,horses:.5})
})

test('forecasts include the new income after the unlock and the bonus of held depots',()=>{
  assert.equal(equipmentWait('guns',0,5,0),1600)
  assert.equal(equipmentWait('guns',0,7.5,0),873)
  assert.equal(equipmentWait('guns',50,3,600),1000)
  assert.equal(equipmentWait('guns',100,5,300),300)
  assert.equal(equipmentWait('guns',100,3,660),0)
  assert.equal(equipmentWait('horses',5,.5,0),800)
  assert.equal(equipmentWait('horses',5,1,0),300)
})

test('capture needs both stars, stops in a contest, and flips only after neutralisation and capture',()=>{
  const g=make(),[home,away]=stars(g)
  const a=g.muster(0,'musketeer'),b=g.muster(1,'musketeer')
  move(g,a,home);move(g,b,away)
  run(g,CAPTURE_SECONDS+1)
  assert.deepEqual([home.owner,away.owner],[0,1])
  assert.deepEqual(g.scores,[300,300])
  move(g,b,g.camps[1]);move(g,a,away)
  assert.equal(g.command(0,{action:'capture',ids:[a[0].id],point:away.id}),'')
  run(g,CAPTURE_SECONDS/2)
  assert.equal(away.owner,null)
  run(g,CAPTURE_SECONDS)
  assert.equal(away.owner,0)
  assert.deepEqual(g.scores,[300,300])
  run(g,2.5)
  assert.deepEqual(g.scores,[300,298])
  move(g,b,away)
  run(g,3)
  assert.ok(away.contested)
  assert.deepEqual(g.scores,[300,298])
  move(g,b,g.camps[1])
  run(g,1)
  assert.deepEqual(g.scores,[300,297])
  move(g,a,g.camps[0]);move(g,b,home)
  run(g,7)
  assert.equal(home.owner,null)
  const paused=g.scores.slice()
  run(g,12)
  assert.equal(home.owner,1)
  assert.deepEqual(g.scores,paused)
  move(g,b,away)
  run(g,20)
  assert.equal(scoringTeam(g.points),1)
  assert.deepEqual(g.scores,[298,paused[1]])
})

test('either seat can win with both HQs intact and the LAN client sees its own score and flag first',()=>{
  for(const winner of [0,1]){
    const g=make(),client=make()
    for(const p of stars(g))p.owner=winner
    run(g,VICTORY_SCORE-1,5)
    assert.ok(!g.rangeResult)
    assert.equal(g.scores[1-winner],1)
    run(g,1,30)
    assert.equal(g.victoryReason,'points')
    assert.equal(g.winner,winner)
    assert.ok(g.camps.every(b=>b.hp===b.maxHp))
    const time=g.time
    run(g,2)
    assert.equal(g.time,time)
    for(const seat of [0,1]){
      applyFrame(client,JSON.parse(JSON.stringify({...frame(g,seat),events:[]})),seat)
      assert.deepEqual(client.scores,seat===winner?[300,0]:[0,300])
      assert.equal(client.victoryReason,'points')
      assert.equal(client.rangeResult,seat===winner?'Победа':'Поражение')
      assert.equal(stars(client).find(p=>p.homeTeam===0).id,stars(g)[seat].id)
      assert.equal(scoringTeam(client.points),seat===winner?0:1)
    }
  }
})

test('full infantry and cavalry limit permits paid artillery, wagons and restored foot gunners',()=>{
  const g=make(),s=g.stock[0]
  g.time=800
  for(const key in s)s[key]=3000
  for(let i=0;i<MAX_COMPANIES-1;i++)g.muster(0,'hussar')
  assert.equal(g.recruit(0,'jaeger'),'')
  assert.equal(g.slotsUsed(0),10)
  assert.match(g.recruit(0,'pikeman'),/Предел/)
  assert.match(g.recruit(0,'reiter'),/Предел/)
  const before=s.men
  for(let i=0;i<3;i++)assert.equal(g.recruit(0,'fieldgun'),'')
  assert.equal(before-s.men,3*360)
  assert.equal(s.guns,2700)
  for(const role of ['medic','supply','supply','evac'])assert.equal(g.recruit(0,role),'')
  assert.equal(g.camps[0].queue.length,5)
  assert.equal(g.recruit(0,'fieldgun'),'')
  assert.equal(g.slotsUsed(0),MAX_COMPANIES)
  const gun=g.guns[0],key=gun.rangeSquad,h=g.hospitals[0]
  for(const u of g.guns.filter(m=>m.rangeSquad===key).flatMap(m=>m.crew))hit(g,u)
  run(g,.4)
  assert.ok(gun.abandoned)
  h.reserve.push(...g.wounded.map(w=>w.patient))
  g.wounded=[]
  assert.equal(g.restoreCompany(0,key),'')
  assert.equal(g.slotsUsed(0),10)
  assert.equal(g.army(0).find(a=>a[0].rangeSquad===key).length,9)
})

test('casualties trigger one withdrawal at seven infantry or three riders for all field roles, even in a single volley',()=>{
  for(const [i,role] of ['musketeer','grenadier','jaeger','pikeman','hussar','reiter','cuirassier'].entries()){
    const g=make(),team=i%2,a=g.muster(team,role),c=company(g,a),limit=i<4?7:3
    move(g,a,stars(g)[team])
    g.bots[team]=!!team
    g.nextBot=Infinity
    for(const u of a.slice(limit+1))hit(g,u)
    run(g,.3)
    assert.equal(g.records[team].retreats,0,role)
    const ids=[a[0].id]
    assert.equal(g.command(team,{action:'order',ids,x:212,z:212,mode:'move'}),'')
    assert.equal(g.command(team,{action:'capture',ids,append:true,point:1}),'')
    hit(g,a[limit])
    if(i===2||i===5)hit(g,a[limit-1])
    run(g,.5)
    assert.equal(g.records[team].retreats,1,role)
    assert.equal(c.orders,null)
    assert.ok(g.army(team)[0].every(u=>u.retreating&&u.hp>0))
    assert.ok(g.events.some(e=>e.team===team&&e.type==='dispatch'&&e.text.includes('автоматический отход')))
    assert.ok(g.wounded.length)
    hit(g,a[0]);run(g,.5)
    assert.equal(g.records[team].retreats,1)
  }
})

test('the escort retreats with its ward, regroups, and can withdraw again after reinforcement',()=>{
  const g=make(),a=g.muster(0,'musketeer'),guard=g.muster(0,'pikeman')
  move(g,a,g.points[0]);move(g,guard,{x:50,z:309})
  assert.equal(g.command(0,{action:'escort',ids:[guard[0].id],target:a[0].id}),'')
  for(const u of guard.slice(7))hit(g,u)
  run(g,1)
  assert.ok(g.army(0).every(group=>group.every(u=>u.retreating)))
  run(g,95)
  assert.equal(g.records[0].retreats,2)
  const restored=g.army(0).find(group=>group[0].type==='pikeman')
  assert.ok(distance(centre(restored),g.camps[0])<CAMP_RADIUS)
  assert.equal(restored.length,21)
  assert.ok(restored.every(u=>!u.retreating))
  move(g,restored,g.points[0])
  for(const u of restored.slice(7))hit(g,u)
  run(g,.1)
  assert.ok(restored[0].retreating)
})

test('seven remaining musketeers abandon a field fort and leave its installed guns behind',()=>{
  const g=fortRange(),{men,fort}=garrison(g,'hook')
  for(const u of men.slice(7))hit(g,u)
  run(g,.3)
  assert.equal(g.records[0].retreats,1)
  assert.ok(!fort.company)
  assert.ok(men.slice(0,7).every(u=>!u.fortId&&u.retreating&&!u.duty))
  assert.equal(fort.parts.filter(p=>p.armed).length,4)
})

test('no withdrawal loop for wagons, depleted gun crews or men without a camp',()=>{
  const g=make(),[gun]=g.muster(0,'fieldgun'),[cart]=g.muster(0,'supply')
  for(const u of gun.crew.slice(1))hit(g,u)
  const a=g.muster(1,'musketeer')
  g.camps[1].hp=0
  for(const u of a.slice(6))hit(g,u)
  run(g,1)
  assert.ok(!gun.retreating&&!cart.retreating&&!a[0].retreating)
  assert.ok(g.records.every(r=>!r.retreats))
})

test('bot assigns both stars, retakes a reachable one under score pressure and retains defenders',()=>{
  for(const side of [0,1]){
    const g=make(),[home,away]=side?stars(g).reverse():stars(g)
    g.time=210
    g.stock[side].men=0
    const own=['pikeman','musketeer','hussar','jaeger'].map(role=>g.muster(side,role))
    move(g,own[0],home);move(g,own[2],{x:away.x+23,z:away.z})
    const assigned=p=>own.filter(a=>company(g,a).star===p.id)
    home.owner=side;away.owner=1-side
    controlBot(g,side)
    assert.ok(assigned(home).length&&assigned(away).length)
    away.owner=side
    controlBot(g,side)
    assert.ok(assigned(home).length&&assigned(away).length)
    home.owner=away.owner=1-side
    g.scores[side]=44
    move(g,own[0],g.camps[side])
    controlBot(g,side)
    assert.ok(assigned(away).includes(own[2]))
    assert.ok(assigned(away).length>=2)
    assert.ok(distance(company(g,own[2]).destination,away)<1)
    assert.ok(!g.operations[side].firing)
    g.time+=8
    controlBot(g,side)
    const air=g.balloons[side]
    assert.ok(distance({x:air.goalX,z:air.goalZ},away)<1)
  }
})

test('a last-minute bot counterattack actually neutralises a star and stops the clock',()=>{
  const g=make(),[home,away]=stars(g)
  g.bots[0]=true
  g.stock[0].men=0
  g.scores[0]=34
  home.owner=away.owner=1
  const a=g.muster(0,'pikeman')
  move(g,a,{x:home.x,z:home.z+17})
  run(g,25,15)
  assert.equal(home.owner,0)
  assert.ok(g.scores[0]>0&&g.scores[0]<34)
  const saved=g.scores[0]
  run(g,16,15)
  assert.equal(g.scores[0],saved)
  assert.ok(!g.rangeResult)
})
