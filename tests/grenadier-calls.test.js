import test from 'node:test'
import assert from 'node:assert/strict'
import {ControlGame} from '../src/control.js'
import {advance,command,deploy,fortRange,garrison} from '../tools/fort-balance.mjs'
import {fieldLines,fieldVoice,FieldCalls,isReport} from '../src/field-voices.js'
import {incoming,reportLoss} from '../src/control-calls.js'
const game=()=>{const g=fortRange();g.autoTeams=[false,false];return g}
const calls=(g,team=0)=>g.events.filter(e=>e.type==='fieldCall'&&e.team===team).map(e=>e.cue)
const play=(g,team=0)=>{
 const q=new FieldCalls()
 for(const e of g.events.splice(0))if(e.type==='fieldCall')q.add(e,team,100)
 return q.next(g,team,null,100)
}
test('grenadier commands and reports cover every situation, without using musketeer lines',()=>{
 const g=game(),[a]=deploy(g,'grenadier',0,80,70)
 const orders='select move attack charge throw stop hold column line fix unfix silence fire capture fort cover retreat'.split(' ')
 const warnings='shooters guns reiters unknown grenade pikes hussars cuirassiers bayonets loss'.split(' ')
 for(const cue of [...orders,...warnings]){
  assert.equal(fieldVoice(a,0,cue),cue+'-grenadier')
  assert.equal(fieldVoice(a,1,cue),null)
  assert.equal(isReport(cue),warnings.includes(cue))
 }
 const recordings=Object.entries(fieldLines).filter(([key])=>key.endsWith('-grenadier'))
 assert.equal(recordings.length,27)
 assert.equal(recordings.flatMap(([,lines])=>lines).length,58)
 assert.equal(fieldLines['move-grenadier'].length,8)
 assert.equal(fieldLines['select-grenadier'].length,6)
 assert.equal(fieldLines['loss-grenadier'].length,4)
})
test('reversing a grenadier order before playback drops the obsolete reply',()=>{
 const g=game(),men=deploy(g,'grenadier',0,80,70)
 for(const [action,cue] of [['hold',null],['silence','fire'],['bayonet','unfix']]){
  command(g,men,{action})
  command(g,men,{action})
  const q=new FieldCalls()
  for(const e of g.events.splice(0))if(e.type==='fieldCall')q.add(e,0,100)
  assert.equal(q.next(g,0,null,150)?.line??null,cue&&cue+'-grenadier')
  assert.equal(q.next(g,0,null,200),null)
 }
})
test('a valid three-grenade throw gives a single order and a separate enemy warning',()=>{
 const g=game(),[a]=deploy(g,'grenadier',0,80,70),[b]=deploy(g,'grenadier',1,80,80,Math.PI)
 for(const u of g.units)u.silent=true
 const fire=z=>g.command(0,{action:'grenade',ids:[a.id],x:80,z})
 assert.ok(fire(140))
 assert.deepEqual(calls(g),[])
 assert.equal(fire(80),'')
 assert.equal(g.inFlight.filter(p=>p.type==='grenade').length,3)
 assert.ok(fire(80))
 assert.deepEqual(calls(g),['throw'])
 assert.deepEqual(calls(g,1),[])
 const reply=play(g)
 assert.equal(reply.line,'throw-grenadier')
 assert.equal(reply.report,false)
 advance(g,1)
 assert.deepEqual(calls(g,1),['grenade'])
 const warning=play(g,1)
 assert.equal(warning.line,'grenade-grenadier')
 assert.equal(warning.unit.rangeSquad,b.rangeSquad)
 assert.equal(warning.report,true)
})
test('grenadier commands match state changes and distinguish bayonet charges from shooting',()=>{
 const g=game(),a=deploy(g,'grenadier',0,80,70)
 const send=(action,cue,other={})=>{
  command(g,a,{action,...other})
  assert.deepEqual(calls(g),[cue])
  assert.equal(play(g)?.line,cue+'-grenadier',cue)
 }
 send('order','move',{mode:'move',x:80,z:81})
 send('halt','stop')
 send('hold','hold')
 send('silence','silence')
 send('silence','fire')
 send('formation','column',{formation:'column'})
 send('formation','line',{formation:'line'})
 send('bayonet','fix')
 send('order','charge',{mode:'attack',x:80,z:99})
 send('bayonet','unfix')
 send('order','attack',{mode:'attack',x:80,z:93})
 send('retreat','retreat')
})
test('cover, capture and a redoubt have specific replies, not an extra march',()=>{
 const g=new ControlGame({bots:[false,false]})
 const b=g.map.houses[0],a=g.muster(0,'grenadier')
 command(g,a,{action:'order',mode:'auto',x:b.x,z:b.z,cover:b.id})
 assert.deepEqual(calls(g),['cover'])
 assert.equal(play(g)?.line,'cover-grenadier')
 command(g,a,{action:'capture',point:g.points[0].id})
 assert.deepEqual(calls(g),['capture'])
 assert.equal(play(g)?.line,'capture-grenadier')
 const h=game(),{men,fort}=garrison(h)
 command(h,men,{action:'order',mode:'move',x:64,z:60})
 advance(h,10)
 const d=deploy(h,'grenadier',0,80,55)
 h.events.length=0
 command(h,d,{action:'order',mode:'auto',cover:fort.id,x:fort.x,z:fort.z})
 assert.deepEqual(calls(h),['fort'])
 assert.equal(play(h)?.line,'fort-grenadier')
})
test('incoming grenadier reports identify visible attackers only and suppress repeats',()=>{
 const g=game(),men=deploy(g,'grenadier',0,80,70),a=men[0]
 const b=deploy(g,'musketeer',1,80,82)[0]
 const expected=['shooters','guns','pikes','hussars','cuirassiers','reiters','bayonets']
 for(const [type,variant,bayonet] of [['musketeer'],['fieldgun'],['pikeman'],['rider','hussar'],['rider','cuirassier'],['rider','reiter'],['musketeer',null,true]]){
  for(const m of men)incoming(g,m,{...b,type,variant,bayonet})
 }
 g.canSee=()=>false
 incoming(g,a,b)
 for(const m of men.slice(0,9)){m.hp=0;reportLoss(g,m)}
 assert.deepEqual(calls(g),[...expected,'unknown','loss'])
 assert.deepEqual(calls(g,1),[])
})
