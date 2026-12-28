import test from 'node:test'
import assert from 'node:assert/strict'
import {ControlGame} from '../src/control.js'
import {PracticeGame} from '../src/practice.js'
import {rng} from '../src/map.js'
import {centre,distance} from '../src/range-tactics.js'
import {initialGait,advanceGait} from '../src/infantry-gait.js'
import {frame} from '../tools/duel-rooms.mjs'
import {applyFrame} from '../src/duel-client.js'

const game=()=>new ControlGame({bots:[false,false],random:rng(37)})
const live=a=>a.filter(u=>u.hp>0)
const tick=(g,n)=>{for(let i=0;i<Math.round(30*n);i++)g.tick(1/30)}
const company=(g,a)=>g.companies.get(a[0].rangeSquad)
const cmd=(g,a,action,params={})=>g.command(a[0].team,{ids:[live(a)[0].id],action,...params})
const order=(g,a,action,params)=>assert.equal(cmd(g,a,action,params),'')
const attack=t=>({target:t.id,x:t.x,z:t.z,mode:'attack'})
function setup(role='jaeger'){
  const g=new PracticeGame(undefined,rng(23))
  g.autoTeams=[false,false]
  const add=(role,z,team=0,x=215)=>{
    const {units,error}=g.place({role,team,x,z,angle:team?Math.PI:0})
    assert.ok(!error,error)
    return units
  }
  const a=add(role,30),b=add('pikeman',20)
  order(g,b,'escort',{target:a[0].id})
  tick(g,10)
  return {g,a,b,add}
}

test('one company per escort, either selection commands the pair, release preserves the shooters’ route',()=>{
  const {g,a,b,add}=setup('musketeer')
  const left=b.filter(m=>m.x<203),right=b.filter(m=>m.x>227)
  assert.equal(left.length,11);assert.equal(right.length,10)
  assert.ok(b.every(m=>Math.abs(m.z-30)<4))
  assert.equal(g.squadSelection([a[0].id]).length,42)
  assert.deepEqual(g.squadSelection([b[4].id]),g.squadSelection([a[0].id]))
  const other=add('pikeman',9),enemy=add('jaeger',105,1)
  assert.match(cmd(g,other,'escort',{target:a[3].id}),/уже/)
  for(const t of [b[0],other[0],enemy[0],g.camps[0]])assert.ok(cmd(g,other,'escort',{target:t.id}))
  order(g,b,'order',{mode:'move',x:215,z:53})
  order(g,b,'formation',{formation:'ranks',append:true})
  order(g,a,'order',{mode:'move',x:215,z:67,append:true})
  tick(g,7)
  assert.ok(centre(b).z>40&&distance(centre(b),centre(a))<3)
  assert.equal(company(g,a).orders.length,3)
  assert.ok(!company(g,b).orders)
  order(g,a,'unescort')
  assert.equal(g.squadSelection([a[0].id]).length,21)
  assert.ok(b.every(u=>u.task==='idle'&&!u.rangeAttack))
  const stopped=centre(b)
  tick(g,30)
  assert.ok(distance(centre(b),stopped)<1)
  assert.ok(distance(centre(a),{x:215,z:67})<1)
  assert.equal(company(g,a).formation,'ranks')
})

test('the firing order belongs to the shooters and pikemen stay on the flanks under fire',()=>{
  const {g,a,b,add}=setup()
  const foe=add('musketeer',54,1)
  order(g,b,'order',attack(foe[10]))
  assert.ok(a.every(u=>u.rangeAttack))
  tick(g,5)
  assert.ok(g.shots[0]>0)
  assert.ok(live(b).every(u=>!u.rangeAttack&&u.task!=='attack'&&Math.abs(u.z-30)<4))
  assert.ok(!company(g,b).intercepting)
})

test('an attacking melee company is intercepted and its withdrawal brings the guard back, not into pursuit',()=>{
  for(const role of ['hussar','pikeman']){
    const {g,a,b,add}=setup()
    const foe=add(role,54,1)
    for(const m of a)m.silent=true
    order(g,foe,'order',attack(a[10]))
    let fought=false
    for(let i=0;i<7*30&&!fought;i++){
      g.tick(1/30)
      fought=foe.some(t=>t.hp<t.maxHp)
    }
    assert.ok(fought,role)
    assert.ok(company(g,b).intercepting)
    assert.ok(live(b).some(u=>u.task==='attack'&&foe.includes(g.get(u.targetId))))
    assert.ok(live(b).every(u=>Math.abs(u.z-30)<10))
    order(g,foe,'retreat')
    tick(g,.4)
    assert.ok(live(b).every(u=>u.task!=='attack'&&!u.rangeAttack))
    tick(g,12)
    assert.ok(live(b).every(u=>Math.abs(u.z-30)<4))
    assert.ok(!company(g,b).intercepting)
  }
})

test('column gait follows the actual formation and retreat sends both squads back together',()=>{
  const {g,a,b}=setup('grenadier')
  order(g,b,'order',{mode:'move',x:215,z:38})
  order(g,a,'formation',{formation:'column',append:true})
  order(g,b,'order',{mode:'move',x:215,z:62,append:true})
  order(g,b,'formation',{formation:'line',append:true})
  tick(g,2)
  const u=b[0],st={...initialGait(u),phase:0}
  assert.equal(st.run,0)
  tick(g,7)
  assert.equal(u.formation,'column')
  const runner=b.find(m=>m.anim==='walk')
  assert.ok(runner)
  assert.equal(initialGait(runner).run,1)
  assert.equal(initialGait(a[0]).run,0)
  for(let i=0;i<20;i++)advanceGait(st,runner,1/30,runner.speed/30,1.4)
  assert.ok(st.run>.99)
  tick(g,16)
  assert.equal(u.formation,null)
  assert.equal(initialGait({...u,anim:'walk'}).run,0)
  order(g,b,'retreat')
  assert.ok([...a,...b].every(u=>u.retreating))
  assert.ok(!company(g,a).orders)
  assert.ok(company(g,a).escortBy)
})

test('the second seat controls both companies without transmitting a private escort to the opponent',()=>{
  const g=game(),a=g.muster(1,'reiter'),b=g.muster(1,'pikeman'),local=game()
  order(g,a,'formation',{formation:'line'})
  order(g,b,'escort',{target:a[0].id})
  order(g,b,'order',{mode:'move',x:434,z:63})
  order(g,a,'formation',{formation:'column',append:true})
  const packet=JSON.parse(JSON.stringify(frame(g,1)))
  applyFrame(local,{...packet,events:[]},1)
  assert.equal(local.squadSelection([b[0].id]).length,31)
  assert.equal(company(local,a).orders[1].formation,'column')
  Object.assign(g.balloons[0],centre(a))
  assert.ok(frame(g,0).companies.length>=2)
  assert.ok(frame(g,0).companies.every(c=>!c.escortBy&&!c.escortFor&&!c.orders))
  for(const u of a)g.hit(u,b[0],999)
  tick(g,.35)
  assert.ok(!company(g,b).escortFor)
  assert.equal(g.squadSelection([b[0].id],1).length,21)
})
