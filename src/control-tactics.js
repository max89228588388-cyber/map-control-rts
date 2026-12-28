import {COLUMN,RUSH,RUSH_COOLDOWN,canRush,marchSpeed} from './control-rules.js'
import {bearing,centre,deployment,distance,frontage,isMelee,offset,reachFrom,squareLine} from './range-tactics.js'

export function setFiles(g,c,group,formation,angle){
  const n=group.length,mid=centre(group)
  const manualBlades=!['square','ranks'].includes(c.formation)&&!['square','ranks'].includes(formation)
  c.formation=formation
  if(formation==='tercio')c.rushUntil=0
  c.formedCount=n
  const front=Math.ceil(n/3),middle=Math.ceil((n-front)/2)
  const depth=u=>Math.sin(angle)*u.x+Math.cos(angle)*u.z
  const square=formation==='square'
  const guards=square?new Set(squareLine(group,mid,angle).filter(p=>p.guard).map(p=>p.id)):null
  const order=formation==='ranks'?group.slice().sort((a,b)=>
    (a.fileRow??0)-(b.fileRow??0)||depth(b)-depth(a)||a.id-b.id):group
  let change=false
  for(const [i,u] of order.entries()){
    u.formation=formation
    if(formation==='tercio')u.rushing=false
    u.marchSpeed=marchSpeed(c)
    u.fileRow=formation==='ranks'?(i<front?0:i<front+middle?1:2):null
    u.squareFacing=square?angle:null
    u.guard=square?guards.has(u.id):u.fileRow===0
    if(manualBlades)continue
    if(!!u.bayonet!==u.guard){
      u.bayonetNext=Math.max(g.time+.65,u.bayonetNext??0)
      u.rangeDaggerTarget=u.bayonetWindup=u.strikeId=u.focusId=null
      u.scan=u.windup=0
      change=true
    }
    u.bayonet=u.guard
  }
  if(change)g.event(square||formation==='ranks'?'bayonetFix':'bayonetOff',group[0],mid)
}

// A long move issued right after changing formation must converge near the
// point of departure. Otherwise each soldier crosses the map on a diagonal.
export function joinFormation(g,group){
  const from=centre(group),to=centre(group.map(u=>u.rangeSlot??u.rangePost))
  const d=distance(from,to),lead=group[0].type==='rider'?10:7
  if(d<lead*2)return
  const dx=to.x-from.x,dz=to.z-from.z
  for(const u of group){
    const p=u.rangeSlot??u.rangePost
    if(Math.hypot(p.x-dx-u.x,p.z-dz-u.z)<.6)continue
    const join={x:p.x-dx*(1-lead/d),z:p.z-dz*(1-lead/d)}
    const nav=g.navigation(u)
    if(!nav.line(u.x,u.z,join.x,join.z))continue
    const route=nav.path(join,p.x,p.z)
    if(!route?.length)continue
    u.path=[join,...route]
    u.pathX=p.x;u.pathZ=p.z;u.rev=nav.rev;u.reach=0;u.slow=0;u.closest=Infinity
  }
}

// Approach in a block, even when a wide enemy line has given every pike
// a different target. Release individual files only for the last few steps.
export function tercioAttack(g,group,targets,pack){
  const mid=centre(group),aim=centre(targets)
  const contact=targets.some(t=>distance(t,mid)<6+t.radius)
  if(contact||targets.some(t=>t.kind==='building'||t.fortId||t.rangeRoom)){
    if(pack.line){
      for(const u of group)u.rangeSlot=u.rangeMarch=null
      pack.line=pack.aim=null
    }
    return
  }
  if(pack.line&&(g.time<pack.replan||distance(aim,pack.aim)<2))return
  const angle=bearing(mid,aim)
  const slots=deployment(g,group,aim.x,aim.z,angle)
  pack.aim=aim;pack.replan=g.time+.75;pack.line=slots
  for(const p of slots){
    const u=g.get(p.id)
    u.rangeSlot=p;u.goalX=p.x;u.goalZ=p.z;u.rangeFacing=angle;u.path=null
  }
  g.startMarch(group)
  if(slots.length===group.length)joinFormation(g,group)
}

// Only a remnant with no shooters left needs to close to bayonet range.
export function squareAttack(g,group,targets,pack){
  const mid=centre(group),aim=centre(targets)
  if(pack.aim&&(g.time<pack.replan||distance(aim,pack.aim)<1.6))return
  const angle=bearing(mid,aim)
  const near=Math.min(...targets.map(t=>(t.x-mid.x)*Math.sin(angle)+(t.z-mid.z)*Math.cos(angle)-t.radius))
  const stop=offset(mid,angle,0,Math.max(0,near-(frontage(group)-1)/2-1.25))
  const slots=deployment(g,group,stop.x,stop.z,angle)
  pack.aim=aim;pack.replan=g.time+.7;pack.line=slots
  for(const p of slots){
    const u=g.get(p.id)
    u.rangeSlot=p;u.goalX=p.x;u.goalZ=p.z;u.rangeFacing=p.angle;u.squareFacing=p.front;u.path=null
  }
  g.startMarch(group)
}

// Guards share the destination and the target of the company, but attack
// only in reach of their own station. They never chase an individual.
export function guardPost(g,u,dt){
  g.trackSquadOrder(u)
  const slot=u.rangeSlot??u.rangePost
  const away=slot?distance(u,slot):0
  if(u.task==='move'&&away<.68)g.assign(u,'idle')
  u.anim='idle';u.cd=Math.max(0,u.cd-dt)
  u.scan-=dt
  let target=g.get(u.focusId)
  if(u.scan<=0&&!u.bayonetWindup||target&&(!target.hp||!g.canHit(u,target))){
    target=g.enemy(u)
    u.focusId=target?.id??null
    u.scan=.14
  }
  if(target&&g.canHit(u,target)){
    g.fight(u,target,dt)
    return
  }
  u.bayonetWindup=null
  if(slot&&away>.12){
    const arrived=g.approach(u,slot.x,slot.z,0,dt)
    if(!arrived)return
    if(arrived<0)u.path=null
  }
  if(u.task==='move')g.assign(u,'idle')
  const a=slot?.angle??u.rangeFacing??u.angle
  g.turn(u,Math.sin(a),Math.cos(a),dt)
}

// A bayonet screens the comrade behind it from this direction of attack.
// A square has a screen on all four sides, three ranks only in front.
export function screen(g,u,target){
  const escort=g.companies?.get(target.rangeSquad)?.escortBy
  if(!escort&&(!target.formation||target.guard&&target.formation!=='square'))return target
  const dx=target.x-u.x,dz=target.z-u.z,len=Math.hypot(dx,dz)
  // A target at the far corner is over six metres behind the first defender.
  if(!len||len>(target.formation==='square'?9:6))return target
  let best=target,limit=len
  for(const m of g.units){
    if(m===target||m.hp<=0||m.retreating)continue
    if(escort&&m.rangeSquad===escort){
      if(distance(u,m)>m.range+u.radius+.35)continue
    }else if(m.rangeSquad!==target.rangeSquad||!m.guard)continue
    const along=((m.x-u.x)*dx+(m.z-u.z)*dz)/len
    if(along<=0||along>=limit||Math.abs((m.x-u.x)*dz-(m.z-u.z)*dx)>len*.99)continue
    best=m;limit=along
  }
  return best
}

// A planted bayonet absorbs the first impact from its own side of the
// formation. Breaking ranks, running and being flanked remove this benefit.
export function braced(u,t){
  if(!u.guard||u.retreating||u.anim==='walk')return false
  const post=u.rangeSlot??u.rangePost
  if(post&&distance(u,post)>.68)return false
  return Math.cos(bearing(u,t)-(post?.angle??u.rangeFacing??u.angle))>.18
}
export function repel(g,u,t){
  if(!braced(u,t)||!isMelee(t)||t.guard||t.hp<=0||t.retreating||t.staggerUntil>g.time)return
  // One rank can wound a mount but lacks the depth to stop a gallop.
  if(t.type==='rider'&&u.formation!=='square')return
  const a=bearing(u,t)
  t.bayonetWindup=t.strikeId=null;t.windup=0
  t.staggerUntil=g.time+.36
  t.speed=0
  // Backsteps obey navigation and collision constraints.
  for(let i=0;i<3;i++)if(!g.displace(t,.18*Math.sin(a),.18*Math.cos(a)))break
}
export function rush(g,c){
  const ability=RUSH[c.role]
  if(!canRush(c)||c.readyAt>g.time+1e-7)return false
  c.rushUntil=g.time+ability.duration
  c.readyAt=g.time+RUSH_COOLDOWN
  return true
}

export function contactDistance(g,u,other,start,aim){
  if(u.formation==='ranks')return u.range+1.5
  if(!isMelee(u))return reachFrom(g.map,u,start,aim)+1.5
  if(u.formation==='square')return 9
  if(!canRush(g.companies.get(u.rangeSquad)))return 10
  return isMelee(other)?10:Math.max(10,reachFrom(g.map,other,aim,start)+1)
}

export function autoRush(g,c,group){
  const ability=RUSH[c.role]
  if(!canRush(c)||c.readyAt>g.time||group[0].retreating)return
  const leader=group.find(u=>u.rangeAttack&&!u.rangeAttack.anchored)
  if(!leader)return
  const closing=group.filter(u=>u.task==='attack'&&(!u.rangeSlot||distance(u,u.rangeSlot)>1.6))
  if(closing.length<Math.ceil(group.length/3))return
  const targets=g.attackTargets(leader)
  if(!targets.length)return
  const mid=centre(group),assault=isMelee(leader)&&(!leader.formation||leader.formation==='column')
  const speed=leader.marchSpeed*ability.factor
  for(const t of targets){
    if(t.type==='hall')continue
    const threat=g.get(t.parentId)??t
    const ranged=!isMelee(threat)&&threat.range>5
    if(!ranged&&!assault)continue
    // Start at the hostile firing line. Against artillery or a melee foe
    // reserve the rush for the last stretch, not the first distant sighting.
    const radius=ranged?reachFrom(g.map,threat,threat,mid)+.46:10
    const gate=Math.min(radius,assault?speed*ability.duration+1.6:radius)
    if(distance(mid,threat)>gate+5)continue
    const exposed=closing.find(m=>{
      const d=distance(m,threat)
      if(d<=2.3||d>gate)return false
      if(ranged&&(d>g.combatReach(threat,m)+m.radius||g.lane(threat,m).blocked))return false
      if(!assault&&(!m.rangeSlot||distance(m,m.rangeSlot)<1.6))return false
      const next=m.path?.[0]
      return !next||(next.x-m.x)*(threat.x-m.x)+(next.z-m.z)*(threat.z-m.z)>0
    })
    if(exposed)return rush(g,c)
  }
}
