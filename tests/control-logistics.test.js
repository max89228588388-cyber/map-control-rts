import test from 'node:test'
import assert from 'node:assert/strict'
import {ControlGame} from '../src/control.js'
import {controlBot} from '../src/control-bot.js'
import {incapacitate} from '../src/control-medical.js'
import {canShoot,consumeRound,reserves} from '../src/control-supply.js'
import {SUPPLY_LOAD,ROUNDS,LIGHT_ROUNDS,marchSpeed} from '../src/control-rules.js'
import {roadNetwork,ROAD_FACTOR} from '../src/control-roads.js'
import {distance,centre} from '../src/range-tactics.js'
import {frame} from '../tools/duel-rooms.mjs'
import {deliveryInfo,upgradeInfo} from '../src/field-forts.js'
import {advance,command,deploy,fortRange,garrison} from '../tools/fort-balance.mjs'

const quiet=()=>{
  const g=fortRange()
  g.autoTeams=[false,false]
  return g
}
const issue=(g,group,t)=>command(g,group,{action:'order',mode:'attack',target:t.id,x:t.x,z:t.z})
const empty=group=>group.forEach(m=>m.rounds=0)

test('the two starting wagons are free, automatic and outside the combat cap. The bot replaces a lost wagon',()=>{
  const g=new ControlGame()
  for(const team of [0,1]){
    const [[u]]=g.army(team,true)
    assert.equal(u.support,'supply')
    assert.equal(u.mode,'auto')
    assert.equal(u.load,SUPPLY_LOAD)
    assert.equal(g.slotsUsed(team),0)
    assert.equal(g.stock[team].horses,5)
    assert.ok(distance(u,g.camps[team])<12&&g.nav.free(u.x,u.z))
  }
  const cart=g.army(1,true)[0][0]
  g.hit(cart,{team:0,type:'musketeer'},999)
  controlBot(g,1)
  assert.equal(g.camps[1].queue[0].role,'supply')
  advance(g,11)
  assert.equal(g.units.filter(u=>u.team===1&&u.support==='supply'&&u.mode==='auto').length,1)
})

test('five shots per grenadier and ten for other shooters, no powder spent on an empty weapon or a refill at camp',()=>{
  for(const role of ['musketeer','jaeger','grenadier','reiter']){
    const g=quiet(),a=deploy(g,role,0,75,70)
    const stock=g.stock[0].ammo,capacity=role==='grenadier'?5:ROUNDS
    for(const m of a){
      for(let i=0;i<capacity;i++)assert.equal(g.payShot(m),true)
      assert.equal(g.payShot(m),false)
      assert.equal(g.canEngage(m),false)
    }
    assert.equal(reserves(g,a).cartridges,0)
    g.service()
    assert.equal(a[0].rounds,0)
    for(const m of a)Object.assign(m,g.gate(0))
    g.service()
    assert.ok(a.every(m=>m.rounds===capacity))
    assert.equal(g.stock[0].ammo,stock-a.length*capacity)
  }
})

test('a wagon chooses shortage before proximity, refills the line then goes back for more',()=>{
  const g=quiet()
  const a=deploy(g,'musketeer',0,50,57),b=deploy(g,'jaeger',0,104,74)
  const [cart]=deploy(g,'supply',0,34,49)
  empty(b)
  a.forEach(u=>u.rounds=4)
  advance(g,.5)
  assert.equal(cart.recipient,b[0].rangeSquad)
  advance(g,26)
  assert.equal(reserves(g,b).ratio,1)
  assert.equal(reserves(g,a).ratio,.4)
  assert.equal(cart.load,0)
  assert.equal(cart.stage,'depot')
  advance(g,52)
  assert.equal(reserves(g,a).ratio,1)
  assert.ok(cart.load>0)
})

test('a supply wagon evades visible shooters and refuses delivery on exposed ground',()=>{
  const g=quiet()
  const [cart]=deploy(g,'supply',0,73,70)
  const own=deploy(g,'musketeer',0,74,81)
  empty(own)
  const enemy=deploy(g,'jaeger',1,73,91,Math.PI)
  enemy.forEach(u=>u.silent=true)
  const before=distance(cart,centre(enemy))
  advance(g,.25)
  assert.ok(cart.evading&&cart.task==='move')
  advance(g,6)
  assert.ok(distance(cart,centre(enemy))>before+6)
  assert.equal(cart.load,SUPPLY_LOAD)
  assert.equal(cart.stage,'unsafe')
  assert.equal(own[0].rounds,0)
})

test('paid guns require cargo, survive loss of the first wagon as an order, then require hands and five loads each',()=>{
  const g=quiet(),{men,fort}=garrison(g)
  command(g,men,{action:'armFort',weapon:'hook'})
  const mounts=fort.parts.filter(p=>p.weapon==='hook')
  advance(g,16)
  assert.ok(mounts.every(p=>p.ordered&&!p.armed&&!p.delivered))
  const [lost]=deploy(g,'supply',0,22,20)
  advance(g,5)
  assert.equal(lost.kit,fort.id)
  g.hit(lost,{type:'musketeer',team:1},999)
  advance(g,8)
  assert.ok(mounts.every(p=>!p.delivered))
  const [cart]=deploy(g,'supply',0,22,20)
  for(let i=0;i<70&&!mounts[0].delivered;i++)advance(g,.5)
  assert.ok(mounts.every(p=>p.delivered&&!p.armed))
  assert.equal(cart.kit,null)
  advance(g,3)
  assert.ok(men.some(m=>m.anim==='install'))
  advance(g,10)
  const gunners=men.filter(m=>m.duty==='hook')
  assert.equal(gunners.length,4)
  for(const m of gunners){
    for(let i=0;i<LIGHT_ROUNDS;i++)assert.ok(consumeRound(g,m))
    assert.ok(!canShoot(g,m))
    assert.equal(m.rounds,10)
  }
  assert.equal(reserves(g,men).shells,0)
  const ally=frame(g,0),foe=frame(g,1)
  assert.equal(ally.fleches[0].parts[0].rounds,0)
  assert.equal(ally.units.find(u=>u.id===cart.id).load,210)
  assert.equal(foe.fleches[0].parts[0].rounds,undefined)
  Object.assign(g.balloons[1],{x:80,z:80})
  assert.equal(frame(g,1).units.find(u=>u.id===men[4].id).rounds,undefined)
  advance(g,4)
  assert.equal(reserves(g,men).shells,20)
  assert.equal(cart.load,SUPPLY_LOAD-40)
})

function casualty(g,x,z){
  const man=g.soldier(g.company(1,'musketeer'),{x,z})
  incapacitate(g,man,{team:0,type:'musketeer'})
  const w=g.wounded.at(-1)
  w.task='idle'
  return w
}
test('a garrison finishes a wounded target without sending the whole line to reload. Direct orders override a standing enemy',()=>{
  const g=quiet(),{men,fort}=garrison(g)
  const w=casualty(g,80,95)
  g.random=()=>.01
  advance(g,1.2)
  assert.equal(w.hp,0)
  assert.equal(g.shots[0],1)
  const second=casualty(g,80,94)
  deploy(g,'pikeman',1,80,99,Math.PI)
  issue(g,men,second)
  assert.equal(fort.focus,second.rangeSquad)
  advance(g,1.6)
  assert.equal(second.hp,0)
  assert.ok(men.every(m=>m.fortId===fort.id))
})

test('a field company accepts a specific wounded target, even while other enemies are visible',()=>{
  const g=quiet(),a=deploy(g,'jaeger',0,80,80)
  deploy(g,'musketeer',1,81,97,Math.PI)
  const w=casualty(g,80,92)
  assert.ok(!g.enemy(a[10])?.wounded)
  issue(g,a,w)
  assert.deepEqual(a[0].rangeAttack.members,[w.id])
  advance(g,4)
  assert.equal(w.hp,0)
})

test('a longer road wins on time for columns, cavalry and carts but not for a firing line or a short trip',()=>{
  const g=quiet()
  g.map.roads=[[[24,70],[140,70]]]
  const roads=g.nav.tracks=roadNetwork(g.map,g.nav)
  const line=deploy(g,'musketeer',0,35,80,Math.PI/2),end={x:133,z:80}
  const move=group=>command(g,group,{action:'order',mode:'move',...end,angle:Math.PI/2})
  move(line)
  assert.ok(!line[10].path?.some(p=>p.z<74))
  assert.equal(g.surfaceSpeed({...line[0],x:50,z:70}),1)
  command(g,line,{action:'formation',formation:'column'})
  const route=line[10].path
  assert.ok(route.some(p=>roads.on(p.x,p.z)))
  assert.ok(roads.cost(line[10],route)<roads.cost(line[10],[end]))
  assert.equal(roads.choose(g.nav,{x:38,z:85},[{x:60,z:85}]),null)
  for(const role of ['hussar','supply']){
    const group=deploy(g,role,0,26,role==='hussar'?56:77,Math.PI/2)
    move(group)
    advance(g,.2)
    assert.ok(group[0].path?.some(p=>roads.on(p.x,p.z)),role)
    assert.equal(g.surfaceSpeed({...group[0],x:57,z:70}),role==='hussar'?1.15:ROAD_FACTOR)
  }
  advance(g,14)
  assert.ok(line.some(u=>u.onTrack))
  advance(g,30)
  assert.ok(distance(centre(line),end)<1)
})

test('riders get 15% in either formation and reject a detour that still saves time for infantry',()=>{
  const g=quiet()
  g.map.roads=[[[24,70],[140,70]]]
  const roads=g.nav.tracks=roadNetwork(g.map,g.nav)
  const foot={type:'pikeman',role:'pikeman',formation:'column',x:30,z:70}
  assert.equal(g.surfaceSpeed(foot),1.6)
  const fastestFoot=marchSpeed(foot)*g.surfaceSpeed(foot)
  const end={x:130,z:90}
  assert.ok(roads.choose(g.nav,{...foot,z:90},[end]))
  for(const [i,role] of ['hussar','reiter','cuirassier'].entries()){
    const [rider]=deploy(g,role,0,40+i*30,55)
    for(const formation of ['line','column']){
      const u={...rider,role,formation,x:30,z:70}
      const factor=g.surfaceSpeed(u)
      assert.equal(factor,1.15)
      assert.equal(g.surfaceSpeed({...u,z:90}),1)
      assert.ok(marchSpeed(u)*factor>fastestFoot,role)
      assert.ok(Math.abs(roads.cost(u,[{x:130,z:70}])-100/factor)<1e-6)
      assert.equal(roads.choose(g.nav,{...u,z:90},[end]),null)
      assert.ok(roads.choose(g.nav,{...u,z:76},[{x:130,z:76}]))
    }
  }
})

test('a bot withdraws empty shooters, but waits for a nearby delivery when safe',()=>{
  for(const supplied of [false,true]){
    const g=quiet(),a=deploy(g,'jaeger',1,78,75)
    empty(a)
    if(supplied)deploy(g,'supply',1,82,83)
    controlBot(g,1)
    assert.equal(!!a[0].retreating,!supplied)
    if(supplied){advance(g,3);assert.equal(reserves(g,a).ratio,1)}
  }
})

test('the bot screens horsemen, assembles infantry and bombards a fortified position before storming a breach',()=>{
  const g=quiet(),{fort}=garrison(g,'hook')
  Object.assign(g.balloons[1],{x:80,z:80})
  const riders=deploy(g,'hussar',1,80,104,Math.PI)
  const pikes=deploy(g,'pikeman',1,72,121,Math.PI)
  const [gun]=deploy(g,'fieldgun',1,87,125,Math.PI)
  controlBot(g,1)
  assert.ok(riders.every(u=>!u.rangeAttack&&!g.canTarget(u,g.units.find(m=>m.fortReady))))
  assert.ok(distance({x:riders[0].goalX,z:riders[0].goalZ},fort)>38)
  assert.ok(pikes.every(m=>!m.rangeAttack))
  const wall=g.get(gun.targetId)
  assert.equal(wall.type,'parapet')
  assert.ok(wall.armed)
  const support=deploy(g,'musketeer',1,105,121,Math.PI)
  for(let i=0;i<2;i++)g.explodeRound({type:'fieldgun',team:1,targetX:wall.x,targetZ:wall.z,damage:1})
  assert.equal(wall.hp,0)
  controlBot(g,1)
  assert.ok(pikes.some(m=>m.rangeAttack))
  assert.ok(support.some(m=>m.rangeAttack))
  assert.ok(riders.every(m=>!m.rangeAttack))
})

test('a bot fortifies a forward powder depot, buys an upgrade and waits for physical delivery',()=>{
  const g=quiet()
  const [train]=deploy(g,'supply',0,24,20)
  const muskets=deploy(g,'musketeer',0,78,72)
  deploy(g,'pikeman',0,33,67)
  deploy(g,'jaeger',0,55,115)
  deploy(g,'grenadier',0,55,34)
  // A fourth company is available to establish an outpost.
  g.time=214
  g.points=[{id:1,x:97,z:102,owner:0,resource:'ammo',progress:0},
    {id:2,x:43,z:105,owner:0,resource:'firearms',progress:0},
    {id:3,x:48,z:50,owner:null,resource:'guns',progress:0},
    {id:4,x:35,z:80,owner:null,resource:'horses',progress:0},
    {id:5,x:32,z:123,owner:null,resource:'blades',progress:0}]
  const flag=g.points[0]
  const c=g.companies.get(muskets[0].rangeSquad)
  const guns=g.stock[0].guns
  controlBot(g,0)
  assert.equal(c.post,flag.id)
  advance(g,23)
  controlBot(g,0)
  const fort=g.fleches[0]
  assert.equal(fort.company,c.key)
  assert.ok(distance(fort,flag)<12)
  advance(g,29)
  controlBot(g,0)
  assert.ok(g.stock[0].guns<guns)
  advance(g,3)
  assert.equal(train.kit,fort.id)
  assert.ok(fort.parts.some(p=>p.ordered)&&!fort.parts.some(p=>p.armed))
  advance(g,43)
  assert.ok(fort.parts.some(p=>p.armed&&p.rounds===LIGHT_ROUNDS))
})

test('a manual supply order takes a second trip for hook guns bought after the grape guns left HQ',()=>{
  const g=quiet(),{men,fort}=garrison(g)
  const [cart]=deploy(g,'supply',0,22,20)
  const order=weapon=>command(g,men,{action:'armFort',weapon})
  order('grape')
  command(g,[cart],{action:'order',mode:'assist',x:fort.x,z:fort.z,target:men[0].id})
  advance(g,7)
  assert.equal(cart.packed.length,2)
  order('hook')
  assert.equal(deliveryInfo(g,fort,'grape').label,'В пути')
  assert.equal(deliveryInfo(g,fort,'hook').label,'В очереди')
  assert.equal(g.command(0,{action:'armFort',weapon:'hook',ids:[men[0].id]}),'Нет свободных целых площадок')
  assert.deepEqual(frame(g,0).units.find(u=>u.id===cart.id).packed,cart.packed)
  Object.assign(g.balloons[1],{x:cart.x,z:cart.z})
  assert.equal(frame(g,1).units.find(u=>u.id===cart.id).packed,undefined)
  advance(g,24)
  assert.equal(cart.mode,'supply')
  assert.equal(deliveryInfo(g,fort,'hook').label,'За грузом')
  advance(g,60)
  assert.equal(fort.parts.filter(p=>p.armed&&p.weapon==='hook').length,4)
  assert.equal(fort.parts.filter(p=>p.armed&&p.weapon==='grape').length,2)
  assert.equal(cart.mode,'hold')
})

test('unavailable batteries report the missing budget, and paid orders distinguish missing and stopped wagons',()=>{
  const g=quiet(),{men,fort}=garrison(g)
  const order=()=>g.command(0,{action:'armFort',weapon:'hook',ids:[men[0].id]})
  const stock=g.stock[0]
  Object.assign(stock,{men:88,guns:49.9})
  assert.match(upgradeInfo(g,fort,'hook').error,/Люди 88\/90.*Пушки 49\/50/)
  assert.match(order(),/Не хватает ресурсов/)
  assert.equal(stock.men,88)
  assert.equal(stock.guns,49.9)
  Object.assign(stock,{men:90,guns:50})
  assert.equal(order(),'')
  assert.equal(deliveryInfo(g,fort,'hook').label,'Нет повозки')
  const cart=deploy(g,'supply',0,22,20)
  command(g,cart,{action:'order',mode:'stop',x:22,z:20})
  assert.equal(deliveryInfo(g,fort,'hook').label,'Авто выкл.')
  command(g,cart,{action:'automatic'})
  advance(g,3)
  assert.equal(deliveryInfo(g,fort,'hook').label,'В пути')
})

test('manual resupply by clicking a fort and queued move wait for unloading',()=>{
  const g=quiet()
  const {men,fort}=garrison(g)
  const cart=deploy(g,'supply',0,70,66)
  empty(men)
  command(g,cart,{action:'order',x:fort.x,z:fort.z,cover:fort.id})
  command(g,cart,{action:'order',mode:'move',append:true,x:55,z:37})
  advance(g,1)
  assert.equal(cart[0].mode,'supply')
  advance(g,18)
  assert.equal(reserves(g,men).ratio,1)
  assert.ok(distance(cart[0],{x:55,z:37})<1)
})

test('an empty rifle cannot keep firing on a direct order until the cart unloads',()=>{
  const g=quiet(),men=deploy(g,'jaeger',0,80,80)
  const enemy=deploy(g,'pikeman',1,80,97,Math.PI)
  empty(men)
  issue(g,men,enemy[10])
  advance(g,10)
  assert.equal(g.shots[0],0)
  deploy(g,'supply',0,80,71)
  advance(g,6)
  assert.ok(g.shots[0]>0)
})
