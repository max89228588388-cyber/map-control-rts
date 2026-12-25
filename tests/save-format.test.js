import test from 'node:test'
import assert from 'node:assert/strict'
import {makeMap} from '../src/map.js'
import {Game} from '../src/sim.js'
import {validate} from '../src/saves.js'

function example(m){
  const g=new Game(makeMap(m))
  const ids=g.units.filter(u=>!u.team).map(u=>u.id)
  g.train(g.halls[0].id,'worker')
  for(let i=0;i<230;i++)g.tick(1/60)
  return JSON.parse(JSON.stringify({...g.save(),ids,groups:{1:ids},savedAt:Date.now(),camera:{x:50,z:30,span:34,yaw:.3}}))
}
test('Запись всех трёх глав переносится с датой, камерой, группами и очередью найма',()=>{
  for(let m=0;m<3;m++){
    const s=validate(example(m))
    assert.equal(s.mission,m)
    const game=new Game(makeMap(m),s.difficulty,s)
    assert.equal(game.halls[0].queue.length,1)
    assert.deepEqual(s.groups[1],s.ids)
    for(let i=0;i<300;i++)game.tick(1/60)
    assert.equal(game.halls[0].queue.length,0)
  }
})
test('Повреждённые записи не применяются',()=>{
  const s=example(0)
  for(const key of ['nodes','buildings','units','camera','mission'])assert.throws(()=>validate({...s,[key]:null}))
  assert.throws(()=>validate({...s,objectives:[{text:'<bad>'}]}))
})
