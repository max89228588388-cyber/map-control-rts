import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Sound} from '../src/audio.js'
import {fieldCues,FieldBank,splitBank} from '../src/field-bank.js'
import {throwGrenade} from '../src/range-grenade.js'
import {RELOAD_TIME} from '../src/range-reload.js'
import {CombatRange} from '../src/combat-range.js'

// Capture the calls at the Web Audio boundary, keeping simulation events,
// hearing distance, grouping and the actual fallback paths intact.
function setup(scenario='battle'){
  const g=new CombatRange(scenario,()=>.98)
  const view={map:g.map,x:80,z:58,c:1,s:0,span:51,aspect:1.6,visible:()=>true}
  const sound=new Sound(),voices=[]
  sound.ctx={currentTime:0,state:'running'}
  sound.scene=g
  sound.ui={};sound.field={};sound.air={}
  for(const key of fieldCues)sound.battle.bank.takes.set(key,[{key}])
  sound.voice=(bus,key,at,volume,pan,rate,hold,attack,loop)=>{
    const call={bus,key,at,volume,pan,rate,loop}
    voices.push(call)
    const param={setTargetAtTime(){},setValueAtTime(){},linearRampToValueAtTime(dest,t){call.ramp={dest,t}}}
    return {gain:param,pan:param,source:{playbackRate:param,addEventListener(){},stop(t){call.stop=t}}}
  }
  const frame=(paused=false,speed=1)=>{
    for(const e of g.events.splice(0))sound.event(e,view,speed)
    sound.battle.frame(g,view,paused,speed)
  }
  const keys=()=>voices.filter(v=>!v.loop).map(v=>v.key)
  return {g,view,sound,voices,keys,frame}
}

test('all pilot cues ship as playable mono PCM with headroom and no abrupt loop boundary',()=>{
  const manifest=JSON.parse(readFileSync(new URL('../docs/sfx/venets-sfx.json',import.meta.url),'utf8'))
  const pilot=manifest.cues.filter(c=>c.first_pass).map(c=>c.id)
  assert.ok(pilot.every(key=>fieldCues.includes(key)))
  for(const key of pilot){
    const wav=readFileSync(new URL('../art/sfx/'+key+'.wav',import.meta.url))
    assert.equal(wav.toString('ascii',0,4),'RIFF')
    assert.equal(wav.toString('ascii',8,12),'WAVE')
    assert.equal(wav.readUInt16LE(20),1)
    assert.equal(wav.readUInt16LE(22),1)
    assert.equal(wav.readUInt32LE(24),44100)
    assert.equal(wav.readUInt16LE(34),16)
    assert.equal(wav.readUInt32LE(40),wav.length-44)
    let peak=0
    for(let i=44;i<wav.length;i+=2)peak=Math.max(peak,Math.abs(wav.readInt16LE(i)))
    assert.ok(peak>1000&&peak<32767,key)
    if(key==='squad_march')assert.ok(Math.abs(wav.readInt16LE(44)-wav.readInt16LE(wav.length-2))<600)
  }
})

test('two full squads produce two spatial volleys without duplicate single shots',()=>{
  const {g,frame,voices}=setup('open')
  for(let i=0;i<90;i++)g.tick(1/60)
  assert.equal(g.events.filter(e=>e.type==='shot').length,16)
  frame()
  // Scattered rounds can hit neighbours in the ranks and play impact sounds.
  const volleys=voices.filter(v=>v.key==='musket_volley'||v.key==='musket_single'||v.key.startsWith('musket-'))
  assert.deepEqual(volleys.map(v=>v.key),['musket_volley','musket_volley'])
  assert.ok(volleys[0].pan*volleys[1].pan<0)
})

test('discharges spanning frames group by squad and preserve isolated jaeger and musket shots',()=>{
  const {g,sound,keys,frame}=setup('open')
  const fire=(squad,variant)=>g.event('shot',g.units[0],{entityType:'musketeer',squad,variant,launchedAt:g.time})
  fire('line');frame()
  assert.deepEqual(keys(),[])
  g.time=.02
  fire('line');fire('line');frame()
  g.time=.08
  fire('line');fire('rifle','jaeger');frame()
  g.time=.15;frame()
  g.time=.24;fire('line');frame()
  sound.ctx.currentTime=.06;frame()
  assert.deepEqual(keys(),['musket_volley','jaeger_single','musket_single'])
})

test('a cannonball crosses the stereo field once before impact even at double speed',()=>{
  const {g,sound,voices,frame}=setup()
  g.redAdvance=false
  for(const u of g.units)u.cd=900
  g.fireGun(g.guns[0],g.units.find(u=>u.team&&!g.lane(g.guns[0],u).blocked))
  for(let i=0;i<90;i++){
    g.tick(1/60);sound.ctx.currentTime=g.time/2;frame(false,2)
  }
  const flight=voices.filter(v=>['cannon_fire','ball_pass','ball_earth'].includes(v.key))
  assert.deepEqual(flight.map(v=>v.key),['cannon_fire','ball_pass','ball_earth'])
  const [fire,pass,hit]=flight
  assert.ok(fire.at<pass.at&&pass.at<hit.at)
  assert.ok(pass.pan<0&&pass.ramp.dest>0)
  assert.ok(pass.ramp.t<=hit.at+.001)
})

test('player orders and fixing bayonets sound once on pause, melee events do not double the hit',()=>{
  const {g,sound,keys,voices,frame}=setup('open')
  const u=g.units.find(u=>u.rangeSquad==='0:musketeer')
  sound.play('order')
  g.toggleBayonets([u.id]);g.toggleBayonets([u.id])
  assert.equal(g.events.filter(e=>e.type==='bayonetFix').length,1)
  frame(true)
  assert.ok(voices.every(v=>v.bus===sound.ui))
  g.event('bayonet',u)
  g.event('pike',u,{entityType:'pikeman'})
  g.event('hit',u,{entityType:'pikeman'})
  g.event('roundImpact',u,{surface:'wood'})
  frame()
  assert.deepEqual(keys().filter(k=>k!=='pain_short'),['ui_order','bayonet_fix','bayonet_off','bayonet_hit','pike_hit','bullet_wood'])
})

test('a crowd of sabres has a distinct impact and shares a single armour accent',()=>{
  const {g,sound,keys,frame}=setup('open')
  const u=g.units.find(u=>u.rangeSquad==='0:musketeer')
  for(let i=0;i<20;i++)g.event('pike',u,{entityType:'rider',targetType:'pikeman'})
  g.event('pike',u,{entityType:'pikeman',targetType:'pikeman'})
  frame()
  assert.deepEqual(keys(),['sabre_hit','steel_parry','pike_hit'])
  sound.ctx.currentTime+=.6
  g.event('pike',u,{entityType:'pikeman',targetType:'pikeman'})
  frame()
  assert.deepEqual(keys().slice(-2),['pike_hit','haft_block'])
})

test('opposing ranks share impact limits but a blade and a shaft can sound together',()=>{
  const {g,sound,keys,frame}=setup('open')
  const u=g.units.find(u=>u.rangeSquad==='0:musketeer')
  for(const team of [0,1]){
    g.event('pike',u,{team,entityType:'pikeman'})
    g.event('pike',u,{team,entityType:'rider'})
    g.event('bayonet',u,{team})
  }
  frame()
  assert.deepEqual(keys(),['pike_hit','sabre_hit','bayonet_hit'])
  sound.ctx.currentTime+=.3
  g.event('pike',u,{team:1,entityType:'pikeman'})
  frame()
  assert.deepEqual(keys().slice(3),['pike_hit'])
})

test('quiet menu and stationary troops never start wind, foliage or water loops',()=>{
  const {g,view,sound,voices}=setup('open')
  g.map.cover=[{id:'trees1',x:view.x,z:view.z}]
  for(const u of g.units)u.anim='idle'
  for(const u of [null,g]){
    for(const loaded of [false,true]){
      if(!loaded)sound.battle.bank.takes.clear()
      else for(const key of fieldCues)sound.battle.bank.takes.set(key,[{key}])
      for(let i=0;i<26;i++){
        const now=++sound.ctx.currentTime
        if(u)sound.battle.frame(u,view,i===5)
        sound.surroundings(now,u,u?view:null)
      }
    }
  }
  assert.deepEqual(voices.filter(v=>v.loop).map(v=>v.key),[])
  assert.ok(voices.some(v=>['lark','thrush'].includes(v.key)))
  assert.ok(!voices.some(v=>['wind_field','wind','leaves','brook'].includes(v.key)))
})

test('one march loop for the moving formation stops on halt, pause, mute and result',()=>{
  const {g,sound,frame,voices}=setup('open')
  const walk=anim=>g.units.filter(u=>!u.team).forEach(u=>u.anim=anim)
  for(const end of ['halt','pause','mute','result']){
    sound.settings.sound=true
    sound.ctx.currentTime+=.1
    walk('walk');frame();frame()
    const last=voices.filter(v=>v.key==='squad_march').at(-1)
    assert.ok(last.loop)
    sound.ctx.currentTime+=.1
    if(end==='halt')walk('idle')
    if(end==='mute')sound.settings.sound=false
    if(end==='result')g.rangeResult='Ничья'
    frame(end==='pause')
    assert.ok(last.stop>sound.ctx.currentTime)
    assert.equal(sound.battle.loops.has('squad_march'),false)
  }
  assert.equal(voices.filter(v=>v.key==='squad_march').length,4)
})

test('hidden enemies remain silent and a missing recording falls back independently',()=>{
  const {g,sound,view,frame,keys}=setup()
  view.sources=[];view.visible=()=>false
  g.event('shot',g.guns.find(u=>u.team))
  sound.battle.bank.takes.delete('bullet_wood')
  g.event('roundImpact',g.units[0],{surface:'wood'})
  g.event('shot',g.guns.find(u=>!u.team))
  frame()
  assert.deepEqual(keys(),['round-wood','cannon_fire','cannon_recoil'])
})

test('battle banks cover the current map and their sample offsets match FLAC headers',()=>{
  const spec=JSON.parse(readFileSync(new URL('../docs/sfx/venets-sfx.json',import.meta.url)))
  const index=JSON.parse(readFileSync(new URL('../art/battle-sfx/index.json',import.meta.url)))
  const inactive=['ui_place','step_snow','wind_snow','brook','storm','thunder','wind_field','leaves']
  const expected=spec.cues.filter(c=>c.batch!=='C'&&!inactive.includes(c.id)).map(c=>c.id)
  assert.deepEqual([...fieldCues].sort(),[...expected,'grenade_land','grenade_blast','sabre_hit'].sort())
  for(const [group,cues] of Object.entries(index.banks)){
    const bytes=readFileSync(new URL('../art/battle-sfx/'+group+'.flac',import.meta.url))
    assert.equal(bytes.toString('ascii',0,4),'fLaC')
    const stream=bytes.readBigUInt64BE(18)
    assert.equal(Number(stream>>44n),index.rate)
    const total=Object.values(cues).flat().reduce((a,n)=>a+n+2*index.guard,0)
    assert.equal(Number(stream&0xfffffffffn),total)
  }
})

test('resampling keeps take boundaries aligned and avoids immediate repetitions',()=>{
  const ctx={createBuffer:(channels,size)=>({size,copyToChannel(data){this.start=data[0]}})}
  const audio={sampleRate:44100,numberOfChannels:1,length:250000,
    getChannelData:()=>({subarray:offset=>[offset]})}
  const lengths=Array(100).fill(997)
  const bank=new FieldBank()
  bank.takes=splitBank(ctx,audio,{hit:lengths})
  const list=bank.takes.get('hit')
  assert.equal(list[99].start,Math.round((99*(997+640)+320)*44100/32000))
  const first=bank.pick('hit',()=>0)
  assert.notEqual(bank.pick('hit',()=>0),first)
})

test('each plate, tree, earth and masonry hit has its own sound',()=>{
  const {g,sound,keys,view}=setup()
  const emit=e=>sound.event({x:80,z:58,team:0,...e},view)
  emit({type:'roundImpact',surface:'cloth',victimType:'pikeman'})
  emit({type:'roundImpact',surface:'tree'})
  emit({type:'gunImpact',x:68,z:65})
  emit({type:'gunImpact',x:92,z:50})
  emit({type:'gunImpact',x:80,z:76})
  assert.deepEqual(keys(),['bullet_armor','bullet_tree','ball_wood','ball_stone','ball_earth'])
  assert.equal(g.lane({x:75,z:81},{x:67,z:81}).surface,'tree')
})

test('grenade landing and blast follow the actual projectile and use distinct sounds',()=>{
  const {g,sound,frame,voices}=setup()
  const u=g.units.find(v=>v.rangeSquad==='0:grenadier')
  assert.equal(throwGrenade(g,[u.id],{x:68,z:73}),'')
  for(let i=0;i<300;i++){g.tick(1/60);sound.ctx.currentTime=g.time;frame()}
  const pair=voices.filter(v=>v.key.startsWith('grenade_'))
  assert.deepEqual(pair.map(v=>v.key),[...Array(3).fill('grenade_land'),...Array(3).fill('grenade_blast')])
  for(let i=0;i<3;i++)assert.ok(Math.abs(pair[i+3].at-pair[i].at-1.15)<.02)
})

test('gun servicing follows actual reload progress, even with a slow crew',()=>{
  const {g,frame,keys,sound}=setup()
  const gun=g.guns[0]
  gun.rangeLastShot=0
  gun.anim='idle'
  for(let i=0;i<160;i++){
    sound.ctx.currentTime=g.time=.15*i
    gun.cd=RELOAD_TIME*(1-i/160)
    frame()
  }
  assert.deepEqual(keys().filter(k=>k.startsWith('cannon_')),[
    'cannon_sponge','cannon_pouch','cannon_ball_load','cannon_ram','cannon_return'])
})

test('the result signal plays once per battle, including after a pause',()=>{
  for(const [result,key] of [['Синие победили','victory'],['Красные победили','defeat'],['Ничья','draw']]){
    const {g,frame,keys,sound}=setup()
    g.rangeResult=result
    frame();frame();frame(true);frame()
    assert.deepEqual(keys(),[key])
    assert.equal(sound.battle.loops.size,0)
  }
})

test('field recordings never override campaign sounds with matching names',()=>{
  const {view,sound,keys}=setup()
  view.map={}
  sound.scene={map:view.map}
  sound.play('order')
  sound.event({type:'roundImpact',x:80,z:58,surface:'wood',team:0},view)
  assert.deepEqual(keys(),['wood','peg','round-wood'])
})

test('grenadiers keep their own shot and distant gunfire uses outdoor reports',()=>{
  const {g,sound,view,keys,frame}=setup('open')
  const fire=(x,variant)=>sound.event({type:'shot',entityType:'musketeer',team:0,
    squad:'0:'+variant,variant,launchedAt:0,x,z:view.z},view)
  for(let i=0;i<8;i++)fire(78,'grenadier')
  fire(38,'jaeger')
  sound.event({type:'shot',entityType:'fieldgun',x:121,z:view.z,team:1},view)
  g.time=.12;frame()
  assert.deepEqual(keys(),['cannon_far','grenadier_single','grenadier_single','grenadier_single','musket_far'])
})

test('fast travel and retreat use running steps without an assault cry',()=>{
  const {g,frame,voices,sound}=setup('open')
  const blue=g.units.filter(u=>!u.team)
  for(const u of blue)Object.assign(u,{anim:'walk',speed:2.05,task:'move'})
  frame()
  for(const u of blue)Object.assign(u,{retreating:true,speed:4.2})
  sound.ctx.currentTime=.1;frame()
  assert.equal(voices.filter(v=>v.key==='squad_run').length,1)
  assert.equal(voices.filter(v=>v.key==='charge_voices').length,0)
})

test('a charge changes movement layers and leaving the range retires its voices',()=>{
  const {g,frame,voices,sound}=setup('open')
  const blue=g.units.filter(u=>!u.team)
  for(const u of blue)u.anim='walk'
  frame()
  const march=voices.find(v=>v.key==='squad_march')
  assert.ok(march.loop)
  for(const u of blue){u.bayonet=true;u.task='attack'}
  sound.ctx.currentTime=.1;frame()
  assert.ok(march.stop)
  assert.equal(voices.filter(v=>v.key==='squad_run').length,1)
  assert.equal(voices.filter(v=>v.key==='charge_voices').length,1)
  sound.battle.leave()
  assert.ok(voices.every(v=>v.stop))
  assert.equal(sound.battle.loops.size,0)
  assert.equal(sound.battle.playing.size,0)
})

test('the command panel has distinct UI recordings and obeys the sound switch',()=>{
  const {sound,keys,voices}=setup()
  const commands=['click','select','order','attack','hold','retreat','error','pause','resume']
  for(const key of commands)sound.play(key)
  sound.ctx.currentTime+=.4
  sound.settings.sound=false
  for(const key of commands)sound.play(key)
  assert.deepEqual(keys(),commands.map(k=>'ui_'+k))
  assert.ok(voices.every(v=>v.bus===sound.ui))
})
