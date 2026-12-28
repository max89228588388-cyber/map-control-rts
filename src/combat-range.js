import {GUN,initPiece,phase,stepPiece,batteryOrder,impact,batteryCrew,pieces,posts} from './battery.js'
import {GRENADE,evadeGrenade} from './range-grenade.js'
import {positionCrew,livingCrew} from './range-crew.js'
import {bearing,centre,deployment,firingLine,inGunArc,isMelee,isShooter,offset,reachFrom,squads} from './range-tactics.js'
import {Game} from './sim.js'
import {RIFLE,rifleAim} from './range-reload.js'
import {bayonetOptions,meleeAim,meleeDamage,meleePace,occupiedTargets,openRifle,pairOpponents} from './range-melee.js'
import {clamp} from './map.js'
import {buildingBetween,coverAlong,coverFacing,coverPoint,coverSide,crosses,inBox} from './cover-geometry.js'
import {leaveHouse,wallDistance} from './control-shelters.js'

export const RANGE_TITLE='Боевой полигон'
export const RANGE_SQUAD_SIZE=8
export const RANGE_BODY_LIFETIME=60
export const RANGE_DEFENCE_LEASH=4.6
const CONTACT_DEPTH=32, CONTACT_WIDTH=15
const DUEL_ROW=[0,-1.4,1.4,-2.8,2.8,-4.2,4.2,-6,6,-8,8,-10,10,-12,12]
export const RANGE_ACCURACY=.72
export const AMBUSH_ACCURACY=.18
export function shotAccuracy(u,target,range=u.range){
  const limit=range+target.radius, ratio=dist(u,target)/limit
  const base=clamp((u.accuracy??RANGE_ACCURACY)+.12-.46*ratio**1.32,.16,.92)
  return u.ambush||u.ambushShot?Math.min(.99,base+AMBUSH_ACCURACY):base
}
export const RANGE_GUN_BLAST_RADIUS=GUN.blast
export function gunRoundPoint(shot,ground,p){
  const {origin:o,targetX:tx,targetZ:tz}=shot
  const x=o.x+(tx-o.x)*p,z=o.z+(tz-o.z)*p
  const end=ground(tx,tz)+.13, parabola=4*p*(1-p)
  if(shot.charge==='skip')return {x,z,y:ground(x,z)+.14+(1-p)*.88+.62*Math.abs(Math.sin(p*Math.PI*3))}
  const arc=shot.charge==='grape'?.12:2.2+dist(o,{x:tx,z:tz})*.044
  return {x,z,y:Math.max(ground(x,z)+.13,o.y+(end-o.y)*p+arc*parabola)}
}
const box=(id,name,x,z,w,d,protection,height,stance)=>({id,name,x,z,w,d,protection,height,stance})
export const RANGE_COVER=Object.freeze([
  box('fallen','Упавшее дерево',80,57,.98,11.8,.62,.73,'kneel'),
  box('bank','Земляной вал',80,76,2.7,13,.45,1.40,'stand'),
  box('house','Каменный дом',80,95,5.6,5.6,.38,4.3,'stand'),
  ...[68,92].flatMap(x=>[
    box('rocks'+x,'Валуны',x,50,1.8,9.6,.4,1.24,'kneel'),
    box('fence'+x,'Изгородь',x,65,.62,10,.68,1.04,'stand'),
    box('trees'+x,'Молодые деревья',x,81,1.38,9,.76,3.3,'kneel')
  ])
].map(Object.freeze))
const house=RANGE_COVER[2], standOff=3
const practiceCover=RANGE_COVER.slice(0,3)
const alive=e=>e&&e.hp>0
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
export function coverAt(x,z){return RANGE_COVER.find(c=>inBox(x,z,c,.65))}
export const ASSAULT_HILL=Object.freeze({x:80,z:57,rx:25,rz:19,height:5.2})
const smooth=t=>{const q=clamp(t,0,1);return q*q*(3-2*q)}
export function hillHeight(x,z){
  const p=ASSAULT_HILL,r=Math.hypot((x-p.x)/p.rx,(z-p.z)/p.rz)
  return p.height*(1-smooth((r-.18)/.82))
}
export const RANGE_DAGGER_DAMAGE=4
// How far from his post a pikeman reads a fight beside him and comes to it.
const PIKE_SUPPORT=7
const DAGGER_REACH=1.86,DAGGER_WINDUP=.32,DAGGER_RECOVERY=.92
// Terrain height is shared with rendering; only positive slope slows the
// current path segment, not flat terrain, the crest, or downhill movement.
export function uphillSpeed(ground,x,z,dx,dz){
  const len=Math.hypot(dx,dz)
  if(len<1e-6)return 1
  const probe=Math.min(.85,len)
  const slope=(ground(x+dx*probe/len,z+dz*probe/len)-ground(x,z))/probe
  return 1-Math.min(.46,Math.max(0,slope-.025)*1.85)
}
export function occupiedStance(u){
  if((u.ambush||u.ambushShot)&&!u.rangeDaggerTarget&&u.task!=='move')return 'kneel'
  if(u.type!=='musketeer'||u.bayonet||u.rangeRoom||u.rangeDaggerTarget||u.task==='move'||u.rangeCover?.slot.row!==0||u.rangeCover.slot.protectedSlot===false)return 'stand'
  return u.rangeCover.group.cover.stance
}
export function terrainBlocks(source,target,ground){
  const d=dist(source,target),steps=Math.ceil(d*2.1)
  if(steps<3)return false
  const ey=p=>p.type==='rider'?2.03:p.type==='fieldgun'?1.06:(p.stance??occupiedStance(p))==='kneel'?.96:1.48
  const a=ground(source.x,source.z)+ey(source),b=ground(target.x,target.z)+ey(target)
  for(let i=1;i<steps;i++){
    const k=i/steps,x=source.x+(target.x-source.x)*k,z=source.z+(target.z-source.z)*k
    if(ground(x,z)>a+(b-a)*k-.035)return true
  }
  return false
}
export function firingLane(source,target,ground=null,cover=RANGE_COVER,houses=null){
  if(ground&&terrainBlocks(source,target,ground))return {blocked:true,multiplier:0,surface:'earth'}
  if(buildingBetween(houses,source,target))return {blocked:true,multiplier:0,surface:'stone'}
  const room=target.rangeRoom
  if(!source.rangeRoom&&!room&&cover.includes(house)&&crosses(source,target,house))return {blocked:true,multiplier:0}
  if(room){
    const inside=houses?.find(c=>c.id===room)??house
    return {blocked:false,multiplier:inside.protection,surface:inside.style==='barn'?'wood':'stone'}
  }
  const screen=cover.find(c=>{
    if(c.directional){
      if(Math.abs(coverSide(c,target.x,target.z))>c.w/2+1.65||
        Math.abs(coverAlong(c,target.x,target.z))>c.d/2-.4)return false
      if(target.rangeCover?.group.cover.id===c.id&&target.rangeCover.slot.protectedSlot===false)return false
      return crosses(source,target,c)
    }
    return c!==house&&inBox(target.x,target.z,c,c.id==='fallen'||c.id.startsWith('bank')?7:3.8)&&crosses(source,target,c)
  })
  const surface=!screen?'cloth':screen.id.startsWith('bank')?'earth':screen.id.startsWith('rocks')?'stone':screen.id.startsWith('trees')?'tree':'wood'
  return {blocked:false,multiplier:screen?.protection??1,surface}
}

// A meeting engagement fields two equal armies. The older exercises retain
// their individual starting positions, including the isolated pike assault.
export function makeCombatRange(scenario='free',blue='musketeer'){
  const presets={free:[60,100,70],open:[70,90,40],fallen:[73,93,57],bank:[72,92,76],defence:[70,92,40],reserve:[74,99.2,76],continue:[70,92,40]}
  const [from,to,z]=presets[scenario]??presets.free
  const hill=scenario==='hill', battle=scenario==='battle', relief=hill||battle
  const cover=battle?RANGE_COVER:practiceCover
  const ground=(x,z)=>.17*Math.sin(x*.12)*Math.cos(z*.09)+.3*Math.exp(-((x-111)**2+(z-96)**2)/240)+(hill?hillHeight(x,z):battle?.66*hillHeight(x,z):0)
  const units=[], foot=(team,x,z)=>({type:team?'musketeer':blue,team,x,z}),
    pikes=(team,x,z,dx=1.25,dz=1.45)=>{for(let i=0;i<RANGE_SQUAD_SIZE;i++)units.push({type:'pikeman',team,x:x+Math.floor(i/4)*dx,z:z+(i%4-1.5)*dz})},
    both=hill&&blue==='musketeer'
  for(const team of [0,1]){
    if(battle){
      const sign=team?1:-1
      for(const [role,depth,centreZ] of [['jaeger',24,51],['musketeer',24,62],['grenadier',24,73],['pikeman',20,83]]){
        for(let i=0;i<RANGE_SQUAD_SIZE;i++){
          const man={type:role==='pikeman'?role:'musketeer',team,x:80+sign*depth,z:centreZ+(i-3.5)*1.14}
          if(role==='jaeger'||role==='grenadier')man.variant=role
          units.push(man)
        }
      }
      // Fixed batteries in the encounter must be able to exchange fire
      // across the valley even if only the outermost crews survive.
      for(const p of posts({x:80+sign*29,z:75.5},-sign*Math.PI/2))units.push({type:'fieldgun',team,x:p.x,z:p.z})
    }else if(hill){
      if(team){
        for(let i=0;i<RANGE_SQUAD_SIZE;i++)units.push(foot(1,83.3+Math.floor(i/4)*1.15,57+(i%4-1.5)*1.32))
        // The reserve on the crest, behind the log the musketeers hold.
        if(both)pikes(1,83.2,57,1.2,1.32)
      }else{
        for(let i=0;i<RANGE_SQUAD_SIZE;i++)units.push(foot(0,57+Math.floor(i/4)*1.25,59+(i%4-1.5)*1.45))
        // On the musketeers' northern flank, clear of the gun.
        if(both)pikes(0,57,65.5)
        for(const p of posts({x:54,z:45},Math.PI/2))units.push({type:'fieldgun',team:0,x:p.x,z:p.z})
      }
    }else if(scenario==='continue'){
      const front=team?to:from, back=front+(team?6:-6)
      units.push(foot(team,front,z))
      for(const offset of [-1.5,0,1.5])units.push(foot(team,back,z+offset))
    }else for(let i=0;i<RANGE_SQUAD_SIZE;i++){
      const column=i%4-1.5,row=Math.floor(i/4)-.5
      units.push(foot(team,(team?to:from)+row*(scenario==='defence'&&!team?5.6:1.28),z+column*1.45))
    }
  }
  // Append both extra squads after both original armies to preserve existing actor IDs.
  if(both)for(let i=0;i<RANGE_SQUAD_SIZE;i++){
    units.push({...foot(0,56.5+Math.floor(i/4)*1.25,52.75+(i%4-1.5)*1.32),variant:'jaeger'})
  }
  // The grenadiers form a second line behind the blue musketeers.
  if(both)for(let i=0;i<RANGE_SQUAD_SIZE;i++){
    units.push({...foot(0,51.5+Math.floor(i/4)*1.25,59+(i%4-1.5)*1.45),variant:'grenadier'})
  }
  return {version:2,mission:0,range:true,scenario,hill,battle,relief,cover,width:160,height:140,
    region:{span:battle?51:hill?43:53,yaw:battle?.19:hill?.71:.15,water:[0x0d373b,0x4c8387]},
    home:battle?{x:80,z:68}:hill?{x:68,z:56}:{x:80,z:scenario==='free'?70:z+6},foe:battle?{x:104,z:66}:hill?{x:81,z:57}:{x:to,z},river:()=>500,halfWidth:()=>0,bank:()=>300,
    bridges:[],crossing:()=>undefined,blocked:(x,z)=>x<1||z<1||x>159||z>139||cover.some(c=>c!==house&&inBox(x,z,c)),
    ground,groundY:ground,travelFactor:relief?(x,z,dx,dz)=>uphillSpeed(ground,x,z,dx,dz):null,
    roads:battle?[[[75,8],[71,35],[74,53],[74,63],[80,66],[85,68],[86,85],[82,91],[72,102],[75,134]]]:[],
    nodes:[],units,
    buildings:[{type:'house',team:0,x:house.x,z:house.z,level:1,radius:2.6}]}
}

export class CombatRange extends Game{
  constructor(scenario='free',random=Math.random,blue='musketeer',map=null){
    super(map??makeCombatRange(scenario,blue))
    this.grenadeReadyAt=new Map()
    this.rangeBodies=[]
    this.rangeDefence=[null,null]
    this.exchange=null
    this.firstSalvo=[null,null]
    this.reformations=0
    if(scenario==='continue')for(const u of this.units)if(u.x===70||u.x===92)u.hp=18
    this.coverGroups=[]
    this.closeSquads=new Set()
    this.scanRangeAt=0
    this.random=random
    this.misses=[0,0]
    this.replacements=0
    // Game recruits the map roster in order and only copies the base unit stats.
    for(const [i,u] of this.units.entries()){
      const variant=this.map.units[i].variant
      if(variant)u.variant=variant
      u.rangeSquad=u.team+':'+(variant??u.type)
      u.start={x:u.x,z:u.z}
      u.angle=u.team?-Math.PI/2:Math.PI/2
      if(u.type==='musketeer'){
        u.accuracy=RANGE_ACCURACY
        if(variant==='jaeger')Object.assign(u,RIFLE)
        if(variant==='grenadier')Object.assign(u,{range:20,accuracy:.67,damage:24,hp:84,maxHp:84})
        u.look='next'
      }
      if(u.type==='pikeman'){
        u.look='next'
        u.variant='veteran'
      }
      if(u.type==='fieldgun'){u.rangeLastShot=-Infinity;u.rangeFacing=u.angle}
    }
    this.gunPads=[]
    this.guns=this.units.filter(u=>u.type==='fieldgun')
    for(const gun of this.guns){
      initPiece(gun,gun.rangeSquad,this.guns.filter(m=>m.team===gun.team).indexOf(gun),1)
      gun.crew=Array.from({length:GUN.men},()=>{
        const man=this.addUnit('gunner',gun.team,gun.x,gun.z)
        return Object.assign(man,{start:gun.start,parentId:gun.id,rangeSquad:gun.rangeSquad})
      })
      positionCrew(gun,this.time,0)
    }
    this.rangeInitial=[0,1].map(team=>this.units.filter(u=>u.team===team).length)
    if(this.map.hill){
      const log=RANGE_COVER[0], reds=this.units.filter(u=>u.team&&u.type==='musketeer')
      const layout=this.coverLayout(reds.map(u=>u.id),log.x+1,log.z,log.id,reds)
      const group={cover:log,side:1,team:1,slots:layout.points.map(p=>({...p,id:null}))}
      this.coverGroups.push(group)
      for(let i=0;i<layout.points.length;i++){
        const u=this.get(layout.points[i].id),p=group.slots[i]
        this.claimCover(u,group,p)
        u.x=p.x;u.z=p.z;u.angle=-Math.PI/2
        this.assign(u,'idle')
      }
      // The pikemen face the blue side like the musketeers in front of them.
      for(const u of this.units)if(u.team&&u.type==='pikeman')u.angle=-Math.PI/2
    }
    this.shots=[0,0]
    this.hits=[0,0]
    this.covered=[0,0]
    this.rangeResult=''
    this.redAdvance=this.map.battle&&!this.map.control
    this.redRetreat=false
    this.nextTactics=0
    if(scenario==='reserve'){
      const blue=this.units.filter(u=>!u.team)
      this.order(blue.map(u=>u.id),80,76,null,'auto','bank')
      for(const u of blue)if(u.rangeCover){
        const p=u.rangeCover.slot
        u.x=p.x;u.z=p.z
        this.assign(u,'idle')
      }
      // An already wounded front rank gives this scenario a quick chance
      // of demonstrating the reserve mechanic without scripted casualties.
      for(const u of blue)if(u.rangeCover?.slot.row===0)u.hp=Math.min(u.hp,19)
    }
  }
  checkObjectives(){this.objectives=[]}
  canSee(team,target){return true}
  lane(a,b){return firingLane(a,b,this.map.relief?this.map.groundY:null,this.map.cover,this.map.houses)}
  combatReach(u,target){return reachFrom(this.map,u,u,target)}
  canTarget(u,t){return true}
  canHit(u,t){
    return dist(u,t)<=this.combatReach(u,t)+t.radius&&this.canTarget(u,t)&&this.canSee(u.team,t)&&!this.lane(u,t).blocked
  }
  setAdvance(){
    this.haltExchange()
    this.redAdvance=!this.redAdvance
    this.redRetreat=false
    this.resetDefence(1)
    this.nextTactics=0
    for(const u of this.units)if(u.team&&alive(u)&&!u.parentId){
      this.clearOrder(u,!this.redAdvance)
      if(this.map.relief)continue
      if(this.redAdvance)this.vacateCover(u)
      u.homeX=u.x;u.homeZ=u.z
      this.assign(u,this.redAdvance?'patrol':'idle',null,this.map.units[0].x,this.map.units[0].z)
    }
  }
  retreatEnemy(){
    this.haltExchange()
    this.redAdvance=false
    this.redRetreat=true
    this.resetDefence(1)
    const reds=this.units.filter(u=>u.team&&alive(u)&&!u.parentId)
    if(!reds.length)return
    for(const u of reds)this.clearOrder(u)
    const x=Math.min(146,Math.max(...reds.map(u=>u.x))+32)
    const z=reds.reduce((sum,u)=>sum+u.z,0)/reds.length
    for(const p of deployment(this,reds,x,z,-Math.PI/2)){
      const u=this.get(p.id)
      u.rangeFacing=p.angle
      this.assign(u,'move',null,p.x,p.z)
    }
    for(const u of reds){u.homeX=u.goalX;u.homeZ=u.goalZ}
  }
  coverLayout(ids,x,z,coverId=null,units=this.selected(ids)){
    if(!Number.isFinite(x+z))return null
    const squad=units.filter(u=>u.kind==='unit'&&(u.type==='musketeer'||u.type==='pikeman'))
    if(!squad.length||squad.some(u=>u.formation))return null
    const near=coverId?this.map.cover.find(c=>c.id===coverId):this.map.cover.find(c=>inBox(x,z,c,this.map.battle?2:2.9))
    if(!near||near===house&&squad.some(isMelee))return null
    const center=centre(squad),cursor=coverSide(near,x,z)
    const cursorSide=Math.abs(cursor)>.38?Math.sign(cursor):(coverSide(near,center.x,center.z)<0?-1:1)
    const side=near===house?-1:cursorSide
    const direction=p=>side*coverSide(near,p.x,p.z)
    const along=p=>coverAlong(near,p.x,p.z)
    // The closest rank takes the protected slots, with another rank directly
    // behind it. A geometrically short cover object never promises 8 firing seats.
    const sorted=squad.slice().sort((a,b)=>direction(a)-direction(b)||a.id-b.id)
    const capacity=near===house?4:this.map.battle?8:this.map.hill&&near.id==='fallen'?8:Math.min(5,Math.floor((near.d-2)/1.38))
    const existing=this.coverGroups.flatMap(g=>g.slots).filter(p=>p.id&&!ids.includes(p.id))
    const desired=[]
    for(let row=0;row*capacity<sorted.length;row++){
      const group=sorted.slice(row*capacity,(row+1)*capacity).sort((a,b)=>along(a)-along(b)||a.id-b.id)
      for(const [j,u] of group.entries()){
        const offset=(j-(group.length-1)/2)*(near===house?1.16:this.map.battle?1.1:1.38)
        const shoulder=near===house?1.25:this.map.battle?.82:near.stance==='kneel'?.53:.68
        const aim=coverPoint(near,side*(near.w/2+shoulder+row*2.90),offset)
        const p=this.nav.project(aim.x,aim.z,u)
        if(!p||dist(p,aim)>.65||[...desired,...existing].some(q=>dist(q,p)<.96))continue
        const foe=this.units.reduce((best,e)=>e.team!==u.team&&alive(e)&&(!best||dist(p,e)<dist(p,best))&&this.canSee(u.team,e)?e:best,null)
        const strength=near===house?house.protection:foe?this.lane(foe,p).multiplier:near.protection
        const i=row*capacity+j
        desired.push({id:u.id,x:p.x,z:p.z,slot:i,row,strength,type:u.type,rangeCover:{group:{cover:near},slot:{row}},
          roomX:house.x+(row===0?1.5:-1.4),roomZ:house.z+(j-(group.length-1)/2)*.91})
      }
    }
    // Units without a valid preview position keep their place; never send the
    // remainder of a group to the collision centre of a cover object.
    return {cover:near,points:desired,side}
  }
  vacateCover(u){
    if(!u.rangeCover)return
    if(u.rangeCover.slot.id===u.id)u.rangeCover.slot.id=null
    u.rangeCover=null
    u.rangePost=null;u.rangeFacing=null
  }
  claimCover(u,group,slot){
    this.vacateCover(u)
    slot.id=u.id
    u.rangePost=slot
    u.rangeCover={group,slot}
    u.rangeFacing=coverFacing(group.cover,group.side)
    if(u.rangeRoom&&group.cover===house){
      u.x=u.homeX=slot.roomX;u.z=u.homeZ=slot.roomZ
      this.assign(u,'idle')
      return
    }
    this.assign(u,'move',null,slot.x,slot.z)
    u.homeX=slot.x;u.homeZ=slot.z
    if(group.cover===house||group.cover.indoor)u.rangeEnter=slot
  }
  canFireFrom(p,u,opponents,margin=.08){
    const source=p.type?p:{...p,type:u.type}
    return opponents.some(t=>dist(p,t)<=reachFrom(this.map,u,p,t)+t.radius-margin&&this.canSee(u.team,t)&&!this.lane(source,t).blocked)
  }
  fillCoverGaps(){
    this.coverGroups=this.coverGroups.filter(g=>g.slots.some(p=>alive(this.get(p.id))))
    for(const group of this.coverGroups){
      if(group.cover.indoor||group.cover.directional)continue
      const enemies=this.units.filter(e=>alive(e)&&e.team!==group.team)
      for(const slot of group.slots.filter(p=>!alive(this.get(p.id))&&p.row===0)){
        const indoor=group.cover===house
        const p=indoor?{x:slot.roomX,z:slot.roomZ,rangeRoom:true,type:'musketeer'}:slot
        const held=this.units.some(e=>alive(e)&&!e.rangeRoom&&dist(e,p)<.87)
        if(!indoor&&held)continue
        const reserves=group.slots.map(s=>this.get(s.id)).filter(u=>u&&alive(u)&&u.task==='idle'&&!u.rangeEnter&&u.rangeCover?.slot.row>0&&
          !this.canFireFrom(u,u,enemies)&&this.canFireFrom(p,u,enemies)&&
          (indoor||this.nav.line(u.x,u.z,p.x,p.z))).sort((a,b)=>dist(a,p)-dist(b,p)||a.id-b.id)
        const replacement=reserves[0]
        if(replacement){
          this.claimCover(replacement,group,slot)
          if(indoor)this.replacements++
          else replacement.rangeCover.pendingReplacement=true
        }
      }
    }
  }
  squadSelection(ids){
    const squads=new Set(this.selected(ids).filter(u=>u.kind==='unit').map(u=>u.rangeSquad))
    return this.units.filter(u=>!u.team&&!u.parentId&&alive(u)&&squads.has(u.rangeSquad)).map(u=>u.id)
  }
  // One click on cover seats one squad. Other selected squads form up behind
  // it, each retaining its own frontage. Dragging always sets a free angle.
  previewOrder(ids,x,z,coverId=null,facing=null,mode='auto',team=0){
    const units=this.selected(ids,team).filter(u=>u.kind==='unit').filter(u=>!u.crew)
    let layout=null
    if(mode==='auto'&&facing==null){
      for(const group of squads(units)){
        layout=this.coverLayout(group.map(u=>u.id),x,z,coverId,group)
        if(layout?.points.length===group.length)break
        layout=null
      }
    }
    const rest=layout?units.filter(u=>!layout.points.some(p=>p.id===u.id)):units
    if(layout){
      facing=coverFacing(layout.cover,layout.side)
      const behind=coverPoint(layout.cover,layout.side*(layout.cover.w/2+6))
      x=behind.x;z=behind.z
    }
    return {layout,points:deployment(this,rest,x,z,facing)}
  }
  orderSquads(ids,x,z,targetId=null,mode='auto',coverId=null,facing=null){
    this.order(this.squadSelection(ids),x,z,targetId,mode,coverId,facing)
  }
  startMarch(group){
    for(const u of group){u.rangeMarch=null;u.rangeCohesion=1}
    if(group.length<2)return
    const records=group.map(u=>({id:u.id,sx:u.x,sz:u.z,x:u.goalX,z:u.goalZ}))
    for(const u of group)u.rangeMarch=records
  }
  updateMarch(){
    const checked=new Set()
    this.closeSquads.clear()
    for(const u of this.units){
      if(u.hp>0&&u.rangeDaggerTarget!=null)this.closeSquads.add(u.rangeSquad)
      if(u.rangeMarch&&u.task!=='move'&&!u.rangeSlot)u.rangeMarch=null
      u.rangeCohesion=1
    }
    for(const u of this.units)if(u.rangeMarch&&!checked.has(u.rangeMarch)){
      checked.add(u.rangeMarch)
      const active=u.rangeMarch.map(r=>({r,a:this.get(r.id)})).filter(({r,a})=>alive(a)&&a.rangeMarch===u.rangeMarch&&(a.task==='move'||a.rangeSlot)&&
        (!Number.isFinite(a.lastStep)||this.time-a.lastStep<.65))
      const progress=active.map(({r,a})=>{
        if(!a.path?.length)return -dist(a,r)
        let left=0,prev=a
        for(const p of a.path){left+=dist(prev,p);prev=p}
        return -left
      })
      if(progress.length<2)continue
      const slowest=Math.min(...progress)
      for(const [i,{a}] of active.entries()){
        const lead=progress[i]-slowest
        if(lead>2.3)a.rangeCohesion=clamp(1-(lead-2.3)*.28,.54,1)
      }
    }
  }
  clearOrder(u,hold=false){
    u.dodgeUntil=0
    u.rangePost=u.rangeMarch=u.rangeAttack=u.rangeSlot=u.rangePatrol=null
    u.rangeCohesion=1;u.rangeHold=hold;u.rangeManual=!u.team
    u.rangeUnreachable=null;u.rangeRetryAt=0;u.bayonetWindup=null
    const interrupted=u.rangeEnter||u.rangeCover&&u.task==='move'
    u.rangeEnter=null
    if(u.rangeRoom&&!hold){
      const p=this.map.control?leaveHouse(this,u):this.nav.project(house.x-house.w/2-standOff,house.z+(u.id%4-1.5)*1.16,u)
      if(p){u.x=p.x;u.z=p.z}
      u.rangeRoom=null
    }
    if(!hold||interrupted)this.vacateCover(u)
    if(hold&&u.rangeCover)u.rangePost=u.rangeCover.slot
    u.rangeFacing=hold?u.rangeFacing??u.angle:null
    this.assign(u,'idle')
  }
  order(ids,x,z,targetId=null,mode='auto',coverId=null,facing=null,team=0){
    const target=this.get(targetId)
    if(target&&mode!=='stop'&&!this.canSee(team,target))return
    const attack=alive(target)&&!target.abandoned&&target.team===1-team&&
      (target.kind==='unit'||this.map.control&&(target.kind==='building'||target.wounded))&&mode!=='stop'
    const selected=this.selected(ids.map(id=>this.get(id)?.parentId??id),team).filter(u=>u.kind==='unit'&&!u.abandoned&&!u.towedBy)
    const guns=selected.filter(u=>u.crew)
    const units=selected.filter(u=>!u.crew)
    if(guns.length&&!this.rangeResult&&(mode==='stop'||Number.isFinite(x+z))){
      const error=batteryOrder(this,guns,x,z,target,mode,facing)
      if(!units.length)return error
    }
    if(!units.length||mode!=='stop'&&!Number.isFinite(x+z)||this.rangeResult)return
    this.haltExchange();this.resetDefence(team)
    const groups=squads(units)
    if(attack){
      for(const members of groups){
        // A focus-fire order within reach should not evict a garrison or
        // force a kneeling line to advance into the open.
        const anchored=members.every(u=>(u.ambush||u.rangeCover)&&u.task!=='move'&&!isMelee(u))&&
          (target.wounded||target.kind==='building'?members.some(u=>this.canHit(u,target)):this.units.some(t=>alive(t)&&t.rangeSquad===target.rangeSquad&&members.some(u=>this.canHit(u,t))))
        for(const u of members)this.clearOrder(u,anchored)
        this.beginAttack(members,target,anchored)
      }
      return
    }
    const plan=mode==='stop'?null:this.previewOrder(units.map(u=>u.id),x,z,coverId??(target?.type==='house'?'house':null),facing,mode,team)
    for(const u of units)this.clearOrder(u,mode==='stop')
    if(mode==='stop')return
    const {layout,points}=plan
    if(layout){
      const group={cover:layout.cover,side:layout.side,team,slots:layout.points.map(p=>({...p,id:null}))}
      this.coverGroups.push(group)
      for(const p of layout.points)this.claimCover(this.get(p.id),group,group.slots.find(s=>s.slot===p.slot))
    }
    for(const members of groups){
      const moving=[]
      for(const u of members){
        const p=points.find(q=>q.id===u.id)
        if(!p)continue
        if(p.front!=null)u.squareFacing=p.front
        u.rangeFacing=p.angle
        this.assign(u,'move',null,p.x,p.z)
        u.rangePost=p
        if(mode==='attack'){
          u.rangePatrol=p
          u.silent=false
        }
        u.homeX=p.x;u.homeZ=p.z
        moving.push(u)
      }
      if(mode==='attack'&&moving.length){
        // Keep each company's original destination even if casualties or a
        // change of formation require a new set of individual posts.
        const first=moving[0].rangePatrol
        const destination=first.destination??{...centre(moving.map(u=>u.rangePatrol)),angle:first.front??first.angle}
        for(const u of moving)u.rangePatrol.destination=destination
      }
      this.startMarch(moving)
    }
    if(mode==='attack')this.nextTactics=0
  }
  beginAttack(group,target,anchored=false){
    if(!group.length||group[0].type==='gunner')return
    const members=target.kind==='building'||target.wounded?[target.id]:this.units.filter(t=>t.team===target.team&&
      t.rangeSquad===target.rangeSquad&&alive(t)&&!t.crew).map(t=>t.id)
    const pack={members,anchor:target.id,anchored}
    const attackers=group.filter(u=>isMelee(u)&&!u.guard)
    const pairs=openRifle(target)&&attackers.length?pairOpponents(this,attackers,
      members.map(id=>this.get(id)).filter(t=>this.canSee(group[0].team,t))):null
    for(const u of group){
      if(!anchored){
        this.vacateCover(u)
        u.rangePost=u.rangeFacing=null
      }
      u.rangeMarch=u.rangeSlot=null
      u.silent=false;u.rangeHold=false;u.rangeAttack=pack;u.rangeUnreachable=null;u.rangeRetryAt=0
      this.assign(u,'attack',pairs?.get(u)??this.pickSquadTarget(u))
    }
    this.planAttack(group)
  }
  attackTargets(u){
    return u.rangeAttack.members.map(id=>this.get(id)).filter(t=>alive(t)&&!t.abandoned&&t.team!==u.team&&this.canSee(u.team,t)&&this.canTarget(u,t))
  }
  fleeing(from,t){
    const runner=this.get(t.parentId)??t
    return runner.retreating||runner.task==='move'&&runner.anim==='walk'&&
      (runner.x-from.x)*Math.sin(runner.angle)+(runner.z-from.z)*Math.cos(runner.angle)>0
  }
  planAttack(group){
    const first=group[0],pack=first.rangeAttack
    if(!isShooter(first)||first.variant==='jaeger'||pack.anchored||group.every(isMelee))return
    const targets=this.attackTargets(first)
    if(!targets.length)return
    pack.pursuit=first.variant==='reiter'&&targets.some(t=>this.fleeing(first,t))
    if(pack.pursuit){
      // A firing line planned at the previous position never catches a
      // retreating formation. Ride and fire independently until it stops.
      pack.aim=null
      for(const u of group)u.rangeMarch=u.rangeSlot=null
      return
    }
    const aim=centre(targets)
    if(pack.aim){
      const shooters=group.filter(u=>!u.guard)
      const ready=shooters.filter(u=>this.canFireFrom(u,u,targets,0)).length
      const stillForming=group.some(u=>u.rangeSlot&&dist(u,u.rangeSlot)>.32)
      if(ready===shooters.length&&(first.formation!=='ranks'||dist(aim,pack.aim)<4)||stillForming&&dist(aim,pack.aim)<4&&this.time<pack.deadline)return
      // Do not constantly re-form a line that is delivering fire. Replace a
      // failed firing solution when the target leaves or moves behind cover.
      if(!first.formation&&ready>=Math.ceil(group.length*.75)&&dist(aim,pack.aim)<3)return
      if(this.time<pack.replan)return
    }
    pack.aim=aim;pack.replan=this.time+1.1
    const line=firingLine(this,group,targets)
    pack.deadline=this.time+4+Math.max(0,...line.map(p=>dist(p,this.get(p.id))))/1.3
    pack.line=line
    pack.assembled=false;pack.firstReady=null
    for(const p of line){
      const u=this.get(p.id)
      u.rangeSlot=p;u.goalX=p.x;u.goalZ=p.z
      u.rangeFacing=p.angle
      u.path=null
    }
    this.startMarch(group)
  }
  setBayonets(group,fix){
    if(!group.some(m=>!!m.bayonet!==fix))return
    const options=bayonetOptions(this,group)
    if(options.ready.some(m=>!!m.bayonet!==fix))
      this.toggleBayonets([group[0].id],group[0].team,{...options,fix})
  }
  toggleBayonets(ids,team=0,options=null){
    if(this.rangeResult)return false
    const {ready,fix:enabled}=options??bayonetOptions(this,this.selected(this.squadSelection(ids,team),team))
    for(const group of squads(ready.filter(u=>!!u.bayonet!==enabled))){
      const enemy=this.get(group[0].targetId)
      this.event(enabled?'bayonetFix':'bayonetOff',group[0],centre(group))
      for(const u of group){
        u.bayonet=enabled;u.bayonetWindup=null
        u.rangeDaggerTarget=u.strikeId=u.focusId=null
        u.windup=u.scan=0
        u.bayonetNext=Math.max(this.time+.65,u.bayonetNext??0)
      }
      if(group[0].rangeAttack&&alive(enemy))this.beginAttack(group,enemy)
    }
    return enabled
  }
  pickSquadTarget(u){
    const pack=u.rangeAttack
    let targets=this.attackTargets(u)
    if(!targets.length)return null
    if(isMelee(u)&&!u.guard&&targets.every(openRifle)){
      const taken=occupiedTargets(this,u)
      const free=targets.filter(t=>!taken.has(t.id)&&t.id!==u.rangeUnreachable)
      if(free.length)targets=free
    }
    const reachable=targets.filter(t=>this.canHit(u,t))
    if(reachable.length)targets=reachable
    const loads=new Map()
    for(const a of this.units)if(a!==u&&a.team===u.team&&alive(a)&&a.task==='attack')
      loads.set(a.targetId,(loads.get(a.targetId)??0)+1)
    const anchor=targets.find(t=>t.id===pack.anchor)
    if(u.type==='fieldgun'&&targets.includes(anchor)&&!this.lane(u,anchor).blocked&&anchor.id!==u.rangeUnreachable)return anchor
    // An ordered musket volley used to scatter across both ranks of armoured
    // reiters. Let several muskets engage the same nearby rider, as on defence.
    const melee=isMelee(u),musket=!melee&&u.type==='musketeer'&&!u.variant
    const spread=t=>melee?4.8:musket&&t.variant==='reiter'?.45:1.8
    const cost=t=>dist(u,t)+(loads.get(t.id)??0)*spread(t)+
      ((u.type==='fieldgun'&&this.lane(u,t).blocked)?75:0)+(u.rangeUnreachable===t.id?50:0)+(anchor?dist(anchor,t)*.16:0)
    return targets.sort((a,b)=>cost(a)-cost(b)||a.id-b.id)[0]
  }
  trackSquadOrder(u){
    if(!u.rangeAttack)return
    const target=this.get(u.targetId)
    if(u.task==='attack'&&alive(target)&&!target.abandoned&&this.canSee(u.team,target)&&this.canTarget(u,target))return
    if(this.time<(u.rangeRetryAt||0))return
    const next=this.pickSquadTarget(u)
    if(next)this.assign(u,'attack',next)
    else{
      if(u.rangePatrol){
        const pack=u.rangeAttack
        this.resumePatrol(this.units.filter(m=>alive(m)&&m.rangeAttack===pack&&m.rangePatrol))
      }else{
        u.rangeAttack=u.rangeSlot=u.rangeMarch=null;u.rangeUnreachable=null
        this.assign(u,'idle')
      }
    }
  }
  meleeThreat(u){
    if(u.rangeRoom||u.bayonet||u.retreating)return null
    let closest=null,best=Infinity
    for(const t of this.units){
      if(t.team===u.team||!isMelee(t)||!alive(t)||t.retreating||t.task==='move')continue
      const id=meleeAim(t)
      if(id!==u.id&&!(id==null&&u.rangeMeleeAttacker===t.id&&this.time<u.rangeMeleeUntil))continue
      const d=dist(t,u)
      if(d<best&&d<=this.combatReach(t,u)+u.radius+.17&&this.canTieUp(t,u)){closest=t;best=d}
    }
    return closest
  }
  canTieUp(t,u){return true}
  inCloseFight(u){
    return openRifle(u)&&this.closeSquads.has(u.rangeSquad)
  }
  fightDagger(u,t,dt){
    const change=u.rangeDaggerTarget!==t.id
    u.rangeDaggerTarget=t.id
    this.closeSquads.add(u.rangeSquad)
    u.windup=0;u.strikeId=null
    u.cd=Math.max(0,u.cd-dt)
    u.anim='attack'
    this.turn(u,t.x-u.x,t.z-u.z,dt)
    if(change){u.rangeDaggerReady=this.time+DAGGER_WINDUP;u.rangeDaggerStart=this.time}
    if(this.time<(u.rangeDaggerReady??0))return
    if(dist(u,t)>DAGGER_REACH+.18){
      // Just close the small gap in an active clinch; never pursue with a dagger.
      const dx=t.x-u.x,dz=t.z-u.z,d=Math.hypot(dx,dz)
      if(!u.rangeCover&&d>0)this.displace(u,dx/d*dt*.9,dz/d*dt*.9)
      return
    }
    if(this.time<(u.rangeDaggerNext??0)){
      u.rangeDaggerReady=u.rangeDaggerNext
      return
    }
    this.event('dagger',u,{sourceId:u.id,targetId:t.id,targetType:t.type,duration:.26})
    this.hit(t,u,u.variant==='jaeger'?2:t.type==='rider'?7:RANGE_DAGGER_DAMAGE,true)
    u.rangeDaggerAt=this.time;u.rangeDaggerStart=this.time+DAGGER_RECOVERY+meleePace(u)
    u.rangeDaggerNext=u.rangeDaggerReady=u.rangeDaggerStart+DAGGER_WINDUP
  }
  approach(u,x,z,reach,dt){
    // Separation can push a marcher around a corner without changing the
    // navigation revision. Re-route from the new cell immediately.
    const next=u.path?.[0]
    if(next&&!this.navigation(u).line(u.x,u.z,next.x,next.z))u.path=null
    if(!reach&&u.slow>.36&&(u.rangeSlot||u.rangeMarch||u.rangeCover))u.squeezeUntil=this.time+1
    return super.approach(u,x,z,reach,dt)
  }
  pursue(u,t,dt){
    if(u.guard||u.task!=='attack')return false
    if(u.type==='rider'&&(u.rangeAttack?.pursuit||this.fleeing(u,t))){
      const runner=this.get(t.parentId)??t
      const pistol=u.variant==='reiter'&&!this.lane(u,t).blocked
      const spacing=pistol?this.combatReach(u,t)*.68:u.radius+t.radius+.1
      if(dist(u,t)<=spacing){
        this.turn(u,t.x-u.x,t.z-u.z,dt)
        return true
      }
      // The normal path brakes for a stationary destination. Lead the
      // runner by a short stride, but never use that point to score a hit.
      const lead=runner.anim==='walk'?Math.min(2.1,(runner.speed||0)*.34):0
      const ahead=offset(t,runner.angle,0,lead)
      const aim=lead&&this.navigation(u).line(t.x,t.z,ahead.x,ahead.z)?ahead:t
      return this.approach(u,aim.x,aim.z,spacing,dt)>=0
    }
    if(!isMelee(u)||t.type!=='gunner'||(this.get(t.parentId)??t).anim!=='walk')return false
    // A rolling gun moves past the tip of the weapon during a thrust. Keep
    // closing to body spacing, but still check actual weapon reach on impact.
    return this.approach(u,t.x,t.z,u.radius+t.radius+.16,dt)>=0
  }
  displace(u,dx,dz){
    if(u.crew&&!u.towedBy)return false
    return super.displace(u,dx,dz)
  }
  updateRangeUnit(u,dt){
    if(u.battery)return stepPiece(this,u,dt)
    this.trackSquadOrder(u)
    if(u.bayonet&&u.task==='attack'&&(!this.map.control||u.variant==='grenadier'))u.rangeCohesion*=1.58
    if(isShooter(u)){
      const threat=u.task!=='move'&&this.meleeThreat(u)
      if(threat){this.fightDagger(u,threat,dt);return}
      if(u.rangeDaggerTarget!=null){u.scan=0;u.focusId=null}
      u.rangeDaggerTarget=null;u.rangeDaggerStart=-Infinity
    }
    // Windup runs in updateUnit, bypassing fight until the strike.
    if((isMelee(u)||u.variant==='reiter')&&u.windup>0){
      const t=this.get(u.strikeId)
      if(alive(t)&&!t.rangeRoom)this.pursue(u,t,dt)
    }
    // Cancel an obstructed shot before the reload timer starts.
    if(u.windup>0&&u.windup<=dt&&!isMelee(u)){
      const t=this.get(u.strikeId)
      if(!alive(t)||!this.canHit(u,t)){
        u.windup=u.scan=0
        u.strikeId=u.focusId=null
      }
    }
    const targetId=u.targetId,priorCooldown=u.cd
    this.updateUnit(u,dt,dt)
    if(u.type==='pikeman'&&priorCooldown<=0&&u.cd>0)u.cd+=meleePace(u)
    if(u.rangeFacing!=null&&u.task==='idle'&&u.anim==='idle')
      this.turn(u,Math.sin(u.rangeFacing),Math.cos(u.rangeFacing),dt)
    if(u.rangeAttack&&u.task!=='attack'&&alive(this.get(targetId))){
      u.rangeUnreachable=targetId
      u.rangeRetryAt=this.time+.40
    }
  }
  resetDefence(team){
    this.rangeDefence[team]=null
    for(const u of this.units)if(u.team===team&&u.rangeDefenceSlot){
      u.rangeDefenceSlot=null
      this.assign(u,'idle')
    }
  }
  returnFire(team,enemy){
    if(this.map.battle||!alive(enemy)||enemy.team===team||enemy.rangeManual&&enemy.task==='move'||this.redRetreat||team===1&&this.redAdvance)return
    if(this.rangeDefence[team])return
    const squad=this.units.filter(u=>alive(u)&&u.team===team&&u.type==='musketeer'&&u.task==='idle'&&!u.rangeEnter&&!u.rangeCover&&!u.rangeRoom&&!u.rangeHold&&!u.rangeAttack&&u.rangeFacing==null)
    if(!squad.length)return
    // Anchors are captured at the first incoming round, even if it misses.
    // Later contacts may open other slots, but the field cannot move forward.
    this.rangeDefence[team]={enemyId:enemy.id,contact:{x:enemy.x,z:enemy.z},
      anchors:new Map(squad.map(u=>[u.id,{x:u.x,z:u.z,spent:false}])),ended:false}
    this.planReturnFire(team)
  }
  planReturnFire(team){
    const defence=this.rangeDefence[team]
    if(!defence||defence.ended)return
    const enemies=this.units.filter(t=>t.team!==team&&alive(t))
    if(!enemies.length)return
    const members=this.units.filter(u=>u.team===team&&alive(u)&&defence.anchors.has(u.id))
    const active=enemies.some(t=>members.some(u=>dist(defence.anchors.get(u.id),t)<=u.range+t.radius+RANGE_DEFENCE_LEASH+.25))
    if(!active||team===0&&this.redRetreat){
      defence.ended=true
      for(const u of members)if(u.rangeDefenceSlot){
        u.rangeDefenceSlot=null;this.assign(u,'idle')
      }
      return
    }
    const reserved=this.units.filter(alive).flatMap(u=>[u,u.rangeDefenceSlot&&{...u.rangeDefenceSlot,id:u.id},u.rangeCover?.slot]
      .filter(Boolean).map(p=>({id:u.id,x:p.x,z:p.z})))
    const waiting=[]
    for(const u of members){
      const a=defence.anchors.get(u.id)
      if(a.spent||u.task!=='idle'||u.rangeCover||u.rangeRoom||this.canFireFrom(u,u,enemies))continue
      const bestHeading=enemies.slice().sort((p,q)=>dist(a,p)-dist(a,q)||p.id-q.id).slice(0,3)
      const candidates=[]
      for(const e of bestHeading){
        const heading=Math.atan2(e.z-a.z,e.x-a.x)
        for(const r of [1,1.55,2.1,2.65,3.2,3.75,4.2,RANGE_DEFENCE_LEASH]){
          for(const turn of [0,.16,-.16,.33,-.33,.53,-.53,.75,-.75,1,-1,1.34,-1.34,1.8,-1.8,2.44,-2.44]){
            const x=a.x+Math.cos(heading+turn)*r,z=a.z+Math.sin(heading+turn)*r
            const p={x,z,origin:a}
            if(!this.canFireFrom(p,u,enemies,.16)||!this.nav.line(u.x,u.z,x,z))continue
            if(reserved.some(q=>q.id!==u.id&&dist(q,p)<1.04))continue
            candidates.push({...p,cost:dist(u,p)+.35*Math.abs(turn)})
          }
        }
      }
      if(candidates.length)waiting.push({u,candidates:candidates.sort((p,q)=>p.cost-q.cost)})
    }
    // Reserve the most constrained soldiers first so a wide-open rank does
    // not consume the only legal place of someone behind an obstacle.
    waiting.sort((a,b)=>a.candidates.length-b.candidates.length||a.u.id-b.u.id)
    for(const {u,candidates} of waiting){
      const best=candidates.find(p=>!reserved.some(q=>q.id!==u.id&&dist(q,p)<1.04))
      if(!best)continue
      reserved.push({id:u.id,x:best.x,z:best.z})
      this.assign(u,'move',null,best.x,best.z)
      u.rangeDefenceSlot=best
    }
  }
  updateDefenceMove(u){
    const slot=u.rangeDefenceSlot
    if(!slot)return
    if(u.task!=='move'||dist(u,slot)<.22){
      const anchor=this.rangeDefence[u.team]?.anchors.get(u.id)
      if(anchor&&dist(u,slot)<.40)anchor.spent=true
      u.rangeDefenceSlot=null;this.assign(u,'idle');return
    }
    const enemies=this.units.filter(e=>e.team!==u.team&&alive(e))
    if(!this.canFireFrom(slot,u,enemies,-.15)||dist(u,slot.origin)>RANGE_DEFENCE_LEASH+.11||!this.nav.line(u.x,u.z,slot.x,slot.z)){
      u.rangeDefenceSlot=null
      this.assign(u,'idle')
    }
  }
  endExchange(){
    this.exchange=null
    this.firstSalvo=[null,null]
    for(const u of this.units)if(u.rangeExchangeSlot){
      u.rangeExchangeSlot=null
      if(u.task==='move')this.assign(u,'idle')
    }
  }
  haltExchange(){
    // A manual order takes precedence even when both squads are in the
    // corridor and projectiles from the last volley are still in flight.
    if(this.exchange)for(const team of [0,1]){
      const defence=this.rangeDefence[team]
      if(defence)defence.ended=true
      for(const u of this.units)if(u.team===team&&u.rangeDefenceSlot){
        u.rangeDefenceSlot=null
        if(u.task==='move')this.assign(u,'idle')
      }
    }
    this.endExchange()
  }
  noteExchange(u,t){
    if(this.map.relief||this.exchange||this.redRetreat||u.rangeHold||t.rangeHold||
      t.rangeManual&&t.task==='move'&&!t.rangeDefenceSlot&&!t.rangeExchangeSlot)return
    const shot={x:u.x,z:u.z,t:this.time}
    if(!this.firstSalvo[u.team]||this.time-this.firstSalvo[u.team].t>13)this.firstSalvo[u.team]=shot
    const [blue,red]=this.firstSalvo
    if(!blue||!red||Math.abs(blue.t-red.t)>13)return
    const dx=red.x-blue.x,dz=red.z-blue.z,length=Math.hypot(dx,dz)
    if(length<.01||length>u.range+3){
      // A separated pair of salvos does not establish a battle corridor.
      this.firstSalvo[1-u.team]=null
      return
    }
    this.exchange={x:(blue.x+red.x)*.5,z:(blue.z+red.z)*.5,dx:dx/length,dz:dz/length}
  }
  insideExchange(p,arena=this.exchange){
    const dx=p.x-arena.x,dz=p.z-arena.z
    return Math.abs(dx*arena.dx+dz*arena.dz)<CONTACT_DEPTH&&Math.abs(-dx*arena.dz+dz*arena.dx)<CONTACT_WIDTH
  }
  continueExchange(){
    const arena=this.exchange
    if(!arena)return
    const sides=[0,1].map(team=>this.units.filter(u=>alive(u)&&u.team===team))
    if(this.redRetreat||sides.some(units=>!units.some(u=>this.insideExchange(u,arena)))){
      this.endExchange()
      return
    }
    const all=sides.flat()
    for(const team of [0,1]){
      const enemy=sides[1-team].filter(t=>this.insideExchange(t,arena))
      const local=sides[team].filter(u=>u.type==='musketeer'&&this.insideExchange(u,arena)&&!u.rangeHold)
      // If the remaining line is already firing, finish its exchange. Once
      // every shooter is lost, reconsider its survivors even if they moved
      // under fire earlier and already spent their one defensive shift.
      if(local.some(u=>!u.rangeExchangeSlot&&this.canFireFrom(u,u,enemy,-.01)))continue
      const free=local.filter(u=>u.task==='idle'&&!u.rangeCover&&!u.rangeRoom&&!u.rangeEnter&&!u.rangeExchangeSlot)
      if(!free.length)continue
      const sign=team===0?-1:1
      const spots=[]
      const at=(along,side)=>({x:arena.x+arena.dx*along-arena.dz*side,z:arena.z+arena.dz*along+arena.dx*side})
      // Both sides advance only to their own half of the *original* contact
      // corridor. These positions do not move with a retreating enemy.
      for(const d of [5,2.6,7.5,10.2,12.5,15,18]){
        for(const off of DUEL_ROW){
          const p=at(sign*d,off)
          if(!this.nav.free(p.x,p.z))continue
          if(all.some(u=>!u.rangeRoom&&dist(u,p)<.92||u.rangeExchangeSlot&&dist(u.rangeExchangeSlot,p)<1.04||
                         u.rangeDefenceSlot&&dist(u.rangeDefenceSlot,p)<1.04))continue
          const other=at(-sign*d,off)
          const contact=this.nav.free(other.x,other.z)&&!this.lane(p,other).blocked&&dist(p,other)<20
          spots.push({...p,contact,off})
        }
      }
      const claimed=[]
      for(const u of free.sort((p,q)=>dist(p,arena)-dist(q,arena)||p.id-q.id)){
        const candidates=spots.filter(p=>!claimed.some(q=>dist(p,q)<1.1)).map(p=>{
          const fire=this.canFireFrom(p,u,enemy,.32)
          return {...p,fire,cost:dist(u,p)+Math.abs(p.off)*.23+(fire?0:24+(p.contact?0:19))}
        }).filter(p=>(p.fire||p.contact)&&dist(p,u)>.80).sort((p,q)=>p.cost-q.cost)
        let pick=null
        for(const p of candidates.slice(0,14)){
          const route=this.nav.line(u.x,u.z,p.x,p.z)?[p]:this.nav.path(u,p.x,p.z,0)
          if(!route?.length||!route.every(r=>this.insideExchange(r,arena)))continue
          // Do not cross the opposite line even if the path would be shorter.
          if(!route.every(r=>sign*((r.x-arena.x)*arena.dx+(r.z-arena.z)*arena.dz)>=-1.0))continue
          const end=route[route.length-1]
          if(dist(end,p)>.60)continue
          pick={...p,route};break
        }
        if(!pick)continue
        this.assign(u,'move',null,pick.x,pick.z)
        u.rangeExchangeSlot={x:pick.x,z:pick.z}
        // Reuse the bounded route that was just checked instead of running
        // navigation a second time with a potentially different detour.
        u.path=pick.route.slice();u.pathX=pick.x;u.pathZ=pick.z
        u.rev=this.nav.rev;u.reach=0;u.slow=0;u.closest=Infinity
        claimed.push(pick)
      }
    }
  }
  updateExchangeMove(u){
    const slot=u.rangeExchangeSlot
    if(!slot)return
    if(!this.exchange||!this.insideExchange(u)||dist(u,slot)<.28||u.task!=='move'){
      if(this.exchange&&dist(u,slot)<.40)this.reformations++
      u.rangeExchangeSlot=null
      if(u.task==='move')this.assign(u,'idle')
    }
  }
  // Whether t is fighting one of u's neighbours hand to hand.
  clinch(u,t){
    return this.units.some(a=>a!==u&&a.team===u.team&&alive(a)&&(a.rangeDaggerTarget===t.id||t.rangeDaggerTarget===a.id||
      a.rangeMeleeAttacker===t.id&&this.time<(a.rangeMeleeUntil??0)||t.task==='attack'&&t.targetId===a.id))
  }
  resumePatrol(group){
    for(const u of group){
      const p=u.rangePatrol
      u.rangeAttack=u.rangeSlot=u.rangeUnreachable=u.bayonetWindup=null
      u.rangePost=p;u.rangeFacing=p.angle
      if(p.front!=null)u.squareFacing=p.front
      this.assign(u,'move',null,p.x,p.z)
      u.homeX=p.x;u.homeZ=p.z
    }
    this.startMarch(group)
  }
  // A flank can already be under fire while the two centres are far apart.
  // Use the same sight, height and firing lanes as an actual shot. Melee
  // companies can close from their normal charge distance.
  canEngage(u){return isMelee(u)||!u.silent}
  patrolTarget(group,enemies){
    const fighters=group.filter(u=>!u.guard&&this.canEngage(u))
    const scouts=fighters.length?fighters:group.filter(u=>u.guard)
    let best=Infinity,target=null
    for(const t of enemies){
      if(t.team!==1-group[0].team||!alive(t)||t.abandoned||!this.canSee(group[0].team,t))continue
      for(const u of scouts){
        const d=dist(u,t),cost=d+(t.support?1000:0)
        if(cost>=best)continue
        const reach=isMelee(u)?this.contactDistance?.(u,t,u,t)??10:this.combatReach(u,t)+t.radius
        if(d>reach||!this.canTarget(u,t)||this.lane(u,t).blocked)continue
        best=cost;target=t
      }
    }
    return target
  }
  updateTactics(){
    // A squad acquires a common target on contact. Attack-move resumes at
    // the original individual slots when that enemy squad is gone.
    const available=this.units.filter(u=>alive(u)&&!u.parentId&&!u.abandoned&&!u.towedBy&&u.type!=='gunner')
    for(const u of available){
      const p=u.rangePost
      if(u.crew||!p||u.task!=='idle'||u.rangeRoom||u.anim==='attack'||dist(u,p)<.24||this.inCloseFight(u))continue
      if(available.some(a=>a!==u&&dist(a,p)<u.radius+a.radius+.04))continue
      this.assign(u,'move',null,p.x,p.z)
    }
    const groups=squads(available)
    // A gun on the control map is captured intact. Only its crew can be hit.
    const contacts=this.map.control&&available.some(u=>u.rangePatrol)
      ?available.flatMap(u=>u.crew?livingCrew(u):u).concat(this.redoubts??[]):available
    for(const group of groups){
      const first=group[0],ai=first.team&&this.redAdvance&&this.map.relief
      if(first.support||group.some(u=>u.dodgeUntil>this.time))continue
      const active=group.filter(u=>u.rangeAttack)
      if(first.crew)continue
      const patrol=group.filter(u=>u.rangePatrol)
      if(patrol.length){
        if(active.length){
          // Do not follow a withdrawing company across the map. A direct
          // attack on a unit still pursues it as long as it remains visible.
          if(this.patrolTarget(patrol,this.attackTargets(active[0]))){
            this.planAttack(active)
            continue
          }
          this.resumePatrol(patrol)
        }
        if(patrol.every(u=>u.task==='idle')){
          for(const u of patrol)u.rangePatrol=null
          continue
        }
        const target=this.patrolTarget(patrol,contacts)
        if(target)this.beginAttack(patrol,target)
        continue
      }
      if(active.length){
        const pack=active[0].rangeAttack
        const current=this.attackTargets(active[0])
        if(!current.length)continue
        if(pack.anchored){
          if(!active.some(u=>current.some(t=>this.canHit(u,t))))for(const u of active)this.clearOrder(u,true)
          continue
        }
        const enemy=current[0]
        if(ai&&first.variant==='grenadier'&&group.some(u=>!u.bayonet)&&enemy.type!=='pikeman'&&
          (group.some(u=>u.cd>0)||dist(centre(group),centre(current))<9)){
          this.setBayonets(group,true)
        }else this.planAttack(active)
        continue
      }
      if(!ai)continue
      const start=centre(group)
      let best=Infinity,target=null
      for(const candidates of groups){
        if(candidates[0].team===first.team)continue
        const other=candidates.filter(t=>this.canSee(first.team,t))
        if(!other.length)continue
        const enemy=other[0]
        const aim=centre(other),d=dist(start,aim)
        // Stay on the squad's flank until an engagement is decided.
        const priority=first.type==='fieldgun'&&enemy.type==='fieldgun'?9:0
        const cost=d+.32*Math.abs(start.z-aim.z)+priority
        if(cost<best){
          best=cost
          target=other.reduce((near,t)=>dist(t,aim)<dist(near,aim)?t:near)
        }
      }
      if(target)this.beginAttack(group,target)
    }
  }
  enemy(u){
    if(u.type==='gunner'||u.task==='move'||u.silent&&!isMelee(u))return null
    let closest=null,support=null,best=Infinity,taken,occupied=null
    const joins=u.type==='pikeman'&&u.task==='idle'&&!u.rangeHold
    for(const t of this.units)if(t.team!==u.team&&alive(t)&&!t.abandoned&&!t.crew){
      const d=dist(u,t)
      if(d>=best||d>Math.max(joins?PIKE_SUPPORT:0,this.combatReach(u,t)+t.radius))continue
      if(!this.canSee(u.team,t)||!this.canTarget(u,t))continue
      if(u.type==='fieldgun'&&!inGunArc(u,t))continue
      if(u.type==='musketeer'&&u.variant!=='jaeger'&&!u.rangeRoom&&u.formation!=='square'&&u.rangeFacing!=null&&d>4&&Math.cos(bearing(u,t)-u.rangeFacing)<0&&!this.inCloseFight(u))continue
      if(this.lane(u,t).blocked)continue
      if(d<=this.combatReach(u,t)+t.radius){
        // In a spontaneous encounter prefer a free rifleman in reach.
        // If all are engaged, help the closest friendly fighter.
        if(isMelee(u)&&!u.guard&&openRifle(t)){
          taken??=occupiedTargets(this,u)
          if(taken.has(t.id)){
            if(!occupied||d<dist(u,occupied))occupied=t
            continue
          }
        }
        best=d;closest=t
      }
      else if(joins&&this.clinch(u,t)&&(!support||d<dist(u,support)))support=t
    }
    closest??=occupied
    u.rangeSupport=closest?null:support?.id??null
    return closest??support
  }
  fight(u,t,dt){
    const d=dist(u,t),reach=this.combatReach(u,t)+t.radius
    if(isMelee(u)){
      const pursuing=!t.rangeRoom&&this.pursue(u,t,dt)
      // A garrison can be stormed at its wall. Do not path to an indoor cell.
      const shelter=t.rangeRoom&&t.rangeCover?.group.cover
      const goal=shelter?.indoor?shelter:t.rangeRoom?house:t
      const contact=shelter?.indoor?1.55:t.rangeRoom?house.w/2+1.2:reach
      if((shelter?.indoor?wallDistance(shelter,u):dist(u,goal))>contact){
        u.bayonetWindup=null
        if(pursuing||u.rangeRoom||u.task==='idle'&&u.rangeSupport!==t.id)return
        const post=shelter?.indoor?this.nav.project(t.x,t.z,u):goal
        if(!post||this.approach(u,post.x,post.z,shelter?.indoor?0:contact,dt)<0)this.assign(u,'idle')
        return
      }
      if(pursuing&&u.anim==='walk'&&(u.bayonet?this.time<u.bayonetNext:u.cd>0))return
      this.turn(u,t.x-u.x,t.z-u.z,dt)
      u.path=null;u.anim='attack';u.lastCombat=this.time
      if(u.bayonet){
        if(this.time<(u.bayonetNext??0))return
        if(u.bayonetWindup?.id!==t.id)u.bayonetWindup={id:t.id,at:this.time+.27}
        if(this.time>=u.bayonetWindup.at){
          u.bayonetWindup=null;u.bayonetAt=this.time;u.bayonetNext=this.time+1.05+meleePace(u)
          this.strike(u,t)
        }
      }else if(u.cd<=0){
        u.windup=u.type==='rider'?.24:.40;u.strikeId=t.id
      }
      return
    }
    if(u.battery)return
    if(u.variant==='jaeger'){
      // Each rifle stops at its own first clear shot. Only look for a new
      // firing position when the current target is masked by terrain.
      let clear=this.canHit(u,t)
      if(!clear&&u.rangeAttack&&this.time>=(u.nextPick??0)){
        const next=this.pickSquadTarget(u)
        if(next&&next!==t){u.targetId=next.id;t=next;clear=this.canHit(u,t)}
        u.nextPick=this.time+.25
      }
      if(clear){
        u.riflePost=null
        super.fight(u,t,dt)
        if(u.windup>0)u.windup=rifleAim(u)
        return
      }
      if(u.task!=='attack'||u.rangeAttack?.anchored||u.ambush)return
      if(dist(u,t)>this.combatReach(u,t)+t.radius)return super.fight(u,t,dt)
      if(!u.riflePost||this.time>=u.riflePost.until){
        const post=firingLine(this,[u],[t])[0]??t
        u.riflePost={x:post.x,z:post.z,until:this.time+1}
      }
      this.approach(u,u.riflePost.x,u.riflePost.z,0,dt)
      return
    }
    if(u.variant==='reiter'&&u.task==='attack'&&(u.rangeAttack?.pursuit||this.fleeing(u,t))){
      if(u.cd<=0&&!this.canHit(u,t)&&u.rangeAttack&&this.time>=(u.nextPick??0)){
        const next=this.pickSquadTarget(u)
        if(next){u.targetId=next.id;t=next}
        u.nextPick=this.time+.25
      }
      this.pursue(u,t,dt)
      if(u.cd<=0&&this.canHit(u,t))super.fight(u,t,dt)
      return
    }
    // In a fragmented line, take a clear shot at the ordered squad even
    // if the original mark is on the far flank or behind a crest.
    if(this.inCloseFight(u)){
      if(d<=reach&&!this.lane(u,t).blocked)return super.fight(u,t,dt)
      if(u.rangeAttack&&u.cd<=0&&this.time>=(u.nextPick??0)){
        u.nextPick=this.time+.25
        const next=this.pickSquadTarget(u)
        if(next&&this.canHit(u,next)){
          u.targetId=next.id
          return super.fight(u,next,dt)
        }
      }
    }
    // On contact, men already in range return fire immediately while the
    // remaining files take up their firing positions.
    if(d<=reach&&(u.rangePatrol||u.rangeAttack?.returnFire)&&!u.formation&&u.cd<=0&&!this.lane(u,t).blocked)
      return super.fight(u,t,dt)
    const slot=u.rangeSlot
    if(slot&&dist(u,slot)>.15){
      // While forming, all muskets wait for the line. Close assaults take
      // precedence over returning to a spot occupied by the attacker.
      if(d>3){
        const arrived=this.approach(u,slot.x,slot.z,0,dt)
        if(!arrived)return
        if(dist(u,slot)>.35)u.rangeSlot=null
      }
    }
    const pack=u.rangeAttack
    if(slot&&pack&&!pack.assembled&&d>3){
      // A volley is released together. A straggler at a choke point cannot
      // hold up the front indefinitely, especially under incoming fire.
      pack.firstReady??=this.time
      const wait=pack.line.some(p=>{
        const m=this.get(p.id)
        return alive(m)&&m.rangeAttack===pack&&m.rangeSlot&&dist(m,p)>.25
      })
      if(wait&&this.time-pack.firstReady<(this.time-u.lastCombat<2?.45:2.3)){
        this.turn(u,t.x-u.x,t.z-u.z,dt)
        return
      }
      pack.assembled=true
    }
    if(d>reach||this.lane(u,t).blocked){
      if(u.rangeAttack&&this.time>=(u.nextPick??0)){
        const next=this.pickSquadTarget(u)
        if(next)u.targetId=next.id
        u.nextPick=this.time+.25
      }
      return
    }
    super.fight(u,t,dt)
  }
  fireGun(u,t){
    if(!alive(u)||u.abandoned||u.towedBy||u.silent||!livingCrew(u).length||u.battery.phase!=='ready'||
      dist(u,t)>this.combatReach(u,t)+(t.radius??0)||this.lane(u,t).blocked||this.map.control&&!this.payShot(u))return
    const point=impact(this,u,t),charge=u.battery.charge
    u.rangeLastShot=this.time
    this.shots[u.team]++
    const dx=point.x-u.x,dz=point.z-u.z,length=Math.hypot(dx,dz)||1
    const duration=charge==='grape'?.24:clamp(length/39,.4,1.8)
    const origin={targetId:null,targetX:point.x,targetZ:point.z,sourceId:u.id,directionX:dx/length,directionZ:dz/length,
      launchedAt:this.time,charge,squad:u.rangeSquad}
    this.event('shot',u,{...origin,duration})
    this.event('muzzle',u,{...origin,duration:4.2})
    this.inFlight.push({type:u.type,team:u.team,attackerId:u.id,targetX:point.x,targetZ:point.z,damage:u.damage,time:this.time+duration,
      origin:{x:u.x,z:u.z,type:u.type},charge,squad:u.rangeSquad,rank:u.rank,
      passAt:this.time+duration*.3,x:u.x+.3*dx,z:u.z+.3*dz})
    phase(u,'recoil',GUN.recoil)
    u.cd=GUN.recoil+GUN.load
    u.battery.tracking=null
  }
  resolveBatteryRound(shot){
    const p={x:shot.targetX,z:shot.targetZ,team:shot.team,type:shot.type},o=shot.origin
    const a=bearing(o,p),len=dist(o,p),dx=Math.sin(a),dz=Math.cos(a)
    const grape=shot.charge==='grape',skip=shot.charge==='skip'
    const dust=(q,r)=>this.event('gunImpact',{...p,...q},{duration:skip?1.2:2.4,radius:r})
    if(skip)for(const d of [-5,0,5])dust(offset(p,a,0,d),1.1)
    else if(!grape)dust(p,2)
    let hit=false
    const sheltered=new Set()
    for(const t of this.wounded?.length?this.units.concat(this.wounded):this.units){
      if(!alive(t)||t.crew||t.parentId===shot.attackerId)continue
      const x=t.x-o.x,z=t.z-o.z,forward=x*dx+z*dz,cross=Math.abs(x*dz-z*dx)
      if(forward<1.65)continue
      const depth=forward-len
      let factor=0
      if(grape){
        if(forward>17||cross>.38+forward*.32)continue
        factor=(1-forward*.027)*(1-.35*cross/(.38+forward*.32))
      }else if(skip){
        if(depth< -7||depth>8||cross>1.03)continue
        factor=(.91-.24*(depth+7)/15)*(1-.3*cross)
      }else{
        if(depth>=-2.5&&depth<=4.7&&cross<.76)factor=1.15-.19*cross-.037*Math.abs(depth)
        factor=Math.max(factor,.74*(1-dist(t,p)/GUN.blast))
        if(factor<=0)continue
      }
      const lane=this.lane(o,t)
      if(lane.blocked)continue
      const protection=grape?lane.multiplier:.68+.32*lane.multiplier
      if(protection<1)sheltered.add(t.team)
      this.hit(t,shot,Math.round(shot.damage*factor*protection))
      hit=true
    }
    for(const team of sheltered)this.covered[team]++
    if(hit)this.hits[shot.team]++
    else this.misses[shot.team]++
  }
  explodeRound(shot){
    if(shot.charge)return this.resolveBatteryRound(shot)
    const point={x:shot.targetX,z:shot.targetZ,team:shot.team,type:shot.type}
    const grenade=shot.type==='grenade'
    const radius=grenade?GRENADE.radius:RANGE_GUN_BLAST_RADIUS
    this.event(grenade?'grenadeImpact':'gunImpact',point,{duration:grenade?2.3:3.4,radius})
    let hit=false
    const protectedTeams=new Set()
    for(const t of this.wounded?.length?this.units.concat(this.wounded):this.units){
      if(!alive(t)||t.crew)continue
      const d=dist(t,point)
      if(d>=radius)continue
      const cover=firingLane(point,t,null,this.map.cover,this.map.houses)
      const protection=(cover.blocked||t.rangeRoom) ? .6 : .8+.2*cover.multiplier
      const amount=Math.max(1,Math.round(shot.damage*(1-.8*d/radius)*protection))
      if(protection<1)protectedTeams.add(t.team)
      this.hit(t,shot,amount)
      hit=true
    }
    if(grenade)return
    // A cannonball counts once in the volley stats, even with multiple victims.
    for(const team of protectedTeams)this.covered[team]++
    if(hit)this.hits[shot.team]++
    else this.misses[shot.team]++
  }
  resolveBullet(shot){
    // A scattered round may strike one occupant of the half-metre navigation
    // cell, or a body overlapping its edge. Team never enters the hit test.
    const point={x:shot.targetX,z:shot.targetZ}
    const cell=this.nav.cell(point.x,point.z)
    let victim=null,best=Infinity,inCell=false
    if(shot.origin){
      for(const u of this.wounded?.length?this.units.concat(this.wounded):this.units){
        if(!alive(u)||u.id===shot.attackerId||u.crew)continue
        const d=dist(u,point)
        const same=cell>=0&&this.nav.cell(u.x,u.z)===cell
        if(!same&&(inCell||d>u.radius))continue
        if(same===inCell&&d>=best)continue
        victim=u;best=d;inCell=same
      }
    }else if(shot.hit)victim=this.get(shot.id)
    if(alive(victim)){
      const lane=shot.origin?this.lane(shot.origin,victim):null
      if(!lane?.blocked){
        this.hits[shot.team]++
        if(lane?lane.multiplier<1:shot.covered)this.covered[victim.team]++
        this.event('roundImpact',victim,{surface:lane?.surface??shot.surface,entityType:shot.type,victimType:victim.type})
        this.hit(victim,shot,lane?Math.max(1,Math.round(shot.baseDamage*lane.multiplier)):shot.damage)
        return
      }
    }
    this.misses[shot.team]++
    const dx=shot.targetX-(shot.origin?.x??shot.targetX),dz=shot.targetZ-(shot.origin?.z??shot.targetZ)
    const length=Math.hypot(dx,dz)||1
    this.event('roundMiss',{...point,team:shot.team,type:shot.type},{duration:.54,directionX:dx/length,directionZ:dz/length})
  }
  strike(u,t){
    if(isMelee(u)){
      const shelter=t.rangeRoom&&t.rangeCover?.group.cover
      if(shelter?.indoor?wallDistance(shelter,u)<=1.8:
        dist(u,t)<=this.combatReach(u,t)+t.radius+.20||t.rangeRoom&&dist(u,house)<=house.w/2+1.2){
        t.rangeMeleeAttacker=u.id;t.rangeMeleeUntil=this.time+1.15
        const damage=meleeDamage(u,t)
        this.event(u.bayonet?'bayonet':'pike',u,{sourceId:u.id,targetId:t.id,targetType:t.type,duration:.24});this.hit(t,u,damage)
      }
      return
    }
    const lane=this.lane(u,t)
    if(lane.blocked||dist(u,t)>this.combatReach(u,t)+t.radius)return
    if(u.type==='fieldgun')return this.fireGun(u,t)
    if(this.meleeThreat(u)||this.map.control&&!this.payShot(u))return
    u.rangeLastShot=this.time
    this.noteExchange(u,t)
    this.shots[u.team]++
    const chance=shotAccuracy(u,t,this.combatReach(u,t)),hit=this.random()<chance
    const dx=t.x-u.x,dz=t.z-u.z,length=Math.hypot(dx,dz)||1
    const scatter=hit?0:(.64+.88*this.random())*(this.random()<.5?-1:1)
    let targetX=t.x-dz/length*scatter,targetZ=t.z+dx/length*scatter
    const duration=Math.max(.075,dist(u,{x:targetX,z:targetZ})/95)
    // Apply the same lead before announcing the shot. The renderer and hit
    // test must agree on one fixed point, even if the target turns away.
    const time=this.time+duration
    if(this.map.control&&t.anim==='walk'&&t.speed>0){
      const lead=(time-this.time)*t.speed*.88
      targetX+=Math.sin(t.angle)*lead
      targetZ+=Math.cos(t.angle)*lead
    }
    const origin={entityType:'musketeer',targetId:hit?t.id:null,targetX,targetZ,sourceId:u.id,directionX:dx/length,directionZ:dz/length,room:u.rangeRoom||false}
    this.event('shot',u,{...origin,duration,squad:u.rangeSquad,variant:u.variant,launchedAt:this.time})
    this.event('muzzle',u,{...origin,duration:3.7,launchedAt:this.time,variant:u.variant})
    this.inFlight.push({id:t.id,type:u.type,team:u.team,attackerId:u.id,surface:lane.surface,hit,covered:lane.multiplier<1,
      origin:{x:u.x,z:u.z,type:u.type,rangeRoom:u.rangeRoom,stance:occupiedStance(u)},
      targetX,targetZ,baseDamage:u.damage,damage:Math.max(1,Math.round(u.damage*lane.multiplier)),time})
  }
  tick(dt){
    if(dt<=0)return
    this.time+=dt
    this.rangeBodies=this.rangeBodies.filter(b=>this.time+1e-8<b.rangeDeadAt+RANGE_BODY_LIFETIME)
    if(this.rangeResult)return
    for(let i=this.inFlight.length-1;i>=0;i--){
      const shot=this.inFlight[i]
      if(shot.type==='grenade'){
        if(!shot.landed&&this.time>=shot.land){
          shot.landed=true
          this.event('grenadeLand',{x:shot.targetX,z:shot.targetZ,team:shot.team,type:shot.type})
        }
        if(!shot.noticed&&this.time>=shot.land+.8&&this.time<shot.time){
          shot.noticed=true
          evadeGrenade(this,shot)
        }
        if(this.time+1e-8>=shot.time){
          this.explodeRound(shot)
          this.inFlight.splice(i,1)
        }
        continue
      }
      if(shot.passAt!=null&&shot.passAt<=this.time){
        this.event('gunPass',shot,{targetX:shot.targetX,targetZ:shot.targetZ,duration:shot.time-this.time})
        delete shot.passAt
      }
      if(shot.time>this.time)continue
      if(shot.type==='fieldgun')this.explodeRound(shot)
      else this.resolveBullet(shot)
      const foe=this.get(shot.attackerId)
      this.returnFire(1-shot.team,foe)
      this.inFlight.splice(i,1)
    }
    if(this.time>=this.scanRangeAt){
      this.scanRangeAt=this.time+.24
      this.fillCoverGaps()
      this.planReturnFire(0);this.planReturnFire(1)
      this.continueExchange()
    }
    if(this.time>=this.nextTactics){
      this.nextTactics=this.time+.4
      this.updateTactics()
    }
    this.updateMarch()
    for(const u of this.units)if(alive(u)&&!u.parentId){
      const enter=u.rangeEnter
      if(enter&&dist(u,enter)<.84){
        const shelter=u.rangeCover.group.cover
        if(shelter.indoor&&this.units.some(m=>m.hp>0&&m.rangeRoom===shelter.id&&m.rangeSquad!==u.rangeSquad)){
          this.clearOrder(u)
          continue
        }
        u.rangeEnter=null;u.rangeRoom=shelter.indoor?shelter.id:true
        if(shelter.indoor)u.angle=u.rangeFacing=enter.angle
        u.x=enter.roomX
        u.z=enter.roomZ
        u.homeX=u.x;u.homeZ=u.z
        this.assign(u,'idle')
      }
      this.updateDefenceMove(u)
      this.updateExchangeMove(u)
      // A throw takes precedence over both field tactics and garrison duty.
      if(u.grenadeThrow){
        if(this.time<u.grenadeThrow.release+GRENADE.recovery){
          u.angle=u.grenadeThrow.angle;u.anim='idle';u.cd=Math.max(0,u.cd-dt)
          continue
        }
        u.grenadeThrow=null
      }
      this.updateRangeUnit(u,dt)
      if(u.rangeCover?.pendingReplacement&&dist(u,u.rangeCover.slot)<.31){
        this.replacements++
        u.rangeCover.pendingReplacement=false
      }
    }
    for(const gun of this.guns){
      if(!alive(gun)){
        for(const m of livingCrew(gun)){
          m.parentId=null;m.rangeSquad=m.team+':gunner'
          this.assign(m,'idle')
        }
      }else if(!gun.abandoned&&!livingCrew(gun).length&&!batteryCrew(pieces(this,gun)).length){
        this.assign(gun,'idle')
        gun.rangeAttack=null;gun.abandoned=true
      }
    }
    if(this.casualties){
      this.casualties=false
      this.units=this.units.filter(u=>{
        if(alive(u))return true
        this.vacateCover(u)
        if(!u.incapacitated&&!u.support)this.rangeBodies.push({...u,type:u.type==='rider'?'gunner':u.type,rangeDeadAt:this.time,anim:'idle',windup:0,cd:0})
        this.byId.delete(u.id)
        return false
      })
    }
    this.separate()
    this.guns=this.guns.filter(alive)
    for(const gun of this.guns)positionCrew(gun,this.time,dt,this)
    // Covered soldiers occupy firing slots inside the house; collision resolution must not eject them.
    for(const u of this.units)if(u.rangeRoom){u.x=u.homeX;u.z=u.homeZ}
    if(this.map.control)return
    const fighters=this.units.filter(u=>!u.abandoned&&u.type!=='gunner')
    const blue=fighters.some(u=>!u.team),red=fighters.some(u=>u.team)
    if((!blue||!red)&&!this.inFlight.some(s=>s.type==='fieldgun'||s.type==='grenade')){
      this.endExchange()
      this.rangeEndedAt=this.time
      this.rangeResult=blue?'Синие победили':red?'Красные победили':'Ничья'
    }
  }
}
