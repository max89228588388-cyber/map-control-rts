import {bearing,distance,offset} from './range-tactics.js'
import {nearFort,screened} from './control-siege.js'
import {isVictory,marchSpeed,VICTORY_SCORE} from './control-rules.js'
import {CAPTURE_RADIUS} from './control-map.js'

// Keep sightings, never references to live enemies in the fog. An empty
// position checked by a scout is enough to erase an old report.
function reports(g,team,op,foes,strength){
  const seen=op.sightings??=new Map(),now=g.time
  for(const [id,p] of seen)if(now>=p.until||g.canSee(team,p))seen.delete(id)
  for(const b of foes){
    const id=b.company.key
    if(b.u.support||b.u.towedBy||b.u.type==='gunner')continue
    if(b.u.retreating){
      op.rout=now
      seen.delete(id)
      continue
    }
    // A handful of healthy men may just be the visible end of a line.
    const power=Math.max(strength(b),b.men.some(m=>m.hp>m.maxHp*.7)?.55:0)
    seen.set(id,{id,x:b.x,z:b.z,power,fort:!!b.u.fortReady,until:now+55})
  }
  // The owner is notified of an attack on a depot even without a scout.
  for(const p of g.points){
    if(p.owner!==team||!p.contested&&p.claim!==1-team)continue
    const id='alarm:'+p.id
    seen.set(id,{id,x:p.x,z:p.z,power:1,until:now+24})
  }
  return [...seen.values()]
}

const sum=list=>list.reduce((n,p)=>n+p.power,0)
const distanceTo=(group,p)=>Math.min(...group.map(a=>distance(a,p)))
// Assign lateral positions by company, not by which file is a metre
// ahead on this tick. Neighbouring escorts must not keep swapping sides.
const byCompany=(a,b)=>a.company.key<b.company.key?-1:a.company.key>b.company.key?1:0

// Supply the local fight with enough neighbouring companies. The rest
// still take flags, but do not march past the enemy into its rear.
function reinforce(orders,op,mobile,field,home,sites,strength){
  const targets=field.filter(p=>!p.fort&&!nearFort(p,sites))
  if(!targets.length||!mobile.length)return
  const cost=p=>distanceTo(mobile,p)+distance(p,home)*.35-(op.focus===p.id?48:0)
  const focus=targets.sort((p,q)=>cost(p)-cost(q))[0]
  op.focus=focus.id
  const nearby=field.filter(p=>distance(p,focus)<47)
  const threat=sum(nearby),dir=bearing(focus,home)
  const candidates=mobile.filter(a=>!screened(a,focus,sites))
  const rank=a=>distance(a,focus)-(a.company.reinforcing===focus.id?32:0)
  candidates.sort((a,b)=>rank(a)-rank(b))
  const group=candidates.filter(a=>!a.u.crew).slice(0,Math.min(5,Math.ceil(threat)+1)).sort(byCompany)
  const gun=candidates.find(a=>a.u.crew)
  if(gun)group.push(gun)
  const close=group.filter(a=>distance(a,focus)<65)
  const gather=threat>1.35&&close.reduce((n,a)=>n+strength(a),0)<threat*.75
  for(const [i,a] of group.entries()){
    a.company.reinforcing=focus.id
    const side=a.u.crew?0:(i-(group.length-1)/2)*10
    const depth=a.u.crew?39:gather?48:12
    orders.set(a,{to:offset(focus,dir,side,depth),gather})
  }
  return focus
}

// Assemble on the friendly side of the camp. No timer can launch the
// infantry on its own. Count only guns and escorts actually at the front.
function assembleBattery(g,team,op,mobile,orders,sites,defence,strength){
  const home=g.camps[team],base=g.camps[1-team]
  const angle=bearing(base,home)
  const rally=offset(base,angle,0,92)
  const ready=mobile.filter(a=>!screened(a,rally,sites)&&a.health>=(op.firing?.45:.6))
  const score=a=>distance(a,rally)-(a.company.assault?80:0)+(a.u.type==='rider'?55:0)
  ready.sort((a,b)=>score(a)-score(b))
  const guns=ready.filter(a=>a.u.crew&&a.men.length>=2).slice(0,2).sort(byCompany)
  const escorts=ready.filter(a=>!a.u.crew).slice(0,5).sort(byCompany)
  const enough=group=>group.length>=3&&group.reduce((n,a)=>n+strength(a),0)>=defence*1.15
  if(!guns.length||!enough(escorts)||g.stock[team].ammo<(op.firing?8:32)||nearFort(rally,sites,14))return
  const inPlace=a=>a.u.crew?distance(a,base)<=61:distance(a,rally)<(op.firing?65:32)
  const present=escorts.filter(inPlace)
  const firing=guns.some(inPlace)&&enough(present)
  for(const [i,a] of escorts.entries()){
    const side=(i-(escorts.length-1)/2)*12
    const to=offset(base,angle,side,firing?56:88)
    orders.set(a,{to,assault:true,gather:true})
  }
  for(const [i,a] of guns.entries()){
    const to=offset(base,angle,i?8:-3,54)
    orders.set(a,{to,assault:true,gather:true,target:firing&&inPlace(a)?base:null})
  }
  return {rally,firing}
}

// Use the same reports, public ownership and visible capture meters as a
// player. Keep an assignment through minor changes in distance and losses.
function contestStars(g,team,mobile,orders,stars,field,sites){
  const home=stars.find(p=>p.homeTeam===team),away=stars.find(p=>p.homeTeam!==team)
  if(!home||!away)return
  const enemy=1-team,losing=stars.every(p=>p.owner===enemy)
  const holding=stars.every(p=>p.owner===team)
  const pressure=p=>field.some(b=>distance(b,p)<44)||p.contested||p.claim===enemy
  const emergency=losing||home.owner===enemy||stars.some(p=>pressure(p))
  const pool=mobile.filter(a=>!orders.has(a)&&!a.u.crew&&(emergency||
    // If both flags are safe, do not dismantle the camp screen or pull
    // the last defenders out of an ongoing fight for a supply point.
    (distance(a,g.camps[enemy])>130||!holding)&&
    !g.points.some(p=>!isVictory(p)&&p.owner===team&&distance(a,p)<CAPTURE_RADIUS&&
      field.some(b=>distance(b,p)<55))))
  const urgent=g.scores[team]<=90
  const cost=(a,p)=>{
    if(screened(a,p,sites))return Infinity
    const d=distance(a,p)
    const eta=Math.max(0,d-CAPTURE_RADIUS)/marchSpeed(a.company,'column')
    // Finish an ongoing capture. A fresh fast reserve is better than
    // sending a distant line back from a fight when seconds matter.
    return eta+(1-a.health)*12-(a.company.star===p.id?12:0)-(d<CAPTURE_RADIUS?18:0)
  }
  const best=p=>Math.min(...pool.map(a=>cost(a,p)))
  let scout
  function send(p,n,interrupt=false){
    if(!scout&&(p.owner!==team||pressure(p)))scout=p
    const guards=g.fleches.filter(f=>f.company&&f.team===team&&distance(f,p)<CAPTURE_RADIUS).length
    const committed=guards+[...orders.values()].filter(o=>o.star===p.id).length
    const candidates=pool.filter(a=>!orders.has(a)&&Number.isFinite(cost(a,p)))
      .sort((a,b)=>cost(a,p)-cost(b,p))
    const angle=bearing(p,g.camps[team])
    for(const [index,a] of candidates.slice(0,Math.max(0,n-committed)).entries()){
      const i=index+committed
      // One company takes the circle, the others screen its flanks.
      const to=i?offset(p,angle,i%2?6:-6,i===3?13:3):p
      orders.set(a,{to,star:p.id,interrupt:interrupt&&!i&&urgent&&p.owner!==team&&!p.contested})
    }
  }
  if(losing){
    // Break the countdown at the most reachable flag, even across the
    // map. Avoid charging a known garrison if there is a clear alternative.
    const priority=p=>best(p)+(pressure(p)?15:0)-(p.claim===team?35:0)-(p===home?5:0)
    const first=priority(away)<priority(home)?away:home
    send(first,urgent?4:2,true)
    if(pool.length>=3)send(first===home?away:home,1)
  }else if(holding){
    const first=pressure(away)&&!pressure(home)?away:home
    const other=first===home?away:home
    send(first,1)
    send(other,1)
    if(pressure(first))send(first,2)
    if(pressure(other))send(other,2)
  }else{
    const opening=g.time<90&&pool.length<2&&stars.every(p=>p.owner==null)&&g.scores[team]===VICTORY_SCORE
    if(!opening){
      const alarm=home.owner===enemy||pressure(home)
      if(home.owner!==team||alarm||pool.length>=2)send(home,alarm?2:1)
      // Preserve a mobile company for supplies during the opening. Once
      // our own point is safe, push a pair towards the second objective.
      if(away.owner===team&&pressure(away))send(away,1)
      else if(home.owner===team||pool.length>=3||best(home)===Infinity){
        if(away.owner!==team&&(pool.length>=3||g.time>=180||urgent))send(away,pool.length>=4||urgent?2:1)
      }
    }
  }
  return scout
}

export function campaign(g,team,available,foes,held,sites,strength){
  const home=g.camps[team],base=g.camps[1-team],op=g.operations[team]
  const orders=new Map(),reportsNow=reports(g,team,op,foes,strength)
  const field=reportsNow.filter(p=>distance(p,base)>70)
  const defence=sum(reportsNow.filter(p=>distance(p,base)<=70))
  const mobile=available.filter(a=>!a.company.fortId&&!a.company.claimGun&&a.health>.4&&
    (!a.supply.capacity||a.supply.cartridges/a.supply.capacity>.15))
  const stars=g.points.filter(isVictory).map(p=>g.pointStatus(team,p))
  const danger=stars.some(p=>p.owner===1-team||p.claim===1-team||p.contested)
  const advantage=held>g.points.length/2||held>=g.points.length/3&&op.rout>g.time-65||!g.points.length
  if(sum(field)>.6||!advantage)op.clearSince=null
  else op.clearSince??=g.time
  const clear=op.clearSince!=null&&g.time-op.clearSince>=24
  const atBase=mobile.filter(a=>!a.u.crew&&distance(a,base)<130).length>=3
  const push=clear&&!danger&&(!stars.length||atBase||stars.every(p=>p.owner===null)&&mobile.length>=6)&&
    base.hp&&home.hp&&assembleBattery(g,team,op,mobile,orders,sites,defence,strength)
  op.firing=!!push?.firing
  const objective=(base.hp||stars.some(p=>p.owner===1-team))&&contestStars(g,team,mobile,orders,stars,reportsNow,sites)
  const focus=base.hp&&reinforce(orders,op,mobile.filter(a=>!orders.has(a)),field,home,sites,strength)
  const front=field.length?Math.min(...field.map(p=>distance(home,p)))+40:Infinity
  const canTake=p=>distance(p,base)>70&&distance(home,p)<=front
  const scout=push?base:objective||focus||field[0]
  return {orders,canTake,scout}
}
