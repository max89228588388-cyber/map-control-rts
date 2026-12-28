import {bearing,distance,isMelee,isShooter,offset} from './range-tactics.js'
import {CAMP_RADIUS} from './control-rules.js'
import {ambushError,toggleAmbush} from './control-ambush.js'

// A shot at a flank matters even when it misses. Remember the attacker's
// identity only on a positive sighting. No enemy coordinates are cached.
export function incomingFire(g,victim,source){
  if(!g.bots[victim.team]||victim.retreating||!isShooter(victim)||victim.team!==1-source.team)return
  const shooter=source.attackerId!=null?g.get(source.attackerId):source
  if(!shooter||!isShooter(shooter)||isMelee(shooter)||!g.companies.has(shooter.rangeSquad))return
  const c=g.companies.get(victim.rangeSquad)
  if(!c)return
  c.underFireUntil=g.time+10
  if(g.canSee(victim.team,shooter)){
    c.blindUntil=0
    c.returnTargets??=new Map()
    c.returnTargets.set(shooter.rangeSquad,c.underFireUntil)
  }else c.blindUntil=g.time+7
}

// Stay on one visible firing line through a reload. A melee charge can
// interrupt it, but a rally point or a small shift of range cannot.
export function exchangeTarget(g,a,foes){
  const {u,company:c}=a
  if(!isShooter(u)||c.fortId||!a.supply.cartridges)return
  for(const [key,until] of c.returnTargets??[])if(g.time>=until)c.returnTargets.delete(key)
  // In three ranks and squares the first visible man may be a guard.
  const firing=b=>!b.u.retreating&&!b.u.fortReady&&b.group.some(m=>isShooter(m)&&!isMelee(m))
  const locked=foes.find(b=>b.company.key===c.exchange&&firing(b))
  if(locked&&(c.returnTargets?.has(c.exchange)||g.time<c.exchangeUntil&&distance(a,locked)<u.range+8))return locked
  const attackers=foes.filter(b=>c.returnTargets?.has(b.company.key)&&firing(b))
  if(attackers.length)return attackers.sort((b,d)=>distance(a,b)-distance(a,d))[0]
  // Attack-move may make contact on one wing before the two centres
  // reach sight range. Keep a working firing solution on that company.
  const pack=a.group.find(m=>m.rangeAttack)?.rangeAttack
  if(pack)return foes.find(b=>firing(b)&&b.group.some(t=>pack.members.includes(t.id))&&
    a.group.some(m=>g.canFireFrom(m,m,b.group,0)))
}

export function returnFire(g,a,enemy){
  const {group,company:c,u}=a,key=enemy.company.key
  if(c.exchange!==key||g.time>=c.exchangeUntil){
    c.exchange=key;c.exchangeUntil=g.time+10
  }
  // Focused attack pivots the files towards the shooter. Men with a
  // clear shot return fire first and take up their posts while reloading.
  if(c.formation)g.form(group,null,false)
  g.setBayonets(group,false)
  const pack=group.find(m=>m.rangeAttack)?.rangeAttack
  const same=pack&&enemy.group.some(t=>pack.members.includes(t.id))
  const pinned=!u.rangeRoom&&group.every(m=>m.rangeCover)&&
    group.filter(m=>g.canFireFrom(m,m,enemy.group,0)).length<group.length*.5
  if(!same||u.rangePatrol||pinned){
    if(pinned)for(const m of group)g.clearOrder(m)
    const mark=enemy.group.reduce((b,m)=>distance(a,m)<distance(a,b)?m:b)
    g.orderSquads([u.id],mark.x,mark.z,mark.id,'attack',null,null,u.team)
  }
  c.focus=key;c.destination=null;c.columnAt=g.time+8
  for(const m of group)if(m.rangeAttack)m.rangeAttack.returnFire=true
}

// Once the rifles have fired, make a single bound away from the enemy.
// Keep the destination through a reload, even if the shooter goes out of
// sight. A fresh order every decision tick would send them across the map.
export function rifleTactics(g,a,enemy,foes){
  const {u,company:c,group}=a
  if(c.fortId||c.woodwork||c.claimGun||u.rangeRoom||u.rangeEnter||u.rangeCover||!a.supply.cartridges)return false
  const loading=group.filter(m=>m.cd>0&&Number.isFinite(m.rangeLastShot)).length
  if(loading<group.length*.5)c.reloadPost=null
  if(c.reloadPost){
    if(!group.some(m=>m.task==='move')&&!u.ambush&&!ambushError(g,group))toggleAmbush(g,group)
    return true
  }
  if(!enemy||enemy.u.retreating||enemy.u.support)return false
  const gap=distance(a,enemy)
  if(loading>=group.length*.7){
    if(gap>34||group.some(m=>m.windup>0))return false
    const away=bearing(enemy,a),nav=g.navigation(u)
    let best=null,score=-Infinity
    for(const turn of [0,.55,-.55,1,-1]){
      const p=offset(a,away+turn,0,Math.min(19,Math.max(8,34-gap)))
      if(!nav.free(p.x,p.z)||!nav.line(a.x,a.z,p.x,p.z))continue
      const clearance=Math.min(distance(p,enemy),...foes.map(b=>distance(p,b)))
      if(clearance<Math.min(20,gap+2))continue
      const value=clearance+(g.map.inForest(p.x,p.z)?6:0)-distance(p,g.camps[u.team])*.16
      if(value>score){score=value;best=p}
    }
    if(best){
      c.reloadPost=best
      c.destination=c.focus=null
      g.orderSquads([u.id],best.x,best.z,null,'move',null,away+Math.PI,u.team)
      return true
    }
    return false
  }
  // Stalk from an existing grove, without interrupting an opening shot.
  if(!u.ambush&&(gap>u.range+2||group.some(m=>m.windup>0)||ambushError(g,group)))return false
  const mark=enemy.group.find(t=>group.some(m=>m.cd<=0&&g.canHit(m,t)))
  if(!mark)return false
  if(!u.ambush)toggleAmbush(g,group)
  if(!group.some(m=>m.rangeAttack))g.orderSquads([u.id],mark.x,mark.z,mark.id,'attack',null,null,u.team)
  return true
}

// With no spotted target or no powder, break contact in the direction
// of our own camp. Do not infer an invisible shooter's position.
export function breakContact(g,a,enemy){
  const {company:c,u}=a,home=g.camps[u.team],d=distance(a,home)
  if(!(c.underFireUntil>g.time)||c.fortId||u.rangeRoom||!home.hp||d<=CAMP_RADIUS||
     !enemy&&!(c.blindUntil>g.time)||
     enemy&&(g.stock[u.team].ammo>=1||distance(a,enemy)<=9)){
    c.fallbackUntil=0
    return false
  }
  if(!(c.fallbackUntil>g.time)){
    if(c.formation==='column')g.form(a.group,null,false)
    const p=offset(a,bearing(a,home),0,Math.min(14,d-9))
    const to=g.navigation(u).project(p.x,p.z,u)??home
    c.fallbackUntil=g.time+7
    c.focus=c.destination=null
    g.orderSquads([u.id],to.x,to.z,null,'move',null,null,u.team)
  }
  return true
}
