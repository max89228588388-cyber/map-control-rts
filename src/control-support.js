import {bearing,centre,distance,offset} from './range-tactics.js'
import {livingCrew} from './range-crew.js'
import {SUPPORT,CAMP_RADIUS} from './control-rules.js'
import {CART_CAPACITY,LOAD_TIME,RECOVERY,MEDIC_RADIUS,medics,needsCare,rearArea,safeRoute,retreatPoint} from './control-medical.js'

export function musterCart(g,c){
  const {team,role}=c,job=SUPPORT[role],p=g.gate(team),angle=g.camps[team].gateAngle
  const cart=g.add({...p,team,kind:'unit',type:'wagon',support:role,rangeSquad:c.key,hp:job.hp,maxHp:job.hp,
    radius:1,angle,range:0,damage:0,marchSpeed:job.speed,travel:0,lastCombat:-30,cd:0,windup:0,
    task:'idle',anim:'idle',mode:'hold',goalX:p.x,goalZ:p.z,nextThink:0,loading:0,
    passengers:[],get cargo(){return this.passengers.length}})
  if(role==='medic'){
    cart.nextCare=0
    cart.staff=Array.from({length:4},()=>({...p,angle,riding:true,anim:'idle',type:'worker'}))
  }
  g.units.push(cart)
  if(role==='evac')cart.mode='auto'
  else{
    const q=g.camps[team].rally??offset(g.camps[team],angle,role==='tow'?6:-6,6)
    dispatch(cart,'move',q)
  }
  return [cart]
}

function destination(cart,p){
  if(cart.task!=='move'||Math.hypot(cart.goalX-p.x,cart.goalZ-p.z)>.12)cart.path=null
  cart.goalX=p.x;cart.goalZ=p.z;cart.task='move'
}
function stop(cart){
  cart.goalX=cart.x;cart.goalZ=cart.z;cart.task='idle';cart.anim='idle';cart.path=null;cart.speed=0
}
function dispatch(cart,mode,p=null,id=null){
  stop(cart)
  cart.mode=mode;cart.jobId=id;cart.loading=0;cart.nextThink=0
  cart.evading=false;cart.delivery=null;cart.escort=null
  if(p)destination(cart,p)
}
export function detach(g,cart){
  const gun=g.get(cart.towing)
  if(gun?.towedBy===cart.id){
    gun.towedBy=null
    g.clearOrder(gun,true)
    gun.rangeFacing=gun.angle;gun.anim='idle';gun.speed=0
    gun.cd=Math.max(gun.cd,1.5)
  }
  cart.towing=null;cart.marchSpeed=SUPPORT.tow.speed
  dispatch(cart,'hold')
}
function hitchable(g,cart,gun){
  return gun?.crew&&gun.team===cart.team&&!gun.retreating&&!gun.abandoned&&livingCrew(gun).length&&
    (!gun.towedBy||gun.towedBy===cart.id)
}
function headHome(g,cart){
  const b=g.camps[cart.team]
  if(!b.hp)return 'Штаб уничтожен'
  if(cart.support==='evac')dispatch(cart,'home',g.hospitals[cart.team].entrance)
  else dispatch(cart,'home',offset(b,b.gateAngle,cart.support==='tow'?6:-6,6))
  return ''
}

export function orderCart(g,cart,cmd,target){
  const {action,mode,x,z}=cmd
  if(action==='unload'&&cart.support!=='evac')return 'Выберите эвакуацию'
  if(action==='retreat'||action==='unload')return headHome(g,cart)
  if(action==='release'){
    if(!cart.towing)return 'Пушка не прицеплена'
    detach(g,cart);return ''
  }
  if(action==='automatic'){
    if(!cart.staff&&cart.support!=='evac')return 'Выберите санитаров или эвакуацию'
    dispatch(cart,'auto')
    return ''
  }
  if(action!=='order')return 'Выберите боевой отряд'
  if(mode==='stop'){dispatch(cart,'hold');return ''}
  const friendly=target?.team===cart.team
  if(friendly&&target.type==='hall')return headHome(g,cart)
  if(mode!=='move'&&cart.support==='tow'&&target?.crew){
    if(cart.towing)return 'Сначала отцепите пушку'
    if(!hitchable(g,cart,target))return 'Нужна свободная союзная пушка с расчётом'
    dispatch(cart,'hitch',target,target.id)
    return ''
  }
  if(mode!=='move'&&cart.support==='medic'&&friendly&&target.kind==='unit'&&!target.support){
    dispatch(cart,'escort',target)
    cart.escort=target.rangeSquad
    return ''
  }
  if(mode!=='move'&&cart.support==='evac'){
    const patient=target?.wounded&&friendly?target:g.wounded.find(w=>w.team===cart.team&&w.hp>0&&distance(w,{x,z})<3)
    if(patient){
      if(cart.cargo>=CART_CAPACITY)return headHome(g,cart)
      dispatch(cart,'pickup',patient,patient.id)
      return ''
    }
  }
  if(mode==='assist')return 'Укажите подходящую союзную цель'
  const p=g.nav.project(x,z,cart)
  if(!p)return 'Нет пути'
  if(cart.mode==='hitch'){
    // A second click during the approach queues a delivery, not a cancellation.
    cart.delivery=p
  }else dispatch(cart,'move',p)
  return ''
}

function towTick(g,cart){
  if(cart.mode==='hitch'){
    const gun=g.get(cart.jobId)
    if(!hitchable(g,cart,gun)){dispatch(cart,'hold');return}
    if(distance(cart,gun)>2.95||!g.nav.line(cart.x,cart.z,gun.x,gun.z)){
      destination(cart,gun);return
    }
    const goal=cart.delivery
    g.clearOrder(gun,true);gun.towedBy=cart.id
    cart.towing=gun.id;cart.marchSpeed=3.1
    dispatch(cart,goal?'move':'hold',goal)
    g.notice(cart.team,goal?'Пушка прицеплена · в пути':'Пушка прицеплена · укажите точку доставки')
  }
  if(!cart.towing)return
  const gun=g.get(cart.towing)
  if(!hitchable(g,cart,gun)){detach(g,cart);return}
  if((cart.mode==='move'||cart.mode==='home')&&distance(cart,{x:cart.goalX,z:cart.goalZ})<3.5){
    // Pull the limber beyond the order marker so the cannon, rather than
    // the horses, comes to rest on the requested firing position.
    const p={x:cart.goalX,z:cart.goalZ}
    const a=bearing(gun,p)
    for(const turn of [0,.6,-.6,1.3,-1.3,Math.PI]){
      const q=offset(p,a+turn,0,2.7)
      if(!g.nav.line(p.x,p.z,q.x,q.z))continue
      cart.mode='deliver';cart.delivery=p;destination(cart,q)
      break
    }
  }
}

function pull(g,cart,dt){
  const gun=g.get(cart.towing)
  if(!gun)return
  const last=cart.mode==='deliver'&&cart.task==='idle'
  const d=distance(gun,cart)
  gun.anim='idle'
  if(last||d>2.72||!g.nav.line(gun.x,gun.z,cart.x,cart.z)){
    const dest=last?cart.delivery:cart
    gun.marchSpeed=3.8;gun.rangeCohesion=1
    const arrival=g.approach(gun,dest.x,dest.z,last?0:2.6,dt)
    delete gun.marchSpeed
    if(last&&arrival){gun.angle=bearing(gun,cart);detach(g,cart)}
  }
}
function escort(g,cart){
  const group=g.units.filter(m=>m.hp>0&&m.rangeSquad===cart.escort&&!m.parentId&&!m.abandoned)
  if(!group.length){dispatch(cart,'hold');return}
  const front=centre(group),angle=bearing(front,g.camps[cart.team])
  const p=offset(front,angle,0,4.7)
  if(distance(p,cart)>2.1)destination(cart,g.nav.project(p.x,p.z,cart)??front)
  else stop(cart)
}

function autoMedic(g,cart){
  const team=cart.team,home=g.camps[team],zone=rearArea(g,team)
  cart.nextThink=g.time+.45
  cart.evading=zone.danger(cart)
  if(cart.evading){
    cart.jobId=null
    destination(cart,retreatPoint(g,cart,offset(home,home.gateAngle,-6,6),zone))
    return
  }
  // Let the four men finish local dressings before moving the wagon.
  for(const m of cart.staff){
    const t=g.get(m.patient)
    if(needsCare(g,t,team)&&distance(cart,t)<=MEDIC_RADIUS){
      cart.jobId=t.id;stop(cart);return
    }
  }
  const busy=new Set()
  for(const other of g.units)if(other!==cart&&other.staff&&other.hp>0&&other.team===team){
    if(other.jobId)busy.add(other.jobId)
    for(const m of other.staff)if(m.patient)busy.add(m.patient)
  }
  const candidates=[]
  for(const group of g.army(team)){
    const injured=(group[0].crew?livingCrew(group[0]):group).filter(m=>needsCare(g,m,team)&&!busy.has(m.id))
    if(!injured.length)continue
    const mid=centre(group)
    const patient=injured.reduce((a,b)=>distance(a,cart)<=distance(b,cart)?a:b)
    candidates.push({patient,d:distance(cart,mid)})
  }
  candidates.sort((a,b)=>a.d-b.d)
  for(const {patient} of candidates){
    if(distance(cart,patient)<=MEDIC_RADIUS-.6){
      cart.jobId=patient.id;stop(cart);return
    }
    // Stop on the camp side. Test the actual route, including detours
    // around walls, against visible enemy fire.
    const rear=bearing(patient,home)
    for(const turn of [0,.78,-.78]){
      const q=offset(patient,rear+turn,0,5)
      const p=g.nav.project(q.x,q.z,cart,3)
      if(!p||distance(p,patient)>MEDIC_RADIUS-.6||!safeRoute(g,cart,p,{danger:zone.danger}))continue
      cart.jobId=patient.id;destination(cart,p);return
    }
  }
  cart.jobId=null;stop(cart)
}

function unload(g,cart){
  const h=g.hospitals[cart.team]
  if(cart.cargo){
    for(const patient of cart.passengers)h.beds.push({...patient,until:g.time+RECOVERY})
    g.records[cart.team].rescued+=cart.cargo
    g.notice(cart.team,'В госпиталь доставлено · '+cart.cargo)
    cart.passengers.length=0
  }
  dispatch(cart,'auto')
  cart.nextThink=g.time+1
}

function ambulance(g,cart,dt){
  const team=cart.team,h=g.hospitals[team]
  if(!g.camps[team].hp){if(cart.mode!=='move')dispatch(cart,'hold');return}
  if(cart.mode==='hold'||cart.mode==='move')return
  if(cart.mode==='home'&&distance(cart,h.entrance)<2.25){unload(g,cart);return}
  const forced=cart.mode==='pickup'
  let w=g.get(cart.jobId)
  if(!w?.hp||!w.wounded||w.team!==team)w=null
  if(g.time>=cart.nextThink){
    cart.nextThink=g.time+.38
    if(!forced){
      const zone=rearArea(g,team)
      const unsafe=!zone.behind(cart)||zone.danger(cart)
      if(cart.mode==='home'||unsafe||cart.cargo>=CART_CAPACITY){
        cart.mode='home';cart.evading=unsafe;cart.loading=0;cart.jobId=null
        destination(cart,retreatPoint(g,cart,h.entrance,zone))
        return
      }
      if(!w||!safeRoute(g,cart,w,zone)){
        cart.loading=0
        const claimed=new Set(g.units.filter(u=>u!==cart&&u.team===team&&u.support==='evac').map(u=>u.jobId))
        const candidates=g.wounded.filter(q=>q.team===team&&q.hp>0&&!claimed.has(q.id)&&
          (!cart.cargo||distance(cart,q)<13)).sort((a,b)=>distance(cart,a)-distance(cart,b))
        w=candidates.find(q=>safeRoute(g,cart,q,zone))
        cart.jobId=w?.id??null
      }
    }
    if(!w){
      if(cart.cargo||!forced&&distance(cart,h.entrance)>3){
        headHome(g,cart)
        destination(cart,retreatPoint(g,cart,h.entrance,rearArea(g,team)))
      }
      else dispatch(cart,forced?'hold':'auto')
      cart.nextThink=g.time+.65
      return
    }
    destination(cart,w)
  }
  if(!w||cart.mode==='home')return
  if(distance(cart,w)>2.35||!g.nav.line(cart.x,cart.z,w.x,w.z)){
    cart.loading=0
    return
  }
  stop(cart)
  cart.loading+=dt
  if(cart.loading<LOAD_TIME)return
  if(!forced){
    const zone=rearArea(g,team)
    if(!zone.behind(w)||zone.danger(w)||zone.danger(cart)){headHome(g,cart);return}
  }
  w.hp=0;g.byId.delete(w.id)
  cart.passengers.push(w.patient)
  cart.loading=0;cart.jobId=null;cart.nextThink=0
  if(forced||cart.cargo===CART_CAPACITY)headHome(g,cart)
}

export function supportTick(g,cart,dt){
  cart.anim='idle'
  if(cart.support==='evac')ambulance(g,cart,dt)
  if(cart.support==='tow')towTick(g,cart)
  if(cart.staff&&cart.mode==='auto'&&cart.nextThink<=g.time)autoMedic(g,cart)
  if(cart.mode==='escort'&&cart.nextThink<=g.time){
    escort(g,cart);cart.nextThink=g.time+.45
  }
  const gun=g.get(cart.towing)
  if(cart.task==='move'&&(!gun||distance(cart,gun)<4.1)){
    const a=cart.x,b=cart.z
    const reached=g.approach(cart,cart.goalX,cart.goalZ,0,dt)
    cart.travel+=Math.hypot(cart.x-a,cart.z-b)
    if(reached){
      stop(cart)
      if(cart.mode==='move'||cart.mode==='home'&&cart.support!=='evac'){
        if(cart.towing)detach(g,cart)
        else dispatch(cart,'hold')
      }
    }
  }
  if(cart.towing)pull(g,cart,dt)
  if(cart.staff)medics(g,cart,dt)
  const camp=g.camps[cart.team]
  if(camp.hp&&distance(cart,camp)<CAMP_RADIUS&&g.time-cart.lastCombat>=5)
    cart.hp=Math.min(cart.maxHp,cart.hp+dt*6)
}
