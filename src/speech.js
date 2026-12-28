import {prefs} from './menu.js'
import {fieldLines,replyCycle} from './field-voices.js'

async function decodeLine(ctx,line){
  const response=await fetch(line.url)
  if(!response.ok)throw new Error('Не удалось загрузить реплику отряда')
  return ctx.decodeAudioData(await response.arrayBuffer())
}

export class Speech{
  constructor(audio){
    this.audio=audio;this.index={};this.until=0;this.ticket=0
    this.replies=new Map()
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.stop()})
  }
  stop(){
    this.ticket++
    if(this.current){this.current.onended=null;this.current.stop();this.current.disconnect();this.current=null}
    if(this.bus){this.bus.disconnect();this.bus=null}
    this.audio.duck=false;this.until=0;this.speaking=null
  }
  async say(role,pan=0,onStart){
    const time=performance.now(),set=fieldLines[role],ctx=this.audio.ctx
    if(!set||!prefs.sound||!prefs.voice||!ctx||time<this.until||this.speaking)return
    this.stop()
    const ticket=this.ticket
    this.speaking=role;this.until=time+1600
    try{
      let line
      if(set.length>1&&(role.startsWith('select-')||role.startsWith('move-'))){
        if(!this.replies.has(role))this.replies.set(role,replyCycle(set))
        line=this.replies.get(role)()
      }else{
        let i=Math.floor(Math.random()*set.length)
        if(i===this.index[role]&&set.length>1)i=(i+1)%set.length
        this.index[role]=i
        line=set[i]
      }
      const buf=line.buffer??=await decodeLine(ctx,line)
      if(ticket!==this.ticket)return
      const source=ctx.createBufferSource(),stereo=ctx.createStereoPanner()
      this.bus=ctx.createGain();this.current=source
      source.buffer=buf
      stereo.pan.value=pan*.53
      this.bus.gain.value=.62*prefs.voice
      source.connect(stereo);stereo.connect(this.bus);this.bus.connect(this.audio.ui)
      this.audio.duck=true
      source.onended=()=>{
        if(ticket!==this.ticket)return
        this.current=null;this.speaking=null;this.audio.duck=false
        this.until=performance.now()+1200
        source.disconnect();stereo.disconnect();this.bus.disconnect();this.bus=null
      }
      source.start()
      onStart?.(buf.duration)
    }catch(error){console.warn('Голос',error);this.stop()}
  }
}
