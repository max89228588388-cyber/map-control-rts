import test from 'node:test'
import assert from 'node:assert/strict'
import {ControlGame} from '../src/control.js'
import {rng} from '../src/map.js'
import {centre,distance,frontage} from '../src/range-tactics.js'
import {squadMarkers,miniOrderTarget,selectedRoutes} from '../src/control-markers.js'
import {formationBar} from '../src/formation-ui.js'
import {COLUMN,MARCH_SPEED} from '../src/control-rules.js'
import {fieldLines,fieldVoice,FieldCalls,isReport,replyCycle} from '../src/field-voices.js'
import {frame} from '../tools/duel-rooms.mjs'
import {applyFrame} from '../src/duel-client.js'

const make=()=>new ControlGame({startingSupply:false,bots:[false,false],random:rng(135)})
const run=(g,sec)=>{for(let i=0;i<Math.round(sec*15);i++)g.tick(1/15)}
function place(g,a,x,z){
  if(a[0].formation==='column')g.form(a,null,false)
  for(const [i,u] of a.entries()){
    g.clearOrder(u)
    u.x=u.homeX=x+(i%5-2)*1.15
    u.z=u.homeZ=z+Math.floor(i/5)*1.1
    u.silent=true
  }
}
const company=(g,a)=>g.companies.get(a[0].rangeSquad)
const send=(g,a,o)=>assert.equal(g.command(a[0].team,{action:'order',ids:[a[0].id],...o}),'')
const capture=point=>({action:'capture',point:point.id})
const next=o=>({...o,append:true})
const form=formation=>({action:'formation',formation})

test('a column reaches both waypoints at march speed before deploying in line',()=>{
  const g=make(),a=g.muster(0,'musketeer'),c=company(g,a)
  assert.equal(c.formation,'column')
  send(g,a,{x:48,z:343,mode:'move'})
  send(g,a,next({x:48,z:320,mode:'move'}))
  send(g,a,next(form('line')))
  assert.match(formationBar([c]),/formation:line"[^>]*data-queued="3"[^>]*aria-pressed="false"/)
  assert.deepEqual(selectedRoutes(g,[a[0].id])[0].nodes.map(o=>o.formation||o.mode),['move','move','line'])
  for(const stop of [{x:48,z:343},{x:48,z:320}]){
    const first=c.orders[0]
    for(let i=0;i<30*15&&c.orders[0]===first;i++){
      assert.ok(a.every(u=>u.formation==='column'&&u.marchSpeed===MARCH_SPEED.musketeer*COLUMN.speed))
      assert.ok(!g.events.some(e=>e.cue==='line'))
      g.tick(1/15)
    }
    assert.ok(distance(centre(a),stop)<.4)
    assert.notEqual(c.orders[0],first)
  }
  assert.equal(c.orders[0].formation,'line')
  assert.equal(c.formation,null)
  assert.equal(g.events.filter(e=>e.cue==='line').length,1)
  run(g,10)
  assert.equal(c.orders,null)
  assert.ok(a.every(u=>!u.formation&&u.marchSpeed===MARCH_SPEED.musketeer&&Math.abs(u.z-320)<.2))
  assert.ok(Math.max(...a.map(u=>u.x))-Math.min(...a.map(u=>u.x))>22)
})

test('a queued change finishes before the next move and later toggles use the planned formation',()=>{
  const g=make(),a=g.muster(0,'musketeer'),c=company(g,a)
  place(g,a,48,340)
  send(g,a,{mode:'move',x:48,z:334})
  for(const o of [form('square'),{mode:'move',x:48,z:320},form('ranks'),form('column'),form('column')])
    send(g,a,next(o))
  assert.deepEqual(c.orders.map(o=>o.formation||o.mode),['move','square','move','ranks','column','line'])
  const visited=[]
  let first
  for(let i=0;i<60*15&&c.orders;i++){
    if(first!==c.orders[0]){
      first=c.orders[0]
      visited.push(first.formation||first.mode)
      if(first.formation){
        assert.equal(c.formation||'line',first.formation)
        assert.ok(distance(centre(a),{x:48,z:first.formation==='square'?334:320})<.7)
      }else if(visited.length>1){
        assert.equal(c.formation,'square')
        assert.ok(a.every(u=>distance(u,u.rangePost)>8))
        assert.ok(a.filter(u=>u.bayonet).length===14)
      }
    }
    g.tick(1/15)
  }
  assert.deepEqual(visited,['move','square','move','ranks','column','line'])
  assert.equal(c.orders,null)
  assert.ok(a.every(u=>!u.bayonet&&!u.formation))
})

test('a contested flag blocks queued formations, stop cancels them and only eligible companies queue',()=>{
  const g=make(),a=g.muster(0,'musketeer'),b=g.muster(0,'hussar'),foe=g.muster(1,'jaeger')
  const p=g.points[0],ids=[a[0].id,b[0].id],c=company(g,a),horse=company(g,b)
  place(g,a,p.x,p.z);place(g,b,p.x+4,p.z);place(g,foe,p.x-4,p.z)
  send(g,a,{...capture(p),ids})
  send(g,a,{...next(form('ranks')),ids})
  send(g,a,{...next(form('column')),ids})
  run(g,5)
  assert.ok(p.contested)
  assert.equal(c.formation,null);assert.equal(horse.formation,null)
  assert.equal(c.orders.length,3);assert.equal(horse.orders.length,2)
  send(g,b,{mode:'stop',x:0,z:0})
  place(g,foe,312,66)
  run(g,30)
  assert.equal(p.owner,0)
  assert.equal(c.formation,'column');assert.equal(c.orders,null)
  assert.equal(horse.formation,null);assert.equal(horse.orders,null)
})

test('a company waits through contest, neutralisation and capture before moving on',()=>{
  const g=make(),a=g.muster(0,'jaeger'),foe=g.muster(1,'musketeer'),p=g.points[0]
  p.owner=1
  place(g,a,p.x,p.z);place(g,foe,p.x+3,p.z)
  send(g,a,capture(p))
  send(g,a,next({x:48,z:330,mode:'move'}))
  const c=company(g,a)
  run(g,15)
  assert.ok(p.contested);assert.equal(p.owner,1);assert.equal(c.orders.length,2)
  place(g,foe,210,250)
  run(g,7)
  assert.equal(p.owner,null);assert.ok(p.progress>0);assert.equal(c.orders[0].point,p.id)
  run(g,10);assert.equal(c.orders.length,2)
  run(g,2);assert.equal(p.owner,0);assert.equal(c.orders.length,1)
  run(g,29);assert.equal(c.orders,null)
  assert.ok(distance(centre(a),{x:48,z:330})<1)
})

test('march, capture, attack-move and a second capture work for infantry and cavalry',()=>{
  for(const role of ['pikeman','hussar']){
    const g=make(),a=g.muster(0,role),c=company(g,a)
    send(g,a,{x:48,z:343});send(g,a,next(capture(g.points[0])))
    send(g,a,next({x:87,z:282,mode:'attack'}));send(g,a,next(capture(g.points[2])))
    assert.equal(c.orders.length,4)
    assert.deepEqual(selectedRoutes(g,[a[0].id])[0].nodes.map(o=>o.point||o.mode),['auto',1,'attack',3])
    run(g,175)
    assert.equal(g.points[0].owner,0);assert.equal(g.points[2].owner,0)
    assert.equal(c.orders,null)
  }
})

test('an attack queued against one soldier follows his company, then resumes the march',()=>{
  const g=make(),a=g.muster(0,'jaeger'),foe=g.muster(1,'musketeer')
  place(g,a,48,320);place(g,foe,48,300)
  send(g,a,{x:48,z:317,mode:'move'})
  send(g,a,next({target:foe[0].id,mode:'attack',x:48,z:300}))
  send(g,a,next({x:65,z:305,mode:'move'}))
  g.hit(foe[0],a[0],999)
  run(g,9)
  assert.ok(a.some(u=>u.rangeAttack))
  assert.equal(company(g,a).orders.length,2)
  for(const u of foe)g.hit(u,a[0],999)
  run(g,1)
  assert.ok(a.some(u=>u.task==='move'))
  assert.equal(company(g,a).orders.length,1)
  run(g,22);assert.equal(company(g,a).orders,null)
})

test('orphaned targets are skipped and new orders, retreat and stop clear the queue',()=>{
  const g=make(),a=g.muster(0,'pikeman'),b=g.muster(1,'jaeger'),c=company(g,a)
  place(g,a,48,320);place(g,b,48,300)
  send(g,a,{x:48,z:317,mode:'move'})
  send(g,a,next({x:48,z:300,mode:'attack',target:b[0].id}))
  send(g,a,next(capture(g.points[0])))
  place(g,b,310,270)
  run(g,10)
  assert.equal(c.orders.length,1);assert.equal(c.orders[0].point,1)
  send(g,a,next(capture(g.points[3])));send(g,a,{mode:'move',x:50,z:325})
  assert.equal(c.orders.length,1)
  send(g,a,next(capture(g.points[1])));send(g,a,next({mode:'stop',x:0,z:0}))
  assert.equal(c.orders,null)
  send(g,a,capture(g.points[1]));send(g,a,next(capture(g.points[2])))
  assert.ok(g.command(0,{action:'capture',ids:[a[0].id],point:999}))
  assert.equal(c.orders.length,2)
  send(g,a,{action:'retreat'});assert.equal(c.orders,null)
})

test('multiple companies get independent queues and separate positions inside the circle',()=>{
  const g=make(),a=g.muster(0,'jaeger'),b=g.muster(0,'musketeer'),p=g.points[0]
  const ids=[a[0].id,b[0].id]
  send(g,a,{ids,...form('line')})
  send(g,a,{...capture(p),ids})
  send(g,a,{...next(capture(g.points[2])),ids})
  const ca=company(g,a),cb=company(g,b)
  assert.ok(distance(ca.orders[0],cb.orders[0])>3)
  assert.ok(distance(ca.orders[1],cb.orders[1])>3)
  send(g,a,{...next({mode:'move',x:130,z:244}),ids})
  assert.ok(distance(ca.orders[2],cb.orders[2])>20)
  send(g,a,{mode:'stop',x:0,z:0})
  assert.equal(ca.orders,null);assert.equal(cb.orders.length,3)
})

test('waypoints after a queued formation reserve space for its planned width',()=>{
  const g=make(),a=g.muster(0,'jaeger'),b=g.muster(0,'pikeman'),ids=[a[0].id,b[0].id]
  send(g,a,{ids,...form('line')})
  send(g,a,{ids,mode:'move',x:50,z:335})
  for(const o of [form('column'),{mode:'move',x:52,z:310},form('line'),{mode:'move',x:74,z:302}])
    send(g,a,{ids,...next(o)})
  const qa=company(g,a).orders,qb=company(g,b).orders
  assert.ok(distance(qa[2],qb[2])<5)
  assert.equal(qa[3].formation,'skirmish')
  assert.equal(qb[3].formation,'line')
  assert.ok(distance(qa[4],qb[4])>(frontage(a,'skirmish')+frontage(b,'line'))/2)
  assert.ok(a.concat(b).every(u=>!u.formation))
  assert.equal(qa[4].angle,Math.atan2(22,-8))
})

test('a route entered entirely with Shift waits for the initial formation and can still be replaced',()=>{
  const g=make(),a=g.muster(0,'reiter'),c=company(g,a)
  place(g,a,48,340)
  send(g,a,next(form('column')))
  assert.equal(c.formation,'column')
  send(g,a,next({mode:'move',x:48,z:320}))
  send(g,a,next(form('line')))
  assert.equal(c.orders.length,3)
  run(g,12)
  assert.equal(c.orders,null)
  assert.equal(c.formation,null)
  assert.ok(distance(centre(a),{x:48,z:320})<.4)
  send(g,a,{mode:'move',x:48,z:336})
  send(g,a,next(form('column')))
  send(g,a,{mode:'move',x:48,z:312})
  run(g,10)
  assert.equal(c.formation,null)
  assert.ok(distance(centre(a),{x:48,z:312})<.4)
})

test('LAN transmits only friendly routes, including for the second player',()=>{
  const g=make(),a=g.muster(1,'jaeger'),local=make(),ids=[a[0].id]
  send(g,a,form('line'))
  send(g,a,capture(g.points[7]));send(g,a,next(form('column')));send(g,a,next({x:360,z:60,mode:'attack'}))
  send(g,a,next(form('line')))
  const key=a[0].rangeSquad
  assert.equal(frame(g,0).companies.find(c=>c.key===key)?.orders,undefined)
  const packet=JSON.parse(JSON.stringify(frame(g,1)))
  applyFrame(local,{...packet,events:[]},1)
  assert.equal(local.get(ids[0]).team,0)
  const nodes=selectedRoutes(local,ids)[0].nodes
  assert.deepEqual(nodes.map(p=>p.point||p.formation||p.mode),[8,'column','attack','skirmish'])
  assert.deepEqual(nodes[1],{mode:'formation',formation:'column'})
  place(g,a,45,361)
  assert.ok(frame(g,0).companies.some(c=>c.key===key&&!c.orders))
})

test('one clickable minimap badge per visible squad, clear of flag icons and blinking only on reports',()=>{
  const g=make(),a=g.muster(0,'hussar'),b=g.muster(0,'medic'),enemy=g.muster(1,'jaeger')
  const p=g.points[0],key=a[0].rangeSquad
  place(g,a,p.x,p.z)
  b[0].x=p.x;b[0].z=p.z
  const reports=new Map([[key,4000]])
  let marks=squadMarkers(g,[a[0].id],1,reports,1000)
  assert.equal(marks.length,2);assert.equal(marks.filter(m=>m.flash).length,1)
  assert.ok(marks.find(m=>m.u.rangeSquad===key).selected)
  assert.equal(miniOrderTarget(g,marks,p,10,0),p)
  assert.ok(distance(...marks)>18)
  place(g,enemy,p.x+26,p.z)
  marks=squadMarkers(g,[],1,reports,4100)
  assert.equal(marks.length,3);assert.equal(reports.size,0)
  const mark=marks.find(m=>m.u.team===1)
  assert.equal(miniOrderTarget(g,marks,mark,10,0)?.rangeSquad,enemy[0].rangeSquad)
  place(g,enemy,312,66)
  assert.equal(miniOrderTarget(g,marks,mark,10,0),undefined)
})

test('all selected hussar lines are wired to commands or reports including a six-rider warning',()=>{
  const keys=Object.keys(fieldLines).filter(k=>k.endsWith('-hussar'))
  assert.equal(keys.length,20)
  assert.equal(keys.flatMap(k=>fieldLines[k]).length,45)
  const g=make(),a=g.muster(0,'hussar'),calls=new FieldCalls()
  place(g,a,48,320)
  send(g,a,{x:50,z:300})
  for(const e of g.events.splice(0))if(e.type==='fieldCall')calls.add(e,0,0)
  const move=calls.next(g,0,null,10)
  assert.equal(move.line,'move-hussar');assert.equal(move.report,false)
  for(const u of a.slice(0,4))g.hit(u,{team:1,type:'musketeer'},999)
  const alerts=g.events.filter(e=>e.type==='fieldCall'&&e.cue==='loss')
  assert.equal(alerts.length,1)
  calls.add(alerts[0],0,30)
  const loss=calls.next(g,0,null,40)
  assert.equal(loss.line,'loss-hussar');assert.equal(loss.report,true)
  for(const cue of ['pikes','shooters','enemySquare','unknown','grenade','loss'])assert.ok(isReport(cue))
  for(const cue of ['move','stop','attack','pursuit','rush','column','retreat'])assert.ok(!isReport(cue))
})

test('the 38 approved reiter takes cover 20 events with separate selection and march cycles',()=>{
  const g=make(),[u]=g.muster(0,'reiter')
  const sizes={select:5,move:6,attack:3,pursuit:3,stop:2,column:1,line:1,capture:1,loss:3,retreat:3,
    shooters:1,pikes:1,hussars:1,cuirassiers:1,reiters:1,guns:1,grenade:1,bayonets:1,unknown:1,enemySquare:1}
  const urls=new Set()
  for(const [cue,n] of Object.entries(sizes)){
    const lines=fieldLines[fieldVoice(u,0,cue)]
    assert.equal(lines.length,n,cue)
    for(const line of lines)urls.add(line.url.href)
    if(cue==='move'||cue==='select'){
      const draw=replyCycle(lines,rng(34))
      const round=Array.from({length:n},draw)
      assert.equal(new Set(round).size,n);assert.notEqual(draw(),round.at(-1))
    }
  }
  assert.equal(urls.size,38)
  assert.equal(fieldVoice(u,0,'rush'),null)
  assert.equal(fieldVoice(u,1,'select'),null)
})

test('reiters announce a queued capture only when it begins and drop superseded confirmations',()=>{
  const g=make(),a=g.muster(0,'reiter'),calls=new FieldCalls()
  const flush=now=>{for(const e of g.events.splice(0))if(e.type==='fieldCall')calls.add(e,0,now)}
  place(g,a,48,320)
  send(g,a,{mode:'move',x:48,z:313})
  send(g,a,next(capture(g.points[0])))
  flush(0)
  assert.equal(calls.next(g,0,null,10).line,'move-reiter')
  assert.equal(calls.next(g,0,null,20),null)
  run(g,4)
  flush(4000)
  const call=calls.next(g,0,null,4020)
  assert.equal(call.line,'capture-reiter')
  assert.equal(call.report,false)
  send(g,a,capture(g.points[1]));flush(5000)
  assert.equal(calls.next(g,0,'select-reiter',5100),null)
  send(g,a,{mode:'stop',x:0,z:0});flush(5200)
  assert.equal(calls.next(g,0,null,5300).line,'stop-reiter')
  assert.equal(calls.next(g,0,null,5400),null)
})

test('reiters distinguish pursuit, a square, formation orders, the fourth casualty and retreat',()=>{
  const g=make(),a=g.muster(0,'reiter'),foe=g.muster(1,'musketeer')
  place(g,a,48,320);place(g,foe,48,300)
  const cues=()=>g.events.splice(0).filter(e=>e.type==='fieldCall'&&e.team===0).map(e=>e.cue)
  for(const formation of ['column','line'])send(g,a,{action:'formation',formation})
  assert.deepEqual(cues(),['column','line'])
  const target={mode:'attack',target:foe[0].id,x:48,z:300}
  foe[0].retreating=true
  send(g,a,target)
  assert.deepEqual(cues(),['pursuit'])
  foe[0].retreating=false
  send(g,foe,{action:'formation',formation:'square'})
  send(g,a,target)
  run(g,.5)
  assert.deepEqual(cues(),['attack','enemySquare'])
  for(const u of a.slice(0,4))g.hit(u,foe[0],999)
  assert.deepEqual(cues(),['loss'])
  send(g,a.slice(4),{action:'retreat'})
  assert.deepEqual(cues(),['retreat'])
})
