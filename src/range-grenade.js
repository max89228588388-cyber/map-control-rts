import {centre,distance,bearing,offset,squads} from './range-tactics.js'

export const GRENADE=Object.freeze({range:16,radius:4,damage:100,fuse:2.5,cooldown:60,release:.46,recovery:.36})

// Both the overlay and the command re-evaluate the same moving squad.
export function grenadeStatus(game,ids,point,team=0){
  const leader=game.selected(ids,team).find(u=>u.variant==='grenadier'&&!u.retreating)
  if(!leader||game.rangeResult)return null
  const squad=game.units.filter(u=>u.rangeSquad===leader.rangeSquad&&u.hp>0)
  const origin=centre(squad)
  const delay=(game.grenadeReadyAt.get(leader.rangeSquad)??0)-game.time
  const remaining=delay>1e-8?delay:0
  const valid=!point||Number.isFinite(point.x+point.z)&&point.x>=0&&point.z>=0&&
    point.x<=game.map.width&&point.z<=game.map.height&&distance(origin,point)<=GRENADE.range+1e-8
  return {origin,squad,remaining,valid:valid&&!remaining}
}

export function throwGrenade(game,ids,point,team=0){
  const status=grenadeStatus(game,ids,point,team)
  if(!status||!point)return 'Выберите отряд гренадеров'
  if(status.remaining)return 'Граната будет готова через '+Math.ceil(status.remaining)+' с'
  if(!status.valid)return 'Слишком далеко. Выберите точку внутри круга'
  const {squad}=status
  if(game.map.control&&!game.payShot(squad[0],6))return 'Для гранаты нужно 6 боеприпасов'
  const u=squad.reduce((a,b)=>distance(a,point)<distance(b,point)?a:b)
  launchGrenade(game,u,point)
  game.grenadeReadyAt.set(u.rangeSquad,game.time+GRENADE.cooldown)
  return ''
}

export function launchGrenade(game,u,point){
  const angle=bearing(u,point),release=game.time+GRENADE.release
  const origin=offset(u,angle,.3,.43)
  origin.y=game.map.groundY(u.x,u.z)+1.61
  const land=release+.42+.026*distance(origin,point)
  // Commit a fixed world point. Later orders, losses and target movement cannot retarget it.
  u.grenadeThrow={angle,release}
  u.windup=0;u.strikeId=u.bayonetWindup=u.rangeDaggerTarget=null;u.anim='idle'
  game.inFlight.push({type:'grenade',team:u.team,squad:u.rangeSquad,rank:u.rank,formation:u.formation,attackerId:u.id,origin,release,land,
    targetX:point.x,targetZ:point.z,damage:GRENADE.damage,time:land+GRENADE.fuse})
}

export function grenadePoint(shot,ground,time){
  const p=Math.max(0,Math.min(1,(time-shot.release)/(shot.land-shot.release)))
  const {origin:o,targetX:tx,targetZ:tz}=shot
  const x=o.x+(tx-o.x)*p,z=o.z+(tz-o.z)*p
  const y=o.y+(ground(tx,tz)+.11-o.y)*p+4*p*(1-p)*(1.1+.10*Math.hypot(tx-o.x,tz-o.z))
  return {x,z,y:Math.max(y,ground(x,z)+.11)}
}

// The advancing AI notices a burning fuse after a short reaction delay.
// Move the threatened formation as a whole and let ordinary tactics resume after the blast.
export function evadeGrenade(game,shot){
  const team=1-shot.team
  if(game.map.control?!game.bots[team]:!game.redAdvance||team!==1)return
  const point={x:shot.targetX,z:shot.targetZ}
  const infantry=game.units.filter(u=>u.team===team&&u.hp>0&&!u.rangeRoom&&!u.retreating&&
    (u.type==='musketeer'||u.type==='pikeman'))
  for(const group of squads(infantry)){
    if(!group.some(u=>distance(u,point)<GRENADE.radius+.5))continue
    const mid=centre(group)
    const heading=distance(mid,point)<.5?Math.PI/2:bearing(point,mid)
    for(const u of group){
      const goal=offset(u,heading,0,GRENADE.radius+1)
      const dest=game.nav.project(goal.x,goal.z,u)
      if(!dest||distance(dest,point)<=distance(u,point))continue
      game.clearOrder(u)
      u.rangeDefenceSlot=u.rangeExchangeSlot=null
      u.dodgeUntil=shot.time
      game.assign(u,'move',null,dest.x,dest.z)
    }
  }
}
