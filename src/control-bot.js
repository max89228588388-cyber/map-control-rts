import {centre,distance,bearing,isMelee,bayonetCapable,offset,inGunArc} from './range-tactics.js'
import {campaign} from './control-campaign.js'
import {exchangeTarget,returnFire,breakContact,rifleTactics} from './control-firefight.js'
import {GUN,batteryCrew,batteryAction,clearSite} from './battery.js'
import {CAPTURE_RADIUS} from './control-map.js'
import {throwGrenade,grenadePattern,GRENADE} from './range-grenade.js'
import {coverPoint,coverSide,crosses} from './cover-geometry.js'
import {acrossStakes} from './field-stakes.js'
import {occupant} from './control-shelters.js'
import {abandonFort,built,canCrewFort,fortOf,upgradeInfo,visibleFort} from './field-forts.js'
import {CAVALRY,HEAVY,CAVALRY_UNLOCK,companySize,COMPANY_SIZE,CAMP_RADIUS,GUN_UNLOCK,MAX_COMPANIES,RECRUITS,SUPPORT,canColumn,contactRange,replacement,missing,usesSlot,isVictory,equipmentWait} from './control-rules.js'
import {rearArea,safeRoute,reinforcement} from './control-medical.js'
import {reserves} from './control-supply.js'
import {divert,knownForts,nearFort,planSiege,screened} from './control-siege.js'

function contacts(g,team,viewer=team){
  return g.army(team,viewer!==team).map(group=>group.filter(u=>g.canSee(viewer,u))).filter(group=>group.length).map(group=>{
    const u=group[0],men=u.crew?batteryCrew(group):group,full=u.support?1:companySize(g.companies.get(u.rangeSquad).role)
    const health=men.reduce((n,m)=>n+m.hp/m.maxHp,0)/full
    return {...centre(group),group,u,men,full,health,company:g.companies.get(u.rangeSquad)}
  })
}
// With the enemy camp gone, search the groves instead of reading the
// coordinates of hidden survivors or waiting forever at the ruined camp.
function searchWoods(g,a,own){
  const c=a.company
  if(c.search&&distance(a,c.search)<6){
    c.visited??=new Set()
    c.visited.add(c.search)
    c.search=null
  }
  if(!c.search){
    if(c.visited?.size===g.map.groves.length)c.visited.clear()
    const cost=p=>distance(a,p)+(own.some(b=>b.company.search===p)?400:0)
    c.search=g.map.groves.filter(p=>!c.visited?.has(p)).sort((p,q)=>cost(p)-cost(q))[0]
  }
  send(g,a,c.search)
}
function equipVeterans(g,team,own){
  // Keep replacements funded and finish a running charge before handing
  // out armour. Prefer the crews that will hold exposed ground.
  let reserve=own.reduce((n,a)=>n+(a.company.heavy||a.u.type==='pikeman'?a.full-a.men.length:0),0)
  const priority=a=>(a.company.fortId?10:0)+a.company.rank+a.health
  const veterans=own.filter(a=>a.company.role==='musketeer'&&!a.company.heavy&&
    a.company.rank>=HEAVY.rank&&!a.u.rushing&&active(a)&&a.health>=.5)
    .sort((a,b)=>priority(b)-priority(a))
  for(const a of veterans){
    if(g.stock[team].armor<reserve+a.full)break
    if(!g.command(team,{action:'heavy',ids:[a.u.id]}))reserve+=a.full-a.men.length
  }
}
function enlist(g,team,own,carts,foes,sites){
  const camp=g.camps[team],s=g.stock[team]
  if(!camp.hp)return
  const h=g.hospitals[team]
  const full=g.slotsUsed(team)>=MAX_COMPANIES
  if(h.lost.length){
    const candidate=h.lost.filter(c=>(!full||!usesSlot(c.role))&&h.reserve.some(p=>p.squad===c.key)&&
      (c.role!=='fieldgun'||g.guns.some(m=>m.abandoned&&g.canSee(team,m))))
      .sort((a,b)=>b.rank-a.rank)[0]
    if(candidate&&!g.command(team,{action:'restore',squad:candidate.key}))return
  }
  if(camp.queue.length)return
  // A detached crew cannot put another battery in the line.
  const count=role=>own.filter(a=>a.company.role===role&&(role!=='fieldgun'||a.u.crew)).length
  const trains=carts.filter(u=>u.support==='supply').length
  if(!trains&&(g.records[team].lostSupply||own.some(a=>a.supply.ratio<.55))&&!g.recruit(team,'supply'))return
  const gun=RECRUITS.fieldgun.cost
  if(own.some(a=>a.u.crew)&&!carts.some(u=>u.support==='tow')&&!g.recruit(team,'tow'))return
  if(g.time>=GUN_UNLOCK&&s.guns>=gun.guns&&count('fieldgun')<2&&!g.recruit(team,'fieldgun'))return
  // Leave manpower for wounded formations. Do not let a missing weapon
  // prevent a different arm from being recruited.
  const reserve=own.reduce((n,a)=>{
    if(!a.company.recovering)return n
    const loss=a.full-a.men.length
    const {ready,treating,riding}=reinforcement(g,a.company,loss)
    return n+Math.max(0,loss-ready-treating-riding)*replacement(a.company.role).men
  },0)
  // Reserve a horse team before the first battery leaves the park.
  const until=equipmentWait('guns',s.guns,g.rates(team).guns,g.time)
  const preparing=!count('fieldgun')&&own.length>=3&&until<=100&&
    (sites.length||full||g.points.filter(p=>p.owner===team).length>g.points.length/2)
  if(own.length>=3){
    const needs=[]
    if(!preparing&&trains<2&&s.men>reserve+250&&own.filter(a=>a.supply.capacity).length>=4&&
      own.some(a=>a.supply.ratio<.62||a.company.fortId)&&!g.recruit(team,'supply'))return
    if(g.wounded.some(w=>w.team===team))needs.push('evac')
    if(count('fieldgun')||preparing&&s.men>=reserve+gun.men+SUPPORT.tow.cost.men)needs.push('tow')
    if(own.some(a=>a.men.some(m=>m.hp<m.maxHp)))needs.push('medic')
    for(const role of needs){
      if(carts.some(u=>u.support===role)||s.men<SUPPORT[role].cost.men+reserve+(preparing?gun.men:65))continue
      if(!g.recruit(team,role))return
    }
  }
  if(full)return
  const keep=Math.min(140,reserve)+(preparing?gun.men:0)
  if(!sites.length&&g.time>=CAVALRY_UNLOCK&&s.horses>=CAVALRY.hussar.cost.horses&&own.filter(a=>a.u.type==='rider').length<3){
    const counter=foes.some(b=>b.u.type==='pikeman'||b.u.formation==='square')
    const choices=Object.keys(CAVALRY).filter(k=>k!=='reiter'||s.ammo>=20)
    const score=k=>count(k)*4-(k==='reiter'&&counter?2:k==='hussar'&&foes.some(b=>b.u.variant==='jaeger')?2:k==='cuirassier'&&s.armor>=35?1:0)
    for(const role of choices.sort((a,b)=>score(a)-score(b))){
      const {men,...gear}=CAVALRY[role].cost
      if(missing(s,gear))continue
      if(s.men<men+keep&&own.length>=3)return
      if(!g.recruit(team,role))return
    }
  }
  const order=[
    ['pikeman',count('pikeman')*2-(s.ammo<2*COMPANY_SIZE?4:0)-.5],
    ['musketeer',count('musketeer')*2-(sites.length?1:0)],
    ['jaeger',count('jaeger')*3+.4],['grenadier',count('grenadier')*3+.8]
  ].sort((a,b)=>a[1]-b[1])
  for(const [role] of order){
    const {men,...gear}=RECRUITS[role].cost
    if(missing(s,gear)){
      if(own.length>=2&&Object.keys(gear).every(k=>s[k]>=gear[k]*.66))return
      continue
    }
    if(s.men<men+keep)return
    if(!g.recruit(team,role))return
  }
}
// A battery has three clickable carriages but only one vacancy.
function freeBattery(g,team,own,gun){
  return gun.abandoned&&!gun.towedBy&&!gun.hook&&!gun.slot&&g.canSee(team,gun)&&
    !own.some(a=>a.company.claimGun&&g.get(a.company.claimGun)?.batteryId===gun.batteryId)
}
const active=a=>!a.u.retreating&&!a.company.recovering&&!a.u.towedBy&&a.u.type!=='gunner'
// When the main road runs under the camp battery, use a nearby flag
// as a waypoint. The tow still uses the ordinary road network on both legs.
function flankRoad(g,base,train,site,safety){
  const flags=g.points.filter(p=>distance(p,base)>GUN.range&&distance(p,base)<165&&distance(p,site)<145)
  return flags.sort((a,b)=>distance(a,site)-distance(b,site)).find(p=>
    safeRoute(g,train,p,safety)&&safeRoute(g,{...train,x:p.x,z:p.z},site,safety))
}
function supportOrders(g,team,own,carts,sites){
  const reserved=new Set(),home=g.camps[team]
  for(const cart of carts)if(cart.support==='supply'&&cart.mode==='hold')g.command(team,{action:'automatic',ids:[cart.id]})
  if(!carts.some(u=>u.staff||u.support==='tow'))return reserved
  const zone=rearArea(g,team),towDanger=p=>zone.danger(p,true),front=own.filter(a=>active(a)&&!a.u.crew)
  for(const cart of carts){
    // Ambulances already have the same automatic controller as human players.
    if(cart.support==='evac'||cart.support==='supply')continue
    const command=(action,p=cart)=>g.command(team,{action,ids:[cart.id],x:p.x,z:p.z,target:p.id,angle:action==='unlimber'?p.angle:undefined})
    if(zone.danger(cart,cart.support==='tow')||cart.hp<cart.maxHp*.52){
      cart.siegeGoal=null
      if(home.hp&&cart.mode!=='home'&&distance(cart,home)>CAMP_RADIUS)command('retreat')
      continue
    }
    if(cart.mode==='home')continue
    if(cart.towing&&g.get(cart.towing)?.abandoned&&home.hp){
      cart.siegeGoal=null
      if(cart.mode!=='hold'||distance(cart,home)>CAMP_RADIUS)command('retreat')
      continue
    }
    if(cart.staff){
      const cost=a=>distance(cart,a)+(cart.escort===a.company.key?-22:0)-a.men.filter(m=>m.hp<m.maxHp).length*9
      const escort=front.slice().sort((a,b)=>cost(a)-cost(b)).find(a=>!zone.danger(offset(a,bearing(a,home),0,5)))
      if(escort){
        if(cart.mode!=='escort'||cart.escort!==escort.company.key)command('order',escort.u)
      }else if(home.hp&&distance(cart,home)>CAMP_RADIUS)command('retreat')
      continue
    }
    if(cart.towing||cart.mode==='hitch'){
      if(cart.towing&&cart.siegeGoal&&(cart.mode==='hold'||distance(cart,{x:cart.goalX,z:cart.goalZ})<6)){
        if(!towDanger(cart.siegeGoal)&&safeRoute(g,cart,cart.siegeGoal,{danger:towDanger}))command('unlimber',cart.siegeGoal)
        cart.siegeGoal=null
      }
      if(cart.towing&&cart.mode==='hold'&&!cart.siegeGoal){
        const angle=bearing(cart,g.camps[1-team])
        const gun=g.get(cart.towing)
        // A road may become blocked while the train is en route. Look for
        // enough room for all three axles off the road before retrying.
        recovery:for(const r of [0,4,8,12])for(let i=0;i<(r?8:1);i++){
          const p=offset(cart,angle+i*Math.PI/4,0,r)
          if(!g.nav.line(cart.x,cart.z,p.x,p.z)||towDanger(p))continue
          for(const turn of [0,.4,-.4,1.57]){
            if(clearSite(g,p,angle+turn,gun?.batteryId)&&!command('unlimber',{...p,angle:angle+turn}))break recovery
          }
        }
      }
      reserved.add(cart.towing??cart.jobId)
      continue
    }
    const line=front.slice().sort((a,b)=>distance(home,b)-distance(home,a))[0]
    const guns=own.filter(a=>a.u.crew&&active(a)&&!reserved.has(a.u.id)&&a.men.length>=4&&
      !a.u.rangeAttack&&!towDanger(a)&&!a.group.some(m=>m.battery.phase==='aim'))
    for(const gun of guns.sort((a,b)=>distance(cart,a)-distance(cart,b))){
      const site=sites.find(s=>s.f&&distance(s,gun)>GUN.range-4)
      const siege=gun.company.assault&&g.camps[1-team].hp
      const target=siege?g.camps[1-team]:site
      const screen=target?front.find(a=>distance(a,target)<115):line
      if(!screen)continue
      if(target?distance(target,gun)<GUN.range-3:distance(home,screen)-distance(home,gun)<46)continue
      const axis=target?bearing(target,home):bearing(screen,home)
      // A fresh battery usually covers the direct approach to HQ. Try
      // oblique positions within cannon range and screen the whole route.
      const turns=siege?[-1,1,-1.2,1.2,-.8,.8,0]:[0,.18,-.18,.35,-.35,.6,-.6]
      const safety={danger:towDanger}
      if(!safeRoute(g,cart,gun,safety))continue
      // A camp marker is public even in the fog. Check visibility of
      // the ground before trusting a clear approach.
      const unscouted=siege&&!g.canSee(team,{x:target.x,z:target.z})
      const train={...gun.u,towing:gun.u.id}
      let p,via
      for(const turn of turns){
        const candidate=offset(target??screen,axis+turn,0,siege?59:target?54:24)
        const q=g.nav.project(candidate.x,candidate.z,cart,3)
        if(!q)continue
        if(distance(gun,q)<17||!clearSite(g,q,axis+turn+Math.PI,gun.u.batteryId)||towDanger(q))continue
        if(target&&g.lane({...q,type:'fieldgun'},target).blocked)continue
        const direct=safeRoute(g,train,q,safety)
        if(siege&&(!direct||unscouted))via=flankRoad(g,target,train,q,safety)
        if(!direct&&!via)continue
        p={...q,angle:axis+turn+Math.PI};break
      }
      if(!p)continue
      if(!command('order',gun.u)&&!command(via?'order':'unlimber',via?{x:via.x,z:via.z}:p)){
        cart.siegeGoal=via?p:null
        reserved.add(gun.u.id)
        break
      }
    }
  }
  return reserved
}
function objective(g,team,a,claimed,sites,canTake){
  let goal=null,best=Infinity
  const stock=g.stock[team]
  for(const p of g.points){
    if(isVictory(p)||p.owner===team||!canTake(p)||screened(a,p,sites))continue
    const need=stock[p.resource]<(p.resource==='ammo'?4*COMPANY_SIZE:p.resource==='guns'?35:p.resource==='horses'?CAVALRY.hussar.cost.horses:COMPANY_SIZE)
    const score=distance(a,p)+(claimed.get(p.id)??0)*96-(need?17:0)-(p.owner!==null?9:0)-
      (a.company.goal===p.id?26:0)-(p.claim===team?18:0)
    if(score<best){goal=p;best=score}
  }
  return goal
}
function send(g,a,to,mode='attack',target=null,cover=null){
  const c=a.company
  if(!target&&mode!=='stop'&&a.u.task==='move'&&!a.u.rangeAttack&&c.destination&&distance(c.destination,to)<2)return
  if(target&&a.u.rangeAttack?.members.includes(target.id))return
  c.destination={x:to.x,z:to.z}
  g.orderSquads([a.u.id],to.x,to.z,target?.id,mode,cover,null,c.team)
}
// Search the visible formation for a useful spread, including its flanks.
// The point nearest the centre can be empty or too close to our own pikes.
function volleyTarget(g,a,enemy){
  const {team}=a.u
  if(!a.company.grenades||g.stock[team].ammo<6||g.grenadeReadyAt.get(a.company.key)>g.time||
     enemy.u.retreating||enemy.u.support||distance(a,enemy)>GRENADE.range+12)return
  const safe=GRENADE.radius+1
  const allies=g.units.filter(u=>u.hp&&u.team===team&&distance(u,a)<GRENADE.range+10)
  const targets=enemy.men.map(u=>{
    if(u.anim!=='walk'||!u.speed)return u
    const step=Math.min(4,u.speed*1.8,Math.hypot(u.goalX-u.x,u.goalZ-u.z))
    return offset(u,u.angle,0,step||0)
  })
  let aim,score=1.7
  for(const p of [centre(targets),...targets]){
    if(distance(a,p)>GRENADE.range)continue
    const blast=grenadePattern(g.map,a,p,a.group.length)
    if(blast.some(q=>allies.some(m=>distance(m,q)<safe)))continue
    let value=0
    for(const q of blast)for(const m of targets){
      const d=distance(q,m)
      if(d<GRENADE.radius)value+=1-.8*d/GRENADE.radius
    }
    if(value>score){score=value;aim=p}
  }
  return aim
}
function engage(g,team,a,enemy,own){
  const {u,group,company:c}=a,other=enemy.u,d=distance(a,enemy)
  const target=enemy.group.reduce((q,m)=>distance(m,a)<distance(q,a)?m:q)
  if(u.type==='musketeer'){
    if(group.some(m=>m.rangeEnter))return
    if(u.rangeRoom&&group.some(m=>g.canHit(m,target)))return
    if(!u.rangeRoom&&!isMelee(u)&&d>11&&g.time>=(c.coverAt??0)){
      const room=g.map.houses.find(b=>distance(a,b)<9&&distance(b,enemy)<u.range-1&&
        !occupant(g,b,team)&&!g.lane({...b,rangeRoom:b.id},target).blocked)
      if(room){
        c.coverAt=g.time+12
        send(g,a,room,'auto',null,room.id)
        return
      }
    }
  }
  if(c.role==='pikeman'&&!c.escortFor&&isMelee(other)&&!other.retreating&&!other.fortReady&&
      (d<23||c.formation==='tercio'&&d<30)){
    // Close ranks for a melee. Keep the faster line when chasing rifles.
    if(c.formation!=='tercio'){g.form(group,'tercio',false);c.formAt=g.time+4}
  }else if(c.role==='musketeer'&&group.length>=6&&isMelee(other)&&!other.fortReady&&!other.retreating){
    // Meet a distant assault with two firing ranks. Plant the square if
    // approached from the flank, or if a volley would exhaust our powder.
    const exposed=Math.cos(bearing(a,enemy)-(u.squareFacing??u.rangeFacing??u.angle))<.3
    const shape=(other.type==='rider'||d<15&&exposed||g.stock[team].ammo<Math.floor(group.length*2/3)||c.formation==='square'&&d<16)?'square':'ranks'
    if(c.formation!==shape&&g.time>=(c.formAt??0)){
      g.form(group,shape,false);c.formAt=g.time+6
    }
    if(shape==='square'&&d<9)return
  }else if(c.formation&&g.time>=(c.formAt??0)){
    g.form(group,null);c.formAt=g.time+4
  }else if(!c.formation&&bayonetCapable(u)){
    const fix=!a.supply.cartridges||g.stock[team].ammo<3||d<6||u.variant==='grenadier'&&d<14&&u.cd>1&&other.type!=='pikeman'
    g.setBayonets(group,fix)
  }
  if(!isMelee(u)&&u.type==='musketeer'&&d>12&&d<u.range+3&&!isMelee(other)){
    if(u.rangeCover&&u.task==='move')return
    const wall=g.map.cover.find(w=>distance(a,w)<5&&distance(w,enemy)<u.range-2&&
      coverSide(w,a.x,a.z)*coverSide(w,enemy.x,enemy.z)<0&&crosses(a,enemy,w))
    if(wall&&!u.rangeCover&&g.time>(c.coverAt??0)){
      c.coverAt=g.time+10
      send(g,a,coverPoint(wall,Math.sign(coverSide(wall,a.x,a.z))*2),'auto',null,wall.id)
      return
    }
  }
  if(u.crew&&own.some(b=>b!==a&&distance(b,enemy)<4)){
    if(u.rangeAttack)send(g,a,a,'stop')
    u.silent=true
    return
  }
  // Open a gap in front of a screened enemy line while the blast can
  // still reach its defenders. Do not fire into our own assault party.
  if(u.crew&&g.stakes.length){
    const rail=acrossStakes(g,u,enemy,3)
    if(rail?.team===1-team&&distance(rail,enemy)<3.5&&g.canHit(u,rail)&&
       !own.some(b=>b!==a&&b.group.some(m=>distance(m,rail)<5))){
      u.silent=false;c.focus=rail.rangeSquad
      send(g,a,rail,'attack',rail)
      return
    }
  }
  if(u.crew&&other.fortReady){
    // Finish opening one approach before switching to the garrison.
    const f=fortOf(g,other)
    const near=f?.parts.filter(p=>g.canSee(team,p)&&distance(a,p)<distance(a,f)-1&&!g.lane(u,p).blocked)
    if(near?.length&&!near.some(p=>!p.hp)){
      const score=p=>distance(a,p)-(p.armed?4:0)-(p.hp<p.maxHp?6:0)
      const wall=near.sort((p,q)=>score(p)-score(q))[0]
      if(!own.some(b=>b!==a&&distance(b,wall)<5)){
        u.silent=false;c.focus=f.id
        send(g,a,wall,'attack',wall)
        return
      }
    }
  }
  if(group.some(m=>m.rangeAttack)&&c.focus===other.rangeSquad)return
  c.focus=other.rangeSquad
  send(g,a,enemy,'attack',target)
}

const vacantFort=(g,team,flag)=>g.fleches.find(f=>built(f)&&!f.company&&distance(f,flag)<12&&visibleFort(g,f,team))

// Grenadiers can relieve a vacant post. Only musketeers can start a new one.
function postBuilder(g,team,ready,foes,held,sites,canTake){
  const home=g.camps[team],base=g.camps[1-team],op=g.operations[team]
  if(foes.some(b=>!b.u.support))op.contact=g.time
  if(g.time<95||held<2||ready.length<3||!base.hp||!home.hp)return
  if(ready.length<4&&!(op.contact>g.time-70))return
  const occupied=g.fleches.filter(f=>f.company&&f.team===team)
  if(occupied.length>=(ready.length>=7?2:1))return
  const builders=ready.filter(a=>canCrewFort(a.company.role)&&!a.company.fortId&&
    !a.company.assault&&!a.company.claimGun&&a.health>.76&&a.supply.ratio>.45&&
    !(a.company.buildAfter>g.time)&&!foes.some(b=>distance(a,b)<37))
  let best=Infinity,order
  for(const p of g.points){
    if(p.owner!==team||p.contested||!canTake(p)||distance(p,home)<112||occupied.some(f=>distance(f,p)<58))continue
    if(foes.some(b=>!b.u.support&&distance(p,b)<39)||nearFort(p,sites,15))continue
    const value=({victory:88,ammo:48,guns:43,horses:34})[p.resource]
    if(!value)continue
    const vacant=vacantFort(g,team,p)
    for(const a of builders){
      if(!vacant&&a.company.role!=='musketeer')continue
      const d=distance(a,p)
      if(d>142||screened(a,p,sites))continue
      const score=d+Math.abs(distance(home,p)-distance(base,p))*.22-value-
        (a.company.post===p.id?45:0)-(vacant?26:0)
      if(score<best){order={a,p};best=score}
    }
  }
  if(order)order.a.company.post=order.p.id
  return order
}

// Fortify a depot near the front, leaving mobile companies for the field.
function holdFlag(g,a,ready,foes,held,relief,carts,sites){
  const {company:c,u,men}=a,team=c.team
  const f=fortOf(g,c)
  if(!canCrewFort(c.role)&&!f)return false
  const enemy=foes.some(b=>!b.u.support&&distance(a,b)<78)
  if(f){
    if(enemy||f.parts.some(p=>p.ordered)&&carts.some(u=>u.kit===f.id))c.holdUntil=g.time+80
    const danger=foes.some(b=>!b.u.retreating&&!b.u.support&&distance(b,f)<Math.max(34,b.u.range+9))
    const exposed=!built(f)&&danger
    if(exposed||relief||!g.camps[1-team].hp||g.time>c.holdUntil){
      abandonFort(g,c);c.orders=null;c.destination=null
      return false
    }
    if(f.work){
      if(danger||f.work.paused&&f.work.progress===1){
        g.command(team,{action:'order',mode:'stop',ids:[u.id],x:f.x,z:f.z})
        c.workAfter=g.time+12
      }
      return true
    }
    if(!canCrewFort(c.role))return true
    if(built(f)&&!danger&&g.time>=(c.workAfter??0)&&g.time>=(f.lastImpact??-Infinity)+5){
      const angle=bearing(f,g.camps[1-team])
      const work=cmd=>!g.command(team,{ids:[u.id],...cmd})
      // Face the enemy camp with the closest of the four existing walls.
      if(f.parts.some(p=>p.hp<p.maxHp)&&work({action:'repairFort'})||
         Math.cos(angle-f.angle)<.5&&work({action:'turnFort',angle})){
        c.holdUntil=g.time+105
        return true
      }
      c.workAfter=g.time+4
    }
    if(built(f)&&carts.some(u=>u.support==='supply')){
      // With the field secured, the first mobile battery takes priority
      // over extra barrels for rear depots.
      const needGun=!ready.some(b=>b.u.crew)&&(sites.length||held>g.points.length/2||g.time>=GUN_UNLOCK-160)
      const reserve=needGun?RECRUITS.fieldgun.cost.guns:0
      const melee=foes.some(b=>isMelee(b.u)&&distance(b,f)<55)
      const lost=kind=>f.parts.some(p=>p.weapon===kind&&p.lost&&p.hp&&!p.ordered)
      const grapeFirst=melee||lost('grape')&&!lost('hook')
      for(const weapon of grapeFirst?['grape','hook']:['hook','grape']){
        const {cost,error}=upgradeInfo(g,f,weapon)
        if(!error&&g.stock[team].men>=cost.men+45&&g.stock[team].guns>=cost.guns+reserve){
          if(!g.command(team,{action:'armFort',ids:[u.id],weapon}))c.holdUntil=g.time+155
          break
        }
      }
    }
    return true
  }
  if(relief||c.assault||c.claimGun||men.length<16||g.time<90||held<2||ready.length<3||
    !g.camps[1-team].hp||foes.some(b=>!b.u.support&&distance(a,b)<35)||g.time<(c.buildAfter??0))return false
  const flag=g.points.find(p=>p.owner===team&&distance(a,p)<CAPTURE_RADIUS+2)
  if(!flag)return false
  if(!isVictory(flag)&&!enemy&&c.post!==flag.id&&(ready.length<4||!['ammo','guns','horses'].includes(flag.resource)||distance(flag,g.camps[team])<90))return false
  const occupied=g.fleches.filter(b=>b.team===team&&b.company)
  if(occupied.length>=(ready.length>=7?2:1)||occupied.some(b=>distance(b,flag)<58))return false
  const vacant=vacantFort(g,team,flag)
  if(!vacant&&c.role!=='musketeer')return false
  c.buildAfter=g.time+24
  const angle=bearing(flag,g.camps[1-team])
  if(vacant)send(g,a,vacant,'auto',null,vacant.id)
  else if(!g.fleches.some(b=>distance(b,flag)<22&&visibleFort(g,b,team))){
    search:for(const dz of [-7.5,7.5,-10,10]){
      for(const turn of [0,.52,-.52,1.05,-1.05]){
        const where=offset(flag,angle+turn,0,dz)
        if(!g.command(team,{action:'fortify',ids:[u.id],...where,angle:angle+turn}))break search
      }
    }
  }
  if(!c.fortId)return false
  c.holdUntil=g.time+80;c.buildAfter=g.time+150;c.focus=null;c.post=null
  return true
}

// A field group advances by attack-move. At the camp the escorts hold
// outside the redoubts, with only the battery ordered to fire at HQ.
function executePlan(g,a,order,clear){
  const {company:c,u}=a,{to,target,gather}=order
  c.goal=order.star??null
  if(target){
    c.focus=target.rangeSquad
    send(g,a,target,'attack',target)
    return
  }
  c.focus=null
  const d=distance(a,to)
  if(clear&&!c.formation&&g.time>=(c.columnAt??0)&&d>55)g.form(a.group,'column',false)
  if(d>5)send(g,a,to,gather||order.interrupt&&d<33?'move':'attack')
  else if(u.task==='move'||u.rangeAttack)send(g,a,a,'stop')
}

// A wounded man can still fire a full shot. Weigh surviving weapons and
// health together, using only the men and actions visible to this side.
function fightingStrength(a){
  const strength=(a.men.length/a.full*.55+a.health*.45)*(1+.055*a.company.rank)*
    (a.company.heavy?1/Math.sqrt(HEAVY.damageTaken):1)*(a.u.formation==='column'?.85:1)
  if(a.u.crew||isMelee(a.u))return strength
  const ready=a.men.filter(m=>m.cd<=1.2&&!m.bayonet).length/a.men.length
  return strength*(.9+.2*ready)
}
function shouldRetreat(g,a,enemy,threats,friends){
  const {u,men,full,health}=a
  const depleted=health<.49||men.length<=Math.floor(full*.45)
  if(health<.24||men.length<=Math.max(1,Math.floor(full*.25)))return true

  const flag=g.points.find(p=>p.owner!==u.team&&distance(a,p)<=CAPTURE_RADIUS)
  // Finish securing the ground after the defenders have fallen or fled.
  if(!threats.length)return depleted&&!flag
  const foe=enemy.u,d=distance(a,enemy)
  if(u.crew)return depleted||d<14&&friends.length<2
  if(u.type==='rider'&&isMelee(u)&&!foe.retreating&&
    (foe.type==='pikeman'||foe.formation==='square')&&d<24&&friends.length<2)return true
  if((u.variant==='jaeger'||u.variant==='reiter')&&g.stock[u.team].ammo<3)return true
  if(u.variant==='jaeger'&&isMelee(foe)&&!foe.retreating&&d<11)return true

  const danger=threats.filter(b=>b===enemy||distance(b,a)<Math.max(26,b.u.range+1))
    .reduce((n,b)=>n+fightingStrength(b),0)
  const support=friends.reduce((n,b)=>n+fightingStrength(b)*(b===a?1:.75),0)
  // At the end of a charge, an unprotected firing line is about to lose
  // its ranged advantage. Allow time to make contact and deliver thrusts.
  const closing=isMelee(u)&&(!u.formation||u.formation==='column')&&foe.type==='musketeer'&&!foe.bayonet&&(!foe.formation||foe.formation==='column')&&
    (d<10||d<20&&men.some(m=>enemy.men.some(t=>distance(m,t)<5)))
  if(closing&&men.length>=Math.ceil(full*.4)&&health>=.3&&danger<=support*2.35)return false
  if(danger>support*1.8&&health<.73)return true
  if(!depleted)return false
  // Keep an advantage through a reload or a contested capture. Preserve
  // the survivors when significantly outmatched, especially away from a flag.
  return danger>support*(flag?1.1:1)||health<.31
}

// Use the same orders, ammunition and queue as the player. Decide at squad
// level, with separate tasks for companies holding ground and the assault.
export function controlBot(g,team){
  const own=contacts(g,team),foes=contacts(g,1-team,team)
  const home=g.camps[team],base=g.camps[1-team],s=g.stock[team]
  const carts=g.units.filter(u=>u.team===team&&u.support&&u.hp>0)
  const sites=knownForts(g,team,foes)
  for(const a of own){
    a.supply=reserves(g,a.group)
    if(a.u.type==='rider')for(const m of a.group)m.screenForts=true
  }
  equipVeterans(g,team,own)
  enlist(g,team,own,carts,foes,sites)
  const reserved=supportOrders(g,team,own,carts,sites)
  const defenders=foes.filter(b=>!b.u.support&&distance(home,b)<48)
  const held=g.points.filter(p=>p.owner===team).length
  const stars=g.points.filter(isVictory)
  const losing=stars.length===2&&stars.every(p=>p.owner===1-team)
  const ready=own.filter(a=>active(a)&&!reserved.has(a.u.id))
  // A distant redoubt must not tie up the counterattack while both
  // stars are lost. Keep its firing arc in the route screening checks.
  const targets=losing?sites.filter(f=>stars.some(p=>distance(f,p)<f.radius+CAPTURE_RADIUS)):sites
  const siege=defenders.length?new Map():planSiege(g,team,ready,foes,targets,fightingStrength,send)
  const field=ready.filter(a=>!siege.has(a))
  const plan=campaign(g,team,field,foes,held,sites,fightingStrength)
  for(const a of own){
    const order=plan.orders.get(a)
    a.company.star=order?.star
    if(a.company.assault&&!order?.assault&&!a.u.retreating&&!a.u.towedBy){
      a.company.focus=a.company.destination=null
      if(a.u.rangeAttack||a.u.task==='move')send(g,a,a,'stop')
    }
    a.company.assault=!!order?.assault
    if(!order||order.assault)a.company.reinforcing=null
  }
  const builder=!losing&&!defenders.length&&postBuilder(g,team,field.filter(a=>!plan.orders.has(a)),foes,held,sites,plan.canTake)
  // Scout the next objective ahead of the advance. Pick only public
  // objectives or contacts this side can actually see.
  const air=g.balloons[team]
  if(g.time>=(air.scoutAt??0)){
    const lead=ready.slice().sort((a,b)=>distance(a,base)-distance(b,base))[0]
    const flanked=ready.find(a=>a.company.blindUntil>g.time)
    // Keep scouting the approach while the battery is on the road and
    // temporarily absent from the list of deployable formations.
    const advancing=carts.some(m=>{
      const goal=m.siegeGoal??m.site??m.delivery
      return m.support==='tow'&&goal&&distance(goal,base)<GUN.range
    })
    let dest=defenders[0]??flanked??(advancing?base:plan.scout)??sites[0]
    if(!dest&&base.hp&&lead){
      const flags=g.points.filter(p=>p.owner===1-team&&!g.canSee(team,p))
      dest=flags.sort((a,b)=>distance(a,air)-distance(b,air))[0]
    }
    if(!dest&&lead)dest=foes.find(b=>distance(b,lead)<42)??g.points.find(p=>p.id===lead.company.goal)
    if(!dest)dest=base.hp?(lead??g.points[team?7:0]):g.map.groves[Math.floor(g.time/16)%g.map.groves.length]
    g.command(team,{action:'flight',ids:[air.id],x:dest.x,z:dest.z})
    air.scoutAt=g.time+7
  }
  const claimed=new Map()
  for(const a of own){
    const {u,company:c,men,full,health}=a,dHome=distance(a,home)
    if(u.retreating||u.dodgeUntil>g.time||u.towedBy||reserved.has(u.id))continue
    if(c.claimGun)continue
    if(u.type==='gunner'){
      const gun=g.guns.find(m=>freeBattery(g,team,own,m))
      if(!c.claimGun&&gun&&!gun.towedBy&&men.length>=3&&(!c.recovering||men.length===full)&&
        !foes.some(b=>!b.u.support&&distance(b,gun)<26))send(g,a,gun,'auto',gun)
      else if(!c.claimGun&&home.hp&&dHome>CAMP_RADIUS)g.retreat(team,[u.id])
      continue
    }
    if(c.recovering&&home.hp&&!defenders.length){
      // With slower supplies, a long retreat can use most of the minute.
      // Wait for the last recruit if their equipment is almost paid for.
      if(losing&&g.scores[team]<130&&!u.crew&&health>=.7&&men.length>=full*.75)c.recovering=false
      else if(g.time-c.retreatAt>60&&dHome<CAMP_RADIUS+2&&men.length===full-1&&health>.78){
        const {cost}=reinforcement(g,c,1),rates=g.rates(team)
        if(Object.keys(cost).some(k=>s[k]+rates[k]*30/60<cost[k]))c.recovering=false
      }
      if(c.recovering)continue
    }
    const order=plan.orders.get(a),dBase=distance(a,base)
    // Do not let a wagon or a retreating scout draw the screen into the
    // camp. Return fire from outside if the defender is already in reach.
    const threats=base.hp&&home.hp&&g.redoubts.length?foes.filter(b=>
      distance(b,base)>52||!b.u.support&&!b.u.retreating&&distance(a,b)<u.range):foes
    const exchange=exchangeTarget(g,a,threats)
    const close=threats.filter(b=>(b===exchange||distance(b,a)<contactRange(u))&&b.group.some(t=>g.canTarget(u,t))).sort((b,d)=>distance(b,a)-distance(d,a))
    const mounted=u.type==='rider'&&isMelee(u)
    const bristling=b=>!b.u.retreating&&(b.u.type==='pikeman'||b.u.formation==='square')
    const fighting=close.filter(b=>!b.u.retreating&&!b.u.support&&!b.u.towedBy)
    const prey=mounted&&fighting.find(b=>b.u.variant==='jaeger'||b.u.crew)
    const urgent=exchange&&fighting.find(b=>b!==exchange&&isMelee(b.u)&&distance(a,b)<(b.u.type==='rider'?24:15))
    const enemy=urgent||exchange||prey||(mounted&&fighting.find(b=>!bristling(b)))||fighting[0]||close[0]
    const friends=own.filter(b=>active(b)&&distance(b,a)<27)
    // A spent pouch alone is a wagon job, never grounds to retreat. Use
    // a last grenade volley even when the muskets have just run dry.
    if(u.variant==='grenadier'&&enemy&&a.health>=.24){
      const aim=volleyTarget(g,a,enemy)
      if(aim)throwGrenade(g,[u.id],aim,team)
    }
    const low=a.supply.capacity&&a.supply.cartridges/a.supply.capacity<=.15
    const incoming=low&&carts.find(m=>m.support==='supply'&&m.load>2&&!m.evading&&
      (m.recipient===c.key||!m.recipient&&distance(m,a)<26)&&m.stage!=='unsafe')
    const reload=low&&(!incoming||!!enemy&&!c.fortId&&distance(a,incoming)>15)&&
      !(c.fortId&&a.supply.shells>0)&&!(enemy&&(isMelee(u)||bayonetCapable(u))&&distance(a,enemy)<8)
    if(home.hp&&dHome>CAMP_RADIUS+2&&!defenders.some(b=>distance(home,b)<19)&&(reload||shouldRetreat(g,a,enemy,fighting,friends))){
      g.retreat(team,[u.id]);c.goal=null;c.focus=null;c.destination=null;c.assault=null
      continue
    }
    if(u.battery){
      const threat=threats.filter(b=>!b.u.support&&!b.u.retreating&&distance(a,b)<GUN.range)
        .sort((b,d)=>distance(b,a)-distance(d,a))[0]
      const close=threat&&distance(a,threat)<16
      const battery=threats.find(b=>b.u.battery&&!b.u.towedBy&&(!order?.target||b.group.some(u=>inGunArc(u,a)))&&a.group.some(m=>g.canHit(m,b.u)))
      const victim=close?threat:battery??(!siege.has(a)&&!order?.target?threat:null)
      const charge=close?'grape':victim&&victim.u.formation==='column'&&distance(a,victim)<44?'skip':'ball'
      if(charge!==u.battery.charge)batteryAction(g,a.group,{action:'charge',charge})
      for(const m of a.group)m.silent=false
      if((close||battery)&&a.group.some(m=>m.battery.phase==='prepare'))batteryAction(g,a.group,{action:'platform'})
      if(victim)engage(g,team,a,victim,own)
      else if(siege.has(a))siege.get(a)()
      else if(order?.target)executePlan(g,a,order,true)
      else if(u.rangeAttack)send(g,a,a,'stop')
      else if(!threat&&a.group.some(m=>!m.battery.platform&&m.battery.phase==='ready')&&
        !a.group.some(m=>['prepare','deploy'].includes(m.battery.phase)))batteryAction(g,a.group,{action:'platform'})
      if(u.silent)for(const m of a.group)m.silent=true
      continue
    }
    if(order?.interrupt&&distance(a,order.to)>CAPTURE_RADIUS&&distance(a,order.to)<33&&!urgent){
      executePlan(g,a,order,false)
      continue
    }
    if(u.variant==='jaeger'&&!defenders.length&&!c.assault&&!siege.has(a)&&
       !(order?.star&&distance(a,order.to)<=CAPTURE_RADIUS)&&rifleTactics(g,a,enemy,fighting))continue
    if(exchange&&!urgent&&s.ammo>=1&&distance(a,exchange)>5){
      returnFire(g,a,exchange)
      continue
    }
    if(breakContact(g,a,enemy))continue
    const relief=!!defenders.length||!home.hp||losing&&!enemy
    if((!order||order.star&&distance(a,order.to)<6)&&!siege.has(a)&&holdFlag(g,a,ready,foes,held,relief,carts,sites))continue
    if(low&&incoming&&!enemy&&!c.fortId){
      if(u.task==='move'||u.rangeAttack)send(g,a,a,'stop')
      continue
    }
    if(builder?.a===a&&!enemy&&distance(a,builder.p)>CAPTURE_RADIUS){
      const column=distance(a,builder.p)>48&&!foes.some(b=>distance(a,b)<48)
      if(column!==(c.formation==='column'))g.form(a.group,column?'column':null,false)
      send(g,a,builder.p)
      continue
    }
    const fieldThreat=fighting.find(b=>!b.u.fortReady&&distance(a,b)<(u.crew?14:21))
    if(siege.has(a)&&!fieldThreat){siege.get(a)();continue}
    if(!fieldThreat&&!defenders.length&&!u.crew&&nearFort(a,sites,6)){
      divert(g,a,sites,send,plan.canTake)
      continue
    }
    // Travel in threes only on a long, clear approach to a flag. Unfold
    // before contact, using only enemies actually visible to this side.
    const clear=canColumn(c.role)&&base.hp&&home.hp&&!defenders.length&&dBase>61&&
      !c.claimGun&&!u.rangeAttack&&!foes.some(b=>!b.u.support&&distance(a,b)<Math.max(contactRange(u)+6,b.u.range+15))
    if(c.formation==='column'&&(!clear||c.destination&&distance(a,c.destination)<24)){
      g.form(a.group,null)
      c.formAt=0;c.columnAt=g.time+8
    }
    if(enemy&&(!enemy.u.retreating||distance(a,enemy)<9||!base.hp)){
      engage(g,team,a,enemy,own)
      continue
    }
    u.silent=false
    if(c.formation&&c.formation!=='column'&&g.time>=(c.formAt??0))g.form(a.group,null)
    else if(!c.formation&&bayonetCapable(u)&&s.ammo>=8)g.setBayonets(a.group,false)
    if(c.claimGun)continue
    const gun=g.guns.find(v=>distance(a,v)<49&&freeBattery(g,team,own,v)&&
      !own.some(b=>b.u.type==='gunner'&&b.company.key===v.batteryId)&&
      !foes.some(b=>!b.u.support&&distance(b,v)<23))
    if(gun&&!order&&!c.assault&&!c.claimGun&&!u.crew&&u.type!=='rider'&&men.length>=17){send(g,a,gun,'auto',gun);continue}
    if(c.focus&&u.rangeAttack&&!order?.target){send(g,a,a,'stop');c.focus=null}
    const rescue=defenders[0]
    if(rescue&&home.hp&&(dHome<86||defenders.length>=2)){
      send(g,a,rescue)
      continue
    }
    if(!base.hp&&!order?.star){
      const survivor=foes.sort((b,d)=>distance(a,b)-distance(a,d))[0]
      if(survivor)send(g,a,survivor,'attack',survivor.u)
      else searchWoods(g,a,own)
      continue
    }
    if(order){executePlan(g,a,order,clear);continue}
    if(!home.hp&&!plan.scout){send(g,a,base,'attack',base);continue}
    const point=objective(g,team,a,claimed,sites,plan.canTake)
    if(!point&&sites.length){divert(g,a,sites,send,plan.canTake);continue}
    if(!point){
      // All available depots are taken. Screen the front instead of
      // converting a completed capture into a solo attack on the base.
      const hold=g.points.filter(p=>p.owner===team&&plan.canTake(p)&&!screened(a,p,sites))
        .sort((p,q)=>distance(a,p)-distance(a,q))[0]
      if(hold&&distance(a,hold)>12)send(g,a,hold)
      else if(dBase<60)send(g,a,offset(base,bearing(base,home),0,86),'move')
      else if(u.task==='move'||u.rangeAttack)send(g,a,a,'stop')
      continue
    }
    claimed.set(point.id,(claimed.get(point.id)??0)+1)
    c.goal=point.id
    if(clear&&!c.formation&&g.time>=(c.columnAt??0)&&distance(a,point)>58){
      g.form(a.group,'column',false)
      c.destination=null
    }
    if(distance(a,point)>6||u.rangeAttack)send(g,a,point)
  }
}
