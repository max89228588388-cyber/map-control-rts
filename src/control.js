import {issueOrder,issueFormation,advanceOrders} from './control-orders.js'
import {escortOrder,updateEscorts} from './control-escort.js'
import {createRedoubts,hitRedoubt,defendRedoubts,reinforceRedoubts} from './control-redoubts.js'
import {musterCart,orderCart,supportTick,detach} from './control-support.js'
import {hospital,incapacitate,losePatient,medicalTick,reinforcement,lastResort,archiveCompanies,restoredRank} from './control-medical.js'
import {balloon,fly,spot,observers} from './control-vision.js'
import {autoRush,rush,contactDistance,guardPost,screen,setFiles,squareAttack,braced,repel,joinColumn} from './control-tactics.js'
import {CombatRange} from './combat-range.js'
import {controlMap,CANOPY_RADIUS,CAPTURE_RADIUS,CAPTURE_SECONDS} from './control-map.js'
import {occupant,shelterAt,shelterPlan} from './control-shelters.js'
import {AMMO_CAP,CAMP_RADIUS,CAMP_REPAIR_HP,CAVALRY_UNLOCK,companySize,isCavalry,MARCH_SPEED,RUSH,FOREST,GUN_UNLOCK,INITIAL,MAX_COMPANIES,MAX_RANK,RANKS,RANK_BONUS,JOBS,isSupport,RESOURCES,
  COLUMN,flow,missing,repairWait,shotCost,spend,amountText} from './control-rules.js'
import {centre,distance,bearing,isShooter,isMelee,offset,squads,deployment} from './range-tactics.js'
import {livingCrew,positionCrew} from './range-crew.js'
import {throwGrenade} from './range-grenade.js'
import {controlBot} from './control-bot.js'
import {callsRush,fieldCall,incoming,isMusketeer,reportLoss,reportsIn,warnGrenades,warnSquares} from './control-calls.js'

const ids=members=>members.map(u=>u.id)
const isFoot=u=>u.type==='pikeman'||u.type==='musketeer'
const strength=group=>group[0].crew?livingCrew(group[0]):group
const facing=team=>team?-Math.PI/4:Math.PI*.75
export class ControlGame extends CombatRange{
  constructor({bots=[false,true],random=Math.random,map=controlMap()}={}){
    super('control',random,'musketeer',map)
    this.bots=bots
    this.points=this.map.points
    this.stock=[{...INITIAL},{...INITIAL}]
    this.companies=new Map()
    this.serial=0
    this.camps=this.halls.slice()
    this.nextService=this.nextBot=0
    this.records=this.camps.map(()=>({raised:0,retreats:0,replaced:0,rescued:0,returned:0,restored:0,captured:0,recrewed:0}))
    for(const b of this.camps){
      b.maxHp=b.hp=2600
      b.damage=b.range=0
      b.gateAngle=facing(b.team)
      b.rangeSquad=b.team+':hall'
    }
    this.wounded=[]
    this.hospitals=this.camps.map(hospital)
    this.redoubts=createRedoubts(this)
    this.rebuildNavigation()
    this.balloons=this.camps.map(balloon)
    for(const b of this.balloons)this.byId.set(b.id,b)
    this.nextRushCheck=0
  }
  rebuildNavigation(){
    this.nav.rebuild([...this.buildings,...this.redoubts.filter(b=>b.hp>0),...this.hospitals.filter(h=>this.camps[h.team].hp>0)],this.nodes)
  }
  navigation(u){
    if(u.type!=='rider')return this.nav
    if(this.riderNav?.rev!==this.nav.rev)this.riderNav=this.nav.forRiders(this.nodes,CANOPY_RADIUS)
    return this.riderNav
  }
  canTarget(u,t){
    if(u.type!=='rider'||!isMelee(u))return true
    if(t.rangeRoom)return false
    return !this.inForest(t)||!!this.navigation(u).project(t.x,t.z,u,u.range+t.radius)
  }
  selected(ids,team=0){
    return [...new Set(ids)].map(id=>this.get(id)).filter(u=>u?.team===team&&u.type!=='redoubt'&&!u.wounded&&(u.hp>0&&!u.abandoned||u.kind==='balloon'))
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
    if(target.team===team||target.kind==='building'&&target.type!=='redoubt')return true
    const p=this.get(target.parentId)??target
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
    return lane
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
    let count=0
    for(const c of this.companies.values())if(c.team===team)count++
    return flow(count,this.points,team,this.time,dt)
  }
  notice(team,text,alarm=false){this.events.push({type:'dispatch',team,text,alarm})}
  slotsUsed(team){
    return this.army(team).length+this.camps[team].queue.filter(j=>!isSupport(j.role)).length
  }
  recruitError(team,role){
    if(this.rangeResult||typeof role!=='string'||!Object.hasOwn(JOBS,role))return 'Приказ недоступен'
    const camp=this.camps[team],job=JOBS[role]
    if(camp.hp<=0)return 'Штаб уничтожен'
    if(isCavalry(role)&&this.time+1e-7<CAVALRY_UNLOCK)return 'Конница доступна с 5:00'
    if(role==='fieldgun'&&this.time+1e-7<GUN_UNLOCK)return 'Пушки доступны с 10:00'
    if(!isSupport(role)&&this.slotsUsed(team)>=MAX_COMPANIES)return 'Предел найма · '+MAX_COMPANIES+' отрядов'
    if(camp.queue.length>=5)return 'В очереди уже пять отрядов'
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
    this.companies.set(key,c)
    return c
  }
  gate(team,side=0){return offset(this.camps[team],facing(team),side,5.95)}
  soldier(c,p,gun=null,soldierId=null){
    const type=isCavalry(c.role)?'rider':c.role==='fieldgun'?'gunner':c.role==='pikeman'?'pikeman':'musketeer'
    const u=this.addUnit(type,c.team,p.x,p.z)
    Object.assign(u,{start:p,soldierId:soldierId??u.id,rangeSquad:c.key,angle:facing(c.team),rank:c.rank})
    if(type==='gunner'){u.parentId=gun?.id??null;return u}
    u.marchSpeed=MARCH_SPEED[c.role]
    if(type==='rider'){
      const {stats}=JOBS[c.role]
      Object.assign(u,stats,{variant:c.role,maxHp:stats.hp})
      if(stats.baseAccuracy)u.accuracy=stats.baseAccuracy+RANK_BONUS[c.rank].accuracy/100
      return u
    }
    u.look='next'
    if(type==='pikeman')u.variant='veteran'
    else{
      u.baseAccuracy=.72
      if(c.role==='jaeger')Object.assign(u,{variant:c.role,range:28,baseAccuracy:.91,damage:25,hp:60,maxHp:60})
      if(c.role==='grenadier')Object.assign(u,{variant:c.role,range:20,baseAccuracy:.67,damage:24,hp:84,maxHp:84})
      u.accuracy=u.baseAccuracy+RANK_BONUS[c.rank].accuracy/100
    }
    return u
  }
  restoreCompany(team,key){
    const h=this.hospitals[team],lost=h.lost.find(c=>c.key===key)
    if(!this.camps[team].hp)return 'Штаб уничтожен'
    if(!lost||this.companies.has(key))return 'Отряд недоступен'
    if(this.slotsUsed(team)>=MAX_COMPANIES)return 'Нужен свободный боевой слот'
    const count=companySize(lost.role)
    const patients=h.reserve.filter(p=>p.squad===key).slice(0,count)
    if(!patients.length)return 'Сначала доставьте и вылечите бойцов этого отряда'
    const c=this.company(team,lost.role,key)
    c.rank=restoredRank(lost);c.xp=RANKS[c.rank]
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
    const angle=bearing(this.camps[team],spot)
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
    const {team,role}=c,size=companySize(role),mounted=isCavalry(role),files=role==='fieldgun'?3:size/(mounted?2:3)
    return Array.from({length:patients?.length??size},(_,i)=>{
      const p=this.gate(team,(i%files-(files-1)/2)*(mounted?1.6:.85))
      const step=mounted?(i<files?3:0):1.6-Math.floor(i/files)*.86
      return this.soldier(c,offset(p,facing(team),0,step),null,patients?.[i].soldier)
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
      const gun=this.addUnit('fieldgun',team,p.x,p.z)
      Object.assign(gun,{start:p,rangeSquad:c.key,angle:facing(team),rangeFacing:facing(team),rangeLastShot:-Infinity,rank:0,damage:75})
      gun.crew=[-1,0,1].map(()=>this.soldier(c,p,gun))
      this.guns.push(gun)
      positionCrew(gun,this.time,0)
      group=[gun]
    }else group=this.deployFromGate(c)
    if(camp.rally)super.order(ids(group),spot.x,spot.z,null,'move',null,bearing(camp,spot),team)
    else this.station(group,spot,team)
    this.records[team].raised++
    this.notice(team,JOBS[role].name+' · отряд вышел из штаба')
    return group
  }
  startMarch(group){
    super.startMarch(group)
    if(group[0]?.formation==='column'&&group.every(u=>u.task==='move'&&u.rangePost))joinColumn(this,group)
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
    const members=selected.filter(u=>!u.support)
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
      const reason=orderCart(this,cart,{action:'order',x,z,mode},target)
      if(reason)error=reason
    }
    if(!members.length)return error
    if(target?.team===1-team&&mode!=='stop'&&members.every(u=>!this.canTarget(u,target))){
      const outside=this.units.some(t=>t.hp>0&&t.rangeSquad===target.rangeSquad&&this.canSee(team,t)&&this.canTarget(members[0],t))
      if(!outside)return target.rangeRoom?'Конница не может штурмовать здание':'Цель в глубине леса'
    }
    if(target?.wounded)return 'Ранеными занимается эвакуация'
    if(mode==='assist')return 'Выберите повозку'
    for(const g of squads(members))this.companies.get(g[0].rangeSquad).claimGun=null
    if(target?.abandoned&&mode!=='stop'){
      const group=squads(members).filter(g=>(isFoot(g[0])||g[0].type==='gunner')&&g.length>=3)
        .sort((a,b)=>Number(b[0].type==='gunner')-Number(a[0].type==='gunner')||distance(centre(a),target)-distance(centre(b),target))[0]
      if(!group)return 'Для захвата нужны три пехотинца или полный расчёт'
      this.companies.get(group[0].rangeSquad).claimGun=target.id
      super.order(ids(group),target.x,target.z,null,'move',null,null,team)
    }else super.order(ids(members),x,z,targetId,mode,coverId,angle,team)
    return ''
  }
  // Commands are validated here for both the local player and the LAN server.
  command(team,cmd){
    if(this.rangeResult||!cmd)return 'Бой окончен'
    const keys=Array.isArray(cmd.ids)?cmd.ids.slice(0,240):[]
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
    if(action==='release'){
      const gun=this.selected(keys,team).find(u=>u.towedBy)
      if(gun&&this.get(gun.towedBy)){detach(this,this.get(gun.towedBy));return ''}
    }
    if(['automatic','unload','release'].includes(action)){
      const carts=ready.filter(u=>u.support)
      if(!carts.length)return 'Выберите повозку'
      const toggleOff=action==='automatic'&&carts.every(u=>u.staff&&u.mode==='auto')
      for(const cart of carts)this.companies.get(cart.rangeSquad).orders=null
      return carts.map(u=>orderCart(this,u,toggleOff?{action:'order',mode:'stop'}:cmd)).find(Boolean)??''
    }
    if(!ready.length)return 'Выберите боеспособный отряд'
    const leaders=ready.filter(u=>!this.companies.get(u.rangeSquad)?.escortFor)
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
    if(action==='grenade')return throwGrenade(this,ids(ready),{x,z},team)
    if(action==='bayonet'){
      const speaker=ready.find(u=>isMusketeer(u)&&!u.bayonet&&!u.rangeRoom&&!u.rangeEnter)
      const enabled=this.toggleBayonets(ids(ready),team)
      if(enabled&&speaker?.bayonet&&!this.bots[team])fieldCall(this,speaker,'fix')
    }
    if(action==='silence'){
      const shooters=ready.filter(u=>u.crew||isShooter(u)),silent=shooters.some(u=>!u.silent)
      if(silent&&shooters.some(u=>u.rangeAttack)){
        for(const u of shooters)this.companies.get(u.rangeSquad).orders=null
        this.orderSquads(ids(shooters),0,0,null,'stop',null,null,team)
      }
      for(const u of shooters){u.silent=silent;u.focusId=u.strikeId=null;u.windup=u.scan=0}
    }
    return ''
  }
  form(group,shape,keepOrder=true){
    const first=group[0],c=this.companies.get(first.rangeSquad)
    const attack=group.find(u=>u.rangeAttack)
    const target=keepOrder&&attack&&this.attackTargets(attack)[0]
    const route=keepOrder&&group.find(u=>u.rangePatrol)?.rangePatrol.destination
    const moving=keepOrder&&group.some(u=>u.task==='move'&&u.rangePost)
    const posts=group.map(u=>u.rangePost).filter(Boolean)
    const goal=route||(moving&&posts.length?posts[0].destination??centre(posts):centre(group))
    const angle=first.squareFacing??first.rangeFacing??first.angle
    const holding=shape==='square'&&c.formation===shape&&!attack&&!moving&&!route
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
  toggleBayonets(keys,team=0){
    const mixed=squads(this.selected(this.squadSelection(keys,team),team)).filter(a=>a[0].formation==='ranks'||a[0].formation==='square')
    const turnOff=mixed.length&&this.selected(this.squadSelection(keys,team),team)
      .filter(u=>u.type==='musketeer'&&u.variant!=='jaeger').every(u=>u.bayonet)
    for(const group of mixed)this.form(group,null)
    if(turnOff){
      const others=keys.filter(id=>this.get(id)?.bayonet)
      if(others.length)super.toggleBayonets(others,team)
      return false
    }
    return super.toggleBayonets(keys,team)
  }
  contactDistance(u,t,from,to){return contactDistance(this,u,t,from,to)}
  planAttack(group){
    const u=group[0]
    if(u.formation!=='square'||group.some(m=>!m.guard))return super.planAttack(group)
    const targets=this.attackTargets(u)
    if(targets.length)squareAttack(this,group,targets,u.rangeAttack)
  }
  updateTactics(){
    for(const group of squads(this.units.filter(u=>u.hp>0&&u.formation&&!u.retreating))){
      const c=this.companies.get(group[0].rangeSquad)
      if(c&&!c.escortFor&&c.formedCount!==group.length&&!c.claimGun)this.form(group,group.length<3&&c.formation!=='column'?null:c.formation)
    }
    super.updateTactics()
  }
  updateMarch(){
    super.updateMarch()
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
      u.rushing=!u.retreating&&c?.rushUntil>this.time
      if(u.rushing)u.rangeCohesion*=RUSH[c.role].factor
    }
    updateEscorts(this)
  }
  retreat(team,keys){
    if(this.camps[team].hp<=0)return 'Штаб уничтожен'
    const groups=squads(this.selected(this.squadSelection(keys,team),team).filter(u=>!u.retreating&&!u.towedBy))
    if(!groups.length)return 'Нет отрядов для отступления'
    for(const group of groups){
      this.companies.get(group[0].rangeSquad).orders=null
      if(group[0].support){orderCart(this,group[0],{action:'retreat'});continue}
      const c=this.companies.get(group[0].rangeSquad)
      c.claimGun=null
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
    for(const u of group)u.retreating=true
    this.station(group,p,c.team)
    // A single surviving gunner can drag the carriage home but cannot manoeuvre it in battle.
    if(group[0].crew&&livingCrew(group[0]).length===1){
      this.clearOrder(group[0])
      this.assign(group[0],'move',null,p.x,p.z)
    }
  }
  updateRangeUnit(u,dt){
    if(u.support)return supportTick(this,u,dt)
    if(u.towedBy)return
    const aim=this.get(u.strikeId??u.focusId)
    if(aim?.wounded&&this.activeEnemy(u)){
      u.strikeId=u.focusId=null
      u.windup=u.scan=0
    }
    if(aim&&!this.canSee(u.team,aim)){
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
    if(!gun?.abandoned||group.length<3){c.claimGun=null;return}
    const nearby=group.filter(u=>distance(u,gun)<=5.5).sort((a,b)=>distance(a,gun)-distance(b,gun))
    if(nearby.length<3){
      if(group.every(u=>u.task!=='move'))super.order(ids(group),gun.x,gun.z,null,'move',null,bearing(centre(group),gun),c.team)
      return
    }
    const crew=nearby.slice(0,3),company=group[0].type==='gunner'?c:this.company(c.team,'fieldgun')
    c.claimGun=null
    for(const u of crew){
      this.clearOrder(u)
      this.units.splice(this.units.indexOf(u),1)
      this.byId.delete(u.id)
    }
    Object.assign(gun,{abandoned:false,team:c.team,rangeSquad:company.key,rank:company.rank,rangeFacing:gun.angle,
      silent:false,cd:4,rangeLastShot:this.time,retreating:false})
    this.clearOrder(gun,true)
    gun.crew=crew.map(u=>{
      const man=this.soldier(company,gun,gun,u.soldierId)
      man.hp=Math.max(1,Math.round(man.maxHp*u.hp/u.maxHp))
      return man
    })
    positionCrew(gun,this.time,0)
    this.records[c.team].recrewed++
    this.notice(c.team,'Пушка захвачена · три бойца перешли в расчёт')
  }
  service(){
    const priority=reinforceRedoubts(this)
    const groups=squads(this.units.filter(u=>!u.parentId&&!u.abandoned&&!u.support&&!u.towedBy&&u.hp>0))
    for(const group of groups){
      const u=group[0],c=this.companies.get(u.rangeSquad),camp=this.camps[c.team]
      if(c.claimGun){this.takeGun(c,group,this.get(c.claimGun));continue}
      // A line can be wider than the camp. Use the same centre as capture
      // and the visible company badge, including on ordinary move orders.
      const mid=centre(group),near=distance(mid,camp)<=CAMP_RADIUS
      if(u.retreating){
        const stopped=group.every(m=>m.task!=='move')
        if(camp.hp<=0||near&&(distance(mid,c.quarters)<2.5||stopped)){
          for(const m of group){this.clearOrder(m,true);m.retreating=false}
          c.quarters=null
        }else{
          if(stopped)this.returnHome(group,c)
          continue
        }
      }
      const men=strength(group)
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
      const post=centre(group.map(m=>m.task==='move'?{x:m.goalX,z:m.goalZ}:m))
      if(distance(post,camp)>CAMP_RADIUS+.5)continue
      const {patient,cost,waiting}=reinforcement(this,c,full-men.length)
      if(waiting)continue
      if(patient){
        const queue=this.hospitals[c.team].reserve
        queue.splice(queue.indexOf(patient),1)
        this.records[c.team].returned++
      }else if(Object.keys(cost).some(k=>priority[c.team].has(k))||!spend(this.stock[c.team],cost))continue
      c.nextReinforce=this.time+2.5
      this.records[c.team].replaced++
      if(u.crew){
        const i=u.crew.findIndex(m=>m.hp<=0)
        u.crew[i]=this.soldier(c,u,u,patient?.soldier)
        positionCrew(u,this.time,0)
      }else{
        const man=this.soldier(c,this.gate(c.team),null,patient?.soldier)
        man.bayonet=u.bayonet;man.silent=u.silent
        if(c.formation)setFiles(this,c,[...group,man],c.formation,facing(c.team))
        const pos=offset(camp,bearing(camp,post),0,Math.min(distance(post,camp),12.3))
        this.station([...group,man],pos,c.team)
      }
    }
    archiveCompanies(this,new Set(this.units.filter(u=>u.hp>0&&!u.abandoned).map(u=>u.rangeSquad)))
  }
  capture(dt){
    const positions=squads(this.units.filter(u=>!u.parentId&&u.type!=='gunner'&&!u.abandoned&&!u.retreating&&!u.support&&!u.towedBy)).map(g=>({...centre(g),team:g[0].team}))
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
        this.notice(p.owner,'Потеряна точка №'+p.id+' · '+RESOURCES[p.resource].short,true)
        p.owner=null
      }else{
        p.owner=team
        this.records[team].captured++
        const r=RESOURCES[p.resource]
        this.notice(team,'Точка №'+p.id+' · '+r.label+' +'+amountText(r.bonus)+'/мин')
      }
    }
  }
  payShot(u,amount=shotCost(u)){return spend(this.stock[u.team],{ammo:amount})}
  meleeThreat(u){
    const t=super.meleeThreat(u)
    // Do not pull an interior musketeer into a dagger duel through a guard.
    return t&&u.formation==='square'&&screen(this,t,u)!==u?null:t
  }
  canEngage(u){
    return isMelee(u)||!u.silent&&this.stock[u.team].ammo>=shotCost(u)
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
    if(!this.canTarget(u,t)){this.assign(u,'idle');return}
    if(t.kind==='balloon'||t.abandoned||t.team===u.team){this.clearOrder(u);return}
    if(t.kind==='balloon'||!this.canSee(u.team,t))return
    if(!isMelee(u)&&this.stock[u.team].ammo+1e-7<shotCost(u)&&this.canHit(u,t)){
      this.turn(u,t.x-u.x,t.z-u.z,dt)
      return
    }
    if(isMelee(u)&&!u.guard){
      t=screen(this,u,t)
      if(u.task==='attack')incoming(this,t,u)
    }
    super.fight(u,t,dt)
    // A depleted crew may take 42 seconds between hits. Count an ongoing
    // siege in range as combat, including reload, but not the march to camp.
    if(t.type==='hall'&&u.anim==='attack')t.lastCombat=this.time
  }
  strike(u,t){
    if(t.kind==='balloon'||!this.canSee(u.team,t)||!this.canTarget(u,t))return
    const count=this.inFlight.length,before=t.hp
    super.strike(u,t)
    if(u.guard&&t.hp<before)repel(this,u,t)
    if(this.inFlight.length>count){
      incoming(this,t,u)
      const shot=this.inFlight.at(-1)
      shot.squad=u.rangeSquad;shot.rank=u.rank;shot.formation=u.formation
      if(t.kind==='building')shot.campId=t.id
      // Aim at the marching line. A target can still turn, stop or duck
      // behind a screen in the interval between discharge and impact.
      if(shot.origin&&t.anim==='walk'&&t.speed>0){
        const lead=(shot.time-this.time)*t.speed*.88
        shot.targetX+=Math.sin(t.angle)*lead
        shot.targetZ+=Math.cos(t.angle)*lead
      }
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
    const point={x:shot.targetX,z:shot.targetZ}
    for(const b of this.buildings.concat(this.redoubts))if(distance(point,b)<=b.radius+1)
      this.hit(b,shot,shot.type==='fieldgun'?225:95)
  }
  hit(t,source,amount){
    if(t.hp<=0||t.crew||t.kind==='balloon')return
    const c=this.companies.get(source.squad??source.rangeSquad)
    const before=t.hp
    const siege=t.kind==='building'&&isMelee(source)?.42:1
    const armor=source.bayonet&&t.type==='pikeman'?.65:isMelee(source)&&braced(t,source)?(t.formation==='square'?.62:.78):1
    const withdrawing=t.retreating||this.get(t.parentId)?.retreating
    const antiHorse=t.type==='rider'?(source.type==='pikeman'?1.65:braced(source,t)&&source.formation==='square'?1.35:1):1
    const reduction=antiHorse*(1-RANK_BONUS[t.rank??0].protection/100)*(withdrawing?.65:1)*armor
    // Projectiles keep the attacker's formation at launch. The victim's
    // vulnerability is evaluated at impact, just like cover and armour.
    const column=(source.formation==='column'?COLUMN.dealt:1)*(t.formation==='column'?COLUMN.received:1)
    const damage=Math.max(1,Math.round(amount*(1+RANK_BONUS[source.rank??0].damage/100)*reduction*siege*column))
    if(t.wounded){
      if(damage>=before)losePatient(this,t)
      else t.hp-=damage
      return
    }
    if(reportsIn(t)&&source.team===1-t.team&&source.type!=='grenade'){
      const attacker=this.get(source.attackerId)??source
      incoming(this,t,attacker)
    }
    if(t.type==='redoubt')hitRedoubt(this,t,source,damage)
    else if(damage>=before&&(isFoot(t)||t.type==='gunner'||t.type==='rider')&&this.random()<.5)incapacitate(this,t,source)
    else super.hit(t,source,damage)
    if(!t.hp)reportLoss(this,t)
    if(!t.hp&&t.towing)detach(this,t)
    if(!t.hp&&t.parentId){
      const gun=this.get(t.parentId)
      if(gun?.towedBy&&!livingCrew(gun).length)detach(this,this.get(gun.towedBy))
    }
    if(t.type==='hall'){
      if(!t.hp){t.queue.length=0;this.notice(t.team,'Штаб уничтожен · пополнение недоступно',true)}
      else if(this.time-(t.alarmAt??-20)>12){t.alarmAt=this.time;this.notice(t.team,'Штаб под огнём!',true)}
      return
    }
    if(!c||c.team===t.team||c.rank===MAX_RANK)return
    c.xp=Math.min(RANKS[MAX_RANK],c.xp+before-t.hp)
    if(c.xp<RANKS[c.rank+1])return
    const rank=c.rank=RANKS.findLastIndex(threshold=>c.xp>=threshold)
    for(const m of this.units)if(m.rangeSquad===c.key){
      m.rank=rank
      if(m.baseAccuracy)m.accuracy=m.baseAccuracy+RANK_BONUS[rank].accuracy/100
    }
    this.notice(c.team,JOBS[c.role].name+' · ветеранство '+rank)
  }
  tick(dt){
    if(dt<=0||this.rangeResult)return
    for(const b of this.balloons)fly(b,dt)
    this.sight=[observers(this,0),observers(this,1)]
    this.contacts=[new Map(),new Map()]
    medicalTick(this,dt)
    defendRedoubts(this,dt)
    super.tick(dt)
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
      gun.retreating=false;gun.team=-1
      gun.rangeSquad='-1:fieldgun:'+gun.id
    }
    if(this.time>=this.nextService){
      this.nextService=this.time+.25
      this.service()
    }
    this.capture(dt)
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
      this.rangeEndedAt=this.time
      this.winner=out[0]&&out[1]?null:out[0]?1:0
      this.rangeResult=this.winner===null?'Ничья':this.winner?'Поражение':'Победа'
    }
  }
}
