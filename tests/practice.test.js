import test from 'node:test'
import assert from 'node:assert/strict'
import {PracticeGame} from '../src/practice.js'
import {ControlGame} from '../src/control.js'
import {JOBS,AMMO_CAP,MAX_COMPANIES,companySize,isSupport,MAX_RANK} from '../src/control-rules.js'
import {distance,offset} from '../src/range-tactics.js'
import {rng} from '../src/map.js'

const field={x:160,z:140},angle=Math.PI*.75
const make=()=>new PracticeGame(undefined,rng(51))
const at=(side,depth)=>offset(field,angle,side,depth)
const tick=(g,seconds)=>{for(let i=0;i<seconds*30;i++)g.tick(1/30)}
function place(g,team,role,depth,side=0,params={}){
  const {units,error}=g.place({team,role,...at(side,depth),...params})
  assert.ok(!error,role+' '+error)
  return units
}

test('all companies deploy immediately on either side, including crews, riders and carts',()=>{
  const g=make()
  for(const team of [0,1])for(const [i,role] of Object.keys(JOBS).entries()){
    // Keep the two staging lanes outside the woods reserved for infantry.
    const depth=(team?1:-1)*(4.2+i%6*7.1),side=(Math.floor(i/6)-.5)*50
    const group=place(g,team,role,depth,side,{rank:4})
    const groupSize=isSupport(role)?1:companySize(role)
    const soldiers=group.flatMap(u=>u.crew??[u])
    assert.equal(soldiers.length,groupSize)
    for(const u of soldiers){
      assert.equal(u.team,team)
      assert.equal(u.rank,isSupport(role)?0:4)
      assert.equal(u.hp,u.maxHp)
      assert.ok(distance(u,at(side,depth))<17)
    }
    if(isSupport(role))assert.equal(group[0].support,role)
    if(role==='medic')assert.equal(group[0].staff.length,4)
    if(role==='evac')assert.equal(group[0].mode,'auto')
    if(role==='fieldgun')assert.ok(group.length===3&&group.every(u=>u.crew.length===3&&u.crew.every(m=>m.parentId===u.id)))
  }
  assert.equal(g.time,0)
  assert.deepEqual(g.bots,[false,false])
  assert.deepEqual(g.points,[])
  for(const side of [0,1]){
    assert.equal(g.camps[side].queue.length,0)
    assert.equal(g.slotsUsed(side),7)
    assert.equal(g.army(side,true).length,Object.keys(JOBS).length)
  }
  assert.equal(g.units.length,260)
  tick(g,1)
  g.restart()
  assert.equal(g.units.length,260)
  assert.equal(g.time,0)
  assert.ok(g.units.every(u=>u.hp===u.maxHp&&g.get(u.id)===u))
})

test('placement previews match all three musket formations and reject occupied ground without spending a slot',()=>{
  for(const [formation,guards] of [['line',0],['ranks',7],['square',14]]){
    const g=make(),spec={role:'musketeer',team:1,angle:.35,...field,rank:MAX_RANK,formation}
    const before=g.nextId,plan=g.plan(spec)
    assert.equal(g.units.length,0)
    assert.equal(g.nextId,before)
    const {units}=g.place(spec)
    assert.equal(units.filter(m=>m.bayonet).length,guards)
    assert.ok(units.every(u=>u.rank===5&&Math.abs(u.accuracy-.82)<1e-6))
    for(const p of plan.points){
      assert.equal(distance(units[p.id],p),0)
      assert.equal(units[p.id].angle,p.angle)
      assert.equal(!!units[p.id].guard,!!p.guard)
    }
    for(const patch of [{},{x:NaN},{z:-1},{angle:NaN},{team:9},{role:'unknown'},{rank:6},{formation:'other'}])
      assert.ok(g.place({...spec,...patch}).error)
    assert.equal(g.layout.length,1)
    assert.equal(g.units.length,21)
  }
})

test('an automatic red attack closes in, triggers fire and can be replayed or cleared after casualties',()=>{
  const g=make()
  place(g,0,'musketeer',-14,0,{formation:'square',rank:2})
  const [horse]=place(g,1,'hussar',14)
  const poses=g.units.map(u=>[u.x,u.z,u.angle,u.rank,u.variant,!!u.bayonet])
  const initial={x:horse.x,z:horse.z}
  tick(g,1)
  assert.ok(distance(initial,horse)>.5)
  tick(g,12)
  assert.ok(g.shots[0]>0)
  assert.ok(g.units.length<31||g.units.some(u=>u.hp<u.maxHp))
  const originalMap=g.map
  g.restart()
  assert.equal(g.map,originalMap)
  assert.deepEqual(g.units.map(u=>[u.x,u.z,u.angle,u.rank,u.variant,!!u.bayonet]),poses)
  assert.equal(g.get(horse.id),undefined)
  for(const list of [g.inFlight,g.wounded,g.rangeBodies,g.events])assert.equal(list.length,0)
  assert.equal(g.companies.size,2)
  g.restart([])
  assert.equal(g.units.length,0)
  assert.equal(g.companies.size,0)
  assert.equal(g.layout.length,0)
  tick(g,4)
  assert.equal(g.rangeResult,null)
})

test('red manual orders, grenade, attack and balloon belong to the selected side',()=>{
  const g=make()
  g.playerTeam=1
  const reds=place(g,1,'grenadier',6),blues=place(g,0,'pikeman',-6)
  const ids=[reds[0].id]
  assert.equal(g.squadSelection(ids).length,21)
  assert.equal(g.squadSelection([blues[0].id]).length,0)
  assert.equal(g.previewOrder(g.squadSelection(ids),158,145).points.length,21)
  assert.equal(g.command(1,{action:'order',mode:'stop',ids,...field}),'')
  assert.equal(g.autoTeams[1],false)
  assert.equal(g.command(1,{action:'grenade',ids,...at(0,-6)}),'')
  assert.ok(g.inFlight.some(p=>p.type==='grenade'&&p.team===1))
  tick(g,1)
  assert.equal(g.stock[1].ammo,AMMO_CAP)
  const [balloon]=place(g,1,'balloon',-2)
  assert.equal(g.balloons[1],balloon)
  place(g,1,'balloon',10)
  assert.equal(g.layout.filter(spec=>spec.role==='balloon').length,1)
  assert.equal(distance(g.balloons[1],at(0,10)),0)
  assert.equal(g.command(1,{action:'order',mode:'attack',ids,target:blues[10].id,...field}),'')
  assert.ok(reds.some(u=>u.rangeAttack))
})

test('a red limber can hitch a deployed gun and reset clears both the hitch and casualties',()=>{
  const g=make()
  g.setAuto(1,false)
  const [gun]=place(g,1,'fieldgun',0)
  const [cart]=place(g,1,'tow',8)
  assert.equal(g.command(1,{action:'order',mode:'assist',target:gun.id,ids:[cart.id],x:gun.x,z:gun.z}),'')
  tick(g,18)
  assert.equal(gun.towedBy,cart.id)
  assert.equal(cart.towing,gun.id)
  g.restart()
  assert.equal(g.guns.length,3)
  assert.ok(!g.guns[0].towedBy)
  assert.ok(!g.units.find(u=>u.support==='tow').towing)
})

test('training has a separate command surface and normal control games retain all gates and fog',()=>{
  const regular=new ControlGame()
  assert.equal(regular.place,undefined)
  assert.ok(regular.recruitError(0,'hussar'))
  assert.ok(regular.recruitError(0,'fieldgun'))
  assert.ok(regular.points.length>=12)
  assert.ok(regular.command(0,{action:'practicePick',role:'reiter'}))
  for(const team of [0,1]){
    const army=regular.units.filter(u=>u.team===team)
    assert.deepEqual(army.filter(u=>u.support).map(u=>u.support),['supply','tow'])
    assert.equal(army.filter(u=>u.type==='fieldgun').length,3)
    assert.equal(army.filter(u=>u.type==='gunner').length,9)
  }
  const g=make()
  const [blue]=place(g,0,'jaeger',-45)
  const [red]=place(g,1,'reiter',42)
  assert.equal(g.canSee(0,red),false)
  assert.equal(g.canSee(1,blue),false)
  assert.equal(g.command(0,{action:'order',ids:[blue.id],mode:'attack',target:red.id,x:red.x,z:red.z}),'')
  assert.equal(blue.task,'move')
  assert.ok(g.command(0,{action:'recruit',role:'musketeer'}))
  assert.equal(g.camps[0].queue.length,0)
  for(let i=1;i<MAX_COMPANIES;i++)place(g,0,'pikeman',-43+i*4,15)
  assert.ok(g.place({role:'pikeman',...field}).error)
  assert.equal(place(g,0,'medic',0,-5).length,1)
  assert.equal(place(g,0,'fieldgun',15,-5).length,3)
  assert.equal(g.deployed(0),MAX_COMPANIES)
})

test('the training field stays open after camp loss and restarting restores the camp',()=>{
  const g=make()
  g.camps[1].hp=0
  tick(g,1)
  assert.ok(!g.rangeResult)
  place(g,1,'hussar',0)
  assert.equal(g.deployed(1),1)
  g.restart()
  assert.equal(g.camps[1].hp,g.camps[1].maxHp)
  assert.equal(g.army(1).length,1)
  assert.equal(g.time,0)
})
