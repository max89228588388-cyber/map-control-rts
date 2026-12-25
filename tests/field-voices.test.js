import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {fieldLines,fieldVoice} from '../src/field-voices.js'
import {PracticeGame} from '../src/practice.js'
import {offset} from '../src/range-tactics.js'
import {rng} from '../src/map.js'

test('selection follows the actual squad, including riders with the same unit type',()=>{
  const g=new PracticeGame(undefined,rng(51))
  const roles=['musketeer','jaeger','grenadier','pikeman','hussar','reiter','cuirassier']
  for(const team of [0,1]){
    for(const [i,role] of roles.entries()){
      const pos=offset({x:160,z:140},Math.PI*.75,(Math.floor(i/6)-.5)*40,(team?1:-1)*(4.2+i%6*7.1))
      const {units,error}=g.place({team,role,...pos})
      assert.ok(!error,role+' '+error)
      const u=units.at(-1)
      assert.equal(fieldVoice(u,team,'select'),'select-'+role)
      assert.equal(fieldVoice(u,1-team,'select'),null)
      assert.equal(fieldVoice({...u,hp:0},team,'select'),null)
    }
    assert.equal(fieldVoice(g.camps[team],team,'select'),null)
    assert.equal(fieldVoice(g.balloons[team],team,'select'),null)
  }
})

test('orders never substitute the selection line or a different squad',()=>{
  const unit=role=>({kind:'unit',rangeSquad:'0:'+role+':1',team:0,hp:85})
  const reiter=unit('reiter'),grenadier=unit('grenadier')
  assert.equal(fieldVoice(reiter,0,'attack'),'attack-reiter')
  assert.equal(fieldVoice(reiter,0,'order'),null)
  assert.equal(fieldVoice({...reiter,retreating:true},0,'attack'),null)
  assert.equal(fieldVoice(grenadier,0,'hold'),'hold-grenadier')
  assert.equal(fieldVoice(grenadier,0,'attack'),null)
  assert.equal(fieldVoice(unit('musketeer'),0,'attack'),'attack-musketeer')
  assert.equal(fieldVoice(unit('musketeer'),0,'charge'),'charge-musketeer')
  assert.equal(fieldVoice(unit('musketeer'),0,'move'),'move-musketeer')
  assert.equal(fieldVoice(unit('musketeer'),0,'order'),null)
  assert.equal(fieldVoice(unit('musketeer'),0,'assist'),null)
  assert.equal(fieldVoice(unit('fieldgun'),0,'select'),null)
  assert.equal(fieldVoice(undefined,0,'order'),null)
})

test('every spoken response has its own local 48 kHz MP3 recording',()=>{
  const urls=new Set()
  for(const [key,lines] of Object.entries(fieldLines)){
    assert.ok(lines.length,key)
    for(const {url,text} of lines){
      assert.ok(text.trim(),key)
      assert.ok(!urls.has(url.href),key)
      urls.add(url.href)
      const audio=readFileSync(url)
      assert.match(url.pathname,/\.mp3$/,key)
      // Read the synchsafe ID3v2 size before inspecting the first audio frame.
      const first=audio.toString('ascii',0,3)==='ID3'
        ?10+audio.subarray(6,10).reduce((size,byte)=>size*128+byte,0):0
      assert.equal(audio.readUInt16BE(first)&0xfffe,0xfffa,key) // MPEG-1 Layer III
      assert.equal(audio[first+2]&12,4,key) // 48 kHz
      const xing=audio.indexOf('Xing',first)
      assert.ok(xing>first && xing-first<=40,key)
      assert.ok(audio.readUInt32BE(xing+8)>1,key)
      assert.equal(audio.readUInt32BE(xing+12),audio.length-first,key)
    }
  }
})
