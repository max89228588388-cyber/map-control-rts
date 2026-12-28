// Timing for the polygon's character animation, tied to the game cooldown.
import {DEFS} from './sim.js'
const gun=DEFS.fieldgun
export const RELOAD_TIME=gun.cooldown-gun.windup
export const MUSKET_RELOAD=DEFS.musketeer.cooldown-.27
export const RIFLE_RELOAD=3*MUSKET_RELOAD
export const RIFLE={variant:'jaeger',range:28,baseAccuracy:.91,accuracy:.91,damage:32,
  hp:60,maxHp:60,attackRecovery:RIFLE_RELOAD}
// Desynchronise the aim without consuming the combat random stream.
export const rifleAim=u=>.27+(u.id*13%23)*.034
// A target may disappear immediately after the volley. The shooter still
// handles his firelock until he marches, fights at close quarters or throws.
export function musketElapsed(u){
  const duration=u.variant==='jaeger'&&u.attackRecovery===RIFLE_RELOAD?RIFLE_RELOAD:MUSKET_RELOAD
  if(!(u.cd>0)||u.cd>duration||u.anim==='walk'||u.retreating||u.bayonet||
     u.rangeDaggerTarget||u.grenadeThrow||u.windup>0||Number.isFinite(u.rangeDeadAt))return -1
  if(u.anim!=='attack'&&!Number.isFinite(u.rangeLastShot))return -1
  // Keep the kick in real time. Stretch the work with powder, ball and ramrod.
  const elapsed=duration-u.cd,kick=.28
  if(duration===MUSKET_RELOAD||elapsed<=kick)return elapsed
  return kick+(elapsed-kick)*(MUSKET_RELOAD-kick)/(duration-kick)
}
const clamp=x=>Math.max(0,Math.min(1,x))
const phases=[
  ['recoil',.06,'Откат'],
  ['clean',.37,'Очистка ствола'],
  ['powder',.56,'Порох'],
  ['ball',.76,'Ядро'],
  ['seat',.94,'Досылание'],
  ['return',1,'Расчёт по местам']
]
export function reloadStage(u,time){
  const result=(id,label,p=0,elapsed=0)=>({id,label,p,elapsed})
  const work=u.battery
  if(work){
    const p=clamp(1-work.left/(work.duration||1))
    if(work.phase==='tow')return result('push','Буксировка')
    if(work.phase==='recoil')return result('recoil','Откат и накат',p,work.duration*p)
    if(work.phase==='aim')return result('aim','Наведение',p)
    if(['prepare','deploy','turn','hitch'].includes(work.phase))return result('work','Работа расчёта',p)
  }
  if(u.anim==='walk')return result('push','Буксировка')
  if(u.windup>0)return result('aim','Подготовка к выстрелу',clamp(1-u.windup/gun.windup))
  const played=Number.isFinite(u.rangeLastShot)
  if(!played||u.cd<=1e-6)return result('idle','Готова к выстрелу')
  const elapsed=work?.phase==='load'?RELOAD_TIME*(.06+.94*clamp(1-work.left/work.duration)):
    Number.isFinite(u.cd)?RELOAD_TIME-u.cd:time-u.rangeLastShot
  if(elapsed>=RELOAD_TIME)return result('idle','Готова к выстрелу')
  const t=clamp(elapsed/RELOAD_TIME)
  let previous=0
  for(const [id,end,label] of phases){
    if(t<end)return result(id,label,clamp((t-previous)/(end-previous)),Math.max(0,elapsed))
    previous=end
  }
  return result('idle','Готова к выстрелу')
}
