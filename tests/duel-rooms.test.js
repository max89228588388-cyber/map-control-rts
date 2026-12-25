import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {createRooms} from '../tools/duel-rooms.mjs'
import {INITIAL,RECRUITS} from '../src/control-rules.js'

test('LAN room waits for both players, applies retries once, keeps queues separate and closes on exit',async t=>{
  const rooms=createRooms()
  const server=createServer(rooms.middleware)
  t.after(()=>{
    rooms.close()
    server.close()
    server.closeAllConnections()
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const origin='http://127.0.0.1:'+server.address().port
  async function post(action,body,expected=200){
    const r=await fetch(origin+'/duel/'+action,{method:'POST',
      headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)})
    assert.equal(r.status,expected)
    return r.json()
  }
  const host=await post('create',{})
  const code=host.code
  assert.match(code,/^\d{6}$/)
  const sync=(player,sequence,commands=[])=>post('sync',{...player,sequence,commands})
  const waiting=await sync(host,1)
  assert.match(waiting.status,/ждём соперника/)
  assert.equal(waiting.time,0)
  const other=await post('join',{code})
  assert.deepEqual([host.team,other.team],[0,1])
  await post('join',{code},400)
  const buy=[{action:'recruit',role:'musketeer'}]
  const ordered=await sync(host,2,buy)
  assert.equal(ordered.stock.men,INITIAL.men-RECRUITS.musketeer.cost.men)
  const retry=await sync(host,2,buy)
  assert.deepEqual(retry.stock,ordered.stock)
  assert.equal(retry.camps[0].queue.length,1)
  const guest=await sync(other,1,[{action:'recruit',role:'pikeman'}])
  assert.equal(guest.status,'')
  assert.equal(guest.stock.men,INITIAL.men-RECRUITS.pikeman.cost.men)
  assert.deepEqual(guest.camps[0].queue,[])
  assert.equal(guest.camps[1].queue[0].role,'pikeman')
  assert.deepEqual((await sync(host,3)).camps[1].queue,[])
  await post('leave',other)
  assert.match((await sync(host,4)).closed,/покинул/)
})
