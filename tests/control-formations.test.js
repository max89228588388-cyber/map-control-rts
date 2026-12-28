import test from 'node:test'
import assert from 'node:assert/strict'
import {ControlGame} from '../src/control.js'
import {MARCH_SPEED,RUSH,RUSH_COOLDOWN,COMPANY_SIZE} from '../src/control-rules.js'
import {bearing,centre,distance,offset,squarePlan} from '../src/range-tactics.js'
import {screen} from '../src/control-tactics.js'
import {initialGait} from '../src/infantry-gait.js'
import {frame} from '../tools/duel-rooms.mjs'
import {applyFrame} from '../src/duel-client.js'

const make=()=>new ControlGame({bots:[false,false],random:()=>.1,startingSupply:false})
const run=(g,t)=>{for(let i=0;i<Math.round(t*30);i++)g.tick(1/30)}
function place(g,team,role,z,n=COMPANY_SIZE,x=53){
  const c=g.company(team,role)
  return Array.from({length:n},(_,i)=>{
    const u=g.soldier(c,{x:x+(i-(n-1)/2)*1.14,z})
    Object.assign(u,{homeX:u.x,homeZ:u.z,angle:team?Math.PI:0,silent:true})
    return u
  })
}
const command=(g,a,action,more={})=>g.command(a[0].team,{action,ids:[a[0].id],...more})
const form=(g,a,formation)=>command(g,a,'formation',{formation})
const attack=(g,a,t)=>command(g,a,'order',{target:t.id,x:t.x,z:t.z,mode:'attack'})
const company=(g,group)=>g.companies.get(group[0].rangeSquad)
const march=(g,a,z,mode='move')=>command(g,a,'order',{x:53,z,mode,angle:0})

test('all four foot companies march as twenty-one. Only a rush, a retreat or a grenadier charge uses the run cycle',()=>{
  for(const role of ['jaeger','grenadier','musketeer','pikeman']){
    const g=make(),a=g.muster(0,role)
    assert.equal(a.length,21)
    assert.ok(a.every(m=>m.formation==='column'&&m.marchSpeed===MARCH_SPEED[role]*1.2))
    assert.equal(form(g,a,'line'),'')
    assert.ok(a.every(m=>g.nav.free(m.x,m.z)&&m.marchSpeed===MARCH_SPEED[role]))
    const unit={...a[0],anim:'walk',speed:MARCH_SPEED[role]*1.15}
    assert.equal(initialGait(unit).run,0)
    assert.equal(initialGait({...unit,retreating:true}).run,1)
    if(!RUSH[role])assert.ok(command(g,a,'rush'))
  }
  assert.ok(MARCH_SPEED.pikeman>MARCH_SPEED.musketeer&&MARCH_SPEED.pikeman<1.1*MARCH_SPEED.musketeer)
})
test('a manual rush is shared by the company, leaves orders intact, and cools down in simulation time',()=>{
  const g=make(),a=place(g,0,'pikeman',208),b=place(g,0,'musketeer',218)
  march(g,a,245);march(g,b,247)
  assert.equal(command(g,a,'rush'),'')
  assert.equal(command(g,b,'rush'),'')
  run(g,1)
  for(const m of a.concat(b)){
    assert.ok(m.rushing&&m.speed>3.8&&m.task==='move')
    assert.equal(initialGait(m).run,1)
  }
  assert.ok(command(g,a,'rush'))
  run(g,3)
  assert.ok(a.every(m=>m.rushing)&&b.every(m=>!m.rushing))
  run(g,2.2)
  assert.ok(a.every(m=>!m.rushing))
  g.tick(0)
  assert.equal(company(g,a).readyAt,RUSH_COOLDOWN)
  assert.ok(command(g,a,'rush'))
  run(g,RUSH_COOLDOWN-6.2)
  assert.equal(command(g,a,'rush'),'')
  assert.equal(command(g,a,'retreat'),'')
  run(g,.1)
  assert.ok(a.every(m=>m.retreating&&!m.rushing))
  assert.ok(command(g,a,'rush'))
})
test('pikemen wait for the hostile firing line during both focus fire and attack-move',()=>{
  for(const direct of [true,false]){
    const g=make(),a=place(g,0,'pikeman',208),[t]=place(g,1,'musketeer',240,1)
    const c=company(g,a)
    assert.equal(direct?attack(g,a,t):march(g,a,245,'attack'),'')
    run(g,3)
    assert.equal(c.rushUntil,0)
    for(let i=0;i<120&&!c.rushUntil;i++)g.tick(1/30)
    assert.ok(c.rushUntil>g.time)
    assert.deepEqual(g.events.filter(e=>e.type==='fieldCall'&&e.squad===c.key).map(e=>e.cue),['attack','rush'])
    const d=Math.min(...a.map(m=>distance(m,t)))
    assert.ok(d<=g.combatReach(t,a[8])+.65&&d>20,'trigger distance '+d)
  }
})
test('an ordinary march, a blocked lane and a stationary volley never spend an automatic rush',()=>{
  const g=make(),a=place(g,0,'pikeman',208),[t]=place(g,1,'musketeer',234,1)
  march(g,a,238);run(g,3)
  assert.equal(company(g,a).readyAt,0)
  const real=g.lane
  g.lane=()=>({blocked:true})
  attack(g,a,t);run(g,1)
  assert.equal(company(g,a).readyAt,0)
  g.lane=real;run(g,.3)
  assert.ok(company(g,a).readyAt>0)
  const game=make(),b=place(game,0,'musketeer',208),[v]=place(game,1,'musketeer',224,1)
  attack(game,b,v);run(game,2)
  assert.equal(company(game,b).readyAt,0)
})
test('three ranks deliver fourteen shots together while seven guards stay at their posts',()=>{
  const g=make(),a=place(g,0,'musketeer',208),enemy=place(g,1,'musketeer',239)
  assert.equal(form(g,a,'ranks'),'')
  run(g,9)
  for(const row of [0,1,2])assert.equal(a.filter(m=>m.fileRow===row).length,7)
  const guards=a.filter(m=>m.guard)
  assert.equal(guards.length,7)
  assert.equal(attack(g,a,enemy[8]),'')
  run(g,11)
  const volleys=g.events.filter(e=>e.type==='shot'&&e.team===0)
  assert.equal(new Set(volleys.map(e=>e.sourceId)).size,14)
  assert.ok(guards.every(m=>m.bayonet&&distance(m,m.rangeSlot)<.35&&distance(m,enemy[8])>15))
  const center=centre(a)
  assert.ok(guards.every(m=>m.z>center.z+1))
  assert.ok(a.filter(u=>!u.guard).every(m=>enemy.some(t=>g.canHit(m,t))))
  assert.equal(form(g,a,'ranks'),'')
  assert.ok(a.every(m=>!m.bayonet&&!m.formation))
})
test('a filled square has 14 outward bayonets, a 2-3-2 core, and the same roles in the preview',()=>{
  const g=make(),a=place(g,0,'musketeer',218)
  form(g,a,'square');run(g,9)
  const mid=centre(a)
  const rows=[2,1,0,-1,-2].map(i=>a.filter(m=>Math.abs(m.z-mid.z-1.14*i)<.3))
  assert.deepEqual(rows.map(s=>s.length),[4,4,5,4,4])
  assert.deepEqual(rows.map(s=>s.filter(m=>!m.guard).length),[0,2,3,2,0])
  assert.ok(a.some(m=>!m.guard&&distance(mid,m)<.2))
  for(const m of a){
    assert.equal(m.bayonet,m.guard)
    assert.equal(m.guard,Math.max(Math.abs(m.x-mid.x),Math.abs(m.z-mid.z))>2)
    if(m.guard)assert.ok(Math.cos(bearing(mid,m)-m.angle)>.86)
  }
  const slots=g.previewOrder(a.map(m=>m.id),53,227,null,.7,'move').points
  assert.equal(slots.length,21)
  assert.ok(slots.every(q=>q.guard===g.get(q.id).guard&&q.front===.7))
  assert.equal(new Set(slots.filter(p=>p.guard).map(q=>q.angle)).size,8)
  command(g,a,'bayonet')
  assert.ok(a.every(u=>u.bayonet&&!u.formation))
  command(g,a,'bayonet')
  assert.ok(a.every(u=>!u.bayonet&&!u.formation))
})
test('square guards strike and repel attacks from the sides, rear and corners without chasing',()=>{
  const g=make(),a=place(g,0,'musketeer',218)
  form(g,a,'square');run(g,9)
  const enemies=a.filter(m=>m.guard).map(m=>{
    const p=offset(m,m.angle,0,1.72)
    const [foe]=place(g,1,'pikeman',p.z,1,p.x)
    return {m,foe}
  })
  run(g,.55)
  assert.ok(enemies.every(({m,foe})=>foe.hp<foe.maxHp&&distance(m,foe)>1.9))
  assert.equal(g.shots[0],0)
  assert.ok(a.every(u=>distance(u,u.rangePost)<.4))
})
test('melee orders against the middle or opposite corner first meet the near side of the square',()=>{
  const g=make(),a=place(g,0,'musketeer',218)
  form(g,a,'square');run(g,9)
  const mid=centre(a),center=a.find(m=>distance(m,mid)<.3)
  for(const m of a.filter(q=>q.guard)){
    const p=offset(m,m.angle,0,1.8)
    const opposite=a.reduce((far,q)=>distance(q,p)>distance(far,p)?q:far)
    for(const target of [opposite,center]){
      const hit=screen(g,p,target)
      assert.ok(hit.guard&&distance(p,hit)<2.3)
    }
  }
})
test('the seven central muskets watch all four directions and fire without rotating the perimeter',()=>{
  for(const angle of [0,Math.PI/2,Math.PI,-Math.PI/2]){
    const g=make(),a=place(g,0,'musketeer',218)
    form(g,a,'square');run(g,9)
    const p=offset(centre(a),angle,0,15)
    const [t]=place(g,1,'musketeer',p.z,1,p.x)
    t.hp=t.maxHp=500
    command(g,a,'silence')
    run(g,1)
    const shooters=g.events.filter(e=>e.type==='shot'&&e.team===0).map(e=>e.sourceId)
    assert.deepEqual(new Set(shooters),new Set(a.filter(m=>!m.guard).map(m=>m.id)))
    assert.ok(t.hp<t.maxHp)
    assert.ok(a.every(m=>m.hp===m.maxHp&&distance(m,m.rangePost)<.3))
  }
})
test('both direct attack and attack-move stop a square at a firing position for the whole core',()=>{
  for(const direct of [true,false]){
    const g=make(),a=place(g,0,'musketeer',218)
    form(g,a,'square');run(g,9)
    const b=place(g,1,'musketeer',247)
    assert.equal(direct?attack(g,a,b[10]):march(g,a,249,'attack'),'')
    run(g,8)
    assert.equal(g.shots[0],7)
    assert.ok(a.every(m=>distance(m,m.rangeSlot)<.35&&distance(m,b[10])>15))
    assert.ok(a.filter(m=>!m.guard).every(m=>b.some(t=>g.canHit(m,t))))
  }
})
test('a depleted square fills the perimeter, returns to line on C, and survives loss of either role',()=>{
  for(let n=1;n<=COMPANY_SIZE;n++){
    const {slots}=squarePlan(n)
    assert.equal(slots.length,n)
    assert.ok(slots.every(p=>Number.isFinite(p.x+p.z+p.angle)&&slots.every(q=>q===p||distance(p,q)>1.01)))
  }
  const g=make(),a=place(g,1,'musketeer',218)
  form(g,a,'square');run(g,9)
  for(const guard of [true,false,true]){
    const victim=g.army(1)[0].find(m=>m.guard===guard)
    g.hit(victim,{team:0,type:'pikeman'},500)
    run(g,4)
    const live=g.army(1)[0]
    assert.ok(live.every(m=>m.guard===m.bayonet&&distance(m,m.rangePost)<.35))
    assert.equal(live.filter(m=>m.guard).length,squarePlan(live.length).slots.filter(p=>p.guard).length)
  }
  const survivors=g.army(1)[0]
  assert.equal(survivors.filter(m=>!m.guard).length,6)
  const client=make()
  applyFrame(client,structuredClone({...frame(g,1),events:[]}),1)
  assert.equal(client.army(0)[0].filter(m=>m.guard&&m.bayonet).length,12)
  form(g,survivors,'square')
  assert.ok(survivors.every(m=>!m.formation&&!m.guard&&!m.bayonet))
})
test('changing the front, compensating a casualty and transmitting orders preserve the correct roles on either LAN seat',()=>{
  const g=make(),a=place(g,1,'musketeer',214),client=make()
  assert.ok(g.command(0,{action:'formation',ids:[a[0].id],formation:'square'}))
  form(g,a,'ranks');run(g,9)
  const dead=a.find(u=>u.guard)
  g.hit(dead,{team:0,type:'pikeman'},500)
  run(g,2)
  const survivors=g.army(1)[0]
  assert.equal(survivors.filter(u=>u.guard).length,7)
  assert.equal(survivors.length,20)
  command(g,survivors,'rush')
  run(g,.2)
  applyFrame(client,structuredClone({...frame(g,1),events:[]}),1)
  const copy=client.army(0)[0]
  assert.equal(copy.filter(u=>u.guard).length,7)
  assert.equal(company(client,copy).readyAt,company(g,survivors).readyAt)
  assert.ok(copy.every(u=>u.formation==='ranks'&&u.rushing))
})

test('a square at the camp restores missing guards and shooters without a second command',()=>{
  const g=make(),a=g.muster(0,'musketeer')
  run(g,10);form(g,a,'square');run(g,8)
  for(const m of [a.find(u=>u.guard),a.find(u=>!u.guard)])g.hit(m,{team:1,type:'pikeman'},999)
  run(g,16)
  const full=g.army(0)[0]
  assert.equal(g.records[0].replaced,2)
  assert.equal(full.length,21)
  assert.equal(full.filter(m=>m.guard).length,14)
  assert.ok(full.every(m=>m.formation==='square'&&m.bayonet===m.guard&&distance(m,m.rangePost)<.35))
})

test('six returning companies fit in camp and replace all casualties without a second retreat order',()=>{
  const g=make()
  for(let i=0;i<6;i++){
    const group=place(g,0,'musketeer',g.camps[0].z-46,14,40+i*17)
    assert.equal(command(g,group,'retreat'),'')
  }
  g.stock[0].firearms=100
  run(g,68)
  assert.equal(g.records[0].replaced,42)
  for(const group of g.army(0)){
    assert.equal(group.length,21)
    assert.ok(group.every(m=>m.formation==='column'&&!m.retreating&&!m.guard&&!m.bayonet&&distance(g.camps[0],m)<18))
  }
})
