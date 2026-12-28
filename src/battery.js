// All distances and times are simulation metres and seconds. A piece keeps
// its own loaders, laying marks, shot cycle and physical location.
import {bearing,centre,distance,offset,reachFrom} from './range-tactics.js'
import {livingCrew} from './range-crew.js'

const degree=Math.PI/180
import {GUN,CHARGES} from './battery-rules.js'
export {GUN,CHARGES} from './battery-rules.js'
export const PHASE={hitch:'Сцепка',limbered:'На передках',tow:'Буксировка',deploy:'Развёртывание',
  prepare:'Настил',ready:'Готова',turn:'Разворот',aim:'Наведение',recoil:'Откат и накат',load:'Заряжание'}
export const angleDiff=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b))
export const batteryCrew=group=>group.flatMap(u=>u.crew?livingCrew(u):[u])
export const pieces=(g,u)=>g.guns.filter(m=>m.hp>0&&m.batteryId===u.batteryId)
export function posts(p,angle){
  return [0,-1,1].map((side,id)=>({...offset(p,angle,side*GUN.interval,0),angle,id}))
}
export function clearSite(g,p,angle,ignore){
  return posts(p,angle).every(q=>g.nav.free(q.x,q.z)&&g.nav.line(q.x,q.z,p.x,p.z)&&
    !g.guns.some(m=>m.batteryId!==ignore&&distance(q,m)<3.8))
}
// One plan for the cursor, queued orders and the final placement check.
// A prepared platform may snap the anchor, never a deliberately dragged front.
export function firingSite(g,cart,p,angle,build=false){
  const gun=build?null:g.get(cart.towing??cart.jobId)
  const pad=g.gunPads.find(m=>distance(m,p)<4&&(!Number.isFinite(angle)||Math.abs(angleDiff(angle,m.angle))<GUN.arc))
  if(build&&g.gunPads.some(m=>distance(m,p)<9))return null
  const q=pad??p
  const face=Number.isFinite(angle)?angle:pad?.angle??bearing(q,g.camps[1-cart.team])
  if(!clearSite(g,q,face,gun?.batteryId))return null
  return {x:q.x,z:q.z,angle:face,prepared:!!pad}
}
export function phase(u,id,duration=0){
  Object.assign(u.battery,{phase:id,left:duration,duration})
  u.windup=id==='aim'?duration:0
}
export function initPiece(u,key,slot,platform=0){
  Object.assign(u,{batteryId:key,slot,range:GUN.range,damage:GUN.damage,rangeFacing:u.angle,rangeLastShot:-Infinity,
    speed:0,cd:0,windup:0,goalX:u.x,goalZ:u.z,homeX:u.x,homeZ:u.z,rangeMarch:null,rangePost:null,anim:'idle',rangeAttack:null,
    battery:{phase:'ready',left:0,duration:0,platform,base:u.angle,marks:[],h:0,v:0,drift:0,charge:'ball',autoPrep:true}})
}
export function emplace(u,platform=0){
  const charge=u.battery.charge
  initPiece(u,u.batteryId,u.slot,platform)
  setCharge(u,charge)
  phase(u,'deploy',GUN.deploy)
}
function setCharge(u,kind){
  u.battery.charge=kind
  u.range=CHARGES[kind].range
}
export const efficiency=u=>livingCrew(u).length/GUN.men
export function hitchRate(train){
  const hands=batteryCrew(train).length
  return hands?hands/(train.length*GUN.men):.5
}
export function phaseText(u){
  const b=u.battery
  if(!b)return ''
  if(u.abandoned)return 'Без расчёта'
  if(!efficiency(u))return 'Орудие без людей'
  const delay=b.phase==='turn'?b.turnLeft:b.left
  const label=b.blocked|| (b.phase==='ready'&&Math.min(b.h,b.v)>=GUN.steps?'Пристреляна':PHASE[b.phase])
  return label+(delay>0&&!b.blocked?' '+Math.ceil(delay/(b.phase==='hitch'?b.hitchRate??1:efficiency(u)))+' с':'')
}
// A traversing trail needs clearance, even when the axle centre is free.
export function canTraverse(g,u,angle){
  const turn=angleDiff(angle,u.angle)
  if(Math.abs(turn)<=GUN.arc)return true
  const y=g.map.groundY??(()=>0),h=y(u.x,u.z)
  const n=Math.ceil(Math.abs(turn)/(10*degree))
  for(let i=0;i<=n;i++){
    for(const sign of [-1,1]){
      const q=offset(u,u.angle+turn*i/n,0,sign*1.95)
      if(!g.nav.line(u.x,u.z,q.x,q.z)||Math.abs(y(q.x,q.z)-h)>.82||
        g.guns.some(m=>m!==u&&distance(m,q)<1.12))return false
    }
  }
  return true
}
function solution(u,target){
  const b=u.battery,angle=bearing(u,target),range=distance(u,target)
  const nearA=m=>Math.abs(angleDiff(angle,m.angle))<=GUN.arc+1e-8
  const nearD=m=>Math.abs(range-m.range)<=GUN.depth*m.range+1e-8
  const exact=b.marks.find(m=>nearA(m)&&nearD(m))
  const last=b.marks[0]
  return {angle,range,h:exact?.h??(last&&nearA(last)?last.h:0),v:exact?.v??(last&&nearD(last)?last.v:0),exact}
}
export function aimAt(u,target){
  const b=u.battery,s=solution(u,target)
  b.h=s.h;b.v=s.v;b.elevation=s.range
  return s
}
export function dispersion(u,target){
  const {h,v,range}=solution(u,target),b=u.battery
  const k=(1+b.drift)*(b.platform===2?.82:1)*(1-.035*(u.rank||0))
  return {across:(.85+range*.046)*k*GUN.shrink**h,along:(1.4+range*.093)*k*GUN.shrink**v}
}
export function impact(g,u,t){
  const b=u.battery,s=aimAt(u,t),{across,along}=dispersion(u,t)
  const a=g.random()*2*Math.PI,r=Math.sqrt(g.random())
  const p=offset(t,s.angle,r*Math.cos(a)*across,r*Math.sin(a)*along)
  if(b.charge!=='grape'){
    // Keep the original datum. A succession of tiny corrections may not
    // drift an old mark across the map without any loss of acquisition.
    const mark={x:t.x,z:t.z,range:s.exact?.range??s.range,angle:s.exact?.angle??s.angle,
      h:Math.min(GUN.steps,s.h+1),v:Math.min(GUN.steps,s.v+1)}
    b.marks=[mark,...b.marks.filter(m=>m!==s.exact)].slice(0,GUN.marks)
    b.h=mark.h;b.v=mark.v
    if(!b.platform)b.drift=Math.min(1.25,b.drift+.30)
  }
  return {x:Math.max(.1,Math.min(g.map.width-.1,p.x)),z:Math.max(.1,Math.min(g.map.height-.1,p.z))}
}
function stopAim(u){
  const b=u.battery
  b.point=b.face=b.blocked=b.tracking=null
  u.rangeAttack=u.targetId=u.strikeId=u.focusId=null;u.task='idle';u.windup=0
  if(['aim','turn'].includes(b.phase))phase(u,'ready')
}
export function batteryOrder(g,units,x,z,target,mode,angle=null){
  const team=units[0].team
  if(mode==='stop'){for(const u of units)stopAim(u);return ''}
  const enemy=target&&target.team===1-team&&!target.abandoned&&mode!=='move'
  const face=mode==='face'||angle!=null&&!enemy&&mode!=='attack'
  if(!face&&!enemy&&mode!=='attack')return 'Батарею перевозит только буксир · выберите его и укажите орудие'
  const p=enemy?target:{x,z,radius:0}
  const heading=angle??bearing(centre(units),p)
  if(!face&&!units.some(u=>distance(u,p)<=reachFrom(g.map,u,u,p)+(p.radius??0)))return 'Вне дальности · смените заряд или подвезите батарею'
  if(!units.some(u=>canTraverse(g,u,face?heading:bearing(u,p))))return 'Для разворота нужен ровный свободный участок'
  for(const u of units){
    if(u.towedBy||u.abandoned||u.battery.phase==='hitch')continue
    stopAim(u)
    const b=u.battery
    if(face)b.face=heading
    else{
      u.silent=false
      b.point={x:p.x,z:p.z,id:enemy?p.id:null,squad:enemy?p.rangeSquad:null}
      u.rangeAttack={anchor:b.point.id,anchored:true,members:enemy?[p.id]:[]}
      u.targetId=b.point.id
      aimAt(u,p)
    }
  }
  return ''
}
export function batteryAction(g,units,cmd){
  if(!units.length||units.some(u=>!u.battery||u.towedBy||u.abandoned||u.battery.phase==='hitch'))return 'Выберите свободную батарею'
  if(cmd.action==='charge'){
    if(!Object.hasOwn(CHARGES,cmd.charge))return 'Выберите тип заряда'
    for(const u of units)setCharge(u,cmd.charge)
  }else if(cmd.action==='platform'){
    const skip=units.some(u=>u.battery.phase==='prepare'||u.battery.phase==='deploy'&&u.battery.autoPrep&&!u.battery.platform)
    if(!skip&&!units.some(u=>!u.battery.platform))return 'Настил уже готов'
    for(const u of units){
      const b=u.battery
      if(b.platform)continue
      b.autoPrep=!skip
      if(b.phase==='deploy')continue
      if(skip){if(b.phase==='prepare')phase(u,'ready')}
      else if(b.phase==='load'||b.phase==='recoil')b.afterLoad=true
      else phase(u,'prepare',GUN.prepare)
    }
  }else if(cmd.action==='mark'){
    if(![0,1,2].includes(cmd.index))return 'Выберите отметку'
    const mark=units[0].battery.marks[cmd.index]
    if(!mark)return 'Отметка пока не записана'
    return batteryOrder(g,units,mark.x,mark.z,null,'attack')
  }else return 'Неизвестная команда'
  return ''
}
function getTarget(g,u){
  const b=u.battery,p=b.point
  if(p){
    if(p.id==null)return {...p,radius:0}
    const t=g.get(p.id)
    const visible=m=>m?.hp>0&&!m.abandoned&&m.team===1-u.team&&g.canSee(u.team,m)
    const seen=visible(t)
    if(seen){
      p.x=t.x;p.z=t.z
      if(!p.squad||g.canHit(u,t)||g.time<(b.checkLane??0))return t
    }
    // Stay on the target company when the original soldier is screened
    // by a fold in the ground. Never use hidden members for corrections.
    b.checkLane=g.time+.5
    const group=p.squad?g.units.filter(m=>m.rangeSquad===p.squad&&!m.crew&&visible(m)):[]
    const next=group.find(m=>g.canHit(u,m))??(seen?t:group[0])
    if(next){
      u.targetId=p.id=next.id;p.x=next.x;p.z=next.z
      if(u.rangeAttack?.anchor!==p.id)u.rangeAttack={anchor:p.id,anchored:true,members:[p.id]}
      return next
    }
    stopAim(u)
    return null
  }
  if(b.tracking){
    const t=g.get(b.tracking)
    if(t?.hp>0&&!t.abandoned&&t.team===1-u.team&&g.canHit(u,t)&&Math.abs(angleDiff(bearing(u,t),u.angle))<=Math.PI/5)return t
    b.tracking=null
  }
  if(g.time<(b.nextScan??0))return null
  b.nextScan=g.time+.35
  const t=g.enemy(u)
  if(t&&u.holdPosition&&Math.abs(angleDiff(u.angle,bearing(u,t)))>GUN.arc)return null
  if(t)b.tracking=t.id
  return t
}
function traverse(g,u,angle,dt){
  const b=u.battery,d=angleDiff(angle,u.angle)
  if(Math.abs(d)<.0001){if(b.phase==='turn')phase(u,'ready');return true}
  if(b.phase!=='turn'){
    if(!canTraverse(g,u,angle)){
      b.blocked='Нет места для разворота'
      b.tracking=null
      return false
    }
    phase(u,'turn');b.stroke=0
  }
  const span=GUN.turnTime*(b.platform?1:2)
  b.stroke+=dt
  b.turnLeft=Math.ceil(Math.abs(d)/GUN.turnStep)*span-b.stroke
  if(b.stroke<span)return false
  b.stroke-=span
  u.angle+=Math.sign(d)*Math.min(Math.abs(d),GUN.turnStep)
  if(Math.abs(angleDiff(b.base,u.angle))>GUN.arc+1e-8){b.platform=0;b.h=0}
  u.rangeFacing=u.angle
  return false
}
export function stepPiece(g,u,dt){
  const b=u.battery,rate=efficiency(u)
  if(!rate||u.abandoned||u.towedBy||b.phase==='hitch')return
  u.speed=0;u.anim='idle'
  const step=dt*rate
  if(b.phase==='ready'&&u.cd>1e-8){
    u.cd=Math.max(0,u.cd-step)
    return
  }
  if(b.point?.id!=null)getTarget(g,u)
  const target=g.get(b.point?.id)
  if(target?.type==='hall'&&target.hp&&g.canHit(u,target)&&!u.silent&&g.canEngage?.(u))target.lastCombat=g.time
  if(['deploy','prepare','recoil','load'].includes(b.phase)){
    b.left=Math.max(0,b.left-step)
    if(b.phase==='recoil'||b.phase==='load')u.cd=b.left+(b.phase==='recoil'?GUN.load:0)
    if(b.left>1e-8)return
    if(b.phase==='deploy'&&!b.platform&&b.autoPrep){phase(u,'prepare',GUN.prepare);return}
    if(b.phase==='prepare'){b.base=u.angle;b.platform=1;b.drift=0}
    if(b.phase==='recoil'){phase(u,'load',GUN.load);return}
    if(b.afterLoad){b.afterLoad=false;phase(u,'prepare',GUN.prepare);return}
    phase(u,'ready')
  }
  b.blocked=null
  if(b.face!=null){
    if(traverse(g,u,b.face,step))b.face=null
    return
  }
  if(u.silent||g.canEngage&&!g.canEngage(u)){
    if(b.phase==='aim'||b.phase==='turn')phase(u,'ready')
    if(!u.silent)b.blocked='Нет пороха'
    return
  }
  const t=getTarget(g,u)
  if(!t||distance(u,t)>reachFrom(g.map,u,u,t)+(t.radius??0)||g.lane(u,t).blocked){
    if(b.phase==='aim'||b.phase==='turn')phase(u,'ready')
    if(t)b.blocked=distance(u,t)>reachFrom(g.map,u,u,t)+(t.radius??0)?'Вне дальности':'Линия огня закрыта'
    return
  }
  const a=bearing(u,t)
  if(Math.abs(angleDiff(a,u.angle))>(b.phase==='aim'?2:1)*degree&&!traverse(g,u,a,step))return
  if(b.phase!=='aim'){aimAt(u,t);phase(u,'aim',GUN.aim+.13*u.slot)}
  u.strikeId=t.id??null
  u.anim='attack'
  u.windup=b.left=Math.max(0,b.left-step)
  if(b.left>1e-8)return
  phase(u,'ready');u.strikeId=null
  if(t.id!=null)g.strike(u,t)
  else g.fireGun(u,t)
}
