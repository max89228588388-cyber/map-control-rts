import test from 'node:test'
import assert from 'node:assert/strict'
import {advance,command,deploy,fortRange} from '../tools/fort-balance.mjs'
import {frame} from '../tools/duel-rooms.mjs'
import {applyFrame} from '../src/duel-client.js'
import {AMBUSH_ACCURACY,occupiedStance,shotAccuracy} from '../src/combat-range.js'
import {ambushError,DETECTION_DISTANCE} from '../src/control-ambush.js'
import {controlBot} from '../src/control-bot.js'
import {squadMarkers} from '../src/control-markers.js'
import {centre,deployment,distance} from '../src/range-tactics.js'
import {musketElapsed,MUSKET_RELOAD,RIFLE_RELOAD} from '../src/range-reload.js'
import {formationBar} from '../src/formation-ui.js'

function scene(d=21){
  const g=fortRange(555)
  g.autoTeams=[false,false]
  const j=deploy(g,'jaeger',0,80,64),m=deploy(g,'musketeer',1,80,64+d,Math.PI)
  const forest=()=>{g.map.inForest=(x,z)=>z<68}
  const fire=()=>command(g,j,{action:'order',target:m[10].id,x:80,z:m[10].z,mode:'attack'})
  const hide=()=>command(g,j,{action:'ambush'})
  return {g,j,m,forest,fire,hide}
}
test('jaegers have only column and loose order, including the practice preview and queued deployment',()=>{
  const {g,j}=scene(54),c=g.companies.get(j[0].rangeSquad)
  assert.equal(g.layout[0].formation,'skirmish')
  assert.doesNotMatch(formationBar([c]),/formation:(line|ranks|square)/)
  assert.match(formationBar([c]),/formation:skirmish" data-grid="Y"/)
  const points=deployment(g,j,80,64,0)
  assert.ok(distance(centre(points),{x:80,z:64})<1e-6)
  assert.ok(new Set(points.map(q=>q.z.toFixed(2))).size>12)
  assert.ok(points.every(a=>points.every(b=>a===b||distance(a,b)>1.2)))
  command(g,j,{action:'formation',formation:'column'})
  command(g,j,{action:'order',mode:'move',x:80,z:50})
  command(g,j,{action:'formation',formation:'skirmish',append:true})
  assert.equal(c.formation,'column')
  assert.equal(c.orders.at(-1).formation,'skirmish')
  advance(g,20)
  assert.ok(!c.formation&&j.every(u=>u.task==='idle'&&!u.formation))
  assert.ok(distance(centre(j),{x:80,z:50})<.4)
  assert.ok(Math.max(...j.map(u=>u.z))-Math.min(...j.map(u=>u.z))>4)
})
test('an attack stops each rifle independently and keeps reloading on an ordinary withdrawal',()=>{
  const {g,j,m,fire}=scene(29)
  for(const t of m)t.silent=true
  const before=j.map(u=>({x:u.x,z:u.z}))
  fire()
  assert.ok(j.every(u=>!u.rangeSlot))
  advance(g,.9)
  assert.ok(g.shots[0]>0&&g.shots[0]<j.length)
  assert.ok(j.some(u=>u.anim==='walk'))
  advance(g,4.5)
  assert.equal(g.shots[0],j.length)
  assert.ok(j.some((u,i)=>distance(u,before[i])<.1))
  assert.ok(j.some((u,i)=>distance(u,before[i])>2))
  assert.ok(new Set(j.map(u=>u.rangeLastShot)).size>8)
  assert.equal(RIFLE_RELOAD,MUSKET_RELOAD*3)
  assert.ok(j.every(u=>u.attackRecovery===RIFLE_RELOAD&&u.rounds===9))
  const u=j[0],cd=u.cd
  assert.ok(musketElapsed(u)>0&&musketElapsed(u)<MUSKET_RELOAD)
  command(g,j,{action:'order',mode:'move',x:80,z:37})
  advance(g,5)
  assert.ok(u.anim==='walk'&&Math.abs(cd-u.cd-5)<.01)
  advance(g,23)
  assert.ok(j.every(m=>m.cd<=0))
  assert.equal(g.shots[0],j.length)
})
test('no ambush outside a grove, and no automatic concealment or gunfire on entering one',()=>{
  const {g,j,m,forest,hide}=scene()
  assert.match(g.command(0,{action:'ambush',ids:[j[0].id]}),/деревья/)
  assert.match(g.command(1,{action:'ambush',ids:[m[0].id]}),/егерей/)
  forest()
  assert.ok(j.every(u=>!u.ambush))
  Object.assign(g.balloons[1],{x:80,z:64,goalX:80,goalZ:64})
  assert.ok(g.canSee(1,j[0]))
  hide()
  advance(g,2)
  assert.ok(j.every(u=>u.ambush&&u.silent&&occupiedStance(u)==='kneel'&&g.canSee(0,u)&&!g.canSee(1,u)))
  assert.deepEqual(g.shots,[0,0])
  assert.equal(g.enemy(m[10]),null)
  assert.ok(g.command(1,{action:'order',mode:'attack',x:80,z:64,ids:[m[10].id],target:j[0].id}))
  g.playerTeam=1
  assert.ok(squadMarkers(g,[],.12,null,0).every(q=>q.u.team===1))
  const enemy=frame(g,1)
  assert.ok(!enemy.units.some(u=>u.variant==='jaeger')&&!enemy.companies.some(c=>c.role==='jaeger'))
  const friendly=fortRange()
  applyFrame(friendly,structuredClone({...frame(g,0),events:[]}),0)
  assert.equal(occupiedStance(friendly.get(j[0].id)),'kneel')
  hide()
  assert.ok(j.every(u=>!u.silent&&!u.ambush&&occupiedStance(u)==='stand'&&g.canSee(1,u)))
})
test('a miss exposes everyone, but each loaded rifle keeps its opening accuracy until firing',()=>{
  const {g,j,m,forest,hide,fire}=scene(24)
  forest()
  g.random=()=>.9999
  for(const t of m)t.silent=true
  const u=j[0],t=m[10],base=shotAccuracy(u,t)
  const start=j.map(m=>({x:m.x,z:m.z}))
  hide()
  assert.equal(shotAccuracy(u,t),base+AMBUSH_ACCURACY)
  fire()
  assert.ok(j.every(u=>u.rangeAttack?.anchored&&u.ambush))
  for(let i=0;i<32&&!g.shots[0];i++)g.tick(1/30)
  assert.equal(g.shots[0],1)
  assert.ok(!g.inFlight[0].hit)
  assert.ok(j.every(u=>!u.ambush&&g.canSee(1,u)))
  const first=g.get(g.inFlight[0].attackerId)
  assert.ok(!first.ambushShot&&j.filter(u=>u.ambushShot).length===20)
  assert.match(ambushError(g,j),/Дым/)
  advance(g,2)
  assert.ok(j.every((u,i)=>!u.ambushShot&&distance(start[i],u)<.05))
  assert.equal(shotAccuracy(u,t),base)
  assert.equal(g.shots[0],21)
  advance(g,5)
  assert.equal(ambushError(g,j),'')
})
test('close contact breaks concealment for the entire group with no surprise bonus or automatic re-hide',()=>{
  const {g,j,m,forest,hide}=scene()
  forest();hide()
  const scout=m[0],flank=j.reduce((a,b)=>a.x<b.x?a:b)
  Object.assign(scout,{x:flank.x-DETECTION_DISTANCE-.1,z:flank.z,rangePost:null,homeX:flank.x-DETECTION_DISTANCE,homeZ:flank.z})
  g.tick(1/30)
  assert.ok(j.every(u=>u.ambush))
  scout.x+=.3
  g.tick(1/30)
  assert.ok(j.every(u=>!u.ambush&&!u.ambushShot&&!u.silent))
  assert.ok(ambushError(g,j))
  scout.x-=6
  g.tick(1/30)
  assert.ok(j.every(u=>!u.ambush))
})
test('movement, retreat and long-distance pursuit cancel ambush, F opens fire from cover',()=>{
  for(const action of ['move','retreat','attack','silence']){
    const {g,j,forest,hide,fire}=scene(action==='attack'?36:19)
    forest();hide()
    if(action==='move')command(g,j,{action:'order',mode:'move',x:65,z:37})
    else if(action==='attack')fire()
    else command(g,j,{action})
    if(action==='silence'){
      advance(g,1.5)
      assert.ok(g.shots[0]>0)
    }else assert.ok(j.every(u=>!u.ambushShot))
    assert.ok(j.every(u=>!u.ambush&&!u.silent))
  }
})
test('loss of powder before discharge leaves the ambush and the loaded rifle intact',()=>{
  const {g,j,forest,hide,fire}=scene(22)
  forest();hide();fire()
  advance(g,.15)
  assert.ok(j.some(u=>u.windup>0))
  g.supplyPractice=()=>{}
  g.stock[0].ammo=0
  advance(g,1.2)
  assert.equal(g.shots[0],0)
  assert.ok(j.every(u=>u.ambush&&u.cd<=0&&u.rounds===10))
})
test('a bot firing from a grove falls back once, waits for the reload and re-engages',()=>{
  const {g,j,m,forest}=scene(22)
  forest()
  for(const t of m)t.silent=true
  const at=centre(j)
  controlBot(g,0)
  assert.ok(j.every(u=>u.ambush&&u.rangeAttack))
  advance(g,2)
  assert.equal(g.shots[0],j.length)
  controlBot(g,0)
  assert.ok(j.every(u=>u.task==='move'&&!u.retreating))
  for(let i=0;i<16;i++){advance(g,1);controlBot(g,0)}
  const back=centre(j)
  assert.ok(back.z<at.z-8&&back.z>at.z-20)
  assert.ok(j.every(u=>u.ambush&&u.cd>0))
  for(let i=0;i<16;i++){advance(g,1);controlBot(g,0)}
  assert.ok(g.shots[0]>j.length)
})
