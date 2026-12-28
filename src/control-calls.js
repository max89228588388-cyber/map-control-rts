import {GRENADE} from './range-grenade.js'
import {distance,isMelee} from './range-tactics.js'

// Only the owner receives the report. Never send the attacker's id or position.
export function fieldCall(g,u,cue,automatic=false){
  g.events.push({type:'fieldCall',team:u.team,squad:u.rangeSquad,x:u.x,z:u.z,cue,...automatic&&{automatic:true}})
}

// Grenadiers and jaegers share the musketeer combat type, but have their own voices.
export const isMusketeer=u=>u.type==='musketeer'&&!u.variant
export const hasCavalryCalls=u=>u.variant==='hussar'||u.variant==='reiter'
export const callsRush=u=>u.type==='pikeman'||isMusketeer(u)||u.variant==='hussar'
export const reportsIn=u=>u.variant==='jaeger'||u.variant==='grenadier'||u.variant==='reiter'||callsRush(u)
const waiting=u=>reportsIn(u)&&u.hp>0&&u.task==='idle'&&!u.retreating&&!u.rangeAttack&&!u.rangePatrol

// A volley, a melee pursuit and repeated hits within the same fight each
// count as a single threat. Another kind of danger may still break in.
function warn(g,u,cue){
  const c=g.companies.get(u.rangeSquad)
  if(!c||g.bots[u.team])return
  const seen=c.lastThreat??={}
  const previous=seen[cue]
  seen[cue]=g.time
  if(previous==null||g.time-previous>=18)fieldCall(g,u,cue)
}

export function incoming(g,u,attacker){
  if(!waiting(u)||attacker?.team!==1-u.team||g.bots[u.team])return
  if(!g.canSee(u.team,attacker)){
    // No early warning from an invisible melee unit still on its way.
    if(!isMelee(attacker))warn(g,u,'unknown')
    return
  }
  const cue=hasCavalryCalls(u)&&attacker.formation==='square'?'enemySquare':attacker.type==='pikeman'?'pikes':attacker.variant==='hussar'?'hussars':
    attacker.variant==='cuirassier'?'cuirassiers':attacker.bayonet?'bayonets':
    attacker.type==='fieldgun'?'guns':attacker.variant==='reiter'?'reiters':'shooters'
  warn(g,u,cue)
}

export function warnGrenades(g,dt){
  for(const shot of g.inFlight){
    if(shot.type!=='grenade'||g.time<shot.release)continue
    const team=1-shot.team
    if(g.bots[team]||g.time-dt>=shot.land||!g.showGrenade(team,shot))continue
    const point={x:shot.targetX,z:shot.targetZ}
    for(const u of g.units)if(u.team===team&&waiting(u)&&distance(u,point)<GRENADE.radius)warn(g,u,'grenade')
  }
}

export function reportLoss(g,u){
  if(!reportsIn(u)||g.bots[u.team])return
  // Called once per casualty, including incapacitation. Counting only active
  // members lets a reinforced company cross the threshold again naturally.
  let left=0
  for(const m of g.units)if(m.rangeSquad===u.rangeSquad&&m.hp>0&&!m.parentId)left++
  if(left===(u.type==='rider'?6:14))fieldCall(g,u,'loss')
}

export function warnSquares(g,group){
  const u=group[0]
  if(!hasCavalryCalls(u)||g.bots[u.team])return
  const enemy=g.attackTargets(u).find(m=>m.formation==='square')
  if(enemy&&group.some(m=>distance(m,enemy)<32))warn(g,u,'enemySquare')
}
