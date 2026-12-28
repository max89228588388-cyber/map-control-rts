import test from 'node:test'
import assert from 'node:assert/strict'
import {advance,command,deploy,fortRange} from '../tools/fort-balance.mjs'
import {centre,distance} from '../src/range-tactics.js'
import {MARCH_SPEED,RUSH_COOLDOWN} from '../src/control-rules.js'
import {controlBot} from '../src/control-bot.js'

function field(){
  const g=fortRange(711)
  g.autoTeams=[false,false]
  return g
}
function pikes(g,team,z,formation){
  const {units,error}=g.place({role:'pikeman',team,x:75,z,angle:team*Math.PI,formation})
  assert.ok(!error,error)
  return units
}
const radius=a=>Math.max(...a.map(m=>distance(centre(a),m)))
const rush=(g,a)=>g.command(a[0].team,{action:'rush',ids:[a[0].id]})
const form=(g,a,formation,append=false)=>command(g,a,{action:'formation',formation,append})
const attack=(g,a,b)=>command(g,a,{action:'order',mode:'attack',target:b[0].id,...centre(b)})

test('tercio is for pikes only, cancels a charge without refund and preserves it on cooldown',()=>{
  const g=field(),a=pikes(g,0,60,'line'),b=deploy(g,'musketeer',0,110,65)
  assert.equal(rush(g,a),'')
  assert.equal(g.command(0,{action:'formation',formation:'tercio',ids:[b[0].id]}),'Выберите пикенёров')
  assert.equal(g.command(0,{action:'formation',formation:'tercio',ids:[a[0].id,b[0].id]}),'')
  assert.ok(b.every(u=>!u.formation))
  advance(g,1)
  assert.ok(a.every(u=>!u.rushing&&u.formation==='tercio'&&u.marchSpeed===MARCH_SPEED.pikeman*.8))
  assert.ok(rush(g,a))
  form(g,a,'line')
  assert.ok(rush(g,a))
  advance(g,RUSH_COOLDOWN)
  assert.equal(rush(g,a),'')
})

test('only close combat damage is reduced, including hand weapons used by shooters',()=>{
  const g=field(),[pike]=pikes(g,0,62,'tercio')
  for(const [type,melee,expected] of [['pikeman',undefined,14],['musketeer',true,14],['musketeer',false,20],['fieldgun',false,20]]){
    const hp=pike.hp
    g.hit(pike,{type,team:1},20,melee)
    assert.equal(hp-pike.hp,expected)
  }
})

test('a queued tercio forms after the march and stays compact when approaching riflemen without auto-rushing',()=>{
  const g=field(),a=pikes(g,0,43,'column')
  command(g,a,{action:'order',mode:'move',x:75,z:63})
  form(g,a,'tercio',true)
  assert.ok(a.every(u=>u.formation==='column'))
  advance(g,15)
  assert.ok(a.every(u=>u.formation==='tercio')&&radius(a)<3)
  const b=deploy(g,'musketeer',1,75,90,Math.PI)
  for(const m of b)m.silent=true
  attack(g,a,b)
  advance(g,6)
  assert.ok(centre(a).z>70&&radius(a)<3.5)
  assert.ok(a.every(m=>!m.rushing))
  assert.equal(g.companies.get(a[0].rangeSquad).rushUntil,0)
})

test('an equal-strength tercio wins a frontal encounter against both older pike formations',()=>{
  for(const shape of ['line','column']){
    const g=field(),a=pikes(g,0,65,'tercio'),b=pikes(g,1,92,shape)
    attack(g,a,b);attack(g,b,a)
    const fighting=group=>group.filter(u=>u.hp&&!u.retreating).length
    for(let i=0;i<60*30&&fighting(a)&&fighting(b);i++)g.tick(1/30)
    assert.ok(fighting(a)>7&&fighting(b)===0,shape)
  }
})

test('bot closes ranks against approaching enemy pikes',()=>{
  const g=field()
  pikes(g,0,62,'line')
  const a=pikes(g,1,78,'line')
  controlBot(g,1)
  assert.ok(a.every(m=>m.formation==='tercio'))
})
