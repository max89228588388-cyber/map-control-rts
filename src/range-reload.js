// Timing for the polygon's character animation, tied to the game cooldown.
import {DEFS} from './sim.js'
const gun=DEFS.fieldgun
export const RELOAD_TIME=gun.cooldown-gun.windup
export const MUSKET_RELOAD=DEFS.musketeer.cooldown-.27
// A target may disappear immediately after the volley. The shooter still
// handles his firelock until he marches, fights at close quarters or throws.
export function musketElapsed(u){
  if(!(u.cd>0)||u.cd>MUSKET_RELOAD||u.anim==='walk'||u.retreating||u.bayonet||
     u.rangeDaggerTarget||u.grenadeThrow||u.windup>0||Number.isFinite(u.rangeDeadAt))return -1
  if(u.anim!=='attack'&&!Number.isFinite(u.rangeLastShot))return -1
  return MUSKET_RELOAD-u.cd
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
  if(u.anim==='walk')return result('push','Перекат')
  if(u.windup>0)return result('aim','Подготовка к выстрелу',clamp(1-u.windup/gun.windup))
  const played=Number.isFinite(u.rangeLastShot)
  if(!played||u.cd<=1e-6)return result('idle','Готова к выстрелу')
  const elapsed=Number.isFinite(u.cd)?RELOAD_TIME-u.cd:time-u.rangeLastShot
  if(elapsed>=RELOAD_TIME)return result('idle','Готова к выстрелу')
  const t=clamp(elapsed/RELOAD_TIME)
  let previous=0
  for(const [id,end,label] of phases){
    if(t<end)return result(id,label,clamp((t-previous)/(end-previous)),Math.max(0,elapsed))
    previous=end
  }
  return result('idle','Готова к выстрелу')
}
