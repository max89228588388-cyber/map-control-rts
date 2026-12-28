import test from 'node:test'
import assert from 'node:assert/strict'
import {PracticeGame} from '../src/practice.js'
import {squadClick} from '../src/control-selection.js'
import {roster} from '../src/control-hud.js'
import {rng} from '../src/map.js'

function setup(side=0){
  const g=new PracticeGame(undefined,rng(145))
  g.playerTeam=side
  const add=(role,team=side)=>g.muster(team,role)
  const view={sees:x=>x>=0}
  const click=(u,last={},timeStamp=100,shiftKey=false,clientX=92)=>
    squadClick(g,view,u,last.ids??[],last.tap,{timeStamp,shiftKey,clientX,clientY:70})
  return {g,add,click}
}
const ids=(...groups)=>groups.flat().map(m=>m.id)

test('field double click includes the whole visible flank and compares jobs, side and armour',()=>{
  const {add,click}=setup()
  const a=add('musketeer'),edge=add('musketeer'),outside=add('musketeer')
  for(const u of [...edge,...outside])u.x=-1
  edge.at(-1).x=0
  for(const u of add('musketeer'))u.heavy=true
  for(const u of edge)u.formation='square'
  add('musketeer',1);add('jaeger');add('grenadier')
  const first=click(a[2])
  assert.deepEqual(first.ids,ids(a))
  const both=click(a[4],first,320)
  assert.deepEqual(both.ids,ids(a,edge))
  assert.equal(both.tap,null)
  assert.deepEqual(click(edge[0],first,220).ids,ids(edge))
  assert.deepEqual(click(a[0],first,510).ids,ids(a))
  assert.deepEqual(click(a[0],first,220,false,140).ids,ids(a))
})

test('Shift adds same-type squadrons on the second practice side, single Shift toggles',()=>{
  const {add,click}=setup(1)
  const pikes=add('pikeman'),a=add('hussar'),b=add('hussar')
  add('hussar',0);add('reiter');add('cuirassier')
  const one=click(a[0],{ids:ids(pikes)},50,true)
  assert.deepEqual(one.ids,ids(pikes,a))
  assert.deepEqual(click(a[2],one,140,true).ids,ids(pikes,a,b))
  assert.deepEqual(click(a[2],one,700,true).ids,ids(pikes))
})

test('supply wagons select together, dead wagons, other services and abandoned cannon do not',()=>{
  const {add,click}=setup()
  const a=add('supply'),b=add('supply')
  add('supply')[0].hp=0
  add('medic');add('evac');add('tow')
  assert.deepEqual(click(a[0],click(a[0]),220).ids,ids(a,b))
  const battery=add('fieldgun'),other=add('fieldgun')
  for(const u of add('fieldgun'))u.abandoned=true
  assert.deepEqual(click(battery[0],click(battery[0]),260).ids,ids(battery,other))
})

test('visible formations keep their assigned escort',()=>{
  const {g,add,click}=setup()
  const a=add('jaeger'),b=add('jaeger'),escort=add('pikeman')
  const target=b[0].rangeSquad,guard=escort[0].rangeSquad
  g.companies.get(target).escortBy=guard
  g.companies.get(guard).escortFor=target
  for(const u of escort)u.x=-10
  assert.deepEqual(click(a[0],click(a[0]),230).ids,ids(a,b,escort))
})

test('roster adds rows per section and keeps every wagon selectable',()=>{
  const {g,add}=setup()
  const panel=()=>roster({game:g,ids:[],groups:{}})
  const supply=add('supply')[0]
  add('medic');add('evac')
  assert.match(panel(),/aria-label="Поддержка" style="--columns:2"/)
  assert.match(panel(),new RegExp('data-do="company:'+supply.id+'"'))
  for(const role of ['musketeer','reiter','fieldgun','tow'])for(let i=0;i<7;i++)add(role)
  const html=panel()
  assert.equal(html.match(/class="rosterGroup compact dense"/g).length,4)
  assert.equal(html.match(/data-do="company:/g).length,31)
  assert.match(html,/aria-label="Поддержка" style="--columns:4"/)
})
