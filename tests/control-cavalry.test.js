import test from 'node:test'
import assert from 'node:assert/strict'
import {ControlGame} from '../src/control.js'
import {controlBot} from '../src/control-bot.js'
import {loadCompany} from '../src/control-supply.js'
import {CAVALRY,CAVALRY_SIZE,CAVALRY_UNLOCK,COMPANY_SIZE,MAX_COMPANIES,RUSH_COOLDOWN,companySize,replacement} from '../src/control-rules.js'
import {rng} from '../src/map.js'
import {deployment,isMelee} from '../src/range-tactics.js'
import {applyFrame} from '../src/duel-client.js'
import {frame} from '../tools/duel-rooms.mjs'

const make=(random=rng(42))=>new ControlGame({startingSupply:false,bots:[false,false],random})
function run(g,t){
  for(let i=0;i<Math.round(t*30);i++){g.tick(1/30);g.events.length=0}
}
function position(g,group,x,z,angle=0){
  if(group[0].formation==='column')g.form(group,null,false)
  for(const u of group){g.clearOrder(u);u.angle=u.rangeFacing=angle}
  for(const p of deployment(g,group,x,z,angle)){
    const m=g.get(p.id)
    Object.assign(m,{x:p.x,z:p.z,homeX:p.x,homeZ:p.z,angle:p.angle,rangeFacing:p.angle,rangePost:p,task:'idle',speed:0})
  }
}
const order=(g,group,action,more={})=>g.command(group[0].team,{ids:[group[0].id],action,...more})
const attack=(g,group,t)=>order(g,group,'order',{mode:'attack',target:t.id,x:t.x,z:t.z})

test('both armies need five minutes and ten mounts even with early horse depots',()=>{
  const g=make(),posts=g.points.filter(p=>p.resource==='horses')
  assert.equal(posts.length,2)
  const initial={...g.stock[0]}
  assert.equal(initial.horses,5)
  assert.equal(g.rates(0).horses,.5)
  posts[0].owner=1
  assert.equal(g.rates(1).horses,.75)
  posts[0].contested=true
  assert.equal(g.rates(1).horses,.5)
  posts[0].contested=false
  for(const [role,n] of [['medic',1],['evac',2],['tow',4]]){
    assert.equal(g.recruit(0,role),'')
    assert.equal(g.stock[0].horses,initial.horses-n)
    g.cancelRecruit(0)
    assert.deepEqual(g.stock[0],initial)
  }
  run(g,CAVALRY_UNLOCK-1)
  for(const role of Object.keys(CAVALRY))assert.match(g.recruit(1,role),/5:00/)
  run(g,1)
  assert.ok(Math.abs(g.stock[0].horses-7.5)<1e-6)
  assert.match(g.recruit(0,'reiter'),/Лошади/)
  run(g,500)
  assert.ok(Math.abs(g.stock[0].horses-10)<1e-6)
  const before={...g.stock[0]}
  assert.equal(g.recruit(0,'medic'),'')
  assert.match(g.recruit(0,'hussar'),/Лошади/)
  assert.equal(g.cancelRecruit(0),'')
  assert.equal(g.recruit(0,'reiter'),'')
  assert.ok(g.stock[0].horses<1e-6)
  assert.equal(g.stock[0].armor,before.armor-10)
  assert.equal(g.stock[0].firearms,before.firearms-20)
  assert.equal(g.slotsUsed(0),1)
  assert.equal(g.army(0).length,0)
  run(g,CAVALRY.reiter.seconds)
  assert.equal(g.army(0)[0].length,10)
  assert.ok(g.army(0)[0].every(u=>u.type==='rider'&&u.variant==='reiter'))
  assert.equal(g.slotsUsed(0),1)
  assert.equal(g.recruit(1,'cuirassier'),'')
  assert.equal(g.rates(1).horses,.55)
  assert.ok(Math.abs(g.stock[1].horses-(.25*800/60+.55*20/60))<1e-6)
})
test('cavalry deploys five abreast, needs a combat slot and cannot enter a gun crew',()=>{
  assert.ok(CAVALRY_SIZE<COMPANY_SIZE)
  const g=make()
  for(const role of Object.keys(CAVALRY)){
    const a=g.muster(0,role)
    assert.equal(a.length,companySize(role))
    assert.ok(a.every(u=>u.formation==='column'))
    assert.equal(order(g,a,'formation',{formation:'line'}),'')
    const slots=deployment(g,a,215,30,0)
    assert.equal(new Set(slots.map(p=>p.z)).size,2)
    assert.equal(new Set(slots.map(p=>p.x)).size,5)
    assert.ok(a.every(u=>isMelee(u)===(role!=='reiter')))
    assert.equal(replacement(role).horses,1)
    assert.ok(replacement(role).men*CAVALRY_SIZE<CAVALRY[role].cost.men)
    assert.equal(g.coverLayout(a.map(u=>u.id),48,117),null)
  }
  const [gun]=g.muster(1,'fieldgun')
  gun.abandoned=true
  Object.assign(gun,{x:g.camps[0].x+11,z:g.camps[0].z-9})
  assert.match(attack(g,g.army(0)[0],gun),/пехотинца/)
  while(g.slotsUsed(0)<MAX_COMPANIES)g.muster(0,'hussar')
  g.time=CAVALRY_UNLOCK;g.stock[0].horses=20
  assert.match(g.recruit(0,'hussar'),/Предел/)
  assert.equal(g.recruit(0,'medic'),'')
})
test('manual and automatic hussar rush share cooldown, reiters keep their distance and pay per shot',()=>{
  const g=make(),a=g.muster(0,'hussar'),enemy=g.muster(1,'musketeer')
  position(g,a,215,61,Math.PI);position(g,enemy,215,30)
  assert.equal(attack(g,a,enemy[10]),'')
  run(g,.65)
  assert.ok(!a.some(m=>m.rushing))
  run(g,1.8)
  assert.ok(a.some(m=>m.rushing))
  assert.match(order(g,a,'rush'),/недоступен/)
  const c=g.companies.get(a[0].rangeSquad)
  g.time=c.readyAt
  assert.equal(order(g,a,'rush'),'')
  assert.equal(c.readyAt,g.time+RUSH_COOLDOWN)
  assert.equal(order(g,a,'retreat'),'')
  assert.equal(c.rushUntil,0)
  const b=make(),r=b.muster(0,'reiter'),t=b.muster(1,'musketeer')
  position(b,r,215,61,Math.PI);position(b,t,215,30)
  t.forEach(u=>u.silent=true)
  assert.ok(r[0].maxHp>a[0].maxHp&&r[0].marchSpeed>t[0].marchSpeed*2)
  assert.match(order(b,r,'rush'),/недоступен/)
  b.stock[0].ammo=0
  assert.equal(attack(b,r,t[10]),'')
  run(b,6)
  assert.ok(b.shots[0]<=5)
  assert.ok(r.every(u=>u.z>43&&!u.rushing))
  b.stock[0].ammo=50
  const first=b.shots[0]
  run(b,6)
  assert.ok(b.shots[0]-first>=10)
  assert.ok(Math.abs(b.stock[0].ammo-(50+b.rates(0).ammo/10-(b.shots[0]-first)))<1e-6)
  order(b,r,'silence')
  const last=b.shots[0]
  run(b,7)
  assert.equal(b.shots[0],last)
})
test('a full musket line has the edge over reiters in a costly open firefight',()=>{
  // Swap colours and engagement distances to cover both defensive fire
  // and advancing into range. Keep both sides supplied for a sustained
  // firefight. Powder, casualties and veterancy still use the game rules.
  const living=group=>group.filter(u=>u.hp>0).length
  for(const gap of [14,18,31]){
    let wins=0,survivors=0
    const duels=16
    for(let i=0;i<duels;i++){
      const g=make(rng(100+Math.floor(i/2)*572)),mounted=i%2
      // The northern road is now on a slope. Isolate weapon balance
      // from the extra range and speed changes conferred by elevation.
      g.map.groundY=()=>0
      g.map.travelFactor=()=>1
      const groups=[0,1].map(team=>g.muster(team,team===mounted?'reiter':'musketeer'))
      // Measure weapon balance to the last man. Neither side has a camp
      // to retreat to. Field disengagement is covered by control-victory.
      for(const camp of g.camps)camp.hp=0
      const riders=groups[mounted],line=groups[1-mounted]
      position(g,line,215,30)
      position(g,riders,215+(Math.floor(i/2)-2)*1.3,30+gap,Math.PI)
      if(gap!==14){
        assert.equal(attack(g,riders,line[10]),'')
        assert.equal(attack(g,line,riders[2]),'')
      }
      for(let s=0;s<270&&(living(line)&&living(riders)||g.inFlight.length);s++){
        if(s%30===0)for(const group of groups)loadCompany(g,group)
        run(g,1)
      }
      assert.ok(g.shots.every(n=>n>0))
      if(living(line)&&!living(riders)){
        wins++
        survivors+=living(line)
      }
    }
    assert.ok(wins>duels/2,`Musket line won ${wins}/${duels} at ${gap} m`)
    assert.ok(survivors/wins<COMPANY_SIZE*.6,'Reiters should still inflict significant casualties')
  }
})
test('paid remounts consume a horse, patients return to their own mounted unit for free',()=>{
  const g=make(()=>.1),a=g.muster(0,'reiter'),s=g.stock[0],h=g.hospitals[0]
  run(g,8)
  const key=a[0].rangeSquad
  assert.equal(g.army(0)[0].length,10)
  g.hit(a[0],{team:1},999)
  assert.equal(g.wounded[0].patient.squad,key)
  const patient=g.wounded.shift().patient
  g.hit(a[1],{team:1},999)
  s.horses=0
  run(g,3)
  assert.equal(g.army(0)[0].length,8)
  h.reserve.push(patient)
  const before={...s}
  g.service()
  assert.deepEqual(s,before)
  assert.ok(g.army(0)[0].some(m=>m.soldierId===a[0].soldierId&&m.variant==='reiter'))
  run(g,3)
  assert.equal(g.army(0)[0].length,9)
  s.horses=1
  const stock={...s}
  g.service()
  for(const [k,n] of Object.entries(replacement('reiter')))assert.equal(s[k],stock[k]-n)
  run(g,6)
  assert.equal(g.army(0)[0].length,10)
  assert.ok(g.army(0)[0].every(m=>m.hp===m.maxHp&&m.variant==='reiter'))
})
test('bots use their own horses and the LAN guest sees mounted soldiers, full strength and rush',()=>{
  const g=make()
  g.time=CAVALRY_UNLOCK;g.stock[1].horses=10
  controlBot(g,1)
  assert.equal(g.camps[1].queue[0].role,'hussar')
  assert.equal(g.stock[1].horses,0)
  run(g,17)
  const a=g.army(1)[0]
  assert.ok(!a[0].retreating)
  order(g,a,'rush')
  run(g,.1)
  const client=make()
  applyFrame(client,JSON.parse(JSON.stringify({...frame(g,1),events:[]})),1)
  assert.equal(client.stock[0].horses,g.stock[1].horses)
  assert.equal(client.army(0)[0].length,10)
  assert.ok(client.army(0)[0].every(u=>u.rushing&&u.type==='rider'&&u.variant==='hussar'))
  assert.equal(frame(g,0).units.length,0)
})
test('a full hussar squad breaks exposed shooters but loses to a planted square and pikes',()=>{
  function duel(mode,seed){
    const g=make(rng(100+seed*572))
    const a=g.muster(0,'hussar'),d=g.muster(1,['pikeman','jaeger'].includes(mode)?mode:'musketeer')
    position(g,d,215,30)
    if(mode==='square'||mode==='ranks'){
      order(g,d,'formation',{formation:mode})
      position(g,d,215,30)
    }
    position(g,a,215+(seed%5-2)*1.3,61,Math.PI)
    g.time=5
    assert.equal(attack(g,a,d[10]),'')
    const fighting=group=>group.some(u=>u.hp>0&&!u.retreating)
    for(let i=0;i<48&&fighting(a)&&fighting(d);i++)run(g,1)
    assert.notEqual(fighting(a),fighting(d))
    return fighting(a)
  }
  for(const mode of ['jaeger','line','square','pikeman'])assert.equal(duel(mode,2),mode==='jaeger'||mode==='line',mode)
  const victories=Array.from({length:8},(_,i)=>duel('ranks',i)).filter(Boolean).length
  assert.ok(victories>0&&victories<8)
})

test('one hussar order closes the running gap and keeps the horse moving through sabre swings',()=>{
  const g=make(),riders=g.muster(0,'hussar'),prey=g.muster(1,'jaeger')
  position(g,prey,215,30,Math.PI/2)
  position(g,riders,205,30,Math.PI/2)
  assert.equal(order(g,prey,'retreat'),'')
  assert.equal(attack(g,riders,prey[10]),'')
  let swings=0
  for(let i=0;i<9*30;i++){
    g.tick(1/30)
    for(const e of g.events)if(e.type==='pike'&&!e.team){
      const u=g.get(e.sourceId)
      if(u.lastStep===g.time)swings++
    }
    g.events.length=0
  }
  assert.ok(swings>=10)
  assert.ok(prey.filter(u=>!u.hp).length>=4)
  assert.ok(riders.every(u=>u.x>235))
  assert.equal(order(g,riders,'order',{mode:'stop',x:0,z:0}),'')
  run(g,2)
  assert.ok(riders.every(u=>!u.rangeAttack&&u.task==='idle'))
})

test('reiters shoot repeatedly throughout a pursuit with one order, even when the opponent starts running after contact',()=>{
  for(const retreat of [true,false]){
    const g=make(),a=g.muster(0,'reiter'),b=g.muster(1,'musketeer')
    position(g,a,200,30,Math.PI/2)
    position(g,b,215,30,Math.PI/2)
    b.forEach(u=>u.silent=true)
    if(retreat)order(g,b,'retreat')
    assert.equal(attack(g,a,b[10]),'')
    if(!retreat){
      run(g,1.1)
      order(g,b,'order',{mode:'move',x:268,z:30,angle:Math.PI/2})
    }
    const shells=g.stock[0].ammo,initial=g.shots[0],last=new Map()
    for(let i=0;i<15*30;i++){
      g.tick(1/30)
      for(const u of a){
        if(u.rangeLastShot!==g.time)continue
        assert.ok(g.time-(last.get(u.id)??-Infinity)>=6.49)
        last.set(u.id,g.time)
      }
      g.events.length=0
    }
    assert.ok(last.size>=8)
    assert.ok(g.shots[0]-initial>=18)
    assert.ok(a.every(u=>u.x>224))
    assert.ok(Math.abs(shells+g.rates(0).ammo/4-(g.shots[0]-initial)-g.stock[0].ammo)<.001)
  }
})
