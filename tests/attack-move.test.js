import test from 'node:test'
import assert from 'node:assert/strict'
import {PracticeGame} from '../src/practice.js'
import {centre,distance} from '../src/range-tactics.js'
import {frame} from '../tools/duel-rooms.mjs'
import {applyFrame} from '../src/duel-client.js'
import {ControlGame} from '../src/control.js'

function make(){
  const g=new PracticeGame(undefined,()=>.92)
  g.autoTeams=[false,false]
  return g
}
function place(g,team,role,x,z,formation='line'){
  const {units,error}=g.place({team,role,x,z,formation,angle:team?Math.PI:0})
  assert.ok(!error,role+' '+error)
  if(team)for(const u of units)u.silent=true
  return units
}
function run(g,seconds){
  for(let i=0;i<seconds*30;i++){g.tick(1/30);g.events.length=0}
}
function order(g,a,mode='attack',x=215,z=75,target=null){
  const cmd={action:'order',ids:[a[0].id],mode,x,z,angle:0,target:target?.id}
  assert.equal(g.command(a[0].team,cmd),'')
}
function eliminate(g,group){
  for(const u of group)g.hit(u,{team:1-u.team},1e5)
}

test('attack-move returns fire on the exposed flank, defeats two contacts, then reaches the original posts',()=>{
  const g=make(),a=place(g,0,'musketeer',215,30)
  const b=place(g,1,'reiter',246,34),c=place(g,1,'musketeer',215,72)
  assert.ok(distance(centre(a),centre(b))>a[0].range)
  assert.ok(a.some(m=>b.some(t=>g.canHit(m,t))))
  order(g,a)
  const posts=a.map(u=>u.rangePatrol)
  run(g,1)
  assert.ok(g.shots[0]>0)
  assert.ok(a.every(u=>u.rangeAttack?.members.includes(b[0].id)))
  eliminate(g,b)
  run(g,1)
  assert.ok(a.every(u=>u.task==='move'&&u.rangePost===u.rangePatrol))
  run(g,13)
  assert.ok(a.some(u=>u.rangeAttack?.members.includes(c[0].id)))
  eliminate(g,c)
  run(g,25)
  assert.ok(a.every((u,i)=>!u.rangeAttack&&!u.rangePatrol&&distance(u,posts[i])<.7))
})

test('normal marches ignore contact, focus attacks have no route, and stop or a new move overrides the march',()=>{
  for(const command of ['move','auto','focus','stop','replace','retreat']){
    const g=make(),a=place(g,0,'musketeer',215,30),b=place(g,1,'musketeer',215,45)
    if(command==='move'||command==='auto'){
      order(g,a,command)
      run(g,2)
      assert.equal(g.shots[0],0)
      assert.ok(a.every(u=>u.task==='move'&&!u.rangePatrol))
      continue
    }
    order(g,a)
    run(g,.6)
    if(command==='retreat')assert.equal(g.command(0,{action:'retreat',ids:[a[0].id]}),'')
    else if(command==='focus')order(g,a,'attack',215,45,b[10])
    else order(g,a,command==='stop'?'stop':'move',215,15)
    assert.ok(a.every(u=>!u.rangePatrol))
    if(command==='focus')assert.ok(a.every(u=>u.rangeAttack))
    eliminate(g,b)
    run(g,2)
    if(command==='stop')assert.ok(a.every(u=>u.rangeHold&&u.task==='idle'))
    if(command==='replace')assert.ok(a.every(u=>u.goalZ===15))
    if(command==='retreat')assert.ok(a.every(u=>u.retreating))
  }
})

test('a visible contact leaving weapon reach breaks off, and sight and blocked lanes are respected',()=>{
  const g=make(),a=place(g,0,'musketeer',215,30),b=place(g,1,'musketeer',215,44)
  const see=g.canSee,lane=g.lane
  g.canSee=()=>false
  order(g,a);run(g,.5)
  assert.ok(a.every(u=>!u.rangeAttack))
  g.canSee=see;g.lane=()=>({blocked:true})
  run(g,.5)
  assert.ok(a.every(u=>!u.rangeAttack))
  g.lane=lane;run(g,1)
  assert.ok(g.shots[0])
  for(const u of b){u.x+=47;u.rangePost=null;u.homeX=u.x}
  g.canSee=()=>true
  run(g,.6)
  assert.ok(a.every(u=>u.task==='move'&&u.goalZ===75&&!u.rangeAttack))
})

test('automatic formation repair during contact keeps the route and the bayonet screen',()=>{
  for(const formation of ['ranks','square']){
    const g=make(),a=place(g,0,'musketeer',215,30,formation),b=place(g,1,'musketeer',215,46)
    order(g,a);run(g,1)
    assert.ok(a.every(u=>u.rangeAttack))
    eliminate(g,[a[0]]);run(g,1)
    const group=a.slice(1)
    assert.ok(group.every(u=>u.rangePatrol&&u.formation===formation&&u.rangeAttack))
    eliminate(g,b);run(g,30)
    assert.ok(group.every(u=>!u.rangePatrol&&!u.rangeAttack&&u.formation===formation))
    assert.ok(distance(centre(group),{x:215,z:75})<.6)
  }
})

test('the selected army sees its own attack-move destination over LAN, never the other side’s',()=>{
  const g=make(),a=place(g,1,'reiter',215,30),b=place(g,0,'musketeer',215,45)
  order(g,a);run(g,.6)
  const client=new ControlGame()
  const packet=team=>JSON.parse(JSON.stringify({...frame(g,team),events:[]}))
  applyFrame(client,packet(1),1)
  const rider=client.get(a[0].id)
  assert.ok(rider.rangeAttack)
  assert.ok(Math.abs(rider.rangePatrol.destination.z-75)<1e-6)
  const seen=packet(0).units.find(u=>u.id===a[0].id)
  assert.ok(seen&&!seen.rangePatrol)
  assert.ok(b.every(u=>!u.rangePatrol))
})

test('a marching company targets the crew, passes abandoned guns and keeps moving when out of ammunition',()=>{
  const g=make(),a=place(g,0,'musketeer',215,30),[gun]=place(g,1,'fieldgun',215,44)
  order(g,a)
  g.stock[0].ammo=0
  g.updateTactics()
  assert.ok(a.every(u=>u.task==='move'&&!u.rangeAttack))
  g.stock[0].ammo=100
  run(g,.8)
  assert.ok(a.every(u=>u.rangeAttack&&g.guns.some(p=>p.crew.some(m=>m.id===u.targetId))))
  eliminate(g,g.guns.flatMap(p=>p.crew));run(g,1.2)
  assert.ok(gun.abandoned)
  assert.ok(a.every(u=>u.task==='move'&&u.rangePatrol&&!u.rangeAttack))
})
