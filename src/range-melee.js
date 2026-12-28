import {bayonetCapable,distance,isMelee} from './range-tactics.js'

// A mêlée between soldiers lasts several attacks. Siege damage, abandoned
// crews, wagons and the pursuit of routed troops have separate balance.
export function meleeDamage(u,t){
  const power=u.bayonet?(u.variant==='grenadier'?37:31):u.damage
  if(!['pikeman','musketeer','rider'].includes(t.type)||t.wounded||t.retreating||u.fortId||t.fortId)return power
  // Keep cavalry charges and the vulnerability of lightly equipped rifles.
  const scale=u.type==='rider'||t.type==='rider'||t.variant==='jaeger'?.65:.4
  return Math.max(1,Math.round(power*scale))
}

// Vary recovery a little without drawing from the combat random stream.
export const meleePace=u=>((u.id*13)%21-10)*.014

export const defended=u=>u.formation==='square'||u.formation==='ranks'
export const openRifle=u=>u.type==='musketeer'&&!defended(u)&&!u.rangeRoom&&!u.fortId&&!u.retreating&&!u.wounded
export function meleeAim(u){
  if(!isMelee(u)||u.task==='move'||u.retreating||u.hp<=0)return null
  return u.strikeId??u.bayonetWindup?.id??(u.task==='attack'&&!u.guard?u.targetId:u.focusId)
}

export function occupiedTargets(g,u){
  const taken=new Set()
  for(const ally of g.units){
    if(ally===u||ally.team!==u.team)continue
    const id=meleeAim(ally)
    if(id!=null)taken.add(id)
  }
  return taken
}

// Preserve real duels. A distant target reservation makes a second
// attacker look for a free man, but never disarms that target by itself.
export function pairOpponents(g,attackers,targets){
  if(!attackers.length||!targets.length||!targets.every(openRifle))return
  const available=new Set(targets.map(t=>t.id)),reserved=new Set(),pairs=new Map()
  const team=attackers[0].team,own=new Set(attackers)
  for(const a of g.units){
    if(a.team!==team||own.has(a))continue
    const id=meleeAim(a)
    if(available.has(id))reserved.add(id)
  }
  const edges=[]
  for(const u of attackers)for(const t of targets){
    if(!g.canTarget(u,t))continue
    const d=distance(u,t),current=meleeAim(u)===t.id
    const contact=current&&d<=g.combatReach(u,t)+t.radius+.17
    edges.push({u,t,cost:contact?-100+d:d-(current?.55:0)})
  }
  edges.sort((a,b)=>a.cost-b.cost||a.u.id-b.u.id||a.t.id-b.t.id)
  for(const {u,t} of edges){
    if(pairs.has(u)||reserved.has(t.id))continue
    pairs.set(u,t)
    reserved.add(t.id)
    if(pairs.size===attackers.length||reserved.size===available.size)break
  }
  // Straighten crossing approaches to an offset line. Do not interrupt
  // a thrust or send a man already in reach to the other end of the line.
  const men=[...pairs.keys()]
  for(let i=0;i<men.length;i++)for(let j=i+1;j<men.length;j++){
    const a=men[i],b=men[j],x=pairs.get(a),y=pairs.get(b)
    const gain=(a.x-b.x)*(y.x-x.x)+(a.z-b.z)*(y.z-x.z)
    if(gain<.5||distance(a,x)<=g.combatReach(a,x)+x.radius+.17||distance(b,y)<=g.combatReach(b,y)+y.radius+.17)continue
    if(g.canTarget(a,y)&&g.canTarget(b,x)){pairs.set(a,y);pairs.set(b,x)}
  }
  return pairs
}

// Decide for each man at the instant of the command. A rifleman who is
// pinned will keep his firearm when he is freed, never a deferred order.
export function bayonetOptions(g,units){
  const blades=units.filter(u=>bayonetCapable(u)&&!u.rangeRoom&&!u.rangeEnter&&!u.retreating&&!u.fortId)
  const ready=blades.filter(u=>u.bayonet||defended(u)||!(u.meleeLocked??g.meleeThreat(u)))
  return {ready,blocked:blades.length-ready.length,fix:ready.some(u=>!u.bayonet)}
}
