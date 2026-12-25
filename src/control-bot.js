import {centre,distance,bearing,isMelee,bayonetCapable,offset} from './range-tactics.js'
import {livingCrew} from './range-crew.js'
import {CAPTURE_RADIUS} from './control-map.js'
import {throwGrenade} from './range-grenade.js'
import {coverPoint,coverSide,crosses} from './cover-geometry.js'
import {occupant} from './control-shelters.js'
import {CAVALRY,CAVALRY_UNLOCK,companySize,COMPANY_SIZE,CAMP_RADIUS,GUN_UNLOCK,MAX_COMPANIES,RECRUITS,SUPPORT,canColumn,contactRange,replacement,missing} from './control-rules.js'
import {rearArea,safeRoute,reinforcement} from './control-medical.js'

function contacts(g,team,viewer=team){
  return g.army(team,viewer!==team).map(group=>group.filter(u=>g.canSee(viewer,u))).filter(group=>group.length).map(group=>{
    const u=group[0],men=u.crew?livingCrew(u):group,full=u.support?1:companySize(g.companies.get(u.rangeSquad).role)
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
function enlist(g,team,own,carts,foes){
  const camp=g.camps[team],s=g.stock[team]
  if(!camp.hp)return
  const h=g.hospitals[team]
  if(h.lost.length&&g.slotsUsed(team)<MAX_COMPANIES){
    const candidate=h.lost.filter(c=>h.reserve.some(p=>p.squad===c.key)&&
      (c.role!=='fieldgun'||g.guns.some(m=>m.abandoned&&g.canSee(team,m))))
      .sort((a,b)=>b.rank-a.rank)[0]
    if(candidate&&!g.command(team,{action:'restore',squad:candidate.key}))return
  }
  if(camp.queue.length)return
  const count=role=>own.filter(a=>a.company.role===role).length
  if(g.time>=GUN_UNLOCK&&s.guns>=100&&count('fieldgun')<2&&!g.recruit(team,'fieldgun'))return
  // Leave manpower for wounded formations. Do not let a missing weapon
  // prevent a different arm from being recruited.
  const reserve=own.reduce((n,a)=>{
    if(!a.company.recovering)return n
    const loss=a.full-a.men.length
    const {ready,treating,riding}=reinforcement(g,a.company,loss)
    return n+Math.max(0,loss-ready-treating-riding)*replacement(a.company.role).men
  },0)
  if(own.length>=3){
    const needs=[]
    if(g.wounded.some(w=>w.team===team))needs.push('evac')
    if(count('fieldgun'))needs.push('tow')
    if(own.some(a=>a.men.some(m=>m.hp<m.maxHp)))needs.push('medic')
    for(const role of needs){
      if(carts.some(u=>u.support===role)||s.men<SUPPORT[role].cost.men+reserve+65)continue
      if(!g.recruit(team,role))return
    }
  }
  if(own.length>=MAX_COMPANIES)return
  if(g.time>=CAVALRY_UNLOCK&&s.horses>=CAVALRY.hussar.cost.horses&&own.filter(a=>a.u.type==='rider').length<3){
    const counter=foes.some(b=>b.u.type==='pikeman'||b.u.formation==='square')
    const choices=Object.keys(CAVALRY).filter(k=>k!=='reiter'||s.ammo>=20)
    const score=k=>count(k)*4-(k==='reiter'&&counter?2:k==='hussar'&&foes.some(b=>b.u.variant==='jaeger')?2:k==='cuirassier'&&s.armor>=35?1:0)
    for(const role of choices.sort((a,b)=>score(a)-score(b))){
      const {men,...gear}=CAVALRY[role].cost
      if(missing(s,gear))continue
      if(s.men<men+Math.min(140,reserve)&&own.length>=3)return
      if(!g.recruit(team,role))return
    }
  }
  const order=[
    ['pikeman',count('pikeman')*2-(s.ammo<2*COMPANY_SIZE?4:0)-.5],
    ['musketeer',count('musketeer')*2],
    ['jaeger',count('jaeger')*3+.4],['grenadier',count('grenadier')*3+.8]
  ].sort((a,b)=>a[1]-b[1])
  for(const [role] of order){
    const {men,...gear}=RECRUITS[role].cost
    if(missing(s,gear)){
      if(own.length>=2&&Object.keys(gear).every(k=>s[k]>=gear[k]*.66))return
      continue
    }
    if(s.men<men+Math.min(140,reserve))return
    if(!g.recruit(team,role))return
  }
}
const active=a=>!a.u.retreating&&!a.company.recovering&&!a.u.towedBy&&a.u.type!=='gunner'
function supportOrders(g,team,own,carts){
  const reserved=new Set(),home=g.camps[team]
  if(!carts.some(u=>u.support!=='evac'))return reserved
  const zone=rearArea(g,team),front=own.filter(a=>active(a)&&!a.u.crew)
  for(const cart of carts){
    // Ambulances already have the same automatic controller as human players.
    if(cart.support==='evac')continue
    const command=(action,p=cart)=>g.command(team,{action,ids:[cart.id],x:p.x,z:p.z,target:p.id})
    if(zone.danger(cart)||cart.hp<cart.maxHp*.52){
      if(cart.towing)command('release')
      if(home.hp&&cart.mode!=='home'&&distance(cart,home)>CAMP_RADIUS)command('retreat')
      continue
    }
    if(cart.mode==='home')continue
    if(cart.staff){
      const cost=a=>distance(cart,a)+(cart.escort===a.company.key?-22:0)-a.men.filter(m=>m.hp<m.maxHp).length*9
      const escort=front.slice().sort((a,b)=>cost(a)-cost(b)).find(a=>!zone.danger(offset(a,bearing(a,home),0,5)))
      if(escort){
        if(cart.mode!=='escort'||cart.escort!==escort.company.key)command('order',escort.u)
      }else if(home.hp&&distance(cart,home)>CAMP_RADIUS)command('retreat')
      continue
    }
    if(cart.towing||cart.mode==='hitch'){
      reserved.add(cart.towing??cart.jobId)
      continue
    }
    const gun=own.find(a=>a.u.crew&&active(a)&&!reserved.has(a.u.id)&&!a.u.rangeAttack&&
      distance(cart,a)<36&&!zone.danger(a))
    if(!gun)continue
    const lead=front.sort((a,b)=>distance(home,b)-distance(home,a))[0]
    if(!lead||distance(home,lead)-distance(home,gun)<55)continue
    const p=offset(lead,bearing(lead,home),0,23)
    if(!safeRoute(g,cart,gun,zone)||!safeRoute(g,gun,p,zone))continue
    if(!command('order',gun.u)&&!command('order',p))reserved.add(gun.u.id)
  }
  return reserved
}
function objective(g,team,a,claimed){
  let goal=null,best=Infinity
  const stock=g.stock[team]
  for(const p of g.points){
    if(p.owner===team)continue
    const need=stock[p.resource]<(p.resource==='ammo'?4*COMPANY_SIZE:p.resource==='guns'?35:p.resource==='horses'?CAVALRY.hussar.cost.horses:COMPANY_SIZE)
    const score=distance(a,p)+(claimed.get(p.id)??0)*96-(need?17:0)-(p.owner!==null?9:0)-
      (a.company.goal===p.id?26:0)-(p.claim===team?18:0)
    if(score<best){goal=p;best=score}
  }
  return goal
}
function send(g,a,to,mode='attack',target=null,cover=null){
  const c=a.company
  if(!target&&a.u.task==='move'&&c.destination&&distance(c.destination,to)<2)return
  if(target&&a.u.rangeAttack?.members.includes(target.id))return
  c.destination={x:to.x,z:to.z}
  g.orderSquads([a.u.id],to.x,to.z,target?.id,mode,cover,null,c.team)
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
  if(u.variant==='grenadier'&&d<15.5&&!own.some(b=>distance(b,enemy)<6))
    throwGrenade(g,[u.id],enemy,team)
  if(c.role==='musketeer'&&group.length>=6&&isMelee(other)&&!other.retreating){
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
    const fix=g.stock[team].ammo<3||d<6||u.variant==='grenadier'&&d<14&&u.cd>1&&other.type!=='pikeman'
    if(!!u.bayonet!==fix)g.toggleBayonets([u.id],team)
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
  if(group.some(m=>m.rangeAttack)&&c.focus===other.rangeSquad)return
  c.focus=other.rangeSquad
  send(g,a,enemy,'attack',target)
}

// Commit one group to a flank for the duration of a push. A single flag
// changing hands must not turn the whole column around in mid-march.
function planAssault(g,team,ready,foes,held){
  const home=g.camps[team],base=g.camps[1-team]
  if(!home.hp||!base.hp)return
  g.operations??=[{},{}]
  const op=g.operations[team]
  const committed=ready.filter(a=>a.company.assault)
  if(g.time<(op.retry??0)||committed.length>=2)return
  if(ready.length<3||held<8&&ready.length<5&&g.time<540)return
  const flanks=[{x:113,z:51},{x:236,z:213}]
  const cost=p=>foes.filter(b=>distance(b,p)<70).length*80+
    ready.reduce((sum,b)=>sum+distance(b,p),0)/ready.length
  const via=flanks.sort((a,b)=>cost(a)-cost(b))[0]
  const attackers=ready.filter(a=>!a.company.assault).sort((a,b)=>
    distance(a,via)-distance(b,via)+(b.u.crew?120:0)-(a.u.crew?120:0))
  const count=Math.min(attackers.length,Math.max(3,ready.length-2))
  let i=0
  for(const a of attackers.slice(0,count)){
    const side=(i++-(count-1)/2)*9,angle=bearing(via,base)
    const rally=offset(via,angle,side,a.u.crew?-9:0)
    a.company.assault={rally,side,until:g.time+320,advanceAt:g.time+95,
      marching:distance(a,base)<distance(via,base)-25||!foes.length}
    a.company.goal=null
  }
  op.retry=g.time+112
}

// A wounded man can still fire a full shot. Weigh surviving weapons and
// health together, using only the men and actions visible to this side.
function fightingStrength(a){
  const strength=(a.men.length/a.full*.55+a.health*.45)*(1+.055*a.company.rank)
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
  const closing=isMelee(u)&&!u.formation&&foe.type==='musketeer'&&!foe.bayonet&&!foe.formation&&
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
  enlist(g,team,own,carts,foes)
  const reserved=supportOrders(g,team,own,carts)
  const defenders=foes.filter(b=>!b.u.support&&distance(home,b)<48)
  const held=g.points.filter(p=>p.owner===team).length
  const ready=own.filter(a=>active(a)&&!reserved.has(a.u.id))
  for(const a of own)if(a.company.assault?.until<g.time)a.company.assault=null
  planAssault(g,team,ready,foes,held)
  // Scout the next objective ahead of the advance. Pick only public
  // objectives or contacts this side can actually see.
  const air=g.balloons[team]
  if(g.time>=(air.scoutAt??0)){
    const lead=ready.slice().sort((a,b)=>distance(a,base)-distance(b,base))[0]
    let dest=defenders[0]??lead?.company.assault?.rally
    if(!dest&&lead)dest=foes.find(b=>distance(b,lead)<42)??g.points.find(p=>p.id===lead.company.goal)
    if(!dest)dest=base.hp?(lead??g.points[team?7:0]):g.map.groves[Math.floor(g.time/16)%g.map.groves.length]
    if(lead&&lead.company.assault?.marching)dest=base
    g.command(team,{action:'flight',ids:[air.id],x:dest.x,z:dest.z})
    air.scoutAt=g.time+7
  }
  const claimed=new Map()
  for(const a of own){
    const {u,company:c,men,full,health}=a,dHome=distance(a,home)
    if(u.retreating||u.dodgeUntil>g.time||u.towedBy||reserved.has(u.id))continue
    if(u.type==='gunner'){
      const gun=g.guns.find(m=>m.abandoned&&g.canSee(team,m)&&!own.some(b=>b.company.claimGun===m.id))
      if(!c.claimGun&&gun&&men.length===3)send(g,a,gun,'auto',gun)
      else if(!c.claimGun&&home.hp&&dHome>CAMP_RADIUS)g.retreat(team,[u.id])
      continue
    }
    if(c.recovering&&home.hp&&!defenders.length){
      // With slower supplies, a long retreat can use most of the minute.
      // Wait for the last recruit if their equipment is almost paid for.
      if(g.time-c.retreatAt>60&&dHome<CAMP_RADIUS+2&&men.length===full-1&&health>.78){
        const {cost}=reinforcement(g,c,1),rates=g.rates(team)
        if(Object.keys(cost).some(k=>s[k]+rates[k]*12/60<cost[k]))c.recovering=false
      }
      if(c.recovering)continue
    }
    const close=foes.filter(b=>distance(b,a)<contactRange(u)&&b.group.some(t=>g.canTarget(u,t))).sort((b,d)=>distance(b,a)-distance(d,a))
    const mounted=u.type==='rider'&&isMelee(u)
    const bristling=b=>!b.u.retreating&&(b.u.type==='pikeman'||b.u.formation==='square')
    const fighting=close.filter(b=>!b.u.retreating&&!b.u.support&&!b.u.towedBy)
    const prey=mounted&&fighting.find(b=>b.u.variant==='jaeger'||b.u.crew)
    const enemy=prey||(mounted&&fighting.find(b=>!bristling(b)))||fighting[0]||close[0]
    const friends=own.filter(b=>active(b)&&distance(b,a)<27)
    if(home.hp&&dHome>CAMP_RADIUS+2&&!defenders.some(b=>distance(home,b)<19)&&shouldRetreat(g,a,enemy,fighting,friends)){
      g.retreat(team,[u.id]);c.goal=null;c.focus=null;c.destination=null;c.assault=null
      continue
    }
    const charge=c.assault,dBase=distance(a,base)
    // Travel in threes only on a long, clear approach to a flag. Unfold
    // before contact, using only enemies actually visible to this side.
    const clear=canColumn(c.role)&&!charge&&base.hp&&home.hp&&!defenders.length&&dBase>55&&
      !c.claimGun&&!u.rangeAttack&&!foes.some(b=>!b.u.support&&distance(a,b)<Math.max(contactRange(u)+6,b.u.range+15))
    if(c.formation==='column'&&(!clear||!c.destination||distance(a,c.destination)<24)){
      g.form(a.group,null)
      c.formAt=0;c.columnAt=g.time+8
    }
    const besiege=base.hp&&dBase<(u.crew?47:27)&&(!enemy||distance(a,enemy)>(u.crew?18:9))
    if(!besiege&&enemy&&(!enemy.u.retreating||distance(a,enemy)<9||!base.hp)&&
      (!charge||!base.hp||distance(a,enemy)<(u.crew?43:mounted?28:u.type==='pikeman'?13:u.range+1))){
      engage(g,team,a,enemy,own)
      continue
    }
    u.silent=false
    if(c.formation&&c.formation!=='column'&&g.time>=(c.formAt??0))g.form(a.group,null)
    else if(!c.formation&&u.bayonet&&s.ammo>=8)g.toggleBayonets([u.id],team)
    if(c.claimGun)continue
    const gun=g.guns.find(v=>v.abandoned&&g.canSee(team,v)&&distance(a,v)<49&&!own.some(b=>b.company.claimGun===v.id))
    if(gun&&!u.crew&&u.type!=='rider'&&men.length>=6){send(g,a,gun,'auto',gun);continue}
    if(u.rangeAttack&&!c.focus&&g.get(u.targetId)?.type==='redoubt'&&g.canSee(team,g.get(u.targetId))&&(s.ammo>=1||isMelee(u)||!bayonetCapable(u)))continue
    if(c.focus&&u.rangeAttack){send(g,a,a,'stop');c.focus=null}
    const rescue=defenders[0]
    if(rescue&&home.hp&&!besiege&&(dHome<86||!charge&&defenders.length>=2)){
      send(g,a,rescue)
      continue
    }
    if(!base.hp){
      const survivor=foes.sort((b,d)=>distance(a,b)-distance(a,d))[0]
      if(survivor)send(g,a,survivor,'attack',survivor.u)
      else searchWoods(g,a,own)
      continue
    }
    if(!home.hp||charge||dBase<42){
      c.goal=null;c.focus=null
      if(s.ammo<2&&bayonetCapable(u)&&!u.bayonet)g.toggleBayonets([u.id],team)
      if(dBase<(u.crew?56:38)){
        const fort=g.redoubts.filter(b=>b.hp>0&&b.team!==team&&distance(a,b)<dBase+3&&g.canSee(team,b))
          .sort((b,d)=>distance(a,b)-distance(a,d))[0]
        const target=fort??base
        if(!u.rangeAttack||g.get(u.targetId)!==target)send(g,a,target,'attack',target)
      }
      else if(charge&&!charge.marching&&g.time<charge.advanceAt){
        if(distance(a,charge.rally)>6)send(g,a,charge.rally,'move')
        else if(friends.length>=3||g.time>charge.advanceAt-15)charge.marching=true
        else if(u.task!=='idle')send(g,a,a,'stop')
      }else{
        if(charge)charge.marching=true
        const dir=bearing(base,charge?.rally??home)
        send(g,a,offset(base,dir,charge?.side??0,u.crew?39:17),'move')
      }
      continue
    }
    if(u.crew){
      const front=ready.filter(b=>!b.u.crew).sort((a,b)=>distance(a,base)-distance(b,base))[0]
      if(front&&distance(a,front)>35)send(g,a,offset(front,bearing(front,home),0,18))
      continue
    }
    const point=objective(g,team,a,claimed)
    if(!point){send(g,a,base,'attack',base);continue}
    claimed.set(point.id,(claimed.get(point.id)??0)+1)
    c.goal=point.id
    if(clear&&!c.formation&&g.time>=(c.columnAt??0)&&distance(a,point)>58){
      g.form(a.group,'column',false)
      c.destination=null
    }
    if(distance(a,point)>6||u.rangeAttack)send(g,a,point)
  }
}
