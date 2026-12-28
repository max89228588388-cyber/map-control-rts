import test from 'node:test'
import assert from 'node:assert/strict'
import {ControlGame} from '../src/control.js'
import {fogMemory,seesFrom,BALLOON_SPEED} from '../src/control-vision.js'
import {contactRange} from '../src/control-rules.js'
import {frame} from '../tools/duel-rooms.mjs'
import {applyFrame} from '../src/duel-client.js'
import {controlBot} from '../src/control-bot.js'

const make=()=>new ControlGame({startingSupply:false,bots:[false,false]})
function man(g,team,x,z,role='musketeer'){
  return g.soldier(g.company(team,role),{x,z})
}
const move=(g,b,x,z)=>g.command(b.team,{ids:[b.id],action:'flight',x,z})

test('a ridge hides the near side of an enemy column until a balloon spots it. Weapons still respect the ridge',()=>{
  const g=make(),a=man(g,0,105,179,'jaeger'),t=man(g,1,135,179)
  assert.ok(!g.canSee(0,t))
  const b=g.balloons[0]
  Object.assign(b,{x:a.x,z:a.z})
  assert.ok(g.canSee(0,t))
  assert.ok(!g.canHit(a,t)&&g.lane(a,t).blocked)
  assert.ok(seesFrom(g.map,{x:120,z:179,type:'musketeer'},150,201))
})
test('jaegers extend shared vision, even on open ground. Deep woods cut sight across the grove',()=>{
  const g=make(),a=man(g,0,40,118),t=man(g,1,40,156)
  assert.ok(!g.canSee(0,t))
  const scout=man(g,0,40,118,'jaeger')
  assert.ok(g.canSee(0,t))
  assert.ok(contactRange(scout)>contactRange(a)&&contactRange(scout)>contactRange({type:'fieldgun'}))
  assert.ok(!g.canHit(a,t))
  const flat={groundY:()=>0,inForest:x=>x>10&&x<24}
  assert.ok(!seesFrom(flat,{x:1,z:2},31,2))
  assert.ok(seesFrom(flat,{x:1,z:2,kind:'balloon'},31,2))
})
test('each player has one invulnerable observer. It can change course, hover, recall and never contests flags or victory',()=>{
  const g=make(),[b,red]=g.balloons
  assert.equal(g.balloons.length,2)
  assert.equal(g.army(0).length,0)
  assert.ok(g.command(0,{action:'flight',ids:[red.id],x:42,z:50}))
  assert.ok(move(g,b,-5,24))
  const z=b.z
  assert.equal(move(g,b,b.x,b.z-40),'')
  g.tick(1/30)
  assert.ok(Math.abs(b.z-z+BALLOON_SPEED/30)<1e-7)
  g.command(0,{ids:[b.id],action:'hover'})
  const at=b.z
  g.tick(1)
  assert.equal(b.z,at)
  g.command(0,{ids:[b.id],action:'recall'})
  g.tick(1)
  assert.equal(b.z,z)
  Object.assign(b,{x:g.points[0].x,z:g.points[0].z})
  g.capture(15)
  assert.equal(g.points[0].owner,null)
  const shooter=man(g,1,b.x,b.z-4)
  g.hit(b,shooter,99999);g.strike(shooter,b)
  assert.equal(b.hp,undefined)
  assert.equal(g.shots[1],0)
  assert.ok(g.command(1,{action:'order',mode:'attack',ids:[shooter.id],target:b.id,x:b.x,z:b.z}))
  g.hit(g.camps[0],shooter,100000);g.tick(.04)
  assert.equal(g.winner,1)
})
test('exploration persists but contacts and enemy capture progress disappear without observers',()=>{
  const g=make(),memory=fogMemory(g.map),b=g.balloons[0],p=g.points[2],t=man(g,1,p.x,p.z)
  p.progress=.35;p.claim=1
  const k=Math.floor(p.x/2)+Math.floor(p.z/2)*memory.w
  assert.equal(memory.update(g)[k],0)
  assert.ok(!g.canSee(0,t)&&!g.pointStatus(0,p).progress)
  const pos={x:b.x,z:b.z}
  b.x=p.x;b.z=p.z
  assert.equal(memory.update(g)[k],255)
  assert.equal(g.pointStatus(0,p).progress,.35)
  assert.ok(g.canSee(0,t))
  Object.assign(b,pos)
  const explored=memory.update(g)[k]
  assert.ok(explored>0&&explored<255)
  assert.ok(!g.canSee(0,t))
})
test('a LAN guest sees the correct balloon, and hidden units, grenade origins and gun crews are not broadcast',()=>{
  const g=make(),client=make(),own=g.balloons[1]
  const [gun]=g.muster(0,'fieldgun')
  const a=man(g,0,136,159,'grenadier')
  const p={type:'grenade',team:0,attackerId:a.id,origin:{x:a.x,z:a.z},targetX:148,targetZ:159,land:5,time:8}
  g.inFlight.push(p)
  const sync=()=>applyFrame(client,JSON.parse(JSON.stringify({...frame(g,1),events:[]})),1)
  sync()
  assert.equal(client.balloons[0].id,own.id)
  assert.equal(client.balloons[1],null)
  assert.ok(!client.get(gun.id)&&!client.get(a.id)&&!client.inFlight.length)
  assert.ok(!g.canSeeEvent(1,{type:'muzzle',team:0,sourceId:a.id}))
  assert.ok(!g.canSeeEvent(1,{type:'gunImpact',team:0,x:a.x,z:a.z}))
  assert.equal(move(g,own,150,150),'')
  Object.assign(own,{x:150,z:150})
  sync()
  assert.ok(client.get(a.id)&&client.inFlight.length===1)
  assert.equal(client.balloons[0].goalX,150)
  p.landed=true
  own.x=206;own.z=159
  sync()
  assert.ok(!client.get(a.id))
  assert.equal(client.inFlight[0].origin.x,p.targetX)
  assert.equal(client.inFlight[0].attackerId,undefined)
  controlBot(g,1)
  assert.ok(own.goalX!==own.x||own.goalZ!==own.z)
})
