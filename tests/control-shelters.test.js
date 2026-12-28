import test from 'node:test'
import assert from 'node:assert/strict'
import {Group} from 'three/webgpu'
import {ControlGame} from '../src/control.js'
import {controlMap} from '../src/control-map.js'
import {controlBot} from '../src/control-bot.js'
import {farmsteads} from '../src/farmsteads.js'
import {fieldLayout} from '../src/field-layout.js'
import {seesFrom} from '../src/control-vision.js'
import {coverPoint,inBox,underCover} from '../src/cover-geometry.js'
import {occupiedStance} from '../src/combat-range.js'
import {occupant} from '../src/control-shelters.js'
import {frame} from '../tools/duel-rooms.mjs'
import {applyFrame} from '../src/duel-client.js'

const make=()=>new ControlGame({bots:[false,false],random:()=>0,startingSupply:false})
const run=(g,t)=>{for(let i=0;i<t*30;i++)g.tick(1/30)}
const command=(g,a,cmd)=>g.command(a[0].team,{ids:[a[0].id],...cmd})
const occupy=(g,a,b)=>command(g,a,{action:'order',mode:'auto',x:b.x,z:b.z,cover:b.id})
function start(g,a,b,side=-1){
  for(const [i,m] of a.entries()){
    g.clearOrder(m)
    const p=coverPoint(b,side*(b.w/2+5+Math.floor(i/7)),(i%7-3)*1.1)
    const {x,z}=g.nav.project(p.x,p.z)
    Object.assign(m,{x,z,homeX:x,homeZ:z,goalX:x,goalZ:z})
  }
}
function arrive(g,b,role='musketeer',team=0){
  const a=g.muster(team,role)
  start(g,a,b)
  assert.equal(occupy(g,a,b),'')
  run(g,11)
  assert.ok(a.every(u=>u.rangeRoom===b.id&&underCover(u)),b.id)
  return a
}

test('farms are level on both sides, clear of tracks and reachable from either door',()=>{
  const g=make(),m=g.map,a=g.muster(0,'musketeer'),roads=fieldLayout(m).roads.flat()
  assert.equal(new Set(m.houses.map(b=>b.style)).size,4)
  assert.ok(m.houses.length>=12)
  assert.ok(m.fields.some(f=>f.crop==='rye')&&m.fields.some(f=>f.crop==='plough'))
  for(const b of m.houses){
    const twin=m.houses.find(p=>p.x===m.width-b.x&&p.z===m.height-b.z)
    assert.equal(twin.style,b.style)
    assert.equal(m.ground(b.x,b.z),m.ground(twin.x,twin.z))
    assert.ok(!g.nav.free(b.x,b.z))
    assert.ok(!roads.some(([x,z])=>inBox(x,z,b,1.2)))
    for(const s of [-1,1]){
      start(g,a,b,s)
      if(s<0)command(g,a,{action:'formation',formation:'column'})
      assert.equal(occupy(g,a,b),'')
      assert.ok(a.every(u=>!u.formation&&u.rangeEnter&&g.nav.free(u.goalX,u.goalZ)))
      run(g,12)
      assert.equal(new Set(a.map(u=>[u.x,u.z].join())).size,21)
      assert.ok(a.every(u=>u.rangeRoom===b.id&&inBox(u.x,u.z,b)&&
        Math.abs(m.ground(u.x,u.z)-m.ground(b.x,b.z))<.02),b.id)
      assert.equal(command(g,a,{action:'order',mode:'stop',x:0,z:0}),'')
      assert.ok(a.every(u=>u.rangeRoom===b.id))
      const to=coverPoint(b,s*17)
      assert.equal(command(g,a,{action:'order',mode:'move',...to}),'')
      assert.ok(a.every(u=>!u.rangeRoom&&!u.rangeCover&&g.nav.free(u.x,u.z)))
    }
  }
})

test('an opaque house blocks sight and bullets, defenders see and fire from all sides with real protection',()=>{
  const g=make(),b=g.map.houses[0]
  const left=coverPoint(b,-12),right=coverPoint(b,12)
  assert.ok(g.lane(left,right).blocked)
  assert.ok(!seesFrom(g.map,left,right.x,right.z))
  assert.ok(seesFrom(g.map,{...left,kind:'balloon'},right.x,right.z))
  const a=arrive(g,b)
  const out=g.soldier(g.company(1,'musketeer'),left)
  const guard=a[0]
  for(const pos of [left,right,coverPoint(b,0,-12),coverPoint(b,0,12)]){
    Object.assign(out,pos,{homeX:pos.x,homeZ:pos.z})
    assert.equal(g.enemy(guard),out)
    assert.equal(g.lane(guard,out).multiplier,1)
    assert.equal(g.lane(out,guard).multiplier,b.protection)
  }
  const hp=guard.hp
  g.strike(out,guard)
  g.resolveBullet(g.inFlight.pop())
  assert.equal(hp-guard.hp,Math.round(out.damage*b.protection))
  const ammo=g.stock[0].ammo
  assert.equal(command(g,a,{action:'order',mode:'attack',target:out.id,x:out.x,z:out.z}),'')
  run(g,1.5)
  assert.ok(g.shots[0]>0&&g.stock[0].ammo<ammo)
  assert.ok(g.events.some(e=>e.type==='muzzle'&&e.room===b.id))
  assert.ok(a.every(u=>u.rangeRoom===b.id))
  assert.equal(command(g,a,{action:'retreat'}),'')
  assert.ok(a.every(u=>!u.rangeRoom&&!u.rangeEnter&&u.retreating&&g.nav.free(u.x,u.z)))
})

test('a single infantry company holds the building, including when both players arrive together',()=>{
  const g=make(),b=g.map.houses[1],a=g.muster(0,'pikeman'),c=g.muster(0,'grenadier')
  start(g,a,b);start(g,c,b,1)
  assert.equal(occupy(g,a,b),'')
  assert.match(occupy(g,c,b),/другой отряд/)
  const enemy=g.muster(1,'musketeer')
  start(g,enemy,b,1)
  assert.equal(occupy(g,enemy,b),'')
  run(g,11)
  const holders=g.units.filter(u=>u.hp>0&&u.rangeRoom)
  assert.ok(holders.length>0&&holders.length<=21)
  assert.equal(new Set(holders.map(u=>u.team)).size,1)
  const h=g.map.houses[2]
  for(const role of ['hussar','reiter','fieldgun','medic']){
    const group=g.muster(0,role)
    assert.match(occupy(g,group,h),/пехота/)
    assert.ok(group.every(u=>!u.rangeEnter))
  }
})

test('the opposing player can assault a garrison at the wall and use the empty house afterwards',()=>{
  const g=make(),b=g.map.houses[0]
  const a=arrive(g,b)
  for(const u of a){u.hp=1;u.silent=true}
  const pikemen=g.muster(1,'pikeman')
  start(g,pikemen,b,1)
  assert.equal(occupy(g,pikemen,b),'')
  assert.ok(pikemen.some(u=>u.rangeAttack))
  run(g,26)
  assert.ok(a.every(u=>u.hp<=0||!u.rangeRoom))
  assert.ok(!occupant(g,b,0))
  assert.ok(g.wounded.every(u=>g.nav.free(u.x,u.z)))
  assert.equal(occupy(g,pikemen,b),'')
  run(g,20)
  assert.ok(pikemen.every(u=>u.rangeRoom===b.id))
})

test('an invisible garrison is never exposed by hover or by the guest snapshot',()=>{
  const g=make(),b=g.map.houses[3],a=arrive(g,b,'jaeger')
  assert.equal(occupant(g,b,1),undefined)
  const client=make()
  const sync=()=>applyFrame(client,JSON.parse(JSON.stringify({...frame(g,1),events:[]})),1)
  sync()
  assert.ok(!client.get(a[0].id))
  Object.assign(g.balloons[1],coverPoint(b,9))
  sync()
  assert.equal(occupant(client,b,0).rangeRoom,b.id)
  assert.ok(a.every(m=>underCover(client.get(m.id))&&client.get(m.id).team===1))
})

test('only the covered men kneel, take reduced damage and display the shield at a short rock screen',()=>{
  const g=make(),b=g.map.cover.find(c=>c.d===14),a=g.muster(0,'jaeger')
  start(g,a,b)
  assert.equal(occupy(g,a,b),'')
  run(g,13)
  const protectedMen=a.filter(underCover),flank=a.filter(m=>!underCover(m))
  assert.equal(protectedMen.length,11)
  assert.equal(flank.length,10)
  const t=g.soldier(g.company(1,'jaeger'),coverPoint(b,10))
  for(const [m,safe] of [[protectedMen[5],true],[flank[0],false],[flank.at(-1),false]]){
    assert.equal(occupiedStance(m),safe?'kneel':'stand')
    assert.equal(g.lane(t,m).multiplier,safe?b.protection:1)
    const hp=m.hp
    g.strike(t,m);g.resolveBullet(g.inFlight.pop())
    assert.equal(hp-m.hp,safe?Math.round(t.damage*b.protection):t.damage)
  }
  const client=make()
  applyFrame(client,JSON.parse(JSON.stringify({...frame(g,0),events:[]})),0)
  assert.equal(client.units.filter(underCover).length,11)
})

test('the AI can take shelter near an enemy firing line',()=>{
  const g=make(),b=g.map.houses[0],a=g.muster(1,'jaeger'),f=g.muster(0,'musketeer')
  start(g,a,b)
  start(g,f,b,1)
  // The farmhouse blocks direct vision between the companies.
  Object.assign(g.balloons[1],coverPoint(b,10))
  for(const [i,u] of a.entries())Object.assign(u,coverPoint(b,-6.5+(i%3),(Math.floor(i/3)-3)*1.04))
  controlBot(g,1)
  assert.ok(a.every(u=>u.rangeEnter))
})

test('cutaway follows the camera, preserves the foundation and restores every facade on mouse leave',()=>{
  const map=controlMap(),scene=new Group(),v=farmsteads(scene,map,{})
  const mill=map.houses.find(b=>b.style==='mill'),root=scene.children[map.houses.indexOf(mill)]
  v.update({s:-.72,c:.69},mill.id,1)
  const faded=()=>new Set(root.children.filter(m=>m.material.transparent).map(m=>m.name))
  const parts=faded()
  assert.ok(parts.has('roof')&&parts.has('sails')&&!parts.has('floor')&&parts.size===4)
  assert.ok(scene.children[0].children.every(m=>!m.material.transparent))
  v.update({s:.72,c:-.69},mill.id,2)
  assert.ok([...faded()].filter(part=>!parts.has(part)).length===2)
  v.update({s:0,c:1},null,2)
  assert.equal(faded().size,0)
  v.dispose()
})
