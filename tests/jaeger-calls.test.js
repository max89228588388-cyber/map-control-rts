import test from 'node:test'
import assert from 'node:assert/strict'
import {PracticeGame} from '../src/practice.js'
import {ControlGame} from '../src/control.js'
import {fieldLines,fieldVoice,FieldCalls,replyCycle} from '../src/field-voices.js'
import {frame} from '../tools/duel-rooms.mjs'
import {applyFrame} from '../src/duel-client.js'

function field(foe='musketeer',z=45,role='jaeger'){
  const g=new PracticeGame(undefined,()=>.97)
  g.autoTeams=[false,false]
  const place=(team,role,z)=>{
    const {units,error}=g.place({team,role,x:215,z,angle:team?Math.PI:0})
    assert.ok(!error,role+' '+error)
    return units
  }
  const friends=place(0,role,30),enemies=place(1,foe,z)
  const a=friends[10],b=enemies[Math.floor(enemies.length/2)]
  const order=(u,target,mode='auto')=>g.command(u.team,{action:'order',ids:[u.id],x:215,z:55,mode,target:target?.id})
  const run=n=>{for(let i=0;i<n;i++)g.tick(1/30)}
  const calls=(team=0)=>g.events.filter(e=>e.type==='fieldCall'&&g.canSeeEvent(team,e)).map(e=>e.cue)
  return {g,a,b,friends,enemies,run,calls,order}
}

test('selection, marching, combat and withdrawal use distinct sets of jaeger recordings',()=>{
  const {a}=field()
  const variants={select:6,move:3,attack:3,loss:4}
  const texts=new Set()
  for(const cue of ['attack','loss','select','move','retreat','pikes','hussars','cuirassiers','shooters','guns','reiters','grenade','unknown','bayonets']){
    const bank=fieldLines[fieldVoice(a,0,cue)]
    assert.equal(bank.length,variants[cue]??1,cue)
    for(const {text} of bank){
      assert.ok(!texts.has(text),text)
      texts.add(text)
    }
    assert.equal(fieldVoice(a,1,cue),null)
  }
  assert.equal(fieldVoice(a,0,'order'),null)
  assert.equal(fieldVoice(a,0,'move'),'move-jaeger')
  assert.equal(fieldVoice({...a,retreating:true},0,'move'),null)
})

test('pikemen acknowledge a march after selection and call a successful rush only once',()=>{
  const {g,a,calls,order}=field('musketeer',70,'pikeman')
  const queue=new FieldCalls(),next=(now,speaking)=>queue.next(g,0,speaking,now)?.line
  const flush=now=>{for(const e of g.events.splice(0))if(e.type==='fieldCall')queue.add(e,0,now)}
  assert.equal(order(a,null,'move'),'')
  assert.deepEqual(calls(),['move'])
  flush(0)
  assert.equal(next(50,'select-pikeman'),undefined)
  assert.equal(next(1850),'move-pikeman')
  assert.deepEqual(new Set(fieldLines['move-pikeman'].map(r=>r.text)),new Set([
    'Шагом марш!','Выступаем!','Есть, командир!','Уже в пути!',
    'Будет сделано!','Меняем позицию!','В ногу, братцы!','Шире шаг, пикенёры!'
  ]))
  order(a,null,'move')
  flush(2100)
  assert.equal(next(3200),undefined)
  const rush={action:'rush',ids:[a.id]}
  assert.equal(g.command(0,rush),'')
  assert.ok(g.command(0,rush))
  assert.deepEqual(calls(),['rush'])
  flush(3300)
  assert.equal(next(3400),'rush-pikeman')
  assert.equal(next(3450),undefined)
  assert.equal(order(a,null,'attack'),'')
  assert.equal(g.command(0,{action:'retreat',ids:[a.id]}),'')
  assert.deepEqual(calls(),['attack','retreat'])
  flush(3500)
  assert.equal(next(3610,'rush-pikeman'),'retreat-pikeman')
  assert.equal(next(3700),undefined)
})

test('pikemen warn only their side and report casualties on crossing the threshold',()=>{
  const {g,a,b,calls,friends}=field('hussar',40,'pikeman')
  const sizes={select:6,move:8,attack:3,rush:1,loss:4,retreat:1,
    pikes:1,hussars:1,cuirassiers:1,shooters:1,guns:1,reiters:1,grenade:1,unknown:1,bayonets:1}
  for(const [cue,size] of Object.entries(sizes)){
    assert.equal(fieldLines[fieldVoice(a,0,cue)].length,size,cue)
    assert.equal(fieldVoice(a,1,cue),null)
  }
  for(const u of friends.slice(0,8))g.hit(u,b,1000)
  assert.deepEqual(calls(),['hussars','loss'])
  assert.deepEqual(calls(1),[])
})

test('musketeers call their new formation only once, even when it changes before playback',()=>{
  const {g,a,order,calls}=field('pikeman',70,'musketeer')
  const send=(action,formation)=>g.command(0,{action,formation,ids:[a.id]})
  const queue=new FieldCalls()
  const flush=()=>{for(const e of g.events.splice(0))if(e.type==='fieldCall')queue.add(e,0,0)}
  assert.equal(send('formation','square'),'')
  assert.equal(send('formation','ranks'),'')
  assert.deepEqual(calls(),['square','ranks'])
  flush()
  assert.equal(queue.next(g,0,null,10).line,'ranks-musketeer')
  assert.equal(queue.next(g,0,null,15),null)
  assert.equal(order(a,null,'attack'),'')
  assert.equal(order(a,null,'stop'),'')
  assert.deepEqual(calls(),['attack','stop'])
  flush()
  assert.equal(queue.next(g,0,null,20).line,'stop-musketeer')
  assert.equal(queue.next(g,0,null,25),null)
  assert.equal(send('formation','ranks'),'')
  assert.equal(send('bayonet'),'')
  assert.equal(order(a,null,'attack'),'')
  assert.equal(send('rush'),'')
  assert.ok(send('rush'))
  assert.equal(send('retreat'),'')
  assert.deepEqual(calls(),['line','fix','charge','rush','retreat'])
  assert.deepEqual(calls(1),[])
})

test('musketeer voices distinguish other infantry, warn their owner and report losses',()=>{
  const {g,a,b,friends,calls}=field('musketeer',45,'musketeer')
  const sizes={select:6,move:7,attack:1,charge:2,stop:1,retreat:2,rush:1,square:1,ranks:1,line:2,fix:3,shooters:2,
    loss:4,pikes:1,hussars:1,cuirassiers:1,reiters:1,guns:1,grenade:1,bayonets:1,unknown:1}
  for(const [cue,n] of Object.entries(sizes)){
    const key=fieldVoice(a,0,cue)
    assert.equal(key,cue+'-musketeer')
    assert.equal(fieldLines[key].length,n)
    assert.equal(fieldVoice(a,1,cue),null)
  }
  assert.notEqual(fieldVoice(a,0,'shooters'),fieldVoice(a,0,'unknown'))
  for(const u of friends.slice(0,8))g.hit(u,b,1000)
  assert.deepEqual(calls(),['shooters','loss'])
  assert.deepEqual(calls(1),[])
  const other=field('musketeer',45,'grenadier')
  other.g.hit(other.a,other.b,1)
  assert.equal(other.order(other.a,null,'move'),'')
  assert.deepEqual(other.calls(),['shooters','move'])
})

test('frequent replies exhaust each set without repeating at a round boundary',()=>{
  for(const key of ['select-jaeger','move-jaeger','select-musketeer','move-musketeer','select-pikeman','move-pikeman']){
    const lines=fieldLines[key],copy=lines.slice()
    let i=0,previous
    const draw=replyCycle(lines,()=>[0,.999,.5][i++%3])
    for(let round=0;round<8;round++){
      const heard=new Set()
      for(const _ of lines){
        const next=draw()
        assert.notEqual(next,previous)
        heard.add(next);previous=next
      }
      assert.deepEqual(heard,new Set(copy))
    }
    assert.deepEqual(lines,copy)
  }
})

test('a rapid move waits for selection, respects stops and gives way to warnings and attacks',()=>{
  const {g,a,b,order,calls}=field()
  const q=new FieldCalls(),say=(speaking,ms)=>q.next(g,0,speaking,ms)?.line
  const send=(mode,ms,target=null)=>{
    g.events.length=0
    assert.equal(order(a,target,mode),'')
    for(const e of g.events)if(e.type==='fieldCall')q.add(e,0,ms)
  }
  send('auto',100)
  assert.deepEqual(calls(),['move'])
  assert.deepEqual(calls(1),[])
  assert.equal(say('select-jaeger',200),undefined)
  send('move',300)
  assert.equal(say(null,1750),'move-jaeger')
  assert.equal(say(null,1800),undefined)
  send('move',2000)
  assert.equal(say(null,3600),undefined)
  send('move',5200)
  send('stop',5500)
  assert.equal(say(null,5600),undefined)
  send('move',6000)
  send('attack',6100)
  assert.equal(say('select-jaeger',6200),'attack-jaeger')
  assert.equal(say(null,6300),undefined)
  send('move',7000)
  assert.equal(say(null,7100),'move-jaeger')
  q.add({team:0,squad:a.rangeSquad,cue:'loss'},0,7200)
  assert.equal(say('move-jaeger',7300),'loss-jaeger')
  send('auto',11000,b)
  assert.deepEqual(calls(),['attack'])
})

test('one call for a valid direct attack, attack-move and retreat, including orders on pause',()=>{
  const {g,a,b,order,calls,run}=field()
  assert.equal(order(a,null,'move'),'')
  assert.equal(order(a,null,'stop'),'')
  assert.ok(order(a,{id:999999}))
  assert.deepEqual(calls(),['move'])
  g.events.length=0
  assert.equal(order(a,b),'')
  assert.equal(order(a,null,'attack'),'')
  run(15)
  assert.deepEqual(calls(),['attack','attack'])
  const cmd={action:'retreat',ids:[a.id]}
  assert.equal(g.command(0,cmd),'')
  assert.equal(fieldVoice(a,0,'retreat'),'retreat-jaeger')
  assert.ok(g.command(0,cmd))
  assert.deepEqual(calls(),['attack','attack','retreat'])
  // The other side only hears its own musketeers report the incoming fire.
  assert.deepEqual(calls(1),['shooters'])
})

test('incoming shots at an idle squad are reported once even on a miss, without revealing concealed shooters',()=>{
  for(const [foe,expected] of [['musketeer','shooters'],['jaeger','shooters'],['grenadier','shooters'],['fieldgun','guns'],['reiter','reiters']]){
    const {g,a,b,calls}=field(foe,40)
    for(let i=0;i<3;i++)g.strike(b,a)
    assert.deepEqual(calls(),[expected],foe)
    g.time+=19
    if(foe==='fieldgun')b.battery.phase='ready' // advance past reload in this clock-only fixture
    g.canSee=(team,unit)=>team===1||unit.team===team
    g.strike(b,a)
    assert.deepEqual(calls(),[expected,'unknown'],foe)
    assert.deepEqual(calls(1),[])
  }
})

test('visible assault is called before first contact, even if the jaegers hold fire',()=>{
  for(const [role,expected] of [['pikeman','pikes'],['hussar','hussars'],['cuirassier','cuirassiers'],['musketeer','bayonets']]){
    const {g,friends,enemies,a,b,calls,order,run}=field(role,50)
    for(const m of friends)m.silent=true
    if(role==='musketeer')for(const m of enemies)m.bayonet=true
    run(2)
    assert.deepEqual(calls(),[])
    assert.equal(order(b,a),'')
    run(14)
    assert.deepEqual(calls(),[expected],role)
    assert.ok(friends.every(m=>m.hp===m.maxHp))
    assert.ok(g.events.every(e=>e.type!=='fieldCall'||e.team!==0||!('attackerId' in e)))
  }
})

test('no false warnings while marching, attacking, retreating or before a hidden charge is seen',()=>{
  for(const mode of ['move','attack','retreat','hidden']){
    const {g,a,b,calls,order}=field('pikeman')
    if(mode==='retreat')g.command(0,{action:mode,ids:[a.id]})
    else if(mode!=='hidden')order(a,null,mode)
    else g.canSee=team=>team===1
    order(b,a)
    g.events.length=0
    g.fight(b,a,1/30)
    assert.deepEqual(calls(),[],mode)
  }
})

test('a grenade triggers one timely warning only inside the blast radius',()=>{
  for(const near of [true,false]){
    const {g,a,b,friends,run,calls}=field('grenadier',40)
    for(const u of [...friends,...g.army(1)[0]])u.silent=true
    assert.equal(g.command(1,{action:'grenade',ids:[b.id],x:a.x,z:near?a.z:a.z+9}),'')
    run(10)
    assert.deepEqual(calls(),[])
    run(35)
    assert.deepEqual(calls(),near?['grenade']:[])
    assert.ok(friends.every(u=>u.hp===u.maxHp))
  }
})

test('only the transition to 14 active men triggers a loss call, including wounded and after replacements',()=>{
  for(const chance of [.01,.99]){
    const {g,a,friends,calls}=field()
    g.random=()=>chance
    const kill=u=>g.hit(u,{team:1,type:'musketeer'},1000)
    const losses=()=>calls().filter(c=>c==='loss').length
    friends.slice(0,6).forEach(kill)
    assert.equal(losses(),0)
    kill(friends[6]);assert.equal(losses(),1)
    kill(friends[7]);assert.equal(losses(),1)
    assert.equal(g.wounded.length,chance<.5?8:0)
    for(let i=0;i<2;i++)g.soldier(g.companies.get(a.rangeSquad),a)
    kill(friends[8]);assert.equal(losses(),2)
    assert.deepEqual(calls(1),[])
  }
})

test('guest receives only own calls after LAN seat reversal. Urgent calls can preempt a selection',()=>{
  const {g,b,a,order}=field('jaeger')
  order(b,a)
  const events=g.events.filter(e=>e.type==='fieldCall'&&g.canSeeEvent(1,e))
  assert.equal(events.length,1)
  assert.equal(g.canSeeEvent(0,events[0]),false)
  const client=new ControlGame({bots:[false,false]})
  applyFrame(client,structuredClone({...frame(g,1),events}),1)
  const q=new FieldCalls(),e=client.events.at(-1)
  q.add(e,0,0)
  assert.equal(q.next(client,0,'select-jaeger',1).line,'attack-jaeger')
  q.add({...e,cue:'loss'},0,2)
  assert.equal(q.next(client,0,'shooters-jaeger',100),null)
  q.add({...e,cue:'grenade'},0,110)
  assert.equal(q.next(client,0,'shooters-jaeger',115).line,'grenade-jaeger')
  assert.equal(q.next(client,0,null,3020).line,'loss-jaeger')
  q.add(e,0,4000)
  q.add({...e,cue:'retreat'},0,4200)
  assert.equal(q.next(client,0,'attack-jaeger',4201).line,'retreat-jaeger')
  assert.equal(q.next(client,0,null,4300),null)
  q.add({...e,cue:'grenade'},0,5000)
  assert.equal(q.next(client,0,null,7000),null)
})
