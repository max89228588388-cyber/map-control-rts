import test from 'node:test'
import assert from 'node:assert/strict'
import {advance,command,deploy,fortRange,garrison} from '../tools/fort-balance.mjs'
import {controlBot} from '../src/control-bot.js'
import {ControlGame} from '../src/control.js'
import {CAMP_HP,CAMP_RADIUS,MARCH_SPEED,HEAVY,COMPANY_SIZE,RANKS} from '../src/control-rules.js'
import {damageFort,gate,mount,upgradeInfo,turnPlan} from '../src/field-forts.js'
import {distance,centre} from '../src/range-tactics.js'
import {inBox} from '../src/cover-geometry.js'
import {consumeRound,loadCompany,reserves} from '../src/control-supply.js'
import {grenadeStatus} from '../src/range-grenade.js'
import {frame} from '../tools/duel-rooms.mjs'
import {applyFrame} from '../src/duel-client.js'

const quiet=()=>{
  const g=fortRange()
  g.autoTeams=[false,false]
  return g
}
const company=(g,men)=>g.companies.get(men[0].rangeSquad)
const sync=(g,client,team=0)=>applyFrame(client,JSON.parse(JSON.stringify({...frame(g,team),events:[]})),team)
const damage=(g,p)=>damageFort(g,{type:'fieldgun',targetX:p.x,targetZ:p.z})
const issue=(g,men,action,extra={})=>g.command(men[0].team,{action,ids:[men[0].id],...extra})

test('all foot and horse companies leave both gates in threes, including rally orders, and regroup after retreat',()=>{
  for(const role of Object.keys(MARCH_SPEED)){
    const g=quiet()
    for(const team of [0,1]){
      if(team)g.camps[team].rally={x:126,z:111}
      const a=g.muster(team,role)
      assert.equal(company(g,a).formation,'column')
      assert.ok(a.every(u=>u.formation==='column'&&u.marchSpeed===MARCH_SPEED[role]*1.2))
      if(team)assert.ok(distance(centre(a.map(u=>u.rangePost)),g.camps[team].rally)<.1)
      command(g,a,{action:'formation',formation:role==='musketeer'?'square':'line'})
      command(g,a,{action:'order',mode:'move',x:team?116:52,z:team?103:50})
    }
    advance(g,14)
    for(const team of [0,1]){
      const [a]=g.army(team)
      command(g,a,{action:'retreat'})
      assert.ok(a.every(u=>u.retreating&&!u.formation))
    }
    advance(g,38)
    for(const team of [0,1]){
      const [a]=g.army(team)
      assert.ok(a.every(u=>!u.retreating&&!u.guard&&u.formation==='column'),role)
      assert.ok(distance(centre(a),g.camps[team])<CAMP_RADIUS)
      command(g,a,{action:'formation',formation:'line'})
      assert.ok(a.every(u=>!u.formation))
    }
  }
  const g=quiet()
  for(const role of ['fieldgun','medic','evac','supply','tow'])assert.equal(company(g,g.muster(0,role)).formation,null)
})

test('armour at rank III preserves drill, experience and ammo, removes both rush paths and equips replacements',()=>{
  const g=quiet(),a=g.place({role:'musketeer',team:0,rank:2,x:69,z:70,angle:0,formation:'ranks'}).units
  const c=company(g,a)
  assert.ok(issue(g,a,'heavy'))
  c.rank=3;c.xp=RANKS[3]+14
  for(const u of a)u.rank=3
  g.stock[0].armor=20
  assert.ok(issue(g,a,'heavy'))
  assert.equal(g.stock[0].armor,20)
  g.stock[0].armor=24
  command(g,a,{action:'rush'})
  advance(g,.2)
  assert.ok(a.every(u=>u.rushing))
  g.stock[0].armor=24
  a[13].rounds=4
  command(g,a,{action:'heavy'})
  assert.ok(issue(g,a,'heavy'))
  assert.equal(g.stock[0].armor,3)
  assert.ok(a.every(u=>u.heavy&&!u.rushing&&u.formation==='ranks'))
  assert.equal(c.xp,RANKS[3]+14)
  assert.equal(a[13].rounds,4)
  assert.equal(a.filter(u=>u.guard).length,7)
  assert.equal(a[0].marchSpeed,MARCH_SPEED.musketeer*HEAVY.speed)
  g.hit(a[13],{type:'musketeer',team:1},40)
  assert.equal(a[13].maxHp-a[13].hp,27)
  command(g,a,{action:'formation',formation:'column'})
  assert.equal(a[0].marchSpeed,MARCH_SPEED.musketeer*HEAVY.speed*1.2)
  c.readyAt=0
  assert.ok(issue(g,a,'rush'))
  const b=deploy(g,'jaeger',1,69,97,Math.PI)
  for(const u of b)u.silent=true
  command(g,a,{action:'order',mode:'attack',x:69,z:97,target:b[10].id})
  advance(g,4)
  assert.equal(c.rushUntil,0)
  const local=quiet()
  sync(g,local)
  assert.ok(local.get(a[0].id).heavy&&local.companies.get(c.key).heavy)
  const lost=a.at(-1)
  g.hit(lost,b[0],9999)
  command(g,a,{action:'retreat'})
  advance(g,44)
  const fresh=g.army(0)[0]
  assert.equal(fresh.length,COMPANY_SIZE)
  assert.ok(fresh.every(u=>u.heavy&&u.formation==='column'))
})

for(const kind of ['hook','grape'])test('repair restores collision, replacing only the destroyed '+kind+' uses a paid shipment',()=>{
  const g=quiet(),{men,fort:f,cart}=garrison(g,kind)
  const p=f.parts.find(p=>p.weapon===kind),armed=f.parts.filter(p=>p.armed).length
  const where=mount(p)
  damage(g,where)
  assert.ok(!p.armed&&p.hp&&p.lost)
  assert.deepEqual(upgradeInfo(g,f,kind).cost,{men:23,guns:13})
  damage(g,p)
  assert.ok(!p.hp&&!g.get(p.id)&&g.nav.free(p.x,p.z))
  assert.ok(issue(g,men,'armFort',{weapon:kind}))
  command(g,men,{action:'repairFort'})
  advance(g,2)
  assert.ok(f.work.paused&&men.some(u=>u.duty==='dig'))
  command(g,men,{action:'order',mode:'stop',x:0,z:0})
  assert.ok(!f.work&&!p.hp)
  command(g,men,{action:'repairFort'})
  advance(g,20)
  assert.ok(!f.work&&f.parts.every(p=>p.hp===p.maxHp))
  assert.ok(g.get(p.id)===p&&!g.nav.free(p.x,p.z)&&!p.armed)
  assert.ok(issue(g,men,'repairFort'))
  const stock={...g.stock[0]}
  command(g,men,{action:'armFort',weapon:kind})
  assert.equal(stock.men-g.stock[0].men,23)
  assert.equal(stock.guns-g.stock[0].guns,13)
  assert.ok(!p.armed&&p.ordered)
  advance(g,2)
  assert.ok(!p.armed&&cart.recipient)
  advance(g,70)
  assert.ok(p.armed&&!p.lost&&p.rounds===5)
  assert.equal(f.parts.filter(p=>p.armed).length,armed)
})

test('the new garrison turns a captured fort and the guest sees new walls, entrance, guns and remaining charges',()=>{
  const g=quiet(),local=quiet(),{men,fort:f,cart}=garrison(g,'hook')
  command(g,men,{action:'armFort',weapon:'grape'})
  advance(g,71)
  command(g,[cart],{action:'order',mode:'move',x:32,z:29})
  command(g,men,{action:'order',mode:'move',x:25,z:41})
  advance(g,41)
  assert.ok(!f.company)
  const a=deploy(g,'musketeer',1,80,115,Math.PI)
  command(g,a,{action:'order',x:f.x,z:f.z,cover:f.id})
  advance(g,42)
  assert.equal(f.team,1)
  assert.ok(a.every(m=>inBox(m.x,m.z,f)))
  const entrance=gate(f)
  const guns=f.parts.filter(p=>p.armed)
  assert.equal(guns.length,6)
  guns.forEach((p,i)=>p.rounds=i)
  const snapshots=guns.map(p=>({...p}))
  assert.ok(turnPlan(g,f,0).error)
  assert.ok(!turnPlan(g,f,Math.PI).error)
  const angle=Math.PI/2
  command(g,a,{action:'turnFort',angle})
  advance(g,4)
  assert.equal(f.angle,0)
  assert.ok(a.some(m=>m.anim==='dig'))
  sync(g,local,1)
  assert.equal(local.fleches[0].work.kind,'turn')
  const rev=local.nav.rev
  advance(g,21)
  sync(g,local,1)
  assert.ok(local.nav.rev>rev)
  assert.equal(f.angle,angle)
  assert.ok(!f.work&&distance(gate(f),entrance)>5)
  assert.ok(g.nav.free(gate(f).x,gate(f).z))
  assert.ok(guns.every((p,i)=>p.id===snapshots[i].id&&p.rounds===i&&distance(p,snapshots[i])>3))
  assert.ok(guns.every(p=>p.weapon==='hook'?p.x>f.x:p.x<f.x))
  assert.ok(guns.every(p=>!local.nav.free(p.x,p.z)&&local.get(p.id).rounds===p.rounds))
})

test('retreat routes go around the open gate and breached front, and the garrison itself can still withdraw',()=>{
  const g=quiet(),{men,fort:f}=garrison(g,'breach')
  for(const m of men)m.silent=true
  const b=g.camps[1]
  Object.assign(b,{x:80,z:144})
  g.rebuildNavigation()
  const a=deploy(g,'pikeman',1,80,44)
  command(g,a,{action:'retreat'})
  let passed=false
  for(let n=0;n<30*45;n++){
    g.tick(1/30)
    for(const u of a){
      if(Math.abs(u.z-f.z)<1)passed=true
      assert.ok(!inBox(u.x,u.z,f))
    }
  }
  assert.ok(passed&&a.every(u=>!u.retreating&&u.hp>0&&u.formation==='column'))
  command(g,men,{action:'retreat'})
  advance(g,52)
  assert.ok(men.every(u=>!u.retreating&&!u.fortId&&u.formation==='column'))
})

test('grenadiers have five volleys and one three-grenade load, replaced by the supply cart or the camp',()=>{
  const g=quiet(),a=deploy(g,'grenadier',0,64,75),c=company(g,a),aim={x:64,z:89}
  assert.deepEqual([c.grenades,reserves(g,a).capacity],[1,105])
  assert.ok(issue(g,a,'grenade',{x:64,z:95}))
  assert.equal(c.grenades,1)
  const powder=g.stock[0].ammo
  command(g,a,{action:'grenade',...aim})
  assert.equal(powder-g.stock[0].ammo,6)
  assert.equal(c.grenades,0)
  assert.equal(g.inFlight.length,3)
  assert.equal(new Set(g.inFlight.map(q=>q.attackerId)).size,3)
  assert.equal(g.inFlight[0].targetX,aim.x)
  assert.equal(g.inFlight[0].targetZ,aim.z)
  advance(g,65)
  assert.equal(c.grenades,0)
  assert.ok(!grenadeStatus(g,[a[0].id],aim).valid)
  assert.ok(issue(g,a,'grenade',aim))
  const [cart]=deploy(g,'supply',0,64,67),load=cart.load
  advance(g,5)
  assert.equal(load-cart.load,6)
  assert.equal(c.grenades,1)
  command(g,[cart],{action:'order',mode:'stop',x:0,z:0})
  command(g,a,{action:'grenade',...aim})
  for(const m of a)m.rounds=0
  command(g,a,{action:'retreat'})
  advance(g,48)
  assert.ok(a.every(m=>m.rounds===5))
  assert.equal(c.grenades,1)
})

test('the third star adds just one grenade volley, preserves cooldown and higher ranks never refill it',()=>{
  for(const spent of [false,true]){
    const g=quiet(),aim={x:64,z:89}
    const a=g.place({role:'grenadier',team:0,x:64,z:75,angle:0,rank:2}).units,c=company(g,a)
    const [enemy]=deploy(g,'pikeman',1,120,120)
    assert.equal(reserves(g,a).grenadeLimit,1)
    if(spent)command(g,a,{action:'grenade',...aim})
    for(const rank of [3,4,5]){
      c.xp=RANKS[rank]-1
      g.hit(enemy,a[0],1)
      assert.equal(c.rank,rank)
      assert.equal(reserves(g,a).grenadeLimit,2)
      assert.equal(c.grenades,spent?1:2)
      assert.ok(a.every(u=>u.rank===rank&&u.rounds===5))
    }
    if(spent)assert.equal(grenadeStatus(g,[a[0].id]).remaining,8)
    c.grenades=0
    const cart={load:11}
    loadCompany(g,a,cart)
    assert.deepEqual([c.grenades,cart.load],[1,5])
    assert.ok(reserves(g,a).ratio<1)
    loadCompany(g,a,cart)
    assert.deepEqual([c.grenades,cart.load],[1,5])
    cart.load=12
    loadCompany(g,a,cart)
    assert.deepEqual([c.grenades,cart.load,reserves(g,a).ratio],[2,6,1])
    c.grenades=0
    command(g,a,{action:'retreat'})
    advance(g,48)
    assert.equal(c.grenades,2)
  }
})

test('veteran grenadiers hold a captured redoubt and throw two volleys without losing posts or gun loads',()=>{
  const g=quiet(),guest=quiet(),{men,fort:f,cart}=garrison(g,'hook')
  command(g,men,{action:'order',mode:'move',x:25,z:35})
  command(g,[cart],{action:'order',mode:'move',x:28,z:23})
  advance(g,48)
  const a=g.place({role:'grenadier',team:1,x:80,z:110,angle:Math.PI,rank:3}).units,c=company(g,a)
  for(const append of [false,true])assert.match(issue(g,a,'fortify',{x:80,z:110,angle:0,append}),/только мушкетёры/)
  assert.equal(g.fleches.length,1)
  command(g,a,{action:'order',x:f.x,z:f.z,cover:f.id})
  advance(g,42)
  assert.equal(f.team,1)
  assert.ok(a.every(m=>m.fortReady&&inBox(m.x,m.z,f)))
  assert.equal(a.filter(m=>m.bayonet&&m.opening===-1).length,4)
  assert.equal(a.filter(m=>m.duty==='hook').length,4)
  assert.equal(c.grenades,2)
  const [gunner]=a.filter(u=>u.duty==='hook')
  assert.ok(consumeRound(g,gunner))
  const aim={x:80,z:67},duty=a.map(m=>m.duty)
  for(const n of [1,0]){
    const powder=g.stock[1].ammo
    command(g,a,{action:'grenade',...aim})
    assert.equal(powder-g.stock[1].ammo,6)
    assert.equal(c.grenades,n)
    assert.equal(g.inFlight.length,3)
    assert.ok(g.inFlight.every(q=>g.get(q.attackerId).duty==='fire'))
    assert.ok(issue(g,a,'grenade',aim))
    assert.equal(c.grenades,n)
    sync(g,guest,1)
    const copy=reserves(guest,guest.army(0)[0])
    assert.deepEqual([copy.grenades,copy.grenadeLimit,copy.shells],[n,2,19])
    assert.equal(grenadeStatus(guest,[a[0].id]).remaining,8)
    advance(g,.25)
    assert.equal(a.filter(u=>u.grenadeThrow).length,3)
    advance(g,8)
    assert.ok(a.every(m=>!m.grenadeThrow&&m.fortId===f.id&&m.rounds===5))
    assert.deepEqual(a.map(m=>m.duty),duty)
    assert.equal(reserves(g,a).shells,19)
  }
  assert.ok(issue(g,a,'grenade',aim))
  command(g,a,{action:'armFort',weapon:'grape'})
  const [wagon]=deploy(g,'supply',1,145,138)
  advance(g,55)
  assert.equal(a.filter(m=>m.duty==='grape').length,2)
  assert.deepEqual([reserves(g,a).shells,c.grenades],[30,2])
  assert.equal(wagon.load,210-6*2-2)
  command(g,a,{action:'grenade',...aim})
  advance(g,5)
  assert.equal(c.grenades,2)
  assert.equal(wagon.load,210-6*3-2)
  command(g,a,{action:'retreat'})
  assert.ok(!f.company&&a.every(m=>!m.fortId&&!m.duty))
})

test('hospital recovery and practice replay use the actual rank for the grenade limit',()=>{
  const g=quiet()
  g.place({role:'grenadier',team:0,x:80,z:80,angle:0,rank:4})
  g.restart()
  assert.equal(company(g,g.army(0)[0]).grenades,2)
  for(const rank of [4,5]){
    const key='0:grenadier:'+rank,h=g.hospitals[0]
    h.lost.push({role:'grenadier',key,team:0,rank,readyAt:0})
    h.reserve.push({squad:key,soldier:50+rank})
    assert.equal(g.restoreCompany(0,key),'')
    const c=g.companies.get(key)
    assert.deepEqual([c.rank,c.grenades],[rank-2,rank===5?2:1])
  }
})

test('guard posts recover after the siege, never over troops or after losing headquarters',()=>{
  const g=new ControlGame({startingSupply:false,bots:[false,false]})
  const [b,v]=g.redoubts
  g.hit(v,{type:'fieldgun',team:1},45)
  g.hit(b,{type:'fieldgun',team:1},9999)
  const enemy=g.soldier(g.company(1,'pikeman'),{x:b.x,z:b.z})
  enemy.silent=true
  g.time=21;g.service()
  assert.ok(v.hp>v.maxHp-45||distance(v,enemy)<v.range)
  g.time=66;g.service()
  assert.equal(b.hp,0)
  Object.assign(enemy,{x:230,z:150})
  const before=g.stock[0].men
  g.service()
  assert.ok(b.hp>0&&g.get(b.id)===b&&g.stock[0].men<before)
  g.tick(.05)
  assert.ok(!g.nav.free(b.x,b.z))
  g.hit(b,{type:'fieldgun',team:1},9999)
  g.hit(g.camps[0],{type:'fieldgun',team:1},9999)
  g.time+=120;g.service()
  assert.equal(b.hp,0)
})

test('the camp withstands ordinary fire and needs ten direct cannon hits',()=>{
  const g=quiet(),b=g.camps[1]
  assert.equal(b.hp,CAMP_HP)
  g.hit(b,{type:'pikeman',team:0},40)
  g.hit(b,{type:'musketeer',team:0},12)
  assert.ok(b.hp>=CAMP_HP-6)
  const shell={targetX:b.x,targetZ:b.z,type:'fieldgun',team:0,damage:75}
  for(let n=0;n<9;n++)g.explodeRound(shell)
  assert.ok(b.hp>0)
  g.explodeRound(shell)
  assert.equal(b.hp,0)
})

test('the bot keeps its charge, then gives veteran musketeers armour when it can afford a full company',()=>{
  const g=quiet()
  g.points=[{id:1,x:44,z:54,owner:null,resource:'guns',progress:0}]
  const a=g.place({role:'musketeer',team:1,x:92,z:101,angle:Math.PI,rank:3}).units
  const c=company(g,a)
  command(g,a,{action:'rush'})
  advance(g,.2)
  controlBot(g,1)
  assert.ok(!c.heavy)
  advance(g,4)
  g.stock[1].armor=20
  controlBot(g,1)
  assert.ok(!c.heavy)
  g.stock[1].armor=21
  controlBot(g,1)
  assert.ok(c.heavy&&a.every(u=>u.heavy&&!u.rushing))
  assert.equal(g.stock[1].armor,0)
})

test('the bot uses its grenade load against a clear cluster, holds it near allies and resupplies instead of retreating',()=>{
  for(const blocked of [false,true]){
    const g=quiet()
    const a=deploy(g,'grenadier',1,80,85,Math.PI)
    const b=deploy(g,'musketeer',0,80,71)
    for(const [i,m] of b.entries()){
      Object.assign(m,{x:78+i%5,z:70+Math.floor(i/5)*.6,silent:true})
    }
    if(blocked)deploy(g,'pikeman',1,80,74)
    const [cart]=deploy(g,'supply',1,82,94)
    controlBot(g,1)
    const shots=g.inFlight.filter(q=>q.type==='grenade')
    assert.equal(shots.length,blocked?0:3)
    if(blocked)continue
    assert.ok(!a[0].retreating&&company(g,a).grenades===0)
    for(const u of b)u.hp=0
    advance(g,5)
    assert.equal(company(g,a).grenades,1)
    assert.ok(cart.load<210)
  }
})

for(const role of ['musketeer','grenadier'])test('the bot takes over an enemy fort with '+role+', repairs the breach, turns its guns and orders only the missing barrel',()=>{
  const g=quiet(),{men,fort:f,cart}=garrison(g,'hook')
  damage(g,f.parts[2]);damage(g,f.parts[2])
  command(g,men,{action:'order',mode:'move',x:25,z:35})
  command(g,[cart],{action:'order',mode:'move',x:28,z:23})
  advance(g,48)
  g.time=221
  g.points=[{x:80,z:88,id:1,owner:1,resource:'guns',progress:0},
    {x:122,z:80,id:2,owner:1,resource:'ammo',progress:0},
    {x:85,z:40,id:3,owner:null,resource:'armor',progress:0}]
  const a=deploy(g,role,1,80,90,Math.PI),c=company(g,a)
  deploy(g,'supply',1,145,138)
  deploy(g,'pikeman',1,94,122)
  deploy(g,'jaeger',1,119,54)
  deploy(g,'reiter',1,57,114)
  c.post=1
  controlBot(g,1)
  assert.equal(f.team,1)
  assert.equal(f.company,c.key)
  advance(g,15)
  controlBot(g,1)
  assert.equal(f.work?.kind,'repair')
  advance(g,16)
  assert.ok(f.parts.every(p=>p.hp===p.maxHp))
  controlBot(g,1)
  assert.equal(f.work?.kind,'turn')
  advance(g,20)
  assert.ok(Math.cos(f.angle)<-.4)
  const guns=g.stock[1].guns
  controlBot(g,1)
  assert.equal(guns-g.stock[1].guns,13)
  assert.ok(f.parts[2].ordered)
  advance(g,45)
  assert.ok(f.parts[2].armed)
})

function flankAttack(role,z,formation){
  const g=fortRange(82)
  g.autoTeams=[false,false]
  g.bots=[false,true]
  g.time=120
  const men=deploy(g,'musketeer',1,80,80,Math.PI/2)
  const foe=deploy(g,role,0,80,z)
  if(formation)command(g,foe,{action:'formation',formation})
  const c=company(g,men)
  const rally={x:135,z:80}
  command(g,men,{action:'order',mode:'move',...rally})
  command(g,foe,{action:'order',mode:'attack',target:men[10].id,x:men[10].x,z:men[10].z})
  g.points=[{...rally,id:1,owner:null,claim:null,progress:0,resource:'ammo'}]
  return {g,men,foe,c}
}

test('a bot caught broadside answers before the files finish turning and fires a second volley',()=>{
  const {g,men}=flankAttack('musketeer',60)
  advance(g,2)
  assert.ok(g.shots[0]>0&&g.shots[1]>=8)
  advance(g,4)
  const spread=k=>Math.max(...men.map(m=>m[k]))-Math.min(...men.map(m=>m[k]))
  assert.ok(spread('x')>18&&spread('z')<2)
  advance(g,6)
  assert.ok(g.shots[1]>men.length)
})

test('the bayonets in front of a three-rank volley do not mask the shooting ranks',()=>{
  const {g,men,foe}=flankAttack('musketeer',49,'ranks')
  assert.ok(foe[0].guard)
  advance(g,10)
  assert.ok(g.shots[0]>=10&&g.shots[1]>=16)
  assert.ok(men.some(m=>m.rangeAttack?.returnFire))
})

test('fire on the end of a marching line overrides a distant rally throughout reloading',()=>{
  const {g,men,foe}=flankAttack('jaeger',44)
  advance(g,4)
  const pack=men.find(m=>m.hp>0).rangeAttack
  assert.ok(g.shots[1]>0&&pack?.members.some(id=>foe.some(m=>m.id===id)))
  for(let i=0;i<8;i++){
    advance(g,1)
    assert.ok(men.filter(m=>m.hp>0).every(m=>m.rangeAttack===pack&&m.task==='attack'))
  }
  assert.ok(g.shots[1]>=12&&centre(men.filter(m=>m.hp>0)).z<75)
})

test('a bot under unseen fire pulls towards home without targeting a hidden shooter',()=>{
  const {g,men,foe,c}=flankAttack('jaeger',44)
  const see=g.canSee.bind(g)
  g.canSee=(team,t)=>team===1&&t.team===0?false:see(team,t)
  g.hit(men[0],foe[0],6)
  controlBot(g,1)
  assert.ok(!c.returnTargets?.size&&men.every(m=>!m.rangeAttack))
  const to=centre(men.map(m=>m.rangePost))
  assert.ok(distance(to,g.camps[1])<distance(centre(men),g.camps[1])-8)
})

test('a resolved firefight does not make the victor run for home',()=>{
  const {g,men,foe,c}=flankAttack('musketeer',60)
  g.hit(men[0],foe[0],6)
  assert.ok(c.returnTargets?.has(foe[0].rangeSquad))
  for(const m of foe)m.hp=0
  controlBot(g,1)
  assert.ok(!(c.fallbackUntil>g.time))
  assert.ok(men.some(m=>m.rangePost?.x>115))
})

test('alternating fire from opposite sides does not flip the line back and forth',()=>{
  const {g,men,foe}=flankAttack('musketeer',59.6)
  const second=deploy(g,'musketeer',0,80,100.6,Math.PI)
  g.hit(men[10],foe[10],4)
  controlBot(g,1)
  const pack=men[0].rangeAttack
  assert.ok(pack?.members.includes(foe[10].id))
  for(let i=0;i<9;i++){
    // The other flank repeatedly becomes the nearer of the two.
    for(const m of second)m.z=i%2?100.6:100.2
    for(const m of [...foe,...second])m.cd=20
    g.hit(men[10],(i%2?foe:second)[10],2)
    advance(g,1)
    assert.ok(men.every(m=>m.rangeAttack===pack))
  }
  assert.ok(g.shots[1]>=men.length)
})
