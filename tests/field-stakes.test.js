import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {advance,command,deploy,fortRange} from '../tools/fort-balance.mjs'
import {frame} from '../tools/duel-rooms.mjs'
import {applyFrame} from '../src/duel-client.js'
import {timber,stakePlan,WOOD_TIME} from '../src/field-stakes.js'
import {createSkeleton} from '../src/skeleton.js'
import {makePoseOutput,makePoseState,poseSoldier} from '../src/soldier-poses.js'
import {GRID} from '../src/control-hud.js'

const chop={action:'chop',x:80,z:51}
const line={action:'stakes',x:70,z:68,endX:91,endZ:68}
const dismantle={action:'dismantle',x:80.5,z:68}
const camp=(rank=3,team=0)=>{
  const g=fortRange()
  g.autoTeams=[false,false]
  for(let i=-3;i<4;i++)g.nodes.push({type:'wood',radius:.53,x:80+i*3,z:51})
  g.rebuildNavigation()
  const a=g.place({team,role:'jaeger',x:80,z:40,rank,angle:0}).units
  const c=g.companies.get(a[0].rangeSquad)
  const send=o=>g.command(team,{ids:[a[0].id],...o})
  return {g,a,c,send}
}
function stock(team=0){
  const f=camp(3,team)
  for(const u of f.a)u.bundle=true
  f.c.branches=f.a.length
  return f
}
function barrier(team=0){
  const f=stock(team)
  command(f.g,f.a,line)
  advance(f.g,41)
  assert.equal(f.g.stakes.length,21)
  return f
}

test('only veteran jaegers can cut branches at actual forest or young trees',()=>{
  const {g,a,c,send}=camp(2)
  assert.match(send(chop),/III/)
  assert.match(send(line),/III/)
  const b=deploy(g,'pikeman',0,67,23)
  assert.match(g.command(0,{...chop,ids:[b[0].id]}),/егеря/)
  c.rank=3
  assert.match(send({...chop,x:35}),/рощу/)
  assert.match(send({...chop,x:NaN}),/земле/)
  assert.match(send(line),/веток/)
  g.map.cover.push({x:40,z:40,id:'trees1',w:1.5,d:14,nx:1,nz:0})
  assert.equal(timber(g,{x:40,z:46}).length,6)
  assert.equal(send(chop),'')
  advance(g,WOOD_TIME.chop-1)
  assert.ok(a.some(u=>u.anim==='chop'))
  assert.ok(!c.branches)
  advance(g,15)
  assert.equal(c.branches,21)
  assert.ok(a.every(u=>u.bundle&&!u.woodPost))
  assert.match(send(chop),/уже/)
})

test('one stake per carrier, 20% movement penalty only, losses and retreat discard real bundles',()=>{
  const {a,c,g,send}=stock()
  const b=deploy(g,'jaeger',0,48,39)
  assert.equal(g.surfaceSpeed(a[0]),g.surfaceSpeed(b[0])*.8)
  const targets=deploy(g,'musketeer',1,80,45)
  // Only the deliberate casualty below should remove a bundle.
  for(const t of targets)t.silent=true
  const target=targets[0]
  g.strike(a[0],target)
  assert.equal(a[0].rounds,9)
  assert.equal(a[0].attackRecovery,b[0].attackRecovery)
  g.hit(a.at(-1),target,500)
  assert.equal(c.branches,20)
  assert.equal(stakePlan(g,c,{...line,endX:140}).parts.length,20)
  assert.equal(send(line),'')
  advance(g,2)
  assert.equal(send({action:'retreat'}),'')
  assert.ok(a.every(m=>!m.bundle&&!m.woodPost))
  assert.equal(c.branches,0)
  assert.equal(c.woodwork,null)
  assert.equal(g.stakes.length,0)
  assert.equal(g.surfaceSpeed(a[0]),1)
})

test('successive sections, Shift, stopping mid-build, diagonal barriers and manual removal',()=>{
  const {a,c,g,send}=stock()
  assert.match(send({...line,endZ:Infinity}),/земле/)
  assert.equal(send({...line,endX:80}),'')
  advance(g,22)
  assert.ok(a.some(u=>u.anim==='stakes'))
  assert.equal(g.stakes.length,0)
  assert.equal(send({action:'order',mode:'stop',x:0,z:0}),'')
  assert.equal(c.branches,21)
  assert.equal(send({...line,endX:80}),'')
  assert.equal(send({...line,x:86,endX:94,endZ:76,append:true}),'')
  assert.match(send({...line,append:true}),/веток/)
  advance(g,58)
  assert.equal(c.branches,0)
  assert.equal(g.stakes.length,21)
  assert.ok(!g.nav.line(74,65,74,72))
  assert.ok(!g.nav.line(91,69,88,74))
  assert.ok(g.nav.line(83,65,83,72))
  assert.ok(a.every(m=>!m.bundle))
  assert.equal(send({...dismantle,x:76}),'')
  advance(g,20)
  assert.equal(g.stakes.length,11)
  assert.ok(g.nav.line(74,65,74,72))
  assert.ok(!g.nav.line(91,69,88,74))
})

test('bullet cover is directional and local, pikes pierce it, bayonets and mounted melee do not',()=>{
  const {g,a}=barrier()
  const t=a[10]
  Object.assign(t,{x:80.5,z:67.2})
  const archer={...a[0],x:80.5,z:84,team:1}
  assert.equal(g.lane(archer,t).multiplier,.93)
  assert.equal(g.lane(archer,{...t,z:66}).multiplier,1)
  assert.equal(g.lane({...archer,z:60},t).multiplier,1)
  const [enemy]=deploy(g,'musketeer',1,80,83)
  Object.assign(enemy,{x:80.5,z:68.8,bayonet:true})
  const before=t.hp
  for(const role of ['musketeer','grenadier','cuirassier','hussar']){
    const rider=role==='cuirassier'||role==='hussar'
    Object.assign(enemy,{type:rider?'rider':'musketeer',variant:role,bayonet:!rider,range:1.55})
    assert.ok(!g.canHit(enemy,t))
    g.strike(enemy,t)
    assert.equal(t.hp,before)
  }
  Object.assign(enemy,{type:'pikeman',variant:'veteran',range:1.48,bayonet:false})
  assert.ok(g.canHit(enemy,t))
  g.strike(enemy,t)
  assert.ok(t.hp<before)
  assert.equal(g.meleeThreat(t),null)
})

test('enemy infantry dismantles by hand, cavalry cannot, artillery destroys only near its hit',()=>{
  const {g,a}=barrier()
  const original=g.stakes[10]
  command(g,a,{action:'order',x:80,z:36,mode:'move'})
  advance(g,20)
  const b=deploy(g,'pikeman',1,80,75)
  const h=deploy(g,'hussar',1,80,95)
  assert.match(g.command(1,{...dismantle,ids:[h[0].id]}),/пехота/)
  for(const role of ['musketeer','grenadier','jaeger','pikeman']){
    // Leave clearance behind the grenadiers for the loose formation.
    const foot=role==='pikeman'?b:deploy(g,role,1,80,{musketeer:80,grenadier:84,jaeger:105}[role])
    command(g,foot,dismantle)
    if(foot!==b)command(g,foot,{action:'order',x:80,z:125,mode:'move'})
  }
  advance(g,6)
  assert.ok(b.some(u=>u.anim==='dismantle'))
  assert.equal(g.stakes.length,21)
  advance(g,17)
  assert.equal(g.stakes.length,0)
  assert.equal(g.get(original.id),undefined)
  const {g:field}=barrier()
  const p=field.stakes[10]
  field.explodeRound({type:'grenade',team:1,damage:1,targetX:p.x,targetZ:p.z})
  assert.equal(field.stakes.length,21)
  const gun=deploy(field,'fieldgun',1,80,90,Math.PI)
  command(field,gun,{action:'order',target:p.id,mode:'attack',x:p.x,z:p.z})
  advance(field,5)
  assert.ok(field.stakes.length>=14&&field.stakes.length<=18,field.stakes.length)
  assert.equal(field.get(p.id),undefined)
  assert.ok(field.nav.line(80.5,65,80.5,72))
  assert.ok(!field.nav.line(72,65,72,72))
})

test('LAN frame shows own work and remaps finished obstacles without leaking a hidden line',()=>{
  const {a,c,g,send}=stock(1)
  const local=fortRange()
  const sync=()=>applyFrame(local,JSON.parse(JSON.stringify({...frame(g,1),events:[]})),1)
  assert.equal(send(line),'')
  sync()
  assert.equal(local.companies.get(c.key).branches,21)
  assert.equal(local.companies.get(c.key).woodwork.parts.length,21)
  advance(g,40)
  sync()
  assert.equal(local.stakes.length,21)
  assert.ok(!local.nav.line(78,63,78,72))
  assert.ok(local.stakes.every(p=>p.team===0&&local.get(p.id)===p))
  assert.ok(!local.get(a[0].id).bundle)
  assert.equal(frame(g,0).stakes.length,0)
  assert.equal(send(dismantle),'')
  advance(g,15)
  sync()
  assert.ok(local.nav.line(78,63,78,72))
})

test('command rows and real work poses remain usable with both infantry rigs',()=>{
  assert.equal(GRID,'QWERASDFZXCV')
  for(const anim of ['chop','plant','stakes','dismantle','pikeman']){
    const pike=anim==='pikeman'
    const rig=createSkeleton(JSON.parse(readFileSync(new URL('../art/'+(pike?'pikener':'musketeer')+'-next-clips.json',import.meta.url))))
    const u={id:8,type:pike?'pikeman':'musketeer',variant:'jaeger',x:0,z:0,angle:0,hp:60,
      anim:pike?'dismantle':anim==='plant'?'stakes':anim,planting:anim==='plant'}
    const st=makePoseState(u),out=makePoseOutput(rig.n)
    const heights=[]
    for(let i=0;i<150;i++){
      poseSoldier(rig,st,u,i/60,1/60,out)
      assert.ok(out.world.every(m=>m.elements.every(Number.isFinite)))
      heights.push(out.musket.elements[13]+out.musket.elements[5]*.61)
    }
    assert.ok(Math.max(...heights)-Math.min(...heights)>.27,anim)
  }
})

test('diagonal work through the starting line leaves every builder on walkable ground',()=>{
  const {a,c,g,send}=stock()
  const i=10,x=80.04+Math.sin(i*.8),z=40.1+Math.sin(i*.69),r=7.8
  const dx=Math.sin(i*.417)*r,dz=Math.cos(i*.417)*r
  assert.equal(send({...line,x:x-dx,z:z-dz,endX:x+dx,endZ:z+dz}),'')
  advance(g,36)
  assert.equal(g.stakes.length,16)
  assert.equal(c.branches,5)
  assert.ok(a.every(u=>g.nav.free(u.x,u.z)&&g.nav.path(u,80,29)))
  assert.equal(send({action:'order',x:80,z:29,mode:'move'}),'')
  advance(g,24)
  assert.ok(a.every(u=>u.z<34))
})

test('hold position is a stance, halt cancels the stance and the queued route',()=>{
  const {a,g,send}=camp()
  const move={action:'order',x:60,z:24,mode:'move'}
  assert.equal(send(move),'')
  assert.equal(send({action:'hold'}),'')
  advance(g,1)
  assert.ok(a.every(u=>u.holdPosition&&u.rangeHold&&u.task==='idle'))
  assert.equal(send({action:'halt'}),'')
  assert.ok(a.every(u=>!u.holdPosition&&!u.rangeHold))
  assert.equal(send({action:'hold'}),'')
  assert.equal(send(move),'')
  assert.ok(a.every(u=>!u.holdPosition))
  assert.equal(send({...chop,append:true}),'')
  assert.equal(send({action:'halt'}),'')
  assert.ok(!g.companies.get(a[0].rangeSquad).orders)
})
