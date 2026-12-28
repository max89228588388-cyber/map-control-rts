import {bearing,centre,distance,inGunArc,isMelee,offset} from './range-tactics.js'
import {replacement,JOBS} from './control-rules.js'

export const MEDIC_RADIUS=10, CART_CAPACITY=6, RECOVERY=24, LOAD_TIME=1.2
// Follow the actual men, even if they crawl away from the selection.
export function rescuePatients(g,team,order){
  return order.patients.map(id=>g.get(id)).filter(w=>w?.wounded&&w.team===team&&w.hp>0)
}
export function hospital(camp){
  const p=offset(camp,camp.gateAngle,-7.5,-1.2)
  return {...p,angle:camp.gateAngle,kind:'hospital',team:camp.team,radius:2.45,
    entrance:offset(p,camp.gateAngle,0,4.85),beds:[],reserve:[],lost:[]}
}
export const restoredRank=c=>c.role==='fieldgun'?0:Math.max(0,c.rank-2)

// Keep the identity of a disbanded company only as long as at least one
// of its men is still recoverable. It has no upkeep, orders or map presence.
export function archiveCompanies(g,live){
  const survivors=new Set()
  for(const w of g.wounded)if(w.hp>0)survivors.add(w.patient.squad)
  for(const cart of g.units)if(cart.hp>0&&cart.support==='evac')
    for(const p of cart.passengers)survivors.add(p.squad)
  for(const h of g.hospitals){
    for(const p of h.beds)survivors.add(p.squad)
    for(const p of h.reserve)survivors.add(p.squad)
  }
  for(const [key,c] of g.companies)if(!live.has(key)){
    const ward=g.companies.get(c.escortFor)
    if(ward)ward.escortBy=null
    if(g.camps[c.team].hp&&survivors.has(key)){
      const {team,role,rank,readyAt}=c
      g.hospitals[team].lost.push({key,team,role,rank,readyAt,heavy:c.heavy,grenadeAt:g.grenadeReadyAt.get(key)})
    }
    g.companies.delete(key)
    g.grenadeReadyAt.delete(key)
  }
  for(const h of g.hospitals){
    h.lost=h.lost.filter(c=>survivors.has(c.key)&&g.camps[h.team].hp>0)
    for(const c of h.lost)if(!c.notified&&h.reserve.some(p=>p.squad===c.key)){
      c.notified=true
      g.notice(h.team,JOBS[c.role].name+' · можно восстановить в госпитале · '+c.rank+' → '+restoredRank(c)+' ★')
    }
  }
}
// A patient belongs to one company, even if another company of exactly
// the same type reaches the camp first. Keep places for confirmed rescues
// while allowing paid replacements for all other losses.
export function reinforcement(g,c,vacancies){
  const h=g.hospitals[c.team],ours=p=>p.squad===c.key
  const ready=h.reserve.filter(ours),patient=ready[0]
  const treating=h.beds.filter(ours).length
  let riding=0
  for(const u of g.units)if(u.team===c.team&&u.support==='evac'&&u.hp>0&&u.cargo)
    riding+=u.passengers.filter(ours).length
  const waiting=!patient&&vacancies>0&&vacancies<=treating+riding
  return {patient,ready:ready.length,treating,riding,waiting,cost:patient||waiting?{}:replacement(c.role,c.heavy)}
}

// Wounded men leave the roster and have a new identity. The old id must
// immediately stop counting for crew, selections, target lists and vision.
export function incapacitate(g,u,source){
  const group=g.units.filter(m=>m.rangeSquad===u.rangeSquad&&m.hp>0)
  const front=centre(group),home=g.camps[u.team],a=bearing(front,home)
  const side=(u.id%2?1:-1)*(.6+.37*(u.id%5))
  const retreat=offset(u,a,side,Math.min(6+u.id%3,Math.max(0,distance(u,home)-7)))
  const p=g.nav.project(retreat.x,retreat.z,u,4)??{x:u.x,z:u.z}
  const start=u.rangeRoom?u.rangeCover.slot:u
  const w=g.add({kind:'wounded',wounded:true,x:start.x,z:start.z,type:u.type==='rider'?'gunner':u.type,variant:u.variant,look:u.look,team:u.team,
    patient:{squad:u.rangeSquad,soldier:u.soldierId},
    hp:12,maxHp:12,radius:.46,angle:a,anim:'idle',task:'move',goalX:p.x,goalZ:p.z,marchSpeed:1.04,
    cd:0,windup:0,woundedAt:g.time})
  w.rangeSquad='wounded:'+w.id
  g.wounded.push(w)
  g.event('hit',u,{team:source.team,entityType:source.type,amount:u.hp})
  u.incapacitated=true;u.lastCombat=g.time;u.hp=0
  g.casualties=true
}
export function losePatient(g,w){
  if(!w.hp)return
  w.hp=0
  g.byId.delete(w.id)
  g.event('death',w)
  g.rangeBodies.push({...w,wounded:false,rangeDeadAt:Math.max(w.rangeDeadAt??g.time,g.time-2),anim:'idle'})
  if(w.team)g.kills++
  else g.losses++
}
export function medicalTick(g,dt){
  for(const h of g.hospitals){
    if(g.camps[h.team].hp<=0){h.beds.length=h.reserve.length=h.lost.length=0;continue}
    while(h.beds.length&&h.beds[0].until<=g.time){
      const {squad,soldier}=h.beds.shift()
      h.reserve.push({squad,soldier})
    }
  }
  for(const w of g.wounded){
    if(w.hp<=0)continue
    if(w.task==='evac'){
      const cart=g.get(w.helpedBy)
      if(cart?.hp&&cart.jobId===w.id&&cart.orderly?.leading)continue
      // A cancelled pickup or a destroyed wagon leaves the patient here.
      w.helpedBy=null
    }else{
      if(w.task!=='move')continue
      if(g.time-w.woundedAt<=9&&!g.approach(w,w.goalX,w.goalZ,0,dt))continue
    }
    w.rangeDeadAt=g.time;w.task='idle';w.anim='idle';w.speed=0;w.path=null
  }
}

export function lastResort(g,u){
  if(u.task!=='idle'||u.cd>0||u.silent&&!isMelee(u)||u.support||u.towedBy)return null
  let closest=null,d=Infinity
  for(const w of g.wounded){
    if(w.team===u.team||w.hp<=0||u.crew&&!inGunArc(u,w))continue
    const r=distance(u,w)
    if(isMelee(u)&&!g.nav.line(u.x,u.z,w.x,w.z))continue
    // Reserve one automatic shot through windup and flight. Explicit
    // attack orders don't use this fallback and always take precedence.
    if(w.assignedTo!==u.id&&w.assignedUntil>g.time&&g.get(w.assignedTo)?.hp)continue
    if(r<d&&g.canHit(u,w)){closest=w;d=r}
  }
  if(closest){closest.assignedTo=u.id;closest.assignedUntil=g.time+1.1}
  return closest
}

export function needsCare(g,u,team){
  if(!u||u.team!==team||u.kind!=='unit'||u.support||u.crew||u.hp<=0||u.hp>=u.maxHp)return false
  const group=g.get(u.parentId)??u
  return !group.retreating&&!group.towedBy
}

// The field hospital does not turn ordinary injuries into replacements.
// Four orderlies each need to reach a different living soldier to treat him.
export function medics(g,cart,dt){
  const team=cart.team
  if(g.time>=cart.nextCare){
    cart.nextCare=g.time+.45
    const busy=new Set()
    for(const other of g.units)if(other!==cart&&other.staff&&other.team===team)
      for(const m of other.staff)if(m.patient)busy.add(m.patient)
    const work=cart.anim!=='walk'&&cart.mode!=='home'
    const hurt=work?g.units.filter(u=>needsCare(g,u,team)&&distance(cart,u)<=MEDIC_RADIUS&&!busy.has(u.id)):[]
    hurt.sort((a,b)=>a.hp/a.maxHp-b.hp/b.maxHp)
    for(const m of cart.staff){
      const index=hurt.findIndex(u=>u.id===m.patient)
      m.patient=hurt.splice(Math.max(index,0),1)[0]?.id??null
    }
  }
  for(const [i,m] of cart.staff.entries()){
    const s=i%2?1:-1,seat=offset(cart,cart.angle,s*.36,i<2?.44:-.44)
    let t=g.get(m.patient)
    if(!needsCare(g,t,team)||distance(t,cart)>MEDIC_RADIUS||cart.anim==='walk'){
      m.patient=null;t=null
    }
    m.treating=false
    if(!t&&m.riding){Object.assign(m,seat,{angle:cart.angle,anim:'idle'});continue}
    m.riding=false
    const dest=t??seat
    const near=distance(m,dest)<(t?1.08:1.35)
    if(!near){
      m.marchSpeed=t?2.9:5.5
      if(g.approach(m,dest.x,dest.z,t?.86:.95,dt)<0)m.patient=null
      continue
    }
    m.anim='idle';m.path=null
    if(!t){m.riding=true;continue}
    m.treating=true
    m.angle=bearing(m,t)
    t.hp=Math.min(t.maxHp,t.hp+dt*5)
  }
}

// An automatic ambulance must stay in a corridor from HQ to a friendly
// fighting company. A unit on one flank cannot open the other flank.
export function rearArea(g,team,acrossFront=false){
  const home=g.camps[team]
  const fronts=acrossFront?[]:g.army(team).filter(a=>!a[0].retreating&&!a[0].towedBy&&a[0].type!=='gunner').map(a=>{
    const p=centre(a),d=distance(home,p)||1
    return {dx:(p.x-home.x)/d,dz:(p.z-home.z)/d,d}
  })
  const threats=g.units.filter(t=>t.team===1-team&&t.hp>0&&t.type!=='gunner'&&!t.parentId&&!t.support&&!t.abandoned&&!t.towedBy&&
    !(acrossFront&&t.retreating)&&g.canSee(team,t))
  // Manual collections can get close enough to be fired on by camp guards,
  // who are stored on their redoubt rather than in the mobile army.
  if(acrossFront)for(const b of g.redoubts)if(b.team!==team&&b.hp&&g.canSee(team,b))
    threats.push(...b.guards.filter(u=>u.hp>0))
  function behind(p){
    if(acrossFront)return true
    const x=p.x-home.x,z=p.z-home.z
    if(x*x+z*z<=12*12&&x*Math.sin(home.gateAngle)+z*Math.cos(home.gateAngle)<=6.1)return true
    return fronts.some(f=>{
      const along=x*f.dx+z*f.dz
      return along>=0&&along<=f.d-2&&Math.abs(x*f.dz-z*f.dx)<=Math.min(23,12+along*.15)
    })
  }
  function danger(p,checkGunArc=false){
    return threats.some(t=>{
      if(checkGunArc&&t.battery&&!inGunArc(t,p))return false
      const r=distance(t,p)
      if(r>Math.max(52,t.range+9))return false
      if(isMelee(t))return r<10
      return r<=g.combatReach(t,p)+2.6&&!g.lane(t,p).blocked
    })
  }
  return {behind,danger,threats}
}

export function safeRoute(g,cart,p,zone,returning=false){
  // Orderlies can cross between friendly flanks. Evacuation additionally
  // requires the entire route to stay behind the front.
  if(zone.danger(p)||zone.behind&&!returning&&!zone.behind(p))return false
  const route=g.navigation(cart).path(cart,p.x,p.z)
  if(!route)return false
  // A retreat can start on the wrong side of a collapsing front. Once
  // inside friendly lines the route must stay there all the way home.
  let inside=zone.behind?.(cart)
  let from=cart
  for(const to of route){
    const steps=Math.max(1,Math.ceil(distance(from,to)/1.6))
    for(let i=1;i<=steps;i++){
      const q={x:from.x+(to.x-from.x)*i/steps,z:from.z+(to.z-from.z)*i/steps}
      const rear=zone.behind?.(q)??true
      if(zone.danger(q)||!rear&&(!returning||inside))return false
      if(rear)inside=true
    }
    from=to
  }
  return true
}

// A newly spotted shooter can cut the way home. Favour safe bends around
// its firing line, or flee away from contact before trying the hospital again.
export function retreatPoint(g,cart,home,zone){
  if(safeRoute(g,cart,home,zone,true))return home
  const a=bearing(cart,home),d=Math.min(13,distance(cart,home)),nav=g.navigation(cart)
  let best=null,score=-Infinity
  for(let i=0;i<16;i++){
    const p=offset(cart,a+i*Math.PI/8,0,d)
    if(!nav.free(p.x,p.z)||!nav.line(cart.x,cart.z,p.x,p.z))continue
    if(!zone.behind(p)&&(zone.behind(cart)||distance(p,home)>distance(cart,home)))continue
    const clear=safeRoute(g,cart,p,zone,true)
    const gain=Math.min(52,...zone.threats.map(t=>distance(t,p)))-Math.min(52,...zone.threats.map(t=>distance(t,cart)))
    const value=(clear?180:zone.danger(p)?0:90)+gain*(clear?.3:2)+distance(cart,home)-distance(p,home)
    if(value>score){score=value;best=p}
  }
  return best??home
}
