import test from 'node:test'
import assert from 'node:assert/strict'
import {ControlGame} from '../src/control.js'
import {controlBot} from '../src/control-bot.js'
import {CAPTURE_SECONDS} from '../src/control-map.js'
import {rng} from '../src/map.js'

const make=()=>new ControlGame({bots:[false,false],random:rng(73)})
function company(g,team,role,x,z,size=21,health=1){
  const group=g.muster(team,role)
  for(const [i,u] of group.entries()){
    g.clearOrder(u)
    Object.assign(u,{x:x+i%7-3,z:z+Math.floor(i/7)-1,angle:team?Math.PI:0,hp:i<size?u.maxHp*health:0})
  }
  return group.slice(0,size)
}
function run(g,seconds){
  for(let i=0;i<seconds*30;i++){g.tick(1/30);g.events.length=0}
}

test('damaged pikemen exploit contact with reloading jaegers rather than turning back after a volley',()=>{
  const g=make(),a=company(g,1,'pikeman',215,35,17,.56),b=company(g,0,'jaeger',215,30)
  for(const u of b)u.cd=8
  controlBot(g,1)
  assert.ok(a.every(u=>!u.retreating&&u.rangeAttack))
  g.bots[1]=true
  run(g,5)
  assert.ok(a.every(u=>!u.retreating))
  assert.ok(b.some(u=>u.hp<u.maxHp))
})

test('the bot weighs a winnable firefight, secures a contested flag and still preserves a crippled company',()=>{
  const g=make(),p=g.points[8],a=company(g,1,'musketeer',p.x,p.z+3,13,.69)
  const b=company(g,0,'musketeer',p.x,p.z-4,6,.53)
  for(const u of b)u.cd=6
  g.capture(.1)
  assert.ok(p.contested)
  controlBot(g,1)
  assert.ok(a.every(u=>u.rangeAttack&&!u.retreating))
  for(const u of b)g.hit(u,a[0],999)
  g.bots[1]=true
  run(g,CAPTURE_SECONDS+1)
  assert.equal(p.owner,1)
  const danger=make(),remnant=company(danger,1,'pikeman',215,35,4)
  company(danger,0,'jaeger',215,30)
  controlBot(danger,1)
  assert.ok(remnant.every(u=>u.retreating))
})

test('a badly outnumbered bot abandons a losing exchange',()=>{
  const g=make(),a=company(g,1,'musketeer',215,48,13,.65)
  company(g,0,'musketeer',215,30)
  company(g,0,'jaeger',226,30)
  controlBot(g,1)
  assert.ok(a.every(u=>u.retreating))
})

test('a bot on campaign can pay for the first tow ahead of its gun without using the gun budget',()=>{
  for(const men of [464,465]){
    const g=new ControlGame({bots:[false,false],startingSupply:false,random:rng(73)})
    g.muster(1,'supply')
    g.time=540
    company(g,1,'pikeman',215,90)
    company(g,1,'musketeer',225,80)
    company(g,1,'jaeger',235,80)
    for(const p of g.points)p.owner=1
    Object.assign(g.stock[1],{men,guns:93})
    controlBot(g,1)
    assert.equal(g.camps[1].queue[0]?.role==='tow',men===465)
    if(men===465)assert.equal(g.stock[1].men,360)
  }
})
