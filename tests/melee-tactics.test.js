import test from 'node:test'
import assert from 'node:assert/strict'
import {advance,command,deploy,fortRange} from '../tools/fort-balance.mjs'
import {bayonetOptions} from '../src/range-melee.js'
import {applyFrame} from '../src/duel-client.js'
import {frame} from '../tools/duel-rooms.mjs'

function drill(formation,role='musketeer'){
  const g=fortRange(88)
  g.autoTeams=[false,false]
  const {units:men}=g.place({role,team:0,x:80,z:70,angle:0,formation})
  return {g,men}
}

// Keep the three attackers in place while checking the individual firearms.
// No red camp, so the two survivors won't automatically rout on the first loss.
function grapple(formation,count=3,role){
  const {g,men}=drill(formation,role)
  g.camps[1].hp=0
  const c=g.company(1,'pikeman')
  const targets=men.filter(u=>!u.guard).sort((a,b)=>b.z-a.z||Math.abs(a.x-80)-Math.abs(b.x-80)).slice(0,count)
  const foes=targets.map(t=>{
    const p=g.soldier(c,{x:t.x,z:t.z+(formation==='ranks'?-1.55:1.55)})
    p.cd=60
    p.hp=p.maxHp=1000
    g.assign(p,'attack',t)
    return p
  })
  return {g,men,foes,targets}
}

for(const shape of ['line','column']){
  test('pikes choose separate opponents along an offset '+shape+' and keep fighting for several exchanges',()=>{
    const {g,men}=drill(shape)
    const pikes=deploy(g,'pikeman',1,88,85,Math.PI)
    const t=men[10]
    command(g,pikes,{action:'order',mode:'attack',target:t.id,x:t.x,z:t.z})
    assert.deepEqual(new Set(pikes.map(p=>p.targetId)),new Set(men.map(m=>m.id)))
    assert.equal(bayonetOptions(g,men).blocked,0)
    let start,peak=0
    for(let i=0;i<30*36;i++){
      g.tick(1/30)
      if(!start&&g.events.some(e=>e.type==='pike'))start=g.time
      peak=Math.max(peak,men.filter(u=>u.hp>0&&u.rangeDaggerTarget!=null).length)
      if(!men.some(u=>u.hp>0&&!u.retreating)||!pikes.some(u=>u.hp>0&&!u.retreating))break
    }
    assert.ok(peak>=12,'charge reaches the files')
    assert.ok(g.time-start>6&&g.time-start<30,'sustained fight with a result')
    assert.ok(!men.some(u=>u.hp>0&&!u.retreating))
  })

  test(shape+' leaves free muskets firing and blocks late bayonets only for actual duels',()=>{
    const {g,men,targets,foes}=grapple(shape)
    advance(g,.9)
    assert.equal(g.shots[0],18)
    assert.deepEqual(targets.map(t=>t.rangeDaggerTarget),foes.map(m=>m.id))
    assert.ok(men.every(m=>m.rounds===(targets.includes(m)?10:9)))
    command(g,men,{action:'bayonet'})
    assert.equal(men.filter(m=>m.bayonet).length,18)
    assert.ok(targets.every(t=>!t.bayonet&&t.rangeDaggerTarget))
    g.setBayonets(men,true)
    assert.equal(men.filter(m=>m.bayonet).length,18)
    g.hit(foes[0],targets[0],9999)
    advance(g,.85)
    assert.equal(g.shots[0],19)
    assert.equal(targets[0].rounds,9)
    assert.ok(!targets[0].bayonet&&!targets[0].rangeDaggerTarget)
    assert.ok(targets.slice(1).every(m=>m.rangeDaggerTarget&&m.rounds===10))
    command(g,men,{action:'bayonet'})
    assert.equal(men.filter(m=>m.bayonet).length,19)
  })
}

test('a whole pinned line cannot fix bayonets even by hotkey and a network client sees the lock',()=>{
  const {g,men}=grapple('line',21,'grenadier')
  advance(g,.6)
  assert.equal(g.shots[0],0)
  assert.match(g.command(0,{action:'bayonet',ids:[men[0].id]}),/рукопашной/)
  assert.ok(men.every(u=>!u.bayonet))
  const client=fortRange()
  applyFrame(client,structuredClone({...frame(g,0),events:[]}),0)
  assert.equal(bayonetOptions(client,men.map(u=>client.get(u.id))).blocked,21)
})

for(const shape of ['ranks','square']){
  test(shape+' allows the rear riflemen to fix bayonets even in contact',()=>{
    const {g,men,targets}=grapple(shape)
    advance(g,.9)
    assert.ok(targets.some(u=>u.rangeDaggerTarget&&!u.bayonet))
    command(g,men,{action:'bayonet'})
    assert.ok(men.every(m=>m.bayonet&&!m.rangeDaggerTarget))
  })
}

test('a broken contact does not bypass reload, cartridge supply or hold fire',()=>{
  const {g,men,targets,foes}=grapple('line')
  const [reload,empty,silent]=targets
  reload.cd=3
  empty.rounds=0
  silent.silent=true
  advance(g,.6)
  for(const p of foes)g.assign(p,'move',null,p.x,88)
  advance(g,1)
  assert.equal(bayonetOptions(g,men).blocked,0)
  assert.ok(targets.every(m=>!m.rangeDaggerTarget))
  assert.equal(g.shots[0],18)
  advance(g,2.6)
  assert.equal(g.shots[0],19)
  assert.equal(reload.rounds,9)
  assert.equal(empty.rounds,0)
  assert.equal(silent.rounds,10)
})

test('nearby pikes split up without an attack order and changing target frees the previous man',()=>{
  const {g,men,foes,targets}=grapple('line',1)
  const [p]=foes,[first]=targets
  const company=g.companies.get(p.rangeSquad)
  const second=g.soldier(company,{x:p.x+.25,z:p.z-.25})
  const next=g.enemy(second)
  assert.ok(next&&next!==first&&men.includes(next))
  g.strike(p,first)
  assert.equal(g.meleeThreat(first),p)
  g.assign(p,'attack',next)
  assert.equal(g.meleeThreat(first),null)
  assert.equal(g.meleeThreat(next),p)
})

test('unengaged muskets can fire at another member of the ordered squad without waiting for the line',()=>{
  const {g,men,foes}=grapple('line',1)
  const [p]=foes
  const far=g.soldier(g.companies.get(p.rangeSquad),{x:100,z:89})
  const man=men.reduce((left,u)=>u.x<left.x?u:left)
  g.assign(man,'attack',far)
  man.rangeAttack={members:[p.id,far.id],anchor:far.id}
  man.rangeSlot={x:84,z:85}
  advance(g,.9)
  assert.equal(man.rounds,9)
  assert.equal(man.targetId,p.id)
})
