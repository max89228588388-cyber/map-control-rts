import {FieldBank} from './field-bank.js'
import {inBox} from './cover-geometry.js'
import {musketElapsed,reloadStage} from './range-reload.js'
import {running as runs,charging} from './infantry-gait.js'

const commands={click:.14,select:.22,order:.34,attack:.32,hold:.29,retreat:.28,error:.28,pause:.18,resume:.19}
const crewActions={clean:'cannon_sponge',powder:'cannon_pouch',ball:'cannon_ball_load',
  seat:'cannon_ram',return:'cannon_return'}
const flightSurface=(e,map)=>{
  const obstacle=map.cover?.find(c=>inBox(e.x,e.z,c,.48))
  if(!obstacle||obstacle.id.startsWith('bank'))return 'earth'
  return obstacle.id==='house'||obstacle.id.startsWith('rocks')?'stone':'wood'
}
function bulletSurface(e){
  if(e.surface==='cloth'&&e.victimType==='pikeman')return 'armor'
  return e.surface??'cloth'
}

// Derive short sounds from the same action and cooldown as the animation.
// No queued timers remain when a soldier dies or an order interrupts the drill.
function action(u,time){
  if(u.crew){
    if(u.abandoned)return
    const stage=reloadStage(u,time)
    return crewActions[stage.id]
  }
  if(u.bayonetWindup)return 'bayonet_thrust'
  if(u.type==='pikeman'&&u.anim==='attack'&&u.windup>0)return 'pike_thrust'
  if(u.type!=='musketeer'||u.bayonet||u.rangeDaggerTarget||u.grenadeThrow)return
  if(u.windup>0)return u.windup>.095?'musket_raise':'musket_lock'
  const t=musketElapsed(u)
  if(t>=.75&&t<1.4)return 'musket_pouch'
  if(t>=3.55&&t<5.85)return 'musket_rod'
  if(t>=7.15&&t<7.85)return 'musket_ready'
}

function stepSurface(map,u){
  for(const path of map.roads??[]){
    for(let i=1;i<path.length;i++){
      const [x,z]=path[i-1],dx=path[i][0]-x,dz=path[i][1]-z
      const t=Math.max(0,Math.min(1,((u.x-x)*dx+(u.z-z)*dz)/(dx*dx+dz*dz||1)))
      if(Math.hypot(u.x-x-t*dx,u.z-z-t*dz)<1.25)return 'step_road'
    }
  }
  return u.rangeCover||u.rangeSlot?'step_dirt':'step_grass'
}

export class FieldAudio {
  constructor(sound){
    this.sound=sound
    this.bank=new FieldBank()
    this.groups=new Map()
    this.loops=new Map()
    this.playing=new Set()
    this.actions=new WeakMap()
    this.results=new WeakSet()
    this.nextStep=0
    this.nextBird=0
  }
  load(){return this.bank.load(this.sound.ctx)}
  has(key){return this.bank.takes.has(key)}
  play(key,level,pan=0,rate=1,offset=0,bus=this.sound.field,loop=false){
    const s=this.sound,buffer=this.bank.pick(key,s.random)
    if(!buffer)return
    const voice=s.voice(bus,key,s.ctx.currentTime+offset,level,pan,rate,0,0,loop,buffer)
    if(voice&&!loop){
      this.playing.add(voice)
      voice.source.addEventListener('ended',()=>this.playing.delete(voice),{once:true})
    }
    return voice
  }
  command(name,volume,pan){
    if(!commands[name]||!this.has('ui_'+name))return false
    this.play('ui_'+name,commands[name]*volume,pan,1,0,this.sound.ui)
    return true
  }
  event(e,view,pan,level,speed=1){
    const s=this.sound,now=s.ctx.currentTime
    const play=(key,gain,rate=1,offset=0)=>this.play(key,level*gain,pan,rate,offset)
    const gate=(key,delay)=>s.gate('field-'+key+'-'+e.team,delay)
    const far=Math.hypot(e.x-view.x,e.z-view.z)>39
    switch(e.type){
      case 'shot':
        s.storm=now+6
        if(e.entityType==='fieldgun'&&this.has('cannon_fire')){
          play(far?'cannon_far':'cannon_fire',1.03)
          if(!far)play('cannon_recoil',.34,1,.074/speed)
          return true
        }
        if(e.entityType==='musketeer'&&this.has('musket_single')){
          this.collect(e,pan,level,far)
          return true
        }
        break
      case 'gunPass':{
        const end=s.location({x:e.targetX,z:e.targetZ},view)[0]
        const duration=e.duration/speed,rate=Math.max(.87,Math.min(1.7,.4/duration))
        const pass=play('ball_pass',.29,rate)
        pass?.pan.setValueAtTime(pan,now)
        pass?.pan.linearRampToValueAtTime(end,now+Math.min(duration,.46/rate))
        return true
      }
      case 'gunImpact':{
        const key='ball_'+flightSurface(e,view.map)
        if(!this.has(key))break
        play(key,.68)
        return true
      }
      case 'grenadeLand':case 'grenadeImpact':{
        const impact=e.type==='grenadeImpact',key=impact?'grenade_blast':'grenade_land'
        if(!this.has(key))break
        if(impact)s.storm=now+5
        play(key,impact?.86:.34)
        return true
      }
      case 'roundMiss':
        if(gate('miss',.18)){
          if(level>.48)play('bullet_pass',.096)
          play('bullet_earth',.17,1,.062/speed)
        }
        return true
      case 'roundImpact':{
        const key='bullet_'+bulletSurface(e)
        if(!this.has(key))break
        if(gate(key,.075))play(key,.29)
        return true
      }
      case 'bayonetFix':case 'bayonetOff':{
        const key=e.type==='bayonetFix'?'bayonet_fix':'bayonet_off'
        if(gate(key,.1)){
          if(e.team)play(key,.19)
          else this.play(key,.31,pan*.6,1,0,s.ui)
        }
        return true
      }
      case 'bayonet':case 'pike':case 'dagger':{
        s.storm=now+6
        const sabre=e.type==='pike'&&e.entityType==='rider'
        const key=sabre?'sabre_hit':e.type+'_hit'
        if(!this.has(key))break
        // A clash belongs to the fight, not to one army. Avoid doubling
        // the same strike when both ranks connect on the same frame.
        const wood=key==='pike_hit'
        if(s.gate('field-contact-'+key,(wood?.18:.22)+.05*s.random())){
          const rate=.91+.14*s.random()
          play(key,(e.type==='dagger'?.17:wood?.32:.28)*(.88+.2*s.random()),rate)
          if(e.targetType==='pikeman'&&s.gate('field-block',.6))
            play(wood?'haft_block':'steel_parry',.16,rate*.94,.026)
        }
        return true
      }
      case 'death':
        if(e.entityType==='fieldgun'){
          if(!this.has('ball_wood'))break
          play('ball_wood',.56,.85)
          return true
        }
        if(!this.has('fall_body'))break
        if(gate('fall',.24))play(e.entityType==='pikeman'?'fall_armor':'fall_body',.27)
        return true
      case 'hit':
        if(!this.has('pain_short'))break
        if(level>.42&&s.random()<.24&&s.gate('field-pain',1.45))play('pain_short',.088)
        return true
    }
    return false
  }

  // Combine discharges across frames. Never add eight single shots on top
  // of a recorded volley. Distinct squads and late shots remain independent.
  collect(e,pan,level,far){
    const s=this.sound,at=e.launchedAt
    let g=this.groups.get(e.squad)
    if(!g||at-g.at>.115){
      if(g&&!g.played)this.report(g)
      g={at,now:s.ctx.currentTime,variant:e.variant,n:0,pan:0,level:0,played:false,far}
      this.groups.set(e.squad,g)
    }
    if(g.played)return
    g.n++
    g.pan+=pan*level
    g.level+=level
    g.far&&=far
  }
  report(g){
    const pan=g.pan/g.level,level=g.level/g.n
    if(g.far)this.play('musket_far',level*(g.n>1?.83:.61),pan)
    else if((!g.variant||g.variant==='musketeer')&&g.n>=3)this.play('musket_volley',level*(g.n>=6?.91:.73),pan)
    else{
      const key=g.variant==='jaeger'?'jaeger_single':g.variant==='grenadier'?'grenadier_single':'musket_single'
      for(let i=0;i<Math.min(g.n,3);i++)
        this.play(key,level*(.66-i*.11),pan,1,[0,.028,.066][i])
    }
    g.played=true
  }

  fade(v){
    const now=this.sound.ctx.currentTime
    v.gain.setTargetAtTime(0,now,.024)
    v.source.stop(now+.13)
  }
  stop(key){
    const v=this.loops.get(key)
    if(!v)return
    this.fade(v)
    this.loops.delete(key)
  }
  sustain(key,level,pan,rate=1){
    const now=this.sound.ctx.currentTime
    let v=this.loops.get(key)
    if(!v){
      v=this.play(key,0,pan,rate,0,this.sound.field,true)
      if(!v)return
      this.loops.set(key,v)
    }
    v.gain.setTargetAtTime(level,now,.075)
    v.pan.setTargetAtTime(pan,now,.1)
    v.source.playbackRate.setTargetAtTime(rate,now,.14)
  }
  reset(){
    this.inCharge=false
    for(const key of this.loops.keys())this.stop(key)
    this.groups.clear()
    this.nextStep=0
    this.nextBird=0
  }
  leave(){
    this.reset()
    for(const v of this.playing)this.fade(v)
    this.playing.clear()
  }
  birds(now){
    const s=this.sound
    if(!this.nextBird)this.nextBird=now+2.6
    if(now>=this.nextBird){
      if(now>=s.storm)this.play(s.random()<.5?'lark':'thrush',.028,s.random()*1.5-.75,1,0,s.air)
      this.nextBird=now+6+7*s.random()
    }
  }
  drill(u,time,pan,level){
    const s=this.sound,last=this.actions.get(u)
    const current=action(u,time)
    const covered=!!u.rangeCover&&u.task!=='move'&&u.anim!=='walk'
    if(covered&&last&&!last.covered&&s.gate('settle-'+u.rangeSquad,.93))
      this.play('cover_settle',level*.15,pan)
    if(current!==last?.current||covered!==last?.covered)this.actions.set(u,{current,covered})
    if(!current||current===last?.current)return
    if(!s.gate(current+'-'+u.rangeSquad,u.crew?.35:.43))return
    if(current.endsWith('_thrust')){
      this.play(current,level*.072,pan)
      if(s.random()<.45&&s.gate('effort',1.17))this.play('attack_effort',level*.086,pan)
    }else this.play(current,level*(u.crew?.125:.069),pan)
  }
  movement(game,view,speed){
    const s=this.sound
    // One loop per activity, spatially weighted by the audible soldiers.
    // Starting the same sample on every boot would cause phase reinforcement.
    const tracks={squad_march:[0,0,0],squad_run:[0,0,0],cannon_roll:[0,0,0]}
    let closest=null,best=0,side=0,assault=0
    for(const u of game.units){
      if(u.hp<=0||u.parentId||u.rangeRoom||u.abandoned)continue
      if(u.team&&view.sources&&!view.visible(u))continue
      const [pan,v]=s.location(u,view)
      if(v<.045)continue
      this.drill(u,game.time,pan,v)
      if(u.anim!=='walk')continue
      const attacking=u.task==='attack'&&charging(u)
      const running=runs(u,u.speed)||u.marchSpeed==null&&(u.retreating||attacking)
      if(attacking)assault++
      const track=tracks[u.crew||u.support?'cannon_roll':running?'squad_run':'squad_march']
      track[0]+=v*v
      track[1]+=pan*v*v
      track[2]++
      if(!u.crew&&!u.support&&v>best){closest=u;best=v;side=pan}
    }
    const count=tracks.squad_march[2]+tracks.squad_run[2]
    const tempo=Math.max(.86,Math.min(1.25,Math.sqrt(speed)))
    for(const [key,[weight,position,n]] of Object.entries(tracks)){
      const wheels=key==='cannon_roll',run=key==='squad_run',last=this.loops.get(key)
      if(!n||!wheels&&count<2){
        if(last&&last.level>.02&&(wheels||!count)&&s.gate('halt-'+key,.62))
          this.play(wheels?'cannon_stop':'squad_halt',last.level*1.35,last.side)
        this.stop(key)
        continue
      }
      const pan=position/weight
      const gain=(wheels?.068:run?.149:.119)*Math.min(1,Math.sqrt(weight/(wheels?1:6)))
      if(run&&assault>=3&&!this.inCharge&&s.gate('charge',7))this.play('charge_voices',gain*1.1,pan)
      this.sustain(key,gain,pan,tempo)
      const loop=this.loops.get(key)
      if(loop){loop.level=gain;loop.side=pan}
    }
    this.inCharge=assault>=3
    if(closest&&(count===1||view.span<32)&&s.gate('boot',(runs(closest,closest.speed)?.30:.395)/tempo))
      this.play(stepSurface(game.map,closest),best*(count===1?.139:.072),side,tempo)
    if(closest&&s.gate('gear',1.4+s.random()*.61))
      this.play('kit_move',best*.05,side)
  }
  frame(game,view,paused,speed=1){
    const s=this.sound,now=s.ctx.currentTime
    if(!game?.map?.range||!s.settings.sound||paused||!view){
      this.reset()
      return
    }
    for(const g of this.groups.values()){
      if(!g.played&&(g.n>=3||now-g.now>=.04||game.time-g.at>=.05||game.rangeResult))this.report(g)
    }
    if(game.rangeResult){
      this.reset()
      if(!this.results.has(game)){
        this.results.add(game)
        const cue=game.rangeResult==='Ничья'?'draw':game.rangeResult==='Синие победили'?'victory':'defeat'
        this.play(cue,.17,0,1,.38,s.ui)
      }
      return
    }
    if(now<this.nextStep)return
    this.nextStep=now+.053
    this.birds(now)
    this.movement(game,view,speed)
  }
}
