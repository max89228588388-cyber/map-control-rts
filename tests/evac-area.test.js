import test from 'node:test'
import assert from 'node:assert/strict'
import {advance,command,deploy,fortRange} from '../tools/fort-balance.mjs'
import {incapacitate,losePatient,rearArea} from '../src/control-medical.js'
import {rescueBox} from '../src/control-selection.js'
import {frame} from '../tools/duel-rooms.mjs'
import {applyFrame} from '../src/duel-client.js'
import {distance} from '../src/range-tactics.js'

function drill(){
  const g=fortRange()
  g.autoTeams=[false,false]
  const [cart]=deploy(g,'evac',0,39,37)
  const company=g.companies.get(cart.rangeSquad)
  const patient=(x,z,team=0)=>{
    const u=g.soldier(g.company(team,'musketeer'),{x,z})
    incapacitate(g,u,{team:1-team,type:'pikeman'})
    return Object.assign(g.wounded.at(-1),{x,z,task:'idle',rangeDeadAt:g.time})
  }
  const rescue=(list,append=false,carts=[cart])=>assert.equal(g.command(0,{
    action:'rescue',ids:carts.map(u=>u.id),patients:list.map(w=>w.id),append
  }),'')
  return {g,cart,company,patient,rescue}
}

function threat(g,x,z){
  const t=g.soldier(g.company(1,'musketeer'),{x,z})
  t.silent=true
  Object.assign(g.balloons[0],{x,z,goalX:x,goalZ:z})
  return ()=>Object.assign(t,{x:120,z:129,homeX:120,homeZ:129})
}

test('dragging either way selects friendly crosses or bodies and excludes enemies and the dead',()=>{
  const pin=(id,x,y,z=y,team=0,hp=1)=>({x,y,target:{id,x,z,team,hp}})
  const view={map:{groundY:()=>0},project:(x,y)=>({x,y}),
    patientPins:[pin(1,9,8,12),pin(2,13,10,20),pin(3,13,10,12,1),pin(4,11,12,12,0,0),pin(5,16,14)]}
  for(const box of [{x:8,y:9,dx:7,dy:6},{x:15,y:15,dx:-7,dy:-6}])
    assert.deepEqual(rescueBox(view,box,0).map(p=>p.target.id),[1,2])
})

test('manual collection crosses the front, follows a crawling survivor and returns for every load',()=>{
  const {g,cart,company,patient,rescue}=drill()
  const list=Array.from({length:14},(_,i)=>patient(58+i%4*3,61+Math.floor(i/4)*3))
  const outside=patient(46,48),enemy=patient(58,62,1)
  assert.ok(!rearArea(g,0).behind(list[0]))
  rescue([...list,list[0],enemy])
  assert.equal(company.orders[0].patients.length,14)
  Object.assign(list[0],{task:'move',goalX:51,goalZ:59})
  const loads=[]
  for(let i=0;i<150*30&&company.orders?.length;i++){
    const n=g.records[0].rescued
    g.tick(1/30)
    if(g.records[0].rescued!==n)loads.push(g.records[0].rescued-n)
  }
  assert.deepEqual(loads,[6,6,2])
  assert.ok(list[0].x<53)
  assert.ok(list.every(w=>!w.hp)&&outside.hp&&enemy.hp)
  assert.equal(cart.mode,'auto')
  assert.ok(!company.orders)
})

test('a blocked area stays first in the queue and resumes without another order',()=>{
  const {g,cart,company,patient,rescue}=drill()
  const a=patient(60,60),b=patient(49,47)
  const clear=threat(g,70,65)
  rescue([a]);rescue([b],true)
  command(g,[cart],{action:'order',mode:'move',x:41,z:49,append:true})
  advance(g,7)
  assert.equal(cart.stage,'unsafe')
  assert.equal(cart.task,'idle')
  assert.equal(cart.cargo,0)
  assert.equal(company.orders.length,3)
  assert.ok(a.hp&&b.hp)
  clear()
  advance(g,75)
  assert.equal(g.records[0].rescued,2)
  assert.ok(!company.orders&&distance(cart,{x:41,z:49})<1)
})

test('a new threat interrupts loading, the empty cart backs away and resumes the rescue',()=>{
  const {g,cart,patient,rescue}=drill()
  const a=patient(52,54)
  rescue([a])
  for(let i=0;i<15*30&&cart.loading<.33;i++)g.tick(1/30)
  assert.ok(cart.loading>0)
  const clear=threat(g,62,62)
  advance(g,6)
  assert.equal(cart.loading,0)
  assert.ok(!cart.cargo&&a.hp&&distance(a,cart)>6)
  assert.ok(!rearArea(g,0).danger(cart))
  clear()
  advance(g,50)
  assert.equal(g.records[0].rescued,1)
  assert.equal(cart.mode,'auto')
})

test('a partly loaded cart waits for a safe route to the next man even if both endpoints are safe',()=>{
  const {g,cart,patient,rescue}=drill()
  const a=patient(44,42),b=patient(110,42)
  const clear=threat(g,77,43)
  assert.ok(!rearArea(g,0,true).danger(b))
  rescue([a,b])
  advance(g,10)
  assert.equal(cart.cargo,1)
  assert.equal(cart.task,'idle')
  assert.ok(!a.hp&&b.hp&&cart.x<50)
  clear()
  advance(g,65)
  assert.equal(g.records[0].rescued,2)
  assert.equal(cart.mode,'auto')
})

test('an empty or foreign selection leaves an existing mission intact, a new manual move cancels it',()=>{
  const {g,cart,company,patient,rescue}=drill()
  const a=patient(62,60),enemy=patient(60,61,1)
  rescue([a])
  for(const patients of [[],null,[enemy.id,cart.id,123456]]){
    assert.match(g.command(0,{action:'rescue',ids:[cart.id],patients}),/нет своих/)
    assert.deepEqual(company.orders[0].patients,[a.id])
  }
  command(g,[cart],{action:'order',mode:'move',x:42,z:44})
  advance(g,12)
  assert.ok(!company.orders&&a.hp&&!cart.cargo)
  assert.equal(cart.mode,'hold')
})

test('Shift can mix individual orders and areas on one trip, skipping patients lost in the meantime',()=>{
  const {g,cart,patient,rescue}=drill()
  const [a,b,c,d]=[0,1,2,3].map(i=>patient(55+i*3,56))
  const click=(w,append)=>command(g,[cart],{action:'order',mode:'auto',x:w.x,z:w.z,target:w.id,append})
  click(a,false);click(b,true);rescue([c],true);click(d,true)
  losePatient(g,b)
  let peak=0
  for(let i=0;i<65*30;i++){g.tick(1/30);peak=Math.max(peak,cart.cargo)}
  assert.equal(peak,3)
  assert.equal(g.records[0].rescued,3)
  assert.equal(cart.mode,'auto')
})

test('two wagons split one list without loading a survivor twice',()=>{
  const {g,cart,patient,rescue}=drill()
  const [other]=deploy(g,'evac',0,46,34)
  const list=Array.from({length:8},(_,i)=>patient(54+3*i,58))
  rescue(list,false,[cart,other])
  advance(g,.4)
  assert.ok(cart.jobId&&other.jobId&&cart.jobId!==other.jobId)
  advance(g,85)
  assert.equal(g.records[0].rescued,8)
  assert.ok([cart,other].every(u=>u.mode==='auto'&&!u.cargo))
})

test('LAN orders expose the list and waiting state only to the owner, and stop cancels both areas',()=>{
  const {g,cart,company,patient,rescue}=drill()
  const a=patient(60,60),b=patient(52,52)
  const clear=threat(g,70,65)
  Object.assign(g.balloons[1],{x:39,z:37,goalX:39,goalZ:37})
  rescue([a]);rescue([b],true)
  advance(g,1)
  const client=fortRange()
  applyFrame(client,structuredClone({...frame(g,0),events:[]}),0)
  assert.equal(client.get(cart.id).stage,'unsafe')
  assert.equal(client.get(cart.id).autoCollect,true)
  assert.deepEqual(client.companies.get(company.key).orders.map(o=>o.patients),[[a.id],[b.id]])
  const enemy=frame(g,1)
  assert.equal(enemy.units.find(u=>u.id===cart.id).stage,undefined)
  assert.equal(enemy.units.find(u=>u.id===cart.id).autoCollect,undefined)
  assert.equal(enemy.companies.find(c=>c.key===company.key).orders,undefined)
  command(g,[cart],{action:'halt'})
  clear()
  advance(g,16)
  assert.ok(a.hp&&b.hp&&!company.orders&&!cart.cargo)
  assert.equal(cart.mode,'hold')
})

test('a priority pickup goes first, then automatic collection actually rescues the nearer soldier',()=>{
  for(const direct of [true,false]){
    const {g,cart,patient,rescue}=drill()
    deploy(g,'pikeman',0,75,75)
    const near=patient(30,30),far=patient(56,56)
    assert.ok(rearArea(g,0).behind(near))
    if(direct)command(g,[cart],{action:'order',mode:'auto',target:far.id,x:far.x,z:far.z})
    else rescue([far])
    for(let i=0;i<70*30&&!g.records[0].rescued;i++)g.tick(1/30)
    assert.equal(g.records[0].rescued,1)
    assert.ok(!far.hp&&near.hp)
    assert.equal(cart.mode,'auto')
    advance(g,40)
    assert.equal(g.records[0].rescued,2)
    assert.ok(!near.hp&&!cart.cargo)
  }
})

test('a deliberate stop is remembered after a manual collection and an interrupted pickup returns to auto',()=>{
  const {g,cart,patient,rescue}=drill()
  command(g,[cart],{action:'halt'})
  rescue([patient(40,42)])
  advance(g,35)
  assert.equal(g.records[0].rescued,1)
  assert.equal(cart.mode,'hold')
  command(g,[cart],{action:'automatic'})
  const w=patient(55,55)
  command(g,[cart],{action:'order',mode:'auto',target:w.id,x:w.x,z:w.z})
  losePatient(g,w)
  advance(g,4)
  assert.equal(cart.mode,'auto')
})

test('a full ambulance unloads before taking a direct priority order beyond the automatic front',()=>{
  const {g,cart,patient,rescue}=drill()
  rescue(Array.from({length:6},(_,i)=>patient(44+i,46)))
  for(let i=0;i<35*30&&cart.cargo<6;i++)g.tick(1/30)
  assert.equal(cart.cargo,6)
  const far=patient(68,67)
  command(g,[cart],{action:'order',mode:'auto',target:far.id,x:far.x,z:far.z})
  advance(g,85)
  assert.equal(g.records[0].rescued,7)
  assert.equal(cart.mode,'auto')
})
