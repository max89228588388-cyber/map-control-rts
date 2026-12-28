import {centre,distance,bearing,offset,squads} from './range-tactics.js'
import {GRENADE_LOAD} from './control-rules.js'

export const GRENADE=Object.freeze({range:16,radius:3.4,damage:64,fuse:1.15,cooldown:60,release:.46,recovery:.36})

// Preview and simulation share the dispersion. It does not draw from the
// combat RNG, and the centre of the pattern is always the player's click.
export function grenadePattern(map,origin,point,n=3){
  const angle=bearing(origin,point),points=[{x:point.x,z:point.z}]
  for(const side of [-1,1]){
    if(points.length>=n)break
    const q=offset(point,angle,side*(3.55+.27*Math.cos(point.z+side)),.65*Math.sin(point.x+side*2))
    points.push({x:Math.max(0,Math.min(map.width,q.x)),z:Math.max(0,Math.min(map.height,q.z))})
  }
  return points
}

// Both the overlay and the command re-evaluate the same moving squad.
export function grenadeStatus(game,ids,point,team=0){
  const leader=game.selected(ids,team).find(u=>u.variant==='grenadier'&&!u.retreating)
  if(!leader||game.rangeResult)return null
  const squad=game.units.filter(u=>u.rangeSquad===leader.rangeSquad&&u.hp>0&&!u.retreating)
  const origin=centre(squad)
  const delay=(game.grenadeReadyAt.get(leader.rangeSquad)??0)-game.time
  const remaining=delay>1e-8?delay:0
  const valid=!point||Number.isFinite(point.x+point.z)&&point.x>=0&&point.z>=0&&
    point.x<=game.map.width&&point.z<=game.map.height&&distance(origin,point)<=GRENADE.range+1e-8
  const empty=game.companies?.get(leader.rangeSquad)?.grenades===0
  const points=point&&valid?grenadePattern(game.map,origin,point,squad.length):[]
  return {origin,squad,remaining,empty,points,valid:valid&&!remaining&&!empty}
}

export function throwGrenade(game,ids,point,team=0){
  const status=grenadeStatus(game,ids,point,team)
  if(!status||!point)return 'Выберите отряд гренадеров'
  if(status.empty)return 'Гранаты израсходованы · пополните у штаба или повозки снабжения'
  if(status.remaining)return 'Граната будет готова через '+Math.ceil(status.remaining)+' с'
  if(!status.valid)return 'Слишком далеко. Выберите точку внутри круга'
  const {squad}=status
  const key=squad[0].rangeSquad
  if(game.map.control){
    if(!game.payShot(squad[0],GRENADE_LOAD))return 'На бросок нужно 6 боеприпасов'
    game.companies.get(key).grenades--
  }
  const available=squad.slice()
  for(const aim of status.points){
    // Leave guards and gun crews at work while riflemen can make the throw.
    const shooters=available.filter(u=>u.duty==='fire')
    const u=(shooters.length?shooters:available).reduce((a,b)=>distance(a,aim)<=distance(b,aim)?a:b)
    available.splice(available.indexOf(u),1)
    launchGrenade(game,u,aim)
  }
  // The scenario range has no depots. In a match a timer alone never
  // replaces a spent load, even when the company stands at HQ.
  game.grenadeReadyAt.set(key,game.time+(game.map.control?8:GRENADE.cooldown))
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
  // React once to the volley. Orders from the two flanking impacts must
  // not send the same men running back toward the central grenade.
  const burst=game.inFlight.filter(q=>q.type==='grenade'&&q.team===shot.team&&q.squad===shot.squad&&q.release===shot.release)
  const clearAt=Math.max(shot.time,...burst.map(q=>q.time))
  const blasts=burst.map(q=>({x:q.targetX,z:q.targetZ}))
  const infantry=game.units.filter(u=>u.team===team&&u.hp>0&&!u.rangeRoom&&!u.fortId&&!u.retreating&&
    (u.type==='musketeer'||u.type==='pikeman'))
  for(const group of squads(infantry)){
    if(!group.some(u=>distance(u,point)<GRENADE.radius+.5)||group.some(u=>u.dodgeUntil>game.time))continue
    const mid=centre(group)
    let heading=distance(mid,point)<.5?Math.PI/2:bearing(point,mid)
    if(blasts.length>1){
      const normal=bearing(blasts[0],blasts[1])+Math.PI/2
      if(distance(mid,blasts[0])<.5)heading=normal
      else heading=normal+(Math.cos(normal-bearing(blasts[0],mid))<0?Math.PI:0)
    }
    for(const u of group){
      const goal=offset(u,heading,0,GRENADE.radius+1)
      const dest=game.nav.project(goal.x,goal.z,u)
      if(!dest||blasts.some(p=>distance(dest,p)<Math.min(GRENADE.radius,distance(u,p))))continue
      game.clearOrder(u)
      u.rangeDefenceSlot=u.rangeExchangeSlot=null
      u.dodgeUntil=clearAt
      game.assign(u,'move',null,dest.x,dest.z)
    }
  }
}
