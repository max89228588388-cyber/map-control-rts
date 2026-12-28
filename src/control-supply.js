import {bearing,centre,distance,isShooter,offset} from './range-tactics.js'
import {CAMP_RADIUS,ROUNDS,LIGHT_ROUNDS,GRENADE_LOAD,SUPPLY_LOAD,SUPPLY_RADIUS,grenadeCapacity,roundsPerMan,shotCost,spend} from './control-rules.js'
import {rearArea,retreatPoint,safeRoute} from './control-medical.js'
import {fortOf,LIGHT,built,canCrewFort} from './field-forts.js'

// Powder is still charged to the shared stock at discharge. Ammunition
// physically carried by the shooter (or barrel) is a separate capacity.
function magazine(g,u){
  if(u.station!=null)return fortOf(g,u)?.parts[u.station]
  return u
}
export function canShoot(g,u){
  const m=magazine(g,u)
  return !!m&&(m===u?m.rounds==null||m.rounds>0:m.armed&&m.rounds>0)&&
    g.stock[u.team].ammo+1e-7>=(LIGHT[u.duty]?.ammo??shotCost(u))
}
export function consumeRound(g,u){
  if(!canShoot(g,u)||!spend(g.stock[u.team],{ammo:LIGHT[u.duty]?.ammo??shotCost(u)}))return false
  const m=magazine(g,u)
  if(m.rounds!=null)m.rounds--
  return true
}
// Count only personal cartridges for the ring. The wagon also tracks
// grenade loads and gun platforms, neither changes the number of volleys.
export function cartridgeStock(group){
  let cartridges=0,capacity=0
  for(const u of group)if(u.hp>0&&u.rounds!=null){
    cartridges+=u.rounds
    capacity+=roundsPerMan(u)
  }
  return {cartridges,capacity}
}
export function reserves(g,group){
  const {cartridges,capacity}=cartridgeStock(group)
  const f=fortOf(g,group[0]),c=g.companies.get(group[0]?.rangeSquad)
  const guns=f&&canCrewFort(c?.role)?f.parts.filter(p=>p.armed):[]
  const shells=guns.reduce((n,p)=>n+p.rounds,0)
  const grenades=c?.grenades,grenadeLimit=grenadeCapacity(c)
  // Keep empty grenade pouches below a full load but behind units short of cartridges.
  const pouchRatio=grenades==null?1:(1+grenades/grenadeLimit)/2
  const ratio=Math.min(capacity?cartridges/capacity:1,guns.length?shells/(guns.length*LIGHT_ROUNDS):1,pouchRatio)
  return {ratio,cartridges,capacity,shells,gunCapacity:guns.length*LIGHT_ROUNDS,grenades,grenadeLimit}
}
export function loadCompany(g,group,cart=null){
  const f=fortOf(g,group[0])
  const c=g.companies.get(group[0]?.rangeSquad)
  const limit=grenadeCapacity(c)
  while(c?.grenades<limit&&(!cart||cart.load>=GRENADE_LOAD)){
    c.grenades++
    if(cart)cart.load-=GRENADE_LOAD
  }
  const magazines=group.filter(u=>u.hp>0&&u.rounds!=null&&u.rounds<roundsPerMan(u))
  if(f&&canCrewFort(c?.role))magazines.push(...f.parts.filter(p=>p.armed&&p.rounds<LIGHT_ROUNDS))
  // Allocate a partial load in layers so a nearly empty wagon can still
  // give a whole line one volley instead of filling just its first files.
  for(let level=1;level<=ROUNDS;level++)for(const m of magazines){
    const price=LIGHT[m.weapon]?.ammo??1
    const goal=Math.ceil(level*(m.weapon?LIGHT_ROUNDS:roundsPerMan(m))/ROUNDS)
    if(m.rounds>=goal||cart&&cart.load<price)continue
    m.rounds++
    if(cart)cart.load-=price
  }
}
export const needsDelivery=f=>f?.parts.some(p=>p.hp&&p.ordered&&!p.delivered)
export const canSupply=(g,u)=>u?.hp>0&&isShooter(u)&&!u.wounded&&u.rounds!=null
function depot(g,b){
  const q=offset(b,b.gateAngle,5,7)
  return g.nav.project(q.x,q.z)??g.gate(b.team)
}
function targets(g,cart){
  const team=cart.team,home=g.camps[team],manual=cart.mode==='supply'
  const reserved=new Set(g.units.filter(u=>u!==cart&&u.team===team&&u.hp>0&&u.support==='supply'&&
    (u.mode==='auto'||u.mode==='supply')).map(u=>u.recipient))
  const jobs=[]
  for(const men of g.army(team)){
    const u=men[0],key=u.rangeSquad
    if(!canSupply(g,u)||u.retreating||manual&&cart.request!==key)continue
    const fort=fortOf(g,u)
    const delivery=fort&&built(fort)&&canCrewFort(g.companies.get(key)?.role)&&needsDelivery(fort)
    const carried=delivery&&cart.kit===fort.id
    if(!manual&&!carried&&reserved.has(key))continue
    const at=fort&&built(fort)?fort:centre(men)
    const {ratio,grenades,grenadeLimit}=reserves(g,men)
    if(!delivery&&(ratio>=1||home.hp&&distance(at,home)<=CAMP_RADIUS))continue
    const score=carried?-1:delivery?Math.min(.32,ratio):ratio
    const minimum=grenades<grenadeLimit?GRENADE_LOAD:3
    jobs.push({men,key,at,fort,delivery,carried,score,minimum,d:distance(cart,at)})
  }
  return jobs.sort((a,b)=>a.score-b.score||a.d-b.d)
}
function approachPoint(g,cart,job,zone){
  const {at,d}=job
  if(d<=SUPPLY_RADIUS)return cart
  const angle=bearing(at,g.camps[cart.team])
  // Deliver over the bank from the sheltered side, not by driving
  // the wagon into a doorway occupied by the bayonet party.
  for(const turn of [0,.68,-.68,1.35,-1.35,Math.PI]){
    const q=offset(at,angle+turn,0,9.7)
    const p=g.nav.project(q.x,q.z,cart,2.5)
    if(p&&distance(at,p)<SUPPLY_RADIUS&&safeRoute(g,cart,p,{danger:zone.danger}))return p
  }
  return null
}
export function supplyStep(g,cart){
  const team=cart.team,home=g.camps[team],base=depot(g,home)
  const atBase=home.hp>0&&distance(cart,home)<=CAMP_RADIUS
  if(atBase)cart.load=SUPPLY_LOAD
  if(cart.mode!=='auto'&&cart.mode!=='supply')return
  const zone=rearArea(g,team)
  const batteries=g.redoubts.filter(b=>b.team!==team&&b.hp&&g.canSee(team,b)&&b.guards.some(m=>m.hp&&m.range>10))
  if(batteries.length){
    const field=zone.danger
    zone.threats=[...zone.threats,...batteries]
    zone.danger=p=>batteries.some(b=>distance(b,p)<b.range+4)||field(p)
  }
  cart.evading=zone.danger(cart)
  cart.nextThink=g.time+(cart.evading?.33:.65)
  if(cart.kit&&!g.fleches.some(f=>f.id===cart.kit&&f.team===team&&f.company&&needsDelivery(f)))cart.kit=null
  if(cart.evading){
    cart.recipient=null;cart.unloadAt=0;cart.stage='flee'
    return retreatPoint(g,cart,base,{...zone,behind:()=>true})
  }
  const jobs=targets(g,cart)
  for(const job of jobs){
    const {men,key,fort,delivery,carried,minimum}=job
    const pickup=delivery&&!carried
    if(!home.hp&&pickup)continue
    const stop=approachPoint(g,cart,job,zone)
    if(!stop)continue
    if(cart.recipient!==key)cart.unloadAt=0
    cart.recipient=key;cart.jobId=men[0].id
    if(!atBase&&(pickup||cart.load<minimum&&!carried)){
      if(!home.hp||!safeRoute(g,cart,base,{danger:zone.danger}))continue
      cart.stage='depot'
      return base
    }
    if(pickup||atBase&&delivery){
      cart.kit=fort.id
      cart.packed=fort.parts.filter(p=>p.ordered&&!p.delivered).map(p=>p.id)
    }
    if(stop!==cart){
      cart.unloadAt=0;cart.stage=delivery?'kit':'travel'
      return stop
    }
    cart.stage='unload'
    cart.unloadAt||=g.time+1.4
    if(g.time<cart.unloadAt)return null
    if(delivery&&cart.kit===fort.id){
      for(const p of fort.parts)if(p.hp&&p.ordered&&cart.packed.includes(p.id))p.delivered=true
      fort.dirty=true;cart.kit=null
      g.notice(team,'Орудия доставлены · гарнизон приступил к установке')
    }
    loadCompany(g,men,cart)
    cart.unloadAt=0
    // A second battery may have been paid for after the wagon left HQ.
    // Keep the manual assignment until the next load has also arrived.
    if(cart.mode==='supply'&&reserves(g,men).ratio>=1&&!(delivery&&needsDelivery(fort)))cart.mode='hold'
    cart.stage='idle';cart.jobId=cart.recipient=null
    return null
  }
  if(!jobs.length&&cart.mode==='supply')cart.mode='hold'
  cart.jobId=cart.recipient=null;cart.unloadAt=0
  if(!atBase&&home.hp&&cart.load<SUPPLY_LOAD*.35&&safeRoute(g,cart,base,{danger:zone.danger})){
    cart.stage='depot'
    return base
  }
  cart.stage=jobs.length?'unsafe':'idle'
  return null
}
