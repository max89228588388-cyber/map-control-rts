import {setFiles} from './control-tactics.js'
import {squads} from './range-tactics.js'

export const DETECTION_DISTANCE=4
const SMOKE_TIME=6,OPENING_TIME=1.6

// Detection is measured between actual soldiers, including the outermost
// scouts, not the centres of two companies. A balloon cannot flush them out.
function closeEnemy(g,group){
  const team=group[0].team
  return g.units.some(t=>t.team===1-team&&t.hp>0&&!t.abandoned&&!t.parentId&&!t.support&&
    group.some(u=>(t.x-u.x)**2+(t.z-u.z)**2<=DETECTION_DISTANCE**2))
}
function inWoods(g,group){
  return group.filter(u=>g.map.inForest(u.x,u.z)).length*2>=group.length
}
export function ambushError(g,group){
  const first=group[0]
  if(!first||first.variant!=='jaeger')return 'Выберите отряд егерей'
  if(first.ambush)return ''
  if(group.some(u=>u.fortId||u.rangeRoom||u.rangeEnter||u.retreating||u.woodPost)||
     g.companies.get(first.rangeSquad)?.woodwork)return 'Сначала освободите егерей от текущей задачи'
  if(!inWoods(g,group))return 'Заведите хотя бы половину отряда под деревья'
  if(closeEnemy(g,group))return 'Враг слишком близко'
  const smoke=Math.ceil((first.revealedUntil??0)-g.time)
  return smoke>0?'Дым рассеется через '+smoke+' с':''
}

export function leaveAmbush(u){
  if(u.ambush){
    u.ambush=false
    if(u.silent)u.silent=!!u.wasSilent
    u.wasSilent=false
  }
  u.ambushShot=0
}
export function toggleAmbush(g,group){
  const error=ambushError(g,group)
  if(error)return error
  const first=group[0],c=g.companies.get(first.rangeSquad),enter=!first.ambush
  c.orders=c.claimGun=null
  if(enter&&c.formation)setFiles(g,c,group,null,first.angle)
  for(const u of group){
    g.clearOrder(u)
    if(!enter)continue
    u.ambush=true
    u.wasSilent=u.silent
    u.silent=true
    u.rangeHold=true
    u.rangeDaggerTarget=null
    u.speed=0
  }
  return ''
}

export function checkAmbushes(g){
  if(!g.units.some(u=>u.ambush))return
  const hidden=g.units.filter(u=>u.ambush&&u.hp>0)
  for(const group of squads(hidden)){
    if(inWoods(g,group)&&!group.some(m=>m.task==='move')&&!closeEnemy(g,group))continue
    for(const m of group)leaveAmbush(m)
  }
}

// The first discharge exposes everyone, even on a miss. Other loaded
// rifles finishing that same opening attack each keep exactly one bonus.
export function rifleFired(g,shooter){
  if(shooter.ambush){
    for(const u of g.units)if(u.ambush&&u.rangeSquad===shooter.rangeSquad){
      leaveAmbush(u)
      u.revealedUntil=g.time+SMOKE_TIME
      if(u!==shooter&&u.cd<=0)u.ambushShot=g.time+OPENING_TIME
      g.contacts?.[1-u.team].delete(u)
    }
  }
  shooter.ambushShot=0
}
