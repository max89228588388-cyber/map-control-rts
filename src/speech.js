import {prefs,$} from './menu.js'
import {icon} from './emblems.js'
import {fieldLines,replyCycle} from './field-voices.js'

async function decodeLine(ctx,line){
  if(!line.url)return ctx.decodeAudioData(line.bytes.slice(0))
  const response=await fetch(line.url)
  if(!response.ok)throw new Error('Не удалось загрузить реплику отряда')
  return ctx.decodeAudioData(await response.arrayBuffer())
}

export class Speech{
  constructor(audio){
    this.audio=audio;this.index={};this.until=0;this.ticket=0
    this.replies=new Map()
    this.subtitle=document.createElement('button');this.subtitle.id='captions'
    this.subtitle.hidden=true;this.subtitle.dataset.do='silence'
    this.subtitle.title='Прервать речь'
    document.body.append(this.subtitle)
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.stop()})
  }
  stop(){
    this.ticket++
    if(this.current){this.current.onended=null;this.current.stop();this.current.disconnect();this.current=null}
    if(this.bus){this.bus.disconnect();this.bus=null}
    clearTimeout(this.timer);this.subtitle.hidden=true
    this.audio.duck=false;this.until=0;this.speaking=null
  }
  async say(role,priority=0,pan=0,onStart){
    const time=performance.now()
    const narrator=priority>1
    const field=fieldLines[role]
    if((!field)||(!narrator&&(!prefs.sound||!prefs.voice||time<this.until||this.speaking)))return
    this.stop()
    const ticket=this.ticket
    this.speaking=role;this.until=time+1600
    try{
      const ctx=this.audio.ctx, set=field
      if(ticket!==this.ticket)return
      let line
      if(field&&set.length>1&&(role.startsWith('select-')||role.startsWith('move-'))){
        if(!this.replies.has(role))this.replies.set(role,replyCycle(set))
        line=this.replies.get(role)()
      }else{
        let i=Math.floor(Math.random()*set.length)
        if(i===this.index[role]&&set.length>1)i=(i+1)%set.length
        this.index[role]=i
        line=set[i]
      }
      if(narrator){
        const span=document.createElement('span')
        span.textContent=line.text
        this.subtitle.replaceChildren(span)
        this.subtitle.insertAdjacentHTML('beforeend',icon('dismiss',17))
        this.subtitle.hidden=false
      }
      if(!prefs.sound||!prefs.voice||!ctx){
        this.timer=setTimeout(()=>this.stop(),Math.max(5000,68*line.text.length))
        return
      }
      const buf=line.buffer??=await decodeLine(ctx,line)
      if(ticket!==this.ticket)return
      const source=ctx.createBufferSource(),stereo=ctx.createStereoPanner()
      this.bus=ctx.createGain();this.current=source
      source.buffer=buf
      source.playbackRate.value=field?1:narrator?.975:.97+Math.random()*.067
      stereo.pan.value=pan*.53
      this.bus.gain.value=(narrator?.84:.62)*prefs.voice
      source.connect(stereo);stereo.connect(this.bus);this.bus.connect(this.audio.ui)
      this.audio.duck=true
      source.onended=()=>{
        if(ticket!==this.ticket)return
        this.current=null;this.speaking=null;this.audio.duck=false;this.subtitle.hidden=true
        this.until=performance.now()+(narrator?550:1200)
        source.disconnect();stereo.disconnect();this.bus.disconnect();this.bus=null
      }
      source.start()
      onStart?.(buf.duration)
    }catch(error){console.warn('Голос',error);this.stop()}
  }
  advice(game,force=false){
    if(force||!game)return this.say('prologue',2)
    if(this.speaking&&this.subtitle.hidden===false){this.stop();return}
    const m=game.mission,base=game.buildings.find(b=>!b.team&&b.type==='barracks')
    if(game.peace){
      const on=k=>game.buildings.some(b=>!b.team&&b.type===k&&b.progress===1)
      if(game.buildings.some(b=>b.fire))return this.say('burn',2)
      if(game.city.petition)return this.say('petition',2)
      if(game.pop+game.reserved>=game.cap)return this.say('house',2)
      const advice=m===3?(!on('pasture')||!on('dairy')?'intro3':game.city.made.cheese<8?'cows':'council'):m===4?(!on('tailor')?'intro4':game.city.made.chair<5?'mill':'intro4'):!on('church')||!on('brewery')?'intro5':'council'
      return this.say(advice,2)
    }
    let topic='defend'
    if(game.nextWave<25)topic='defend'
    else if(game.cap<=game.pop+game.reserved+1)topic='house'
    else if(game.roads.some(b=>b.progress<1))topic='road'
    else if(game.buildings.some(b=>!b.team&&b.progress<1))topic='build'
    else if(!m&&!base)topic='intro0'
    else if(!m&&game.pop-game.units.filter(u=>!u.team&&u.type==='worker').length<6)topic='barracks'
    else if(m===1)topic=game.halls[0].level<2?'tier':'towers'
    else if(m===2)topic='final'
    else topic='move'
    const list=[topic,'work','road','food','tier','move','heal','defend']
    if(this.lastTopic!==topic){this.step=0;this.lastTopic=topic}
    this.say(list[(this.step++)%list.length],2)
  }
}
