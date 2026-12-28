import {GUN,posts,initPiece,emplace,batteryCrew,batteryOrder,batteryAction,clearSite,pieces} from './battery.js'
import {issueOrder,issueDeployment,issueFormation,advanceOrders,issueFort,issueWood,issueRescue} from './control-orders.js'
import {acrossStakes,cancelWood,markStakes,removeStakes,updateWood,woodOrder,workStep} from './field-stakes.js'
import {abandonFort,assaultStep,atFort,beginWorks,blockedMelee,built,damageFort,defendFort,enterFort,fortCover,fortOf,fortRange,
  canEnterFort,heldThreshold,inArc,markForts,retreatGrid,updateForts,upgradeFort,visibleFort} from './field-forts.js'
import {escortOrder,updateEscorts} from './control-escort.js'
import {createRedoubts,hitRedoubt,defendRedoubts,reinforceRedoubts} from './control-redoubts.js'
import {musterCart,orderCart,supportTick,detach} from './control-support.js'
import {hospital,incapacitate,losePatient,medicalTick,reinforcement,lastResort,archiveCompanies,restoredRank} from './control-medical.js'
import {balloon,fly,spot,observers} from './control-vision.js'
import {autoRush,rush,contactDistance,guardPost,screen,setFiles,squareAttack,tercioAttack,braced,repel,joinFormation} from './control-tactics.js'
import {CombatRange} from './combat-range.js'
import {RIFLE} from './range-reload.js'
import {bayonetOptions} from './range-melee.js'
import {checkAmbushes,leaveAmbush,rifleFired,toggleAmbush} from './control-ambush.js'
import {controlMap,CANOPY_RADIUS,CAPTURE_RADIUS,CAPTURE_SECONDS} from './control-map.js'
import {occupant,shelterAt,shelterPlan} from './control-shelters.js'
import {AMMO_CAP,CAMP_RADIUS,CAMP_REPAIR_HP,CAVALRY_UNLOCK,companySize,isCavalry,marchSpeed,HEAVY,RUSH,FOREST,GUN_UNLOCK,INITIAL,MAX_COMPANIES,MAX_RANK,RANKS,RANK_BONUS,JOBS,isSupport,RESOURCES,
  COLUMN,TERCIO,canColumn,armyCounts,flow,grenadeCapacity,missing,repairWait,roundsPerMan,setCompanyRank,CAMP_HP,CAMP_SHELL_DAMAGE,spend,amountText,
  usesSlot,retreatLimit,VICTORY_SCORE,isVictory,victoryName,scoringTeam} from './control-rules.js'
import {centre,distance,bearing,isShooter,isMelee,offset,squads,deployment} from './range-tactics.js'
import {livingCrew,positionCrew} from './range-crew.js'
import {throwGrenade} from './range-grenade.js'
import {incomingFire} from './control-firefight.js'
import {controlBot} from './control-bot.js'
import {loadCompany,canShoot,consumeRound} from './control-supply.js'
import {roadNetwork,roadUser,roadMarch,roadFactor} from './control-roads.js'
import {callsRush,fieldCall,incoming,isMusketeer,reportLoss,reportsIn,warnGrenades,warnSquares} from './control-calls.js'
import {reportCamp,reportCart} from './adjutant.js'

const ids=members=>members.map(u=>u.id)
const isFoot=u=>u.type==='pikeman'||u.type==='musketeer'
const strength=group=>group[0].crew?batteryCrew(group):group
const facing=team=>team?-Math.PI/4:Math.PI*.75
export class ControlGame extends CombatRange{
  constructor({bots=[false,true],random=Math.random,map=controlMap(),startingSupply=!map.practice}={}){
    super('control',random,'musketeer',map)
    this.bots=bots
    this.points=this.map.points
    this.scores=[VICTORY_SCORE,VICTORY_SCORE]
    this.scoreTime=[0,0]
    this.casualtyChecks=new Set()
    this.stock=[{...INITIAL},{...INITIAL}]
    this.companies=new Map()
    this.serial=0
    this.camps=this.halls.slice()
    this.nextService=this.nextBot=0
    this.records=this.camps.map(()=>({raised:0,retreats:0,replaced:0,rescued:0,returned:0,restored:0,captured:0,recrewed:0}))
    for(const b of this.camps){
      b.maxHp=b.hp=CAMP_HP
      b.damage=b.range=0
      b.gateAngle=facing(b.team)
      b.rangeSquad=b.team+':hall'
    }
    this.wounded=[]
    this.hospitals=this.camps.map(hospital)
    this.redoubts=createRedoubts(this)
    this.fleches=[]
    this.stakes=[]
    this.stakeSerial=this.stakeId=0
    this.fortSerial=0
    this.fortScan=0
    this.assaults=new Map()
    this.fortAims=new Map()
    this.nav.tracks=roadNetwork(this.map,this.nav)
    this.rebuildNavigation()
    this.balloons=this.camps.map(balloon)
    for(const b of this.balloons)this.byId.set(b.id,b)
    this.nextRushCheck=0
    // Practice supplies its own roster. A LAN client receives the actual
    // starting companies in the first authoritative frame.
    if(startingSupply)for(const team of [0,1]){
      const [cart]=musterCart(this,this.company(team,'supply'))
      const q=offset(this.camps[team],facing(team),5,7)
      Object.assign(cart,{...q,goalX:q.x,goalZ:q.z})
      const [tow]=musterCart(this,this.company(team,'tow'))
      const p=offset(this.camps[team],facing(team),-5,7)
      Object.assign(tow,{...p,mode:'hold',task:'idle',goalX:p.x,goalZ:p.z})
      // Leave the gate and the hospital clear. Starting troops have no
      // purchase cost, queue entry or recruitment notification.
      this.placeBattery(this.company(team,'fieldgun'),offset(this.camps[team],facing(team),0,CAMP_RADIUS-1.25))
    }
  }
  rebuildNavigation(){
    this.nav.rebuild([...this.buildings,...this.redoubts.filter(b=>b.hp>0),...this.hospitals.filter(h=>this.camps[h.team].hp>0)],this.nodes,()=>{
      markForts(this);markStakes(this)
    })
  }
  combatReach(u,t){
    return fortRange(u)??super.combatReach(u,t)
  }
  clearOrder(u,hold=false){
    u.holdPosition=false
    if(u.variant==='jaeger'){
      u.riflePost=null
      if(!hold)leaveAmbush(u)
    }
    super.clearOrder(u,hold)
  }
  displace(u,dx,dz){
    if(this.fleches?.length&&heldThreshold(this,u,u.x+dx,u.z+dz))return false
    return super.displace(u,dx,dz)
  }
  navigation(u){
    const rider=u.type==='rider'
    if(rider&&this.riderNav?.rev!==this.nav.rev)this.riderNav=this.nav.forRiders(this.nodes,CANOPY_RADIUS)
    const base=rider?this.riderNav:this.nav
    const collecting=u.support==='evac'&&['auto','pickup','rescue'].includes(u.mode)
    return (collecting||u.retreating||u.support&&u.mode==='home')&&this.fleches?.length?retreatGrid(this,base,u):base
  }
  canTarget(u,t){
    if(t.type==='stake')return u.type==='fieldgun'&&!!t.hp
    if(u.type==='rider'&&t.fortReady&&(this.bots[u.team]||u.screenForts))return false
    if(t.type==='parapet')return u.type==='fieldgun'&&!!t.hp
    if(u.fortId&&!inArc(this,u,t))return false
    if(u.type!=='rider'||!isMelee(u))return true
    if(t.rangeRoom)return false
    return !this.inForest(t)||!!this.navigation(u).project(t.x,t.z,u,u.range+t.radius)
  }
  selected(ids,team=0){
    return [...new Set(ids)].map(id=>this.get(id)).filter(u=>u?.team===team&&!['redoubt','parapet','stake'].includes(u.type)&&!u.wounded&&(u.hp>0&&!u.abandoned||u.kind==='balloon'))
  }
  army(team,includeSupport=false){
    return squads(this.units.filter(u=>u.team===team&&u.hp>0&&!u.parentId&&!u.abandoned&&(includeSupport||!u.support)))
  }
  inForest(u){
    const p=this.get(u.parentId)??u
    return this.map.inForest(p.x,p.z)
  }
  canSee(team,target){
    if(!target)return false
    if(target.team===team||target.kind==='building'&&!['redoubt','parapet','stake'].includes(target.type))return true
    const p=this.get(target.parentId)??target
    if(p.ambush)return false
    const cache=this.contacts?.[team]
    if(cache?.has(p))return cache.get(p)
    const seen=spot(this,team,p)
    cache?.set(p,seen)
    return seen
  }
  canSeeEvent(team,e){
    if(e.type==='dispatch'||e.type==='fieldCall')return e.team===team
    if(e.team===team&&!['gunImpact','grenadeImpact','roundMiss','grenadeLand'].includes(e.type))return true
    if(e.type==='gunImpact'||e.type==='grenadeImpact'||e.type==='roundMiss'||e.type==='grenadeLand')
      return spot(this,team,e)
    const source=this.get(e.sourceId??e.attackerId)
    if(source)return this.canSee(team,source)
    return e.team===team||spot(this,team,e.origin??e)
  }
  showGrenade(team,s){
    return this.canSeeEvent(team,s)||s.landed&&spot(this,team,{x:s.targetX,z:s.targetZ})
  }
  pointStatus(team,p){
    if(!p.progress&&!p.contested||p.owner===team||p.claim===team||spot(this,team,p))return p
    return {...p,progress:0,claim:null,contested:false}
  }
  lane(a,b){
    const lane=super.lane(a,b)
    // Bullet collision is checked again at impact. Explosions and melee
    // have their own damage paths and do not use this multiplier.
    if(b.kind==='unit'&&this.inForest(b))lane.multiplier*=FOREST.bullet
    if(this.stakes.length&&b.kind==='unit'&&a.type!=='fieldgun'){
      if(isMelee(a)){
        if(a.type!=='pikeman'&&acrossStakes(this,a,b,4))lane.blocked=true
      }else if(acrossStakes(this,a,b,1.85)){
        lane.multiplier*=.93
        lane.surface='wood'
      }
    }
    return this.fleches?.length?fortCover(this,a,b,lane):lane
  }
  squadSelection(keys,team=0,linked=true){
    const names=new Set(this.selected(keys,team).map(u=>u.rangeSquad))
    if(linked)for(const key of names){
      const c=this.companies.get(key)
      if(c?.escortFor||c?.escortBy)names.add(c.escortFor??c.escortBy)
    }
    return ids(this.units.filter(u=>u.team===team&&u.hp>0&&!u.parentId&&!u.abandoned&&names.has(u.rangeSquad)))
  }
  previewOrder(keys,x,z,cover,angle,mode,team=0){
    const leads=keys.filter(id=>!this.companies.get(this.get(id)?.rangeSquad)?.escortFor)
    return super.previewOrder(leads,x,z,cover,angle,mode,team)
  }
  rates(team,dt=0){
    return flow(armyCounts(this.companies.values(),team),this.points,team,this.time,dt)
  }
  notice(team,text,alarm=false){this.events.push({type:'dispatch',team,text,alarm})}
  slotsUsed(team){
    return this.army(team).filter(([u])=>usesSlot(this.companies.get(u.rangeSquad)?.role)).length+
      this.camps[team].queue.filter(j=>usesSlot(j.role)).length
  }
  recruitError(team,role){
    if(this.rangeResult||typeof role!=='string'||!Object.hasOwn(JOBS,role))return 'Приказ недоступен'
    const camp=this.camps[team],job=JOBS[role]
    if(camp.hp<=0)return 'Штаб уничтожен'
    if(isCavalry(role)&&this.time+1e-7<CAVALRY_UNLOCK)return 'Конница доступна с 5:00'
    if(role==='fieldgun'&&this.time+1e-7<GUN_UNLOCK)return 'Наём дополнительных батарей с 10:00'
    if(usesSlot(role)&&this.slotsUsed(team)>=MAX_COMPANIES)return 'Предел найма · '+MAX_COMPANIES+' отрядов пехоты и конницы'
    if(job.seconds&&camp.queue.length>=5)return 'В очереди уже пять отрядов'
    const key=missing(this.stock[team],job.cost)
    return key?'Не хватает ресурса «'+RESOURCES[key].label+'»':''
  }
  recruit(team,role){
    const error=this.recruitError(team,role)
    if(error)return error
    spend(this.stock[team],JOBS[role].cost)
    if(!JOBS[role].seconds)this.muster(team,role)
    else this.camps[team].queue.push({role,progress:0})
    return ''
  }
  cancelRecruit(team){
    const job=this.camps[team].queue.pop()
    if(!job)return 'Очередь пуста'
    for(const [key,n] of Object.entries(JOBS[job.role].cost))this.stock[team][key]+=n
    return ''
  }
  company(team,role,key=team+':'+role+':'+(++this.serial)){
    const c={key,team,role,rank:0,xp:0,nextReinforce:0,readyAt:0,rushUntil:0,formation:null}
    if(role==='grenadier')c.grenades=grenadeCapacity(c)
    this.companies.set(key,c)
    return c
  }
  gate(team,side=0){return offset(this.camps[team],facing(team),side,5.95)}
  soldier(c,p,gun=null,soldierId=null){
    const type=isCavalry(c.role)?'rider':c.role==='fieldgun'?'gunner':c.role==='pikeman'?'pikeman':'musketeer'
    const u=this.addUnit(type,c.team,p.x,p.z)
    Object.assign(u,{start:p,soldierId:soldierId??u.id,rangeSquad:c.key,angle:facing(c.team),rank:c.rank})
    if(type==='gunner'){u.parentId=gun?.id??null;return u}
    if(c.heavy)u.heavy=true
    u.marchSpeed=marchSpeed(c)
    if(type==='rider'){
      const {stats}=JOBS[c.role]
      Object.assign(u,stats,{variant:c.role,maxHp:stats.hp})
      if(isShooter(u))u.rounds=roundsPerMan(u)
      if(stats.baseAccuracy)u.accuracy=stats.baseAccuracy+RANK_BONUS[c.rank].accuracy/100
      return u
    }
    u.look='next'
    if(type==='pikeman')u.variant='veteran'
    else{
      u.baseAccuracy=.72
      if(c.role==='jaeger')Object.assign(u,RIFLE)
      if(c.role==='grenadier')Object.assign(u,{variant:c.role,range:20,baseAccuracy:.67,damage:24,hp:84,maxHp:84})
      u.accuracy=u.baseAccuracy+RANK_BONUS[c.rank].accuracy/100
    }
    if(isShooter(u))u.rounds=roundsPerMan(u)
    return u
  }
  restoreCompany(team,key){
    const h=this.hospitals[team],lost=h.lost.find(c=>c.key===key)
    if(!this.camps[team].hp)return 'Штаб уничтожен'
    if(!lost||this.companies.has(key))return 'Отряд недоступен'
    if(usesSlot(lost.role)&&this.slotsUsed(team)>=MAX_COMPANIES)return 'Нужен свободный боевой слот'
    const count=companySize(lost.role)
    const patients=h.reserve.filter(p=>p.squad===key).slice(0,count)
    if(!patients.length)return 'Сначала доставьте и вылечите бойцов этого отряда'
    const c=this.company(team,lost.role,key)
    setCompanyRank(c,restoredRank(lost));c.xp=RANKS[c.rank];c.heavy=lost.heavy
    c.nextReinforce=this.time+2.5;c.readyAt=lost.readyAt
    if(lost.grenadeAt>this.time)this.grenadeReadyAt.set(key,lost.grenadeAt)
    c.recovering=true;c.retreatAt=this.time
    h.lost.splice(h.lost.indexOf(lost),1)
    h.reserve=h.reserve.filter(p=>!patients.includes(p))
    const group=this.deployFromGate(c,patients)
    this.station(group,this.quarters(team,key),team)
    this.records[team].returned+=group.length
    this.records[team].restored++
    const name=c.role==='fieldgun'?'Расчёт':JOBS[c.role].name
    this.notice(team,name+' · в строю '+group.length+' · ветеранство '+lost.rank+' → '+c.rank)
    return ''
  }
  // Distribute companies around the camp instead of piling up on the gate.
  quarters(team,ignore=null){
    const home=this.camps[team],spots=this.army(team).filter(g=>g[0].rangeSquad!==ignore)
      .map(group=>centre(group.map(u=>u.rangePost??u)))
    let best,space=-1
    for(const i of [0,-1,1,-2,2,-3,3,-4,4,5]){
      const p=offset(home,facing(team)+i*Math.PI/5,0,12.3)
      const room=Math.min(...spots.map(q=>distance(q,p)))
      if(room>7)return p
      if(room>space){best=p;space=room}
    }
    return best
  }
  // Quarter a company in a compact block inside the healing radius.
  // These are temporary parade positions, never a switch to bayonets.
  station(group,spot,team){
    const camp=this.camps[team]
    let angle=bearing(camp,spot)
    if(group[0].formation==='column'){
      // Long files can be pushed outside the healing circle by the hospital
      // or a guard post. Pivot around the assigned spot to keep them inside.
      const origin=angle
      for(const turn of [0,1,-1,2,-2,3,-3]){
        const a=origin+turn*Math.PI/6
        const slots=deployment(this,group,spot.x,spot.z,a)
        if(slots.length===group.length&&slots.every(p=>distance(p,camp)<=CAMP_RADIUS)){
          angle=a
          break
        }
      }
    }
    if(group[0].crew||group[0].formation||group[0].type==='rider'){
      super.order(ids(group),spot.x,spot.z,null,'move',null,angle,team)
      return
    }
    const files=group.map((m,i)=>({...m,formation:'ranks',fileRow:i%3,guard:false}))
    const slots=deployment(this,files,spot.x,spot.z,angle)
    for(const p of slots){
      const m=this.get(p.id)
      this.clearOrder(m)
      m.rangePost=p;m.rangeFacing=p.angle
      this.assign(m,'move',null,p.x,p.z)
    }
    this.startMarch(group)
  }
  deployFromGate(c,patients=null){
    const {team,role}=c,n=patients?.length??companySize(role),mounted=isCavalry(role)
    const group=Array.from({length:n},(_,i)=>{
      const row=Math.floor(i/3),width=Math.min(3,n-row*3)
      const p=this.gate(team,(i%3-(width-1)/2)*(mounted?1.85:1.14))
      const step=(Math.ceil(n/3)-1-row)*(mounted?2.1:.95)
      const slot=offset(p,facing(team),0,step)
      return this.soldier(c,this.nav.free(slot.x,slot.z)?slot:p,null,patients?.[i].soldier)
    })
    if(canColumn(role))setFiles(this,c,group,'column',facing(team))
    return group
  }
  placeBattery(c,park){
    const team=c.team
    return posts(park,facing(team)).map(q=>{
      const gun=this.addUnit('fieldgun',team,q.x,q.z)
      Object.assign(gun,{start:q,rangeSquad:c.key,angle:q.angle,rank:c.rank})
      initPiece(gun,c.key,q.id,1)
      gun.crew=Array.from({length:GUN.men},()=>this.soldier(c,q,gun))
      this.guns.push(gun)
      positionCrew(gun,this.time,0)
      return gun
    })
  }
  muster(team,role){
    const camp=this.camps[team],c=this.company(team,role),p=this.gate(team),spot=camp.rally??this.quarters(team)
    let group
    if(isSupport(role)){
      this.records[team].raised++
      this.notice(team,JOBS[role].name+' · повозка готова')
      return musterCart(this,c)
    }
    if(role==='fieldgun'){
      const a=facing(team)
      // The park is inside the service radius. A rally flag cannot make
      // unhitched cannon march out of the camp.
      const sites=[p,...[9,12,15,19,24,30].flatMap(r=>Array.from({length:16},(_,i)=>offset(camp,a+i*Math.PI/8,0,r)))]
      const park=sites.find(q=>clearSite(this,q,a,c.key))??p
      group=this.placeBattery(c,park)
      this.records[team].raised++
      this.notice(team,'Батарея готова · 3 × 12 фунтов · для перевозки нужен буксир')
      return group
    }else group=this.deployFromGate(c)
    if(camp.rally)super.order(ids(group),spot.x,spot.z,null,'move',null,bearing(camp,spot),team)
    else this.station(group,spot,team)
    this.records[team].raised++
    this.notice(team,JOBS[role].name+' · отряд вышел из штаба')
    return group
  }
  startMarch(group){
    super.startMarch(group)
    if(group.length&&roadMarch(this,group))return
    if(['column','tercio'].includes(group[0]?.formation)&&group.every(u=>u.task==='move'&&u.rangePost))joinFormation(this,group)
  }
  coverLayout(keys,x,z,id=null,units=this.selected(keys)){
    return shelterPlan(this,units,x,z,id)
  }
  claimCover(u,group,slot){
    if(u.formation){
      const company=this.companies.get(u.rangeSquad)
      const men=this.units.filter(m=>m.hp>0&&m.rangeSquad===u.rangeSquad)
      setFiles(this,company,men,null,u.angle)
    }
    if(group.cover.indoor&&u.type==='musketeer')u.bayonet=false
    super.claimCover(u,group,slot)
  }
  orderSquads(keys,x,z,targetId=null,mode='auto',coverId=null,angle=null,team=0){
    if(this.rangeResult)return ''
    const selected=this.selected(this.squadSelection(keys,team),team).filter(u=>
      !u.retreating&&!u.towedBy&&!this.companies.get(u.rangeSquad)?.escortFor)
    const target=this.get(targetId)
    if(!selected.length)return 'Выберите боеспособный отряд'
    if(targetId!=null&&!target&&mode!=='stop')return 'Цель потеряна'
    if(target?.kind==='balloon')return 'Воздушный шар нельзя атаковать'
    if(target&&mode!=='stop'&&!this.canSee(team,target))return 'Цель вне поля зрения'
    let members=selected.filter(u=>!u.support)
    const battery=members.filter(u=>u.battery)
    if(battery.length){
      const error=batteryOrder(this,battery,x,z,target,mode,angle)
      members=members.filter(u=>!u.battery)
      if(!members.length&&!selected.some(u=>u.support))return error
    }
    if(target?.type==='stake'&&mode!=='stop'){
      members=members.filter(u=>u.type==='fieldgun')
      if(!members.length||target.team===team)return 'Используйте демонтаж пехотой или обстреляйте чужие рогатки пушкой'
    }
    for(const group of squads(members)){
      cancelWood(this,this.companies.get(group[0].rangeSquad),group)
      for(const u of group)u.holdPosition=false
    }
    if(this.fleches.length&&members.length){
      const garrison=squads(members)
      const site=!target&&angle==null&&mode==='auto'&&atFort(this,x,z,coverId)
      if(site&&visibleFort(this,site,team)){
        const enemy=this.units.find(u=>u.fortId===site.id&&u.team!==team&&u.hp&&this.canSee(team,u))
        if(enemy)return this.orderSquads(keys,enemy.x,enemy.z,enemy.id,'attack',null,null,team)
        const group=garrison.find(a=>canEnterFort(this.companies.get(a[0].rangeSquad)?.role))
        return enterFort(this,group,site)
      }
      for(const group of garrison){
        const a=group[0],f=fortOf(this,a)
        if(!f)continue
        if(built(f)&&(mode==='stop'||target?.team===1-team)){
          if(mode==='stop'&&f.work){f.work=null;f.dirty=true}
          f.focus=mode==='stop'?null:target.rangeSquad
          if(f.focus)for(const u of group)u.silent=false
          members=members.filter(u=>u.fortId!==f.id)
        }else abandonFort(this,this.companies.get(a.rangeSquad))
      }
      if(!members.length&&!selected.some(u=>u.support))return ''
    }
    if(!target&&angle==null&&mode==='auto'&&Number.isFinite(x+z)){
      const site=shelterAt(this.map,x,z,coverId)
      if(site?.indoor){
        const defender=occupant(this,site,team)
        if(defender?.team===1-team)return this.orderSquads(keys,defender.x,defender.z,defender.id,'attack',null,null,team)
        if(!members.some(isFoot))return 'Занять здание может только пехота'
        if(defender&&members.includes(defender))return ''
        if(defender||this.units.some(u=>u.hp>0&&u.team===team&&u.rangeEnter&&
          u.rangeCover?.group.cover.id===site.id&&!members.includes(u)))return 'Здание уже занимает другой отряд'
      }
    }
    let error=''
    for(const cart of selected)if(cart.support){
      const fort=cart.support==='supply'&&!target&&atFort(this,x,z,coverId)
      const dest=fort?.team===team?this.units.find(u=>u.fortId===fort.id&&u.hp>0):target
      const reason=orderCart(this,cart,{action:'order',x,z,mode,angle},dest)
      if(reason)error=reason
    }
    if(!members.length)return error
    if(target?.team===1-team&&mode!=='stop'&&members.every(u=>!this.canTarget(u,target))){
      const outside=this.units.some(t=>t.hp>0&&t.rangeSquad===target.rangeSquad&&this.canSee(team,t)&&this.canTarget(members[0],t))
      if(!outside)return target.rangeRoom?'Конница не может штурмовать здание':'Цель в глубине леса'
    }
    if(target?.wounded&&target.team===team)return 'Союзному раненому нужна эвакуация'
    if(mode==='assist')return 'Выберите повозку'
    for(const g of squads(members))this.companies.get(g[0].rangeSquad).claimGun=null
    if(target?.abandoned&&mode!=='stop'){
      const group=squads(members).filter(g=>(isFoot(g[0])||g[0].type==='gunner')&&g.length>=3)
        .sort((a,b)=>Number(b[0].type==='gunner')-Number(a[0].type==='gunner')||distance(centre(a),target)-distance(centre(b),target))[0]
      if(target.towedBy||target.battery?.phase==='hitch')return 'Батарея на буксире'
      if(!group)return 'Для захвата батареи нужны хотя бы три пехотинца или пушкаря'
      this.companies.get(group[0].rangeSquad).claimGun=target.id
      super.order(ids(group),target.x,target.z,null,'move',null,null,team)
    }else super.order(ids(members),x,z,targetId,mode,coverId,angle,team)
    return ''
  }
  // Commands are validated here for both the local player and the LAN server.
  command(team,cmd){
    if(this.rangeResult||!cmd)return 'Бой окончен'
    const keys=Array.isArray(cmd.ids)?cmd.ids.slice(0,this.units.length+this.balloons.length):[]
    const {x,z,action,angle,mode,target,cover}=cmd
    if(['order','rally','grenade','flight'].includes(action)&&(!Number.isFinite(x)||!Number.isFinite(z)||
      x<0||z<0||x>this.map.width||z>this.map.height))return 'Цель за пределами карты'
    if(action==='flight'||action==='hover'||action==='recall'){
      const b=this.balloons[team]
      if(!keys.includes(b.id))return 'Выберите свой воздушный шар'
      const goal=action==='hover'?b:action==='recall'?balloon(this.camps[team]):{x,z}
      b.goalX=goal.x;b.goalZ=goal.z
      return ''
    }
    if(action==='recruit')return this.recruit(team,cmd.role)
    if(action==='restore')return this.restoreCompany(team,cmd.squad)
    if(action==='cancel')return this.cancelRecruit(team)
    if(action==='rally'||action==='clearRally'){
      this.camps[team].rally=action==='rally'?this.nav.project(x,z):null
      return ''
    }
    const selected=this.selected(this.squadSelection(keys,team),team)
    if(action==='escort'||action==='unescort')return escortOrder(this,team,selected,cmd)
    const returning=new Set()
    for(const u of selected)if(u.retreating){
      const c=this.companies.get(u.rangeSquad)
      returning.add(c.escortFor??c.escortBy)
    }
    const ready=selected.filter(u=>!u.retreating&&!u.towedBy&&!returning.has(u.rangeSquad))
    if(action==='retreat'){
      const error=this.retreat(team,keys)
      const speaker=ready.find(reportsIn)
      if(!error&&speaker)fieldCall(this,speaker,'retreat')
      return error
    }
    if(['charge','platform','mark'].includes(action))return batteryAction(this,ready,cmd)
    if(action==='pad'||action==='unlimber'){
      if(!Number.isFinite(x)||!Number.isFinite(z)||x<0||z<0||x>this.map.width||z>this.map.height)return 'Укажите место на карте'
      const cart=ready.find(u=>u.support==='tow')??this.get(selected.find(u=>u.towedBy)?.towedBy)
      if(cart?.team!==team||cart.hp<=0)return 'Выберите буксир'
      if(action==='unlimber')return issueDeployment(this,cart,cmd)
      return orderCart(this,cart,cmd)
    }
    if(action==='release'){
      const gun=this.selected(keys,team).find(u=>u.towedBy)
      if(gun&&this.get(gun.towedBy)){detach(this,this.get(gun.towedBy));return ''}
    }
    if(['automatic','unload','release'].includes(action)){
      const carts=ready.filter(u=>u.support)
      if(!carts.length)return 'Выберите повозку'
      const toggleOff=action==='automatic'&&carts.every(u=>(u.staff||u.support==='supply')&&u.mode==='auto')
      for(const cart of carts)this.companies.get(cart.rangeSquad).orders=null
      return carts.map(u=>orderCart(this,u,toggleOff?{action:'order',mode:'stop'}:cmd)).find(Boolean)??''
    }
    if(!ready.length)return 'Выберите боеспособный отряд'
    const leaders=ready.filter(u=>!this.companies.get(u.rangeSquad)?.escortFor)
    if(action==='rescue')return issueRescue(this,team,leaders,cmd)
    if(action==='ambush'){
      const groups=squads(leaders)
      return groups.length===1?toggleAmbush(this,groups[0]):'Выберите один отряд егерей'
    }
    if(woodOrder(action)){
      const groups=squads(leaders)
      if(groups.length!==1)return 'Выберите один отряд пехоты'
      return issueWood(this,groups[0],cmd)
    }
    if(action==='halt'){
      const error=issueOrder(this,team,leaders,{mode:'stop',x:0,z:0})
      if(!error)for(const u of leaders)if(!u.fortId&&!u.rangeCover){
        if(u.ambush)leaveAmbush(u)
        u.rangeHold=false
      }
      return error
    }
    if(action==='hold'){
      const guard=leaders.filter(u=>!u.support&&!u.fortId)
      if(!guard.length)return 'Выберите отряд в поле'
      const hold=!guard.every(u=>u.holdPosition)
      const error=issueOrder(this,team,guard,{action,mode:'stop',hold,x:0,z:0})
      if(!error)for(const u of guard)u.holdPosition=u.rangeHold=hold
      return error
    }
    if(action==='heavy'){
      const groups=squads(leaders),c=this.companies.get(leaders[0]?.rangeSquad)
      if(groups.length!==1||c?.role!=='musketeer')return 'Выберите один отряд мушкетёров'
      if(c.heavy)return 'Доспехи уже выданы'
      if(c.rank<HEAVY.rank)return 'Нужно ветеранство III'
      if(!spend(this.stock[team],{armor:leaders.length}))return 'Нужно доспехов · '+leaders.length
      c.heavy=true;c.rushUntil=0
      for(const m of leaders){
        m.heavy=true;m.rushing=false;m.marchSpeed=marchSpeed(c)
      }
      this.notice(team,'Тяжёлые мушкетёры · получаемый урон −25%, скорость −8%, без рывка')
      return ''
    }
    if(['fortify','armFort','turnFort','repairFort'].includes(action)){
      const groups=squads(leaders)
      if(groups.length!==1)return action==='fortify'?'Выберите один отряд мушкетёров':'Выберите один гарнизон редута'
      if(action==='turnFort'||action==='repairFort')return beginWorks(this,groups[0],cmd)
      return action==='fortify'?issueFort(this,team,groups[0],cmd):upgradeFort(this,groups[0],cmd.weapon)
    }
    if(['rush','bayonet','formation'].includes(action)&&ready.some(u=>u.fortId)&&!(action==='formation'&&cmd.append===true))
      return 'Сначала выведите отряд из редута приказом марша'
    if(action==='order'||action==='capture')return issueOrder(this,team,leaders,cmd)
    if(action==='rush'){
      let used=false,speaker
      for(const group of squads(ready)){
        const c=this.companies.get(group[0].rangeSquad)
        if(!rush(this,c))continue
        used=true
        if(callsRush(group[0]))speaker??=group[0]
      }
      if(speaker&&!this.bots[team])fieldCall(this,speaker,'rush')
      return used?'':'Рывок недоступен'
    }
    if(action==='formation')return issueFormation(this,team,leaders,cmd)
    if(action==='grenade'){
      const error=throwGrenade(this,ids(ready),{x,z},team)
      if(!error&&!this.bots[team])fieldCall(this,ready.find(u=>u.variant==='grenadier'),'throw')
      return error
    }
    if(action==='bayonet'){
      const options=bayonetOptions(this,ready)
      if(options.blocked&&!options.ready.length)return 'Все стрелки заняты в рукопашной'
      const speaker=options.ready.find(u=>!!u.bayonet!==options.fix&&
        (u.variant==='grenadier'||isMusketeer(u)&&options.fix))
      const enabled=this.toggleBayonets(ids(ready),team,options)
      if(speaker&&speaker.bayonet===enabled&&!this.bots[team])fieldCall(this,speaker,enabled?'fix':'unfix')
    }
    if(action==='silence'){
      const shooters=ready.filter(u=>u.crew||isShooter(u)),silent=shooters.some(u=>!u.silent)
      const speaker=shooters.find(u=>u.variant==='grenadier'&&!!u.silent!==silent)
      if(silent&&shooters.some(u=>u.rangeAttack)){
        for(const u of shooters)this.companies.get(u.rangeSquad).orders=null
        this.orderSquads(ids(shooters),0,0,null,'stop',null,null,team)
      }
      for(const u of shooters){u.silent=silent;u.focusId=u.strikeId=null;u.windup=u.scan=0}
      if(speaker&&!this.bots[team])fieldCall(this,speaker,silent?'silence':'fire')
    }
    return ''
  }
  form(group,shape,keepOrder=true){
    const first=group[0],c=this.companies.get(first.rangeSquad)
    if(c.woodwork){cancelWood(this,c,group);c.orders=null}
    for(const u of group)u.holdPosition=false
    if(c.fortId)abandonFort(this,c)
    const attack=group.find(u=>u.rangeAttack)
    const target=keepOrder&&attack&&this.attackTargets(attack)[0]
    const route=keepOrder&&group.find(u=>u.rangePatrol)?.rangePatrol.destination
    const moving=keepOrder&&group.some(u=>u.task==='move'&&u.rangePost)
    const posts=group.map(u=>u.rangePost).filter(Boolean)
    const goal=route||(moving&&posts.length?posts[0].destination??centre(posts):centre(group))
    const angle=first.squareFacing??first.rangeFacing??first.angle
    const holding=(shape==='square'||shape==='tercio')&&c.formation===shape&&!attack&&!moving&&!route
    setFiles(this,c,group,shape,angle)
    c.claimGun=null
    if(holding){
      // Closing a gap must not cancel the thrusts and shots of every
      // defender. Order the displaced men together so they can pass.
      for(const p of deployment(this,group,goal.x,goal.z,angle)){
        const u=this.get(p.id)
        u.rangePost=p;u.rangeFacing=p.angle
        if(distance(u,p)>.24&&!u.windup&&!u.bayonetWindup)this.assign(u,'move',null,p.x,p.z)
      }
    }else if(route){
      super.order(ids(group),goal.x,goal.z,null,'attack',null,route.angle,c.team)
      if(target)this.beginAttack(group,target)
    }else if(target){
      for(const u of group)this.clearOrder(u)
      this.beginAttack(group,target)
    }else super.order(ids(group),goal.x,goal.z,null,'move',null,angle,c.team)
  }
  toggleBayonets(keys,team=0,options=null){
    // Preserve the entitlement of a formed square or three ranks before
    // switching the guards and the riflemen to a full bayonet assault.
    options??=bayonetOptions(this,this.selected(this.squadSelection(keys,team),team))
    const mixed=squads(options.ready).filter(a=>a[0].formation==='ranks'||a[0].formation==='square')
    for(const group of mixed)this.form(group,null)
    return super.toggleBayonets(keys,team,options)
  }
  contactDistance(u,t,from,to){return contactDistance(this,u,t,from,to)}
  planAttack(group){
    const u=group[0]
    if(u.formation==='tercio'&&u.rangeAttack){
      const targets=this.attackTargets(u)
      if(targets.length)tercioAttack(this,group,targets,u.rangeAttack)
      return
    }
    if(u.formation!=='square'||group.some(m=>!m.guard))return super.planAttack(group)
    const targets=this.attackTargets(u)
    if(targets.length)squareAttack(this,group,targets,u.rangeAttack)
  }
  updateTactics(){
    for(const group of squads(this.units.filter(u=>u.hp>0&&u.formation&&!u.retreating))){
      const c=this.companies.get(group[0].rangeSquad)
      // Casualties in a pike fight must not interrupt every surviving thrust.
      if(c?.formation==='tercio'&&group.some(m=>m.rangeAttack))continue
      if(c?.formation==='column'&&group.some(m=>m.rangeDaggerTarget!=null))continue
      if(c&&!c.woodwork&&!c.escortFor&&!group[0].holdPosition&&c.formedCount!==group.length&&!c.claimGun)this.form(group,group.length<3&&c.formation!=='column'?null:c.formation)
    }
    super.updateTactics()
  }
  updateMarch(){
    super.updateMarch()
    for(const u of this.units)u.onTrack=false
    if(this.time>=this.nextRushCheck){
      this.nextRushCheck=this.time+.10
      for(const group of squads(this.units.filter(u=>u.hp>0&&!u.parentId&&!u.abandoned&&u.rangeAttack))){
        const c=this.companies.get(group[0].rangeSquad)
        warnSquares(this,group)
        if(c&&autoRush(this,c,group)&&callsRush(group[0])&&!this.bots[c.team])fieldCall(this,group[0],'rush',true)
      }
    }
    for(const u of this.units)if(u.marchSpeed){
      const c=this.companies.get(u.rangeSquad)
      u.rushing=!u.retreating&&!c?.heavy&&c?.rushUntil>this.time
      if(u.rushing)u.rangeCohesion*=RUSH[c.role].factor
    }
    updateEscorts(this)
  }
  surfaceSpeed(u){
    u.onTrack=!!(roadUser(u)&&this.nav.tracks?.on(u.x,u.z))
    if(u.towing||u.towedBy)return u.onTrack?1.25:.8
    const laden=u.variant==='jaeger'&&this.companies.get(u.rangeSquad)?.branches
    return (u.onTrack?roadFactor(u):1)*(laden?.8:1)
  }
  // Resolve a whole volley before issuing orders. Check only companies that
  // actually lost men, so survivors can recover or leave HQ understrength.
  checkRetreats(){
    for(const key of this.casualtyChecks){
      const c=this.companies.get(key)
      if(!c||!this.camps[c.team].hp)continue
      const group=this.units.filter(u=>u.rangeSquad===key&&u.hp>0&&!u.parentId)
      const u=group[0]
      if(!u||u.retreating||group.length>retreatLimit(c.role))continue
      if(this.retreat(c.team,[u.id]))continue
      this.notice(c.team,JOBS[c.role].name+' · осталось '+group.length+' · автоматический отход',true)
      if(reportsIn(u)&&!this.bots[c.team])fieldCall(this,u,'retreat',true)
    }
    this.casualtyChecks.clear()
  }
  retreat(team,keys){
    if(this.camps[team].hp<=0)return 'Штаб уничтожен'
    const groups=squads(this.selected(this.squadSelection(keys,team),team).filter(u=>!u.retreating&&(!u.towedBy||u.battery)))
    if(!groups.length)return 'Нет отрядов для отступления'
    for(let group of groups){
      this.companies.get(group[0].rangeSquad).orders=null
      if(group[0].support){orderCart(this,group[0],{action:'retreat'});continue}
      const c=this.companies.get(group[0].rangeSquad)
      cancelWood(this,c,group,true)
      for(const u of group)u.holdPosition=false
      if(c.fortId)abandonFort(this,c)
      c.claimGun=null
      if(group[0].battery){
        const survivors=batteryCrew(group)
        for(const gun of group){
          if(gun.hook)detach(this,this.get(gun.hook))
          this.clearOrder(gun,true)
          gun.crew=[];gun.crewKey=c.key;gun.crewTeam=c.team;gun.deliveredBy=null
          gun.team=-1;gun.abandoned=true;gun.rangeSquad='abandoned:'+gun.batteryId
          initPiece(gun,gun.batteryId,gun.slot,gun.battery.platform)
          if(gun.towedBy)gun.battery.phase='limbered'
        }
        for(const man of survivors){
          man.parentId=null
          delete man.localX;delete man.localZ
          this.clearOrder(man)
        }
        if(!survivors.length)continue
        group=survivors
        this.notice(team,'Пушкари отходят пешком · орудия остались на позиции')
      }
      c.recovering=true;c.retreatAt=this.time;c.rushUntil=0
      if(c.formation)setFiles(this,c,group,null,facing(team))
      c.quarters=this.quarters(team,c.key)
      this.records[team].retreats++
      this.returnHome(group,c)
    }
    return ''
  }
  returnHome(group,c){
    const p=c.quarters
    for(const u of group){
      u.retreating=true
      u.rangeDaggerTarget=null
    }
    this.station(group,p,c.team)
  }
  updateRangeUnit(u,dt){
    if(u.ambushShot&&u.ambushShot<=this.time)u.ambushShot=0
    if(u.woodPost)return workStep(this,u,dt)
    if(u.support)return supportTick(this,u,dt)
    if(u.towedBy)return
    if(u.battery)return super.updateRangeUnit(u,dt)
    if(u.fortId&&defendFort(this,u,dt))return
    if(this.assaults.size&&assaultStep(this,u,dt))return
    const aim=this.get(u.strikeId??u.focusId)
    if(aim?.wounded&&u.rangeAttack?.anchor!==aim.id&&this.activeEnemy(u)){
      u.strikeId=u.focusId=null
      u.windup=u.scan=0
    }
    if(aim&&(!this.canSee(u.team,aim)||u.variant==='jaeger'&&u.windup>0&&!canShoot(this,u))){
      u.strikeId=u.focusId=null
      u.windup=u.scan=0
    }
    if(!u.retreating){
      if(u.staggerUntil>this.time){u.anim='idle';u.cd=Math.max(0,u.cd-dt);return}
      if(u.guard)return guardPost(this,u,dt)
      return super.updateRangeUnit(u,dt)
    }
    u.cd=Math.max(0,u.cd-dt)
    u.rangeCohesion=u.crew?1.65:2.05
    if(u.task==='move'&&this.approach(u,u.goalX,u.goalZ,0,dt))this.assign(u,'idle')
  }
  takeGun(c,group,gun){
    if(!gun?.abandoned||gun.towedBy||gun.battery.phase==='hitch'||group.length<3){c.claimGun=null;return}
    const guns=pieces(this,gun).sort((a,b)=>a.slot-b.slot)
    const total=Math.min(group.length,guns.length*GUN.men)
    const nearby=group.filter(u=>distance(u,gun)<=8.5).sort((a,b)=>distance(a,gun)-distance(b,gun))
    if(nearby.length<total){
      if(group.every(u=>u.task!=='move'))super.order(ids(group),gun.x,gun.z,null,'move',null,bearing(centre(group),gun),c.team)
      return
    }
    const crew=nearby.slice(0,total),company=group[0].type==='gunner'?c:this.company(c.team,'fieldgun')
    c.claimGun=null
    for(const u of crew){
      if(u.bundle)c.branches--
      this.clearOrder(u)
      this.units.splice(this.units.indexOf(u),1)
      this.byId.delete(u.id)
    }
    for(const [i,piece] of guns.entries()){
      Object.assign(piece,{abandoned:false,deliveredBy:null,team:c.team,rangeSquad:company.key,rank:company.rank,
        silent:false,retreating:false})
      this.clearOrder(piece,true)
      emplace(piece,piece.battery.platform)
      piece.crew=crew.filter((_,k)=>k%guns.length===i).map(u=>{
        const man=this.soldier(company,piece,piece,u.soldierId)
        man.hp=Math.max(1,Math.round(man.maxHp*u.hp/u.maxHp))
        return man
      })
      positionCrew(piece,this.time,0)
    }
    if(company!==c)this.casualtyChecks.add(c.key)
    this.records[c.team].recrewed++
    this.notice(c.team,'Батарея занята · в расчёте '+total+' из '+companySize('fieldgun'))
  }
  replacement(c,vacancies,priority){
    const {patient,cost,waiting}=reinforcement(this,c,vacancies)
    if(waiting)return
    if(patient){
      const queue=this.hospitals[c.team].reserve
      queue.splice(queue.indexOf(patient),1)
      this.records[c.team].returned++
    }else if(Object.keys(cost).some(k=>priority[c.team].has(k))||!spend(this.stock[c.team],cost))return
    this.records[c.team].replaced++
    c.nextReinforce=this.time+2.5
    return {patient}
  }
  // A neutral battery has no active company, so admit it to camp service
  // through the wagon that actually brought it home. Never recruit in transit.
  receiveBattery(gun,priority){
    const cart=this.get(gun.towedBy),team=cart?.team??gun.deliveredBy
    const camp=this.camps[team]
    if(!camp?.hp||gun.hook||cart&&cart.mode!=='hold'||distance(cart??gun,camp)>CAMP_RADIUS)return
    const guns=pieces(this,gun).sort((a,b)=>a.slot-b.slot)
    if(guns.some(m=>!m.abandoned||this.time-m.lastCombat<4))return
    // The old crew may already be serving a different captured battery.
    const key=gun.crewTeam===team&&!this.guns.some(m=>!m.abandoned&&m.rangeSquad===gun.crewKey)
      ?gun.crewKey:undefined
    let c=this.companies.get(key)
    let men=c?this.units.filter(u=>u.hp>0&&u.rangeSquad===key&&u.type==='gunner'):[]
    if(men.length){
      // A retreat preserves the actual men, their health and their stars.
      if(c.claimGun||men.some(m=>m.parentId||m.retreating||m.task!=='idle')||distance(centre(men),camp)>CAMP_RADIUS)return
    }else{
      const recruit={key,team,role:'fieldgun'}
      const paid=this.replacement(recruit,companySize('fieldgun'),priority)
      if(!paid)return
      const h=this.hospitals[team]
      h.lost=h.lost.filter(old=>old.key!==key)
      c=this.company(team,'fieldgun',key)
      c.nextReinforce=recruit.nextReinforce
      men=[this.soldier(c,gun,gun,paid.patient?.soldier)]
    }
    c.orders=null;c.recovering=true
    for(const [i,piece] of guns.entries()){
      Object.assign(piece,{team,abandoned:false,deliveredBy:null,rangeSquad:c.key,rank:c.rank,
        silent:false,retreating:false,crew:men.filter((_,j)=>j%guns.length===i)})
      if(!cart)emplace(piece,piece.battery.platform)
      for(const m of piece.crew){
        this.clearOrder(m,true)
        m.parentId=piece.id;m.rank=c.rank;m.retreating=false
      }
      if(!cart)positionCrew(piece,this.time,0)
    }
    this.records[team].recrewed++
    this.notice(team,'Батарея в лагере · пушкарей '+men.length+' из '+companySize('fieldgun'))
  }
  service(){
    const priority=reinforceRedoubts(this)
    for(const gun of this.guns)if(gun.abandoned&&!gun.slot)this.receiveBattery(gun,priority)
    const groups=squads(this.units.filter(u=>!u.parentId&&!u.abandoned&&!u.support&&u.hp>0&&
      (!u.towedBy||this.get(u.towedBy)?.mode==='hold')))
    for(const group of groups){
      const u=group[0],c=this.companies.get(u.rangeSquad),camp=this.camps[c.team]
      if(c.claimGun){this.takeGun(c,group,this.get(c.claimGun));continue}
      if(c.woodwork)continue
      // A line can be wider than the camp. Use the same centre as capture
      // and the visible company badge, including on ordinary move orders.
      const cart=this.get(u.towedBy),mid=cart??centre(group),near=distance(mid,camp)<=CAMP_RADIUS
      if(u.retreating){
        const stopped=group.every(m=>m.task!=='move')
        if(camp.hp<=0||near&&(distance(mid,c.quarters)<2.5||stopped)){
          for(const m of group){this.clearOrder(m,true);m.retreating=false}
          if(camp.hp>0&&canColumn(c.role)){
            setFiles(this,c,group,'column',bearing(camp,c.quarters))
            this.station(group,c.quarters,c.team)
          }
          c.quarters=null
        }else{
          if(stopped)this.returnHome(group,c)
          continue
        }
      }
      const men=strength(group)
      if(near&&camp.hp&&isShooter(u))loadCompany(this,group)
      if(c.recovering&&(!near||camp.hp<=0))c.recovering=false
      if(!near||camp.hp<=0||group.some(m=>m.task==='attack')||[...men,u].some(m=>this.time-m.lastCombat<4)){
        c.nextReinforce=this.time+2.5
        continue
      }
      for(const m of men)m.hp=Math.min(m.maxHp,m.hp+2)
      const full=companySize(c.role)
      if(men.length>=full){if(men.every(m=>m.hp===m.maxHp))c.recovering=false;continue}
      if(this.time<c.nextReinforce)continue
      // Do not turn a departing column back just to put a recruit in line.
      const post=cart??centre(group.map(m=>m.task==='move'?{x:m.goalX,z:m.goalZ}:m))
      if(distance(post,camp)>CAMP_RADIUS+.5)continue
      const replacement=this.replacement(c,full-men.length,priority)
      if(!replacement)continue
      const {patient}=replacement
      if(u.crew){
        const gun=group.reduce((a,m)=>livingCrew(m).length<livingCrew(a).length?m:a)
        const i=gun.crew.findIndex(m=>m.hp<=0)
        gun.crew[i<0?gun.crew.length:i]=this.soldier(c,gun,gun,patient?.soldier)
        if(!cart)positionCrew(gun,this.time,0)
      }else{
        const man=this.soldier(c,this.gate(c.team),null,patient?.soldier)
        man.bayonet=u.bayonet;man.silent=u.silent
        if(c.formation)setFiles(this,c,[...group,man],c.formation,facing(c.team))
        const pos=offset(camp,bearing(camp,post),0,Math.min(distance(post,camp),12.3))
        if(c.fortId){man.fortId=c.fortId;fortOf(this,c).dirty=true}
        else this.station([...group,man],pos,c.team)
      }
    }
    archiveCompanies(this,new Set(this.units.filter(u=>u.hp>0&&!u.abandoned).map(u=>u.rangeSquad)))
  }
  capture(dt){
    const positions=squads(this.units.filter(u=>u.hp>0&&!u.parentId&&u.type!=='gunner'&&!u.abandoned&&!u.retreating&&!u.support&&!u.towedBy)).map(g=>({...centre(g),team:g[0].team}))
    for(const p of this.points){
      let mask=0
      for(const q of positions)if((p.x-q.x)**2+(p.z-q.z)**2<=CAPTURE_RADIUS**2)mask|=1<<q.team
      p.contested=mask===3
      if(p.contested)continue
      const team=mask===1?0:mask===2?1:null
      if(team===null||team===p.owner||p.claim!==null&&p.claim!==team){
        p.progress=Math.max(0,p.progress-dt/CAPTURE_SECONDS)
        if(!p.progress)p.claim=null
        continue
      }
      p.claim=team
      p.progress+=dt/(p.owner===null?CAPTURE_SECONDS:CAPTURE_SECONDS/2)
      if(p.progress+1e-8<1)continue
      p.progress=0;p.claim=null
      if(p.owner!==null){
        this.notice(p.owner,isVictory(p)?victoryName(p,p.owner)+' потеряна':'Потеряна точка №'+p.id+' · '+RESOURCES[p.resource].short,true)
        p.owner=null
      }else{
        p.owner=team
        this.records[team].captured++
        const r=RESOURCES[p.resource]
        if(isVictory(p)){
          this.notice(team,victoryName(p,team)+' захвачена')
          this.notice(1-team,victoryName(p,1-team)+' у противника',true)
        }else this.notice(team,'Точка №'+p.id+' · '+r.label+' +'+amountText(r.bonus)+'/мин')
      }
    }
  }
  updateScore(team,dt){
    if(team===null||this.map.practice)return
    const losing=1-team
    this.scoreTime[losing]+=dt
    const loss=Math.floor(this.scoreTime[losing]+1e-8)
    if(!loss)return
    this.scoreTime[losing]=Math.max(0,this.scoreTime[losing]-loss)
    this.scores[losing]=Math.max(0,this.scores[losing]-loss)
    if(!this.scores[losing])this.finishMatch(team,'points')
  }
  finishMatch(winner,reason){
    this.rangeEndedAt=this.time
    this.winner=winner
    this.victoryReason=reason
    this.rangeResult=winner===null?'Ничья':winner?'Поражение':'Победа'
  }
  payShot(u,amount){return amount==null?consumeRound(this,u):spend(this.stock[u.team],{ammo:amount})}
  canTieUp(t,u){
    if(u.fortId||this.stakes.length&&acrossStakes(this,u,t,4))return false
    if(this.fleches.length&&blockedMelee(this,u,t))return false
    return screen(this,t,u)===u
  }
  canEngage(u){
    return isMelee(u)||!u.silent&&canShoot(this,u)
  }
  enemy(u){
    if(u.support||u.type==='gunner'||u.towedBy||this.companies.get(u.rangeSquad)?.escortFor||!this.canEngage(u))return null
    return this.activeEnemy(u)??lastResort(this,u)
  }
  activeEnemy(u){
    const target=super.enemy(u)
    if(target||u.task!=='idle'||u.silent&&!isMelee(u))return target
    let nearest=null
    for(const fort of this.redoubts)if(fort.team!==u.team&&fort.hp>0&&this.canHit(u,fort)&&
      (!u.crew||Math.cos(bearing(u,fort)-(u.rangeFacing??u.angle))>.81)&&
      (!nearest||distance(u,fort)<distance(u,nearest)))nearest=fort
    if(nearest)return nearest
    const b=this.camps[1-u.team]
    return b.hp>0&&this.canHit(u,b)&&(!u.crew||Math.cos(bearing(u,b)-(u.rangeFacing??u.angle))>.81)?b:null
  }
  fight(u,t,dt){
    if(u.holdPosition&&!this.canHit(u,t)){u.focusId=null;return}
    if(!this.canTarget(u,t)){this.assign(u,'idle');return}
    if(t.kind==='balloon'||t.abandoned||t.team===u.team){this.clearOrder(u);return}
    if(t.kind==='balloon'||!this.canSee(u.team,t))return
    if(!isMelee(u)&&!canShoot(this,u)&&this.canHit(u,t)){
      this.turn(u,t.x-u.x,t.z-u.z,dt)
      return
    }
    if(u.formation==='tercio'&&u.rangeSlot&&u.task==='attack'&&!this.canHit(u,t)){
      const slot=u.rangeSlot
      if(!this.approach(u,slot.x,slot.z,0,dt))return
      u.rangeSlot=null
    }
    if(isMelee(u)&&!u.guard){
      t=screen(this,u,t)
      if(u.task==='attack')incoming(this,t,u)
    }
    if(this.stakes.length&&isMelee(u)&&u.type!=='pikeman'&&acrossStakes(this,u,t,3)){
      u.bayonetWindup=null
      if(u.task==='attack')this.approach(u,t.x,t.z,0,dt)
      return
    }
    super.fight(u,t,dt)
    // A depleted crew may take 42 seconds between hits. Count an ongoing
    // siege in range as combat, including reload, but not the march to camp.
    if(t.type==='hall'&&u.anim==='attack')t.lastCombat=this.time
  }
  strike(u,t){
    if(t.kind==='balloon'||!this.canSee(u.team,t)||!this.canTarget(u,t))return
    if(this.stakes.length&&isMelee(u)&&u.type!=='pikeman'&&acrossStakes(this,u,t,4))return
    if(isMelee(u)&&this.fleches.length){
      if(blockedMelee(this,u,t))return
      const line=this.assaults.get(u.id)
      if(t.fortId&&line&&(!line.first||t.opening!==line.door.index))return
    }
    const count=this.inFlight.length,before=t.hp
    super.strike(u,t)
    if(u.guard&&t.hp<before)repel(this,u,t)
    if(this.inFlight.length>count){
      if(u.variant==='jaeger')rifleFired(this,u)
      incoming(this,t,u)
      incomingFire(this,t,u)
      const shot=this.inFlight.at(-1)
      shot.squad=u.rangeSquad;shot.rank=u.rank;shot.formation=u.formation
      if(shot.origin&&u.variant)shot.origin.variant=u.variant
      if(t.kind==='building')shot.campId=t.id
    }
  }
  resolveBullet(shot){
    const b=this.get(shot.campId)
    if(b&&b.hp>0&&distance(b,{x:shot.targetX,z:shot.targetZ})<=b.radius){
      this.hits[shot.team]++
      this.hit(b,shot,shot.baseDamage*.48)
    }else super.resolveBullet(shot)
  }
  explodeRound(shot){
    super.explodeRound(shot)
    if(shot.charge==='grape')return
    damageFort(this,shot)
    const point={x:shot.targetX,z:shot.targetZ}
    if(shot.type==='fieldgun'&&this.stakes.length)removeStakes(this,this.stakes.filter(p=>distance(p,point)<=3))
    for(const b of this.buildings.concat(this.redoubts))if(distance(point,b)<=b.radius+1)
      this.hit(b,shot,shot.type==='fieldgun'?(b.type==='hall'?CAMP_SHELL_DAMAGE:225):34)
  }
  hit(t,source,amount,melee=isMelee(source)){
    if(t.hp<=0||t.crew||t.kind==='balloon')return
    const c=this.companies.get(source.squad??source.rangeSquad)
    const before=t.hp
    let siege=1
    if(t.type==='hall'){
      if(isMelee(source))siege=.065
      else if(source.type==='musketeer'||source.type==='rider')siege=.18
    }else if(t.kind==='building'&&isMelee(source))siege=.42
    const armor=source.bayonet&&t.type==='pikeman'?.65:isMelee(source)&&braced(t,source)?(t.formation==='square'?.62:.78):1
    const withdrawing=t.retreating||this.get(t.parentId)?.retreating
    const antiHorse=t.type==='rider'?(source.type==='pikeman'?1.65:braced(source,t)&&source.formation==='square'?1.35:1):1
    const reduction=antiHorse*(1-RANK_BONUS[t.rank??0].protection/100)*(withdrawing?.65:1)*armor*(t.heavy?HEAVY.damageTaken:1)
    // Projectiles keep the attacker's formation at launch. The victim's
    // vulnerability is evaluated at impact, just like cover and armour.
    const column=(source.formation==='column'?COLUMN.dealt:1)*(t.formation==='column'?COLUMN.received:1)
    const block=melee&&t.formation==='tercio'?TERCIO.meleeTaken:1
    const damage=Math.max(1,Math.round(amount*(1+RANK_BONUS[source.rank??0].damage/100)*reduction*siege*column*block))
    if(t.wounded){
      if(damage>=before)losePatient(this,t)
      else t.hp-=damage
      return
    }
    if(source.type==='musketeer'||source.type==='rider')incomingFire(this,t,source)
    if(reportsIn(t)&&source.team===1-t.team&&source.type!=='grenade'){
      const attacker=this.get(source.attackerId)??source
      incoming(this,t,attacker)
    }
    if(t.type==='redoubt')hitRedoubt(this,t,source,damage)
    else if(damage>=before&&(isFoot(t)||t.type==='gunner'||t.type==='rider')&&this.random()<.5)incapacitate(this,t,source)
    else super.hit(t,source,damage)
    if(!t.hp&&t.bundle){this.companies.get(t.rangeSquad).branches--;t.bundle=false}
    if(!t.hp)reportLoss(this,t)
    if(!t.hp&&!t.retreating&&(isFoot(t)||t.type==='rider'))this.casualtyChecks.add(t.rangeSquad)
    if(!t.hp&&(t.towing||t.hooking))detach(this,t)
    if(!t.hp&&t.support)reportCart(this,t)
    if(!t.hp&&t.support==='supply')this.records[t.team].lostSupply=true
    if(t.type==='hall'){
      if(!t.hp){t.queue.length=0;this.notice(t.team,'Штаб уничтожен · пополнение недоступно',true)}
      else reportCamp(this,t)
      return
    }
    if(!c||c.team===t.team||c.rank===MAX_RANK)return
    c.xp=Math.min(RANKS[MAX_RANK],c.xp+before-t.hp)
    if(c.xp<RANKS[c.rank+1])return
    const rank=RANKS.findLastIndex(threshold=>c.xp>=threshold)
    const oldCapacity=grenadeCapacity(c)
    setCompanyRank(c,rank)
    for(const m of this.units)if(m.rangeSquad===c.key){
      m.rank=rank
      if(m.baseAccuracy)m.accuracy=m.baseAccuracy+RANK_BONUS[rank].accuracy/100
    }
    const benefit=c.role==='jaeger'&&c.rank===3?' · открыты рогатки':grenadeCapacity(c)>oldCapacity?' · +1 залп гранат':''
    this.notice(c.team,JOBS[c.role].name+' · ветеранство '+rank+benefit)
  }
  tick(dt){
    if(dt<=0||this.rangeResult)return
    for(const b of this.balloons)fly(b,dt)
    checkAmbushes(this)
    this.sight=[observers(this,0),observers(this,1)]
    this.contacts=[new Map(),new Map()]
    medicalTick(this,dt)
    defendRedoubts(this,dt)
    if(this.fleches.length||this.assaults.size){
      this.fortAims.clear()
      updateForts(this,dt)
    }
    super.tick(dt)
    updateWood(this,dt)
    if(this.inFlight.length)warnGrenades(this,dt)
    if(this.wounded.length)this.wounded=this.wounded.filter(w=>w.hp>0)
    this.contacts=this.sight=null
    if(this.dirty){
      for(const b of this.buildings)if(b.hp<=0)this.byId.delete(b.id)
      this.buildings=this.buildings.filter(b=>b.hp>0)
      this.rebuildNavigation()
      this.dirty=false
    }
    for(const gun of this.guns)if(gun.abandoned&&gun.team!==-1){
      this.clearOrder(gun)
      // No active gunners remain anywhere in the battery. An evacuated
      // survivor can still come back, but cannot restore the old experience.
      gun.crewKey=gun.rangeSquad;gun.crewTeam=gun.team
      const c=this.companies.get(gun.crewKey)
      if(c){c.rank=0;c.xp=0}
      gun.rank=0;gun.retreating=false;gun.team=-1
      gun.rangeSquad='abandoned:'+gun.batteryId
    }
    if(this.casualtyChecks.size)this.checkRetreats()
    if(this.time>=this.nextService){
      this.nextService=this.time+.25
      this.service()
      if(this.casualtyChecks.size)this.checkRetreats()
    }
    const before=scoringTeam(this.points)
    this.capture(dt)
    // The tick used to finish capturing the second flag earns no score.
    if(before!==null&&scoringTeam(this.points)===before)this.updateScore(before,dt)
    if(this.rangeResult)return
    advanceOrders(this)
    for(const camp of this.camps){
      const team=camp.team,rates=this.rates(team,dt),s=this.stock[team]
      if(camp.hp>0&&camp.hp<camp.maxHp&&!repairWait(camp,this.time)&&this.time+1e-7>=(camp.nextRepair??0)){
        camp.hp=Math.min(camp.maxHp,camp.hp+CAMP_REPAIR_HP)
        camp.nextRepair=this.time+1
      }
      for(const k in rates)s[k]+=rates[k]*dt/60
      s.ammo=Math.min(AMMO_CAP,s.ammo)
      const job=camp.queue[0]
      if(job&&(job.progress+=dt/JOBS[job.role].seconds)>=1-1e-8){
        camp.queue.shift()
        this.muster(team,job.role)
      }
    }
    if(this.time>=this.nextBot){
      this.nextBot=this.time+.85
      for(const team of [0,1])if(this.bots[team])controlBot(this,team)
    }
    const out=this.camps.map(b=>b.hp<=0&&!this.units.some(u=>u.team===b.team&&!u.abandoned&&u.hp>0))
    if(!this.map.practice&&out.some(Boolean)&&!this.inFlight.length){
      this.finishMatch(out[0]&&out[1]?null:out[0]?1:0,'elimination')
    }
  }
}
