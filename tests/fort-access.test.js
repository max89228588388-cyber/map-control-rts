import test from 'node:test'
import assert from 'node:assert/strict'
import {advance,command,deploy,fortRange,garrison} from '../tools/fort-balance.mjs'
import {inBox} from '../src/cover-geometry.js'
import {distance} from '../src/range-tactics.js'
import {fortPlan,gate,mount,post,turnPlan,wallLine} from '../src/field-forts.js'
import {incapacitate,rearArea} from '../src/control-medical.js'
import {frame} from '../tools/duel-rooms.mjs'

function range(){
  const g=fortRange()
  g.autoTeams=[false,false]
  return g
}
function patient(g,men,p){
  const m=men.find(m=>m.hp&&m.duty==='fire')
  incapacitate(g,m,{team:1,type:'pikeman'})
  return Object.assign(g.wounded.at(-1),{x:p.x,z:p.z,task:'idle',rangeDeadAt:g.time})
}
function assist(g,cart,w){
  command(g,[cart],{action:'order',mode:'assist',target:w.id,x:w.x,z:w.z})
}
const corners=f=>wallLine(f).slice(1,5).map(([x,z])=>post(f,x,z))

test('turning uses the existing four walls even beside a wagon, keeping all six crews and the original footprint',()=>{
  const g=range(),{men,fort:f,cart}=garrison(g,'hook')
  command(g,men,{action:'armFort',weapon:'grape'})
  advance(g,75)
  command(g,[cart],{action:'order',mode:'stop',x:0,z:0})
  Object.assign(cart,{x:88.1,z:80})
  assert.ok(inBox(cart.x,cart.z,f,cart.radius+.3))
  const original=corners(f)
  const guns=f.parts.filter(p=>p.armed)
  assert.equal(guns.length,6)
  guns.forEach((p,i)=>{p.rounds=i})
  f.parts[4].hp=53
  const status=()=>f.parts.map(p=>[p.id,p.hp,p.armed,p.rounds])
  const damage=status()
  assert.ok(turnPlan(g,f,.13).error)
  assert.ok(turnPlan(g,f,NaN).error)
  for(const [angle,width] of [[Math.PI+.07,14],[-Math.PI/2+.22,10],[Math.PI/2-.4,10],[-.19,14]]){
    const old=gate(f),preview=turnPlan(g,f,angle)
    assert.ok(!preview.error)
    assert.equal(preview.f.w,width)
    command(g,men,{action:'turnFort',angle})
    advance(g,3)
    assert.ok(f.work&&f.work.progress<1)
    Object.assign(cart,{x:80,z:73.9})
    advance(g,23)
    assert.equal(f.work,null)
    assert.ok(distance(gate(f),gate(preview.f))<1e-6)
    assert.ok(corners(f).every(p=>original.some(q=>distance(p,q)<1e-6)))
    assert.ok(!g.nav.free(old.x,old.z)&&g.nav.free(gate(f).x,gate(f).z))
    assert.ok(f.parts.every(p=>p.length===p.w&&!g.nav.free(p.x,p.z)))
    assert.deepEqual(status(),damage)
    assert.equal(men.filter(m=>m.duty==='guard'&&distance(m,gate(f))<2.35).length,4)
    assert.ok(guns.every(p=>men.some(m=>m.station===p.index&&m.duty===p.weapon&&distance(m,mount(p))<1.4)))
    assert.ok(men.every(m=>inBox(m.x,m.z,f)&&m.task!=='move'))
    assert.match(fortPlan(g,0,95,80,0).error,/другому редуту/)
  }
})

test('auto evacuation keeps the wagon outside and walks two patients through the guarded short end in one trip',()=>{
  const g=range(),{men,fort:f}=garrison(g)
  command(g,men,{action:'turnFort',angle:Math.PI/2})
  advance(g,24)
  const patients=[patient(g,men,post(f,2,5.3)),patient(g,men,post(f,-2,5.3))]
  const [cart]=deploy(g,'evac',0,56,56)
  const escorted=new Set(),passed=new Set()
  let peak=0,seen=false
  for(let i=0;i<90*30&&g.records[0].rescued<2;i++){
    g.tick(1/30)
    assert.ok(!inBox(cart.x,cart.z,f))
    assert.equal(men.filter(m=>m.hp&&m.bayonet).length,4)
    peak=Math.max(peak,cart.cargo)
    for(const w of patients)if(w.hp&&w.task==='evac'){
      escorted.add(w.patient.soldier)
      assert.ok(g.nav.free(w.x,w.z))
      if(distance(w,gate(f))<1.35)passed.add(w.id)
      if(!seen){
        const copy=frame(g,0).units.find(u=>u.id===cart.id)
        assert.ok(copy.orderly.leading&&!copy.orderly.path)
        seen=true
      }
    }
  }
  assert.equal(peak,2)
  assert.equal(passed.size,2)
  assert.deepEqual(escorted,new Set(patients.map(w=>w.patient.soldier)))
  assert.deepEqual(new Set(g.hospitals[0].beds.map(p=>p.soldier)),escorted)
})

test('an oblique gate on the edge of the friendly rear allows loading on the safe side',()=>{
  const g=range(),men=deploy(g,'musketeer',0,80,80)
  command(g,men,{action:'fortify',x:80,z:80,angle:140*Math.PI/180})
  advance(g,38)
  const f=g.fleches[0],w=patient(g,men,post(f,2.4,3.5))
  const [cart]=deploy(g,'evac',0,56,56)
  for(let i=0;i<60*30&&!cart.cargo;i++){
    g.tick(1/30)
    assert.ok(!inBox(cart.x,cart.z,f))
    if(cart.orderly)assert.ok(rearArea(g,0).behind(cart))
  }
  assert.equal(cart.passengers[0]?.soldier,w.patient.soldier)
})

test('a manual pickup reroutes when the occupied fort changes its gate during the rescue',()=>{
  const g=range(),{men,fort:f}=garrison(g)
  const w=patient(g,men,post(f,2.5,3.5))
  const [cart]=deploy(g,'evac',0,48,58)
  command(g,men.filter(m=>m.hp),{action:'turnFort',angle:-Math.PI/2})
  assist(g,cart,w)
  let during=false,after=false
  for(let i=0;i<75*30&&!g.records[0].rescued;i++){
    g.tick(1/30)
    assert.ok(!inBox(cart.x,cart.z,f))
    if(cart.orderly&&f.work)during=true
    if(!f.work&&distance(w,gate(f))<1.35)after=true
  }
  assert.ok(during&&after)
  assert.equal(g.records[0].rescued,1)
  assert.equal(g.hospitals[0].beds[0].soldier,w.patient.soldier)
})

test('manual area collection resumes the interrupted extraction through the fort gate',()=>{
  const g=range(),{men,fort:f}=garrison(g)
  const list=[patient(g,men,post(f,2.5,3.5)),patient(g,men,post(f,-2.5,4))]
  const [cart]=deploy(g,'evac',0,73,63)
  command(g,[cart],{action:'rescue',patients:list.map(w=>w.id)})
  for(let i=0;i<15*30&&!cart.orderly?.leading;i++)g.tick(1/30)
  assert.ok(cart.orderly?.leading)
  const t=g.soldier(g.company(1,'musketeer'),{x:80,z:95})
  for(const u of [...men,t])u.silent=true
  advance(g,2)
  assert.ok(!cart.orderly&&list.every(w=>w.hp&&!w.helpedBy))
  Object.assign(t,{x:141,z:136,homeX:141,homeZ:136})
  for(let i=0;i<90*30&&g.records[0].rescued<2;i++){
    g.tick(1/30)
    assert.ok(!inBox(cart.x,cart.z,f))
  }
  assert.equal(g.records[0].rescued,2)
  assert.equal(cart.mode,'auto')
})

test('a visible threat interrupts extraction without losing or duplicating the wounded man',()=>{
  const g=range(),{men,fort:f}=garrison(g)
  const w=patient(g,men,post(f,2.5,3.5))
  const [cart]=deploy(g,'evac',0,73,63)
  for(let i=0;i<15*30&&!cart.orderly?.leading;i++)g.tick(1/30)
  assert.equal(w.task,'evac')
  for(const m of [...men,...deploy(g,'musketeer',1,80,95,Math.PI)])m.silent=true
  advance(g,1)
  assert.equal(cart.mode,'home')
  assert.ok(!cart.orderly&&!cart.cargo&&!cart.jobId)
  assert.ok(w.hp&&w.task==='idle'&&Number.isFinite(w.rangeDeadAt))
  assert.equal(g.wounded.length,1)
  assist(g,cart,w)
  advance(g,3)
  command(g,[cart],{action:'order',mode:'stop',x:cart.x,z:cart.z})
  advance(g,1)
  assert.ok(!cart.orderly&&!cart.cargo&&w.hp)
})
