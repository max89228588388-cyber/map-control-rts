import {bearing,distance,offset} from './range-tactics.js'
import {GRENADE,launchGrenade} from './range-grenade.js'
import {CAMP_RADIUS,replacement,spend} from './control-rules.js'

export const REDOUBT_DELAY=20,REBUILD_DELAY=60

// The fixed garrison shares the fort's hitbox. It has no mobile company,
// upkeep, selection, hospital patients, capture power or victory condition.
export function createRedoubts(g){
  if(g.map.practice)return []
  const forts=[]
  for(const camp of g.camps)for(const forward of [13,-13])for(const side of [-13,13]){
    const p=offset(camp,camp.gateAngle,side,forward),angle=bearing(camp,p)
    const n=forts.length,team=camp.team,rangeSquad=team+':redoubt:'+n
    const b={...p,team,angle,rangeSquad,id:-200-n,type:'redoubt',kind:'building',radius:3.7,
      hp:900,maxHp:900,range:29,guards:[],nextScan:0,nextGrenade:0,replaceAt:0,loss:0}
    for(let i=0;i<9;i++){
      const pike=i>=6
      const seat=offset(p,angle,(i%3-1)*1.56,Math.floor(i/3)*1.49-1.45)
      const hp=pike?100:84,attackRecovery=pike?1.85:4.9
      b.guards.push({...seat,team,angle,rangeSquad,id:700000+n*10+i,type:pike?'pikeman':'musketeer',
        variant:pike?'veteran':'grenadier',look:'next',kind:'unit',rank:0,radius:.36,
        hp,maxHp:hp,range:pike?5:b.range,accuracy:.83,damage:pike?35:30,attackRecovery,
        anim:'idle',task:'idle',speed:0,windup:0,cd:i*.09,rangeLastShot:-100})
    }
    forts.push(b)
    g.byId.set(b.id,b)
  }
  return forts
}

export function hitRedoubt(g,b,source,damage){
  b.hp=Math.max(0,b.hp-damage)
  b.repairAt=g.time+(b.hp?REDOUBT_DELAY:REBUILD_DELAY)
  g.event('hit',b,{team:source.team,entityType:source.type,amount:damage})
  if(!b.hp){
    for(const u of b.guards)u.hp=0
    g.byId.delete(b.id)
    g.dirty=true
    g.event('death',b)
    g.notice(b.team,'Редут штаба разрушен · восстановление после отхода врага',true)
    return
  }
  b.loss+=damage
  while(b.loss>=90){
    b.loss-=90
    const origin=source.origin??source
    const man=b.guards.filter(u=>u.hp>0).sort((a,c)=>distance(a,origin)-distance(c,origin))[0]
    if(!man)break
    if(b.guards.every(u=>u.hp>0))b.replaceAt=g.time+4
    man.hp=0
  }
}

function repairRedoubt(g,b){
  if(b.hp>=b.maxHp||!g.camps[b.team].hp||g.time<(b.repairAt??0))return
  if(g.units.some(u=>u.hp&&!u.abandoned&&u.team===1-b.team&&distance(u,b)<b.range))return
  if(!b.hp){
    // Ruins remain traversable until there is room to rebuild. Guards
    // return via the normal paid replacement queue, never for free.
    if(g.units.some(u=>u.hp&&distance(u,b)<b.radius+u.radius+.6)||
      g.fleches.some(f=>distance(f,b)<b.radius+9))return
    b.hp=b.maxHp*.25;b.loss=0;b.replaceAt=g.time
    g.byId.set(b.id,b);g.dirty=true
    g.notice(b.team,'Редут у штаба восстановлен · пополняем гарнизон')
  }else b.hp=Math.min(b.maxHp,b.hp+15)
  b.repairAt=g.time+1
}

// Only reserve resources for replacements which are due. Hospital
// reunions are free and still proceed when a fort is short of equipment.
export function reinforceRedoubts(g){
  const reserved=[new Set(),new Set()]
  for(const b of g.redoubts){
    repairRedoubt(g,b)
    if(!b.hp||!g.camps[b.team].hp||g.time<b.replaceAt)continue
    const u=b.guards.find(v=>!v.hp)
    if(!u)continue
    const cost=replacement(u.type==='pikeman'?'pikeman':'grenadier')
    if(!spend(g.stock[b.team],cost)){
      for(const k in cost)if(g.stock[b.team][k]<cost[k])reserved[b.team].add(k)
      continue
    }
    b.replaceAt=g.time+4
    Object.assign(u,{hp:u.maxHp,angle:b.angle,anim:'idle',cd:1,windup:0,grenadeThrow:null,rangeLastShot:-100})
  }
  return reserved
}

function throwAtCluster(g,b,targets){
  if(g.time<b.nextGrenade||g.stock[b.team].ammo<6)return
  for(const t of targets){
    if(distance(b,t)<8||distance(b,t)>GRENADE.range||t.retreating)continue
    if(targets.filter(m=>distance(t,m)<GRENADE.radius).length<3)continue
    if(g.units.some(m=>m.team===b.team&&m.hp>0&&distance(m,t)<GRENADE.radius+1))continue
    if(g.camps[b.team].hp&&distance(g.camps[b.team],t)<=g.camps[b.team].radius+1)continue
    if(g.redoubts.some(m=>m.team===b.team&&m.hp>0&&distance(m,t)<=m.radius+1))continue
    const u=b.guards.find(m=>m.hp>0&&m.variant==='grenadier'&&!m.windup&&distance(m,t)<=GRENADE.range)
    if(!u||!g.payShot(u,6))continue
    u.angle=bearing(u,t)
    launchGrenade(g,u,t)
    u.cd=1.45
    b.nextGrenade=g.time+30
    break
  }
}

export function defendRedoubts(g,dt){
  for(const b of g.redoubts){
    if(!b.hp||!g.camps[b.team].hp&&!g.units.some(u=>u.team===b.team&&u.hp&&!u.abandoned))continue
    for(const u of b.guards)if(u.hp){
      if(u.grenadeThrow&&g.time>u.grenadeThrow.release+GRENADE.recovery)u.grenadeThrow=null
      u.cd=Math.max(0,u.cd-dt)
      if(!u.windup){if(u.cd<u.attackRecovery-.45)u.anim='idle';continue}
      u.windup=Math.max(0,u.windup-dt)
      if(u.windup)continue
      const t=g.get(u.aim)
      if(t?.hp>0&&t.team===1-b.team&&g.canHit(u,t)){
        u.angle=bearing(u,t)
        // Rapid fire into the camp costs the same powder per shot.
        // A prolonged assault can exhaust the defenders' common stock.
        if(u.variant==='grenadier'){
          const camp=g.camps[b.team],breach=camp.hp>0&&distance(t,camp)<=CAMP_RADIUS
          u.attackRecovery=breach?3.4:4.9
          u.damage=breach?36:30
        }
        g.strike(u,t)
        u.cd=u.attackRecovery
      }
    }
    if(g.time<b.nextScan)continue
    b.nextScan=g.time+.2
    const targets=g.units.filter(t=>t.team===1-b.team&&t.hp>0&&!t.abandoned&&!t.crew&&
      distance(t,b)<b.range+4&&g.canSee(b.team,t))
    if(!targets.length)continue
    const score=t=>distance(b,t)+(t.retreating?40:0)+(t.support?15:0)
    targets.sort((a,c)=>score(a)-score(c))
    throwAtCluster(g,b,targets)
    const assigned=new Set()
    for(const u of b.guards){
      if(!u.hp||u.windup||u.cd||u.grenadeThrow||!g.canEngage(u))continue
      const can=t=>g.canHit(u,t)
      const t=targets.find(m=>!assigned.has(m.id)&&can(m))??targets.find(can)
      if(!t)continue
      assigned.add(t.id)
      u.aim=t.id;u.angle=bearing(u,t);u.windup=.29;u.anim='attack'
    }
  }
}
