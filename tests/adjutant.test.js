import test from 'node:test'
import assert from 'node:assert/strict'
import {ControlGame} from '../src/control.js'
import {FieldCalls,fieldLines} from '../src/field-voices.js'
import {adjutantText} from '../src/adjutant.js'
import {applyFrame} from '../src/duel-client.js'
import {frame} from '../tools/duel-rooms.mjs'
import {rng} from '../src/map.js'

const match=()=>new ControlGame({bots:[false,false],random:rng(18),startingSupply:false})
const damage=(game,t,n=1000)=>game.hit(t,{team:1-t.team,type:'fieldgun'},n)
const reports=g=>g.events.filter(e=>e.adjutant)
const flush=(g,q,team=0,at=0)=>{
  for(const e of g.events.splice(0))if(e.adjutant)q.add(e,team,at)
}

test('all seven adjutant notifications share their text with the matching voice recording',()=>{
  assert.equal(Object.keys(adjutantText).length,7)
  for(const [cue,text] of Object.entries(adjutantText)){
    const name='adjutant-'+cue
    const lines=fieldLines[name]
    assert.equal(lines?.length,1,name)
    assert.equal(lines[0].text,text)
    assert.ok(lines[0].url.pathname.endsWith('/'+name+'.wav'))
  }
})

test('adjutant announces a new attack on the camp once and suppresses stale warnings',()=>{
  const g=match(),q=new FieldCalls(),camp=g.camps[0]
  const hit=seconds=>{g.time=seconds;damage(g,camp,15)}
  hit(0);hit(0);hit(8);hit(15);hit(23)
  assert.equal(reports(g).length,1)
  assert.equal(reports(g)[0].text,'Наш штаб атакован!')
  flush(g,q)
  assert.deepEqual(q.next(g,0,'select-jaeger',200),{line:'adjutant-camp',report:false})
  hit(38)
  assert.equal(reports(g).length,1)
  flush(g,q)
  damage(g,camp,9999)
  assert.equal(q.next(g,0,null,210),null)
})

test('only a loss can trigger the three service reports, and the last wagon gets a single distinct line',()=>{
  const g=match(),q=new FieldCalls()
  assert.equal(reports(g).length,0)
  for(const role of ['medic','evac','supply']){
    const [a]=g.muster(0,role),[b]=g.muster(0,role)
    g.muster(1,role)
    damage(g,a,10)
    assert.equal(reports(g).length,0)
    damage(g,a)
    assert.equal(reports(g)[0].text,adjutantText['lost-'+role])
    flush(g,q)
    assert.equal(q.next(g,0,null,50).line,'adjutant-lost-'+role)
    g.camps[0].queue.push({role,progress:.9})
    damage(g,b);damage(g,b)
    assert.equal(reports(g).length,1)
    assert.equal(reports(g)[0].text,adjutantText['last-'+role])
    flush(g,q)
    assert.equal(q.next(g,0,null,70).line,'adjutant-last-'+role)
    assert.equal(q.next(g,0,null,90),null)
  }
  damage(g,g.muster(0,'tow')[0])
  assert.equal(reports(g).length,0)
})

test('a single salvo, overlapping reports, new deliveries and expiry all use current information',()=>{
  const g=match(),q=new FieldCalls()
  const [a]=g.muster(0,'medic'),[b]=g.muster(0,'medic')
  damage(g,a);damage(g,b);damage(g,g.muster(0,'supply')[0]);damage(g,g.camps[0],5)
  flush(g,q)
  assert.equal(q.next(g,0,null,50).line,'adjutant-camp')
  assert.equal(q.next(g,0,'adjutant-camp',1000),null)
  assert.equal(q.next(g,0,null,1800).line,'adjutant-last-medic')
  g.muster(0,'supply')
  assert.equal(q.next(g,0,null,4500).line,'adjutant-lost-supply')
  assert.equal(q.next(g,0,null,5300),null)
  damage(g,g.muster(0,'evac')[0])
  flush(g,q)
  assert.equal(q.next(g,0,null,15000),null)
})

test('private guest reports survive network remapping and removal of the destroyed wagon',()=>{
  const server=match(),guest=match(),q=new FieldCalls()
  damage(server,server.muster(1,'evac')[0])
  damage(server,server.camps[0],1)
  server.tick(1/30)
  const events=reports(server).filter(e=>server.canSeeEvent(1,e))
  assert.deepEqual(events.map(e=>e.adjutant),['evac'])
  assert.equal(server.canSeeEvent(0,events[0]),false)
  applyFrame(guest,structuredClone({...frame(server,1),events}),1)
  assert.equal(guest.units.some(u=>u.support==='evac'),false)
  flush(guest,q)
  assert.deepEqual(q.next(guest,0,null,500),{line:'adjutant-last-evac',report:false})
})
