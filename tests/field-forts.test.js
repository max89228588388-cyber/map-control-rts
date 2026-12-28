import test from 'node:test'
import assert from 'node:assert/strict'
import {ControlGame} from '../src/control.js'
import {controlBot} from '../src/control-bot.js'
import {frame} from '../tools/duel-rooms.mjs'
import {applyFrame} from '../src/duel-client.js'
import {inBox} from '../src/cover-geometry.js'
import {fortPlan,gate,post,blockedMelee,upgradeInfo} from '../src/field-forts.js'
import {advance,command,deploy,fortRange,garrison,skirmish} from '../tools/fort-balance.mjs'

const staffed=(a,job)=>a.filter(u=>u.hp>0&&u.duty===job).length
const build={action:'fortify',x:80,z:80,angle:0}
const upgrade=weapon=>({action:'armFort',weapon})
const free=(g,p)=>g.nav.free(p.x,p.z)
const shell=(g,p)=>g.explodeRound({targetX:p.x,targetZ:p.z,type:'fieldgun',damage:1,team:1})

test('fieldwork on a hill follows the chosen bearing and has only a rear gate',()=>{
  const g=new ControlGame({bots:[false,false]})
  const x=225,z=100,angle=.5
  assert.ok(g.map.groundY(x,z)>5)
  const men=g.muster(0,'musketeer')
  men.forEach((u,i)=>{g.clearOrder(u);u.x=x+i%5-2;u.z=z+Math.floor(i/5)-2})
  command(g,men,{...build,x,z,angle})
  const f=g.fleches[0]
  advance(g,6)
  assert.ok(f.progress>0&&f.progress<1)
  assert.ok(f.parts.every(p=>free(g,p)&&!g.get(p.id)))
  assert.equal(staffed(men,'guard'),0)
  assert.ok(upgradeInfo(g,f,'hook').error)
  advance(g,16)
  assert.ok(f.progress<1)
  advance(g,14)
  assert.equal(f.progress,1)
  assert.equal(f.angle,angle)
  assert.ok(f.parts.every(p=>!free(g,p)&&g.get(p.id)===p))
  assert.ok(free(g,gate(f)))
  assert.ok(men.every(u=>inBox(u.x,u.z,f)&&u.fortReady))
  assert.equal(staffed(men,'guard'),4)
  assert.equal(staffed(men,'fire'),17)
  assert.ok(fortPlan(g,0,x+5,z+5,.25).error)
  assert.ok(fortPlan(g,0,1e150,z,0).error)
  assert.ok(fortPlan(g,0,g.points[0].x,g.points[0].z,0).error)
})

test('build waits for the previous order, cancels cleanly, and rejects other companies',()=>{
  const g=fortRange()
  const a=deploy(g,'musketeer',0,80,48)
  const j=deploy(g,'jaeger',0,80,124)
  assert.ok(g.command(0,{...build,ids:[j[0].id]}))
  assert.ok(fortPlan(g,0,80,124,0,a[0].rangeSquad).error)
  command(g,a,{action:'order',mode:'move',x:80,z:66})
  command(g,a,{...build,append:true})
  assert.equal(g.fleches.length,0)
  advance(g,20)
  assert.ok(g.fleches[0].progress<1)
  command(g,a,{action:'order',mode:'stop',x:0,z:0})
  assert.equal(g.fleches.length,0)
  assert.ok(a.every(u=>!u.fortId&&!u.duty&&!u.bayonet))
  command(g,a,build)
  command(g,a,{action:'order',mode:'move',x:80,z:47,append:true})
  advance(g,50)
  assert.equal(g.fleches[0].progress,1)
  assert.equal(g.fleches[0].company,null)
  assert.ok(a.every(u=>!inBox(u.x,u.z,g.fleches[0])))
})

test('both batteries use the gun budget, occupy six musketeers and obey range and facing',()=>{
  const g=fortRange()
  const {men,fort}=garrison(g)
  const stock=g.stock[0],ids=[men[0].id]
  Object.assign(stock,{guns:24,men:135})
  assert.ok(g.command(0,{...upgrade('grape'),ids}))
  assert.equal(stock.men,135)
  stock.guns=75
  command(g,men,upgrade('grape'))
  assert.equal(stock.guns,50)
  assert.equal(stock.men,90)
  assert.ok(g.command(0,{...upgrade('grape'),ids}))
  command(g,men,upgrade('hook'))
  assert.equal(stock.guns,0)
  assert.equal(stock.men,0)
  const supply=deploy(g,'supply',0,23,18)
  advance(g,40)
  command(g,supply,{action:'order',mode:'move',x:23,z:18})
  assert.deepEqual(['guard','fire','grape','hook'].map(job=>staffed(men,job)),[4,11,2,4])
  const grape=men.find(u=>u.duty==='grape'),hook=men.find(u=>u.duty==='hook')
  const enemy={type:'pikeman',team:1,hp:80,radius:.3,x:80,z:69}
  assert.ok(g.canHit(grape,enemy))
  assert.ok(!g.canHit(grape,{...enemy,z:56}))
  assert.ok(!g.canHit(grape,{...enemy,type:'musketeer'}))
  assert.ok(g.canHit(hook,{...enemy,z:112}))
  assert.ok(!g.canHit(hook,enemy))
  assert.ok(!g.canHit(men.find(u=>u.duty==='fire'),{...enemy,z:112}))
  command(g,men,{action:'order',mode:'move',x:80,z:26})
  advance(g,42)
  assert.ok(men.every(u=>!u.fortId&&!u.duty&&!inBox(u.x,u.z,fort)))
  g.autoTeams[1]=false
  const j=deploy(g,'jaeger',1,80,113,Math.PI)
  command(g,j,{action:'order',x:fort.x,z:fort.z,cover:fort.id})
  advance(g,48)
  assert.equal(fort.team,1)
  assert.ok(j.every(u=>inBox(u.x,u.z,fort)&&u.duty==='fire'&&!u.bayonet))
  assert.equal(fort.parts.filter(p=>p.armed).length,6)
  assert.ok(g.command(1,{...upgrade('hook'),ids:[j[0].id]}))
  assert.ok(g.lane({x:80,z:109},j[0]).multiplier<1)
})

test('a gun ordered against a specific parapet can disable its weapon and cut a real path',()=>{
  const g=fortRange()
  const {fort}=garrison(g,'hook')
  g.autoTeams[1]=false
  const guns=deploy(g,'fieldgun',1,80,123,Math.PI),p=fort.parts[2]
  const outside=post(p,0,1),inside={...post(p,0,-1),fortId:fort.id,kind:'unit'}
  assert.ok(blockedMelee(g,outside,inside))
  assert.ok(g.lane(outside,inside).multiplier<1)
  g.explodeRound({type:'grenade',team:1,targetX:p.x,targetZ:p.z,damage:1})
  assert.equal(p.hp,p.maxHp)
  command(g,guns,{action:'order',mode:'attack',x:p.x,z:p.z,target:p.id})
  for(let i=0;i<90&&p.hp;i++)advance(g,1)
  assert.ok(g.shots[1]>=2)
  assert.equal(p.armed,false)
  assert.equal(p.hp,0)
  assert.ok(!g.get(p.id)&&free(g,p))
  assert.ok(!blockedMelee(g,outside,inside))
  assert.equal(g.lane(outside,inside).multiplier,1)
  for(const q of fort.parts)if(q.hp){shell(g,q);shell(g,q)}
  assert.equal(g.fleches.length,0)
  assert.ok(g.units.every(u=>!u.fortId))
})

test('a LAN frame mirrors crew and mounts and opens a breach on the other player’s map',()=>{
  const g=fortRange(),viewer=fortRange()
  const {fort,men}=garrison(g,'hook')
  const sync=seat=>applyFrame(viewer,JSON.parse(JSON.stringify({...frame(g,seat),events:[]})),seat)
  sync(0)
  assert.equal(viewer.companies.get(men[0].rangeSquad).fortId,fort.id)
  assert.equal(staffed(viewer.units,'hook'),4)
  const p=fort.parts[2]
  assert.ok(!free(viewer,p))
  shell(g,p)
  sync(0)
  assert.equal(viewer.get(p.id).armed,false)
  assert.ok(!free(viewer,p))
  shell(g,p)
  sync(1)
  assert.equal(viewer.fleches[0].team,1)
  assert.ok(free(viewer,p)&&!viewer.get(p.id))
  assert.equal(viewer.get(fort.parts[0].id).team,1)
})

const lastStand=(role,weapon)=>skirmish(role,weapon,false,777,true)
test('two pikes engage at the gate, canister cuts losses, and a breach draws its own guards',()=>{
  const plain=lastStand('pikeman'),grape=lastStand('pikeman','grape')
  assert.equal(plain.leading,2)
  assert.equal(plain.attackers+grape.attackers,0)
  assert.ok(plain.defenders>=7&&plain.defenders<=14)
  assert.ok(grape.defenders>plain.defenders)
  const breach=lastStand('pikeman','breach')
  assert.equal(breach.extraGuards,2)
  assert.ok(breach.defenders<plain.defenders)
})
test('four hook guns win a frontal exchange with two line companies or one jaeger company',()=>{
  for(const role of ['pair','jaeger']){
    const result=lastStand(role,'hook')
    assert.equal(result.attackers,0)
    assert.ok(result.defenders>0&&result.defenders<=(role==='pair'?7:12))
  }
})

test('the bot defends a threatened flag, releases an idle garrison and aims guns at armed walls',()=>{
  const g=new ControlGame({bots:[false,false],startingSupply:false})
  g.time=185
  for(const p of g.points.slice(0,3))p.owner=1
  const flag=g.points[0]
  const position=(men,z)=>men.forEach((u,i)=>{
    g.clearOrder(u);u.x=flag.x+i%5-2;u.z=z+Math.floor(i/5)-2
  })
  const a=g.muster(1,'musketeer')
  position(a,flag.z)
  for(const role of ['jaeger','pikeman','pikeman'])g.muster(1,role)
  const red=g.muster(0,'musketeer')
  position(red,flag.z+46)
  Object.assign(g.balloons[1],{x:flag.x,z:flag.z+46})
  controlBot(g,1)
  assert.equal(g.fleches[0].company,a[0].rangeSquad)
  g.time+=85
  position(red,flag.z-120)
  controlBot(g,1)
  assert.ok(!a[0].fortId)
  const s=fortRange()
  garrison(s,'hook')
  s.autoTeams[1]=false
  const [gun]=deploy(s,'fieldgun',1,80,119,Math.PI)
  controlBot(s,1)
  const wall=s.get(gun.targetId)
  assert.equal(wall.type,'parapet')
  assert.ok(wall.armed)
})
