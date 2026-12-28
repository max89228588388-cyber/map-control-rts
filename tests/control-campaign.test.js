import test from 'node:test'
import assert from 'node:assert/strict'
import {ControlGame} from '../src/control.js'
import {controlBot} from '../src/control-bot.js'
import {rng} from '../src/map.js'
import {bearing,distance,offset} from '../src/range-tactics.js'
import {positionCrew} from '../src/range-crew.js'

function battlefield(team=1){
  const g=new ControlGame({bots:[false,false],startingSupply:false,random:rng(15)})
  g.time=760
  g.stock[team].men=0
  for(const p of g.points)p.owner=team
  const base=g.camps[1-team],angle=bearing(base,g.camps[team])
  const at=(range,side=0)=>offset(base,angle,side,range)
  function place(group,range,side=0){
    for(const [i,u] of group.entries()){
      g.clearOrder(u,true)
      const p=at(range,side+i-(group.length-1)/2)
      Object.assign(u,p,{homeX:p.x,homeZ:p.z,goalX:p.x,goalZ:p.z})
      if(u.crew)positionCrew(u,g.time,0)
    }
    return group
  }
  const deploy=(role,range,side=0,owner=team)=>place(g.muster(owner,role),range,side)
  const look=p=>Object.assign(g.balloons[team],{x:p.x,z:p.z})
  const decide=(dt=1)=>{g.time+=dt;controlBot(g,team)}
  const company=a=>g.companies.get(a[0].rangeSquad)
  const guard=[deploy('pikeman',88),deploy('jaeger',88,12),deploy('grenadier',88,-12)]
  return {g,base,guard,deploy,place,at,decide,look,company}
}

test('holding every flag never sends isolated infantry or an unescorted cannon into the enemy camp',()=>{
  const {g,base,guard,deploy,company,decide}=battlefield()
  decide()
  decide(200)
  for(const a of guard){
    assert.ok(!company(a).assault)
    assert.ok(a.every(u=>u.targetId!==base.id))
    if(company(a).destination)assert.ok(distance(company(a).destination,base)>60)
  }
  const gun=deploy('fieldgun',94)
  for(const m of guard[0])m.retreating=true
  decide(30)
  assert.ok(!company(gun).assault&&gun[0].targetId!==base.id)
  assert.ok(!g.operations[1].firing)
})

test('the expedition waits for artillery, crew and powder, then keeps its screen outside the redoubts',()=>{
  for(const team of [0,1]){
    const {g,base,guard,deploy,place,decide,company}=battlefield(team)
    const gun=deploy('fieldgun',283)
    decide()
    decide(30)
    assert.ok(guard.every(a=>company(a).assault&&distance(company(a).destination,base)>80))
    assert.ok(!g.operations[team].firing&&gun[0].targetId!==base.id)
    place(gun,54)
    const crew=gun.flatMap(m=>m.crew)
    for(const man of crew.slice(1))man.hp=0
    decide()
    assert.ok(!g.operations[team].firing)
    assert.ok(crew[0].retreating&&gun.every(m=>m.abandoned))
    const reserve=deploy('fieldgun',54,7)
    g.stock[team].ammo=7
    decide()
    assert.ok(!g.operations[team].firing)
    g.stock[team].ammo=64
    deploy('supply',9,0,1-team)
    decide()
    assert.ok(g.operations[team].firing)
    assert.equal(reserve[0].targetId,base.id)
    for(const a of guard)assert.ok(distance(company(a).destination,base)>=55)
  }
})

test('the battery breaks off the siege to reinforce a fight in its rear and does not track units in fog',()=>{
  const {g,base,guard,deploy,place,at,decide,company,look}=battlefield()
  const gun=deploy('fieldgun',54)
  decide()
  decide(30)
  assert.equal(gun[0].targetId,base.id)
  const target=deploy('musketeer',250,0,0),id=target[0].rangeSquad
  look(at(250))
  decide()
  const op=g.operations[1]
  assert.ok(!op.firing&&gun[0].targetId!==base.id)
  const aid=guard.filter(a=>company(a).reinforcing===id)
  assert.ok(aid.length>=2)
  for(const a of aid)assert.ok(distance(company(a).destination,at(250))<30)
  look(at(490))
  place(target,351,65)
  assert.ok(!g.canSee(1,target[0]))
  decide(8)
  assert.ok(distance(op.sightings.get(id),at(250))<1)
  assert.ok(!op.firing)
  look(at(250))
  decide()
  assert.ok(!op.sightings.has(id)&&!op.firing)
  decide(26)
  assert.equal(gun[0].targetId,base.id)
})

test('a raid on a friendly flag draws a response before a camp attack, even beyond sight',()=>{
  const {g,base,guard,deploy,decide,company}=battlefield()
  const gun=deploy('fieldgun',54),p=g.points[9]
  decide()
  p.claim=0;p.progress=.35
  decide(40)
  assert.ok(!g.operations[1].firing&&gun[0].targetId!==base.id)
  assert.ok(guard.filter(a=>company(a).reinforcing==='alarm:'+p.id).length>=2)
})

test('a routed enemy can be left behind but an intact line blocks the march to camp',()=>{
  const {g,base,deploy,decide,at,look}=battlefield()
  const gun=deploy('fieldgun',54)
  const enemy=deploy('pikeman',212,0,0)
  look(at(212))
  decide()
  decide(120)
  assert.ok(!g.operations[1].firing&&gun[0].targetId!==base.id)
  for(const u of enemy)u.retreating=true
  decide()
  assert.ok(!g.operations[1].firing)
  decide(25)
  assert.equal(gun[0].targetId,base.id)
})
