import {bearing,centre,distance,offset} from './range-tactics.js'
import {inBox} from './cover-geometry.js'
import {built,gate,post} from './field-forts.js'
import {GUN,batteryCrew,hitchRate,pieces,posts,clearSite,firingSite,emplace,phase} from './battery.js'
import {canSupply,supplyStep} from './control-supply.js'
import {SUPPORT,CAMP_RADIUS,SUPPLY_LOAD} from './control-rules.js'
import {CART_CAPACITY,LOAD_TIME,RECOVERY,MEDIC_RADIUS,medics,needsCare,rearArea,safeRoute,retreatPoint,rescuePatients} from './control-medical.js'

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
  if(role==='supply')Object.assign(cart,{mode:'auto',load:SUPPLY_LOAD,stage:'idle'})
  else if(role==='evac')Object.assign(cart,{mode:'auto',autoCollect:true})
  else if(role==='medic')cart.mode='auto'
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
  cart.evading=false;cart.delivery=null;cart.site=null;cart.escort=null
  if(cart.support==='evac'){cart.orderly=null;cart.pickupWatch=null;cart.stage=null;cart.afterUnload=null}
  if(cart.support==='supply')Object.assign(cart,{request:null,recipient:null,unloadAt:0,stage:'idle'})
  if(p)destination(cart,p)
}
export function startRescue(cart){
  dispatch(cart,'rescue')
  cart.deferred=null
}
function cancelHook(g,cart){
  if(!cart.hooking)return
  for(const u of g.guns)if(u.hook===cart.id){
    u.hook=null
    if(u.battery.phase==='hitch'){
      const old=u.battery.resume
      phase(u,old.phase,old.duration)
      u.battery.left=old.left
      delete u.battery.resume
    }
  }
  cart.hooking=false
}
export function detach(g,cart,site=null){
  if(!cart)return
  cancelHook(g,cart)
  for(const u of g.guns)if(u.towedBy===cart.id){
    u.towedBy=null;u.deliveredBy=cart.hp>0?cart.team:null
    g.clearOrder(u,true)
    if(site)u.angle=site.angle
    // Preserve the men's world positions while the carriage pivots to its front.
    const c=Math.cos(u.angle),s=Math.sin(u.angle)
    for(const m of u.crew){
      const dx=m.x-u.x,dz=m.z-u.z
      m.localX=c*dx-s*dz;m.localZ=s*dx+c*dz;m.path=null
    }
    u.anim='idle';u.speed=0
    emplace(u,site?.prepared?2:0)
  }
  cart.towing=null;cart.trail=null;cart.site=null;cart.marchSpeed=SUPPORT.tow.speed
  dispatch(cart,'hold')
  if(site&&cart.hp>0){
    const away=offset(site,site.angle,7,-8)
    const p=g.nav.project(away.x,away.z,cart,4)
    if(p)dispatch(cart,'move',p)
    g.notice(cart.team,site.prepared?'Батарея на готовом настиле':'Батарея на позиции · начато развёртывание')
  }
}
function hitchable(g,cart,gun){
  return gun?.battery&&(gun.team===cart.team||gun.abandoned)&&!gun.retreating&&
    (!gun.hook||gun.hook===cart.id)&&(!gun.towedBy||gun.towedBy===cart.id)
}
function haul(cart,goal){
  dispatch(cart,'move',goal)
  if(goal.deploy)cart.site=goal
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
  if(cart.support==='tow'){
    if(action==='pad'){
      if(cart.towing||cart.mode==='hitch')return 'Сначала освободите буксир'
      if(g.gunPads.some(m=>distance(m,cmd)<9))return 'Здесь уже есть площадка'
      const p=firingSite(g,cart,cmd,cmd.angle,true)
      if(!p)return 'Нужна свободная площадка шириной 10 м'
      dispatch(cart,'pad',p);cart.site=p
      return ''
    }
    if(action==='retreat'||mode==='stop')cancelHook(g,cart)
    if(action==='unlimber'){
      if(!cart.towing&&cart.mode!=='hitch')return 'Сначала сцепите батарею'
      const site=firingSite(g,cart,cmd,cmd.angle)
      if(!site)return 'Нет места для трёх орудий · смените позицию или направление'
      site.deploy=true
      if(cart.mode==='hitch')cart.delivery=site
      else haul(cart,site)
      return ''
    }
  }
  if(action==='unload'&&cart.support!=='evac')return 'Выберите эвакуацию'
  if(action==='retreat'||action==='unload'){
    if(cart.support==='evac')cart.autoCollect=true
    return headHome(g,cart)
  }
  if(action==='release'){
    if(!cart.towing)return 'Пушка не прицеплена'
    detach(g,cart);return ''
  }
  if(action==='automatic'){
    if(!cart.staff&&cart.support!=='evac'&&cart.support!=='supply')return 'У этой повозки нет авторежима'
    if(cart.support==='evac')cart.autoCollect=true
    dispatch(cart,'auto')
    return ''
  }
  if(action!=='order')return 'Выберите боевой отряд'
  if(mode==='stop'){
    if(cart.support==='evac')cart.autoCollect=false
    dispatch(cart,'hold')
    return ''
  }
  const friendly=target?.team===cart.team
  if(friendly&&target.type==='hall')return orderCart(g,cart,{action:'retreat'})
  if(mode!=='move'&&cart.support==='supply'&&friendly){
    if(!canSupply(g,target))return 'Укажите своих стрелков или гарнизон редута'
    dispatch(cart,'supply')
    cart.request=target.rangeSquad
    return ''
  }
  if(cart.support==='tow'&&target?.parentId)target=g.get(target.parentId)
  if(mode!=='move'&&cart.support==='tow'&&target?.crew){
    if(cart.towing)return 'Сначала отцепите батарею'
    if(!hitchable(g,cart,target))return 'Нужна свободная союзная или брошенная батарея'
    cancelHook(g,cart)
    const lead=pieces(g,target).find(u=>u.slot===0)??target
    dispatch(cart,'hitch',lead,lead.id)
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
      if(cart.cargo>=CART_CAPACITY){
        const error=headHome(g,cart)
        if(!error)cart.afterUnload=patient.id
        return error
      }
      dispatch(cart,'pickup',patient,patient.id)
      return ''
    }
  }
  if(mode==='assist')return 'Укажите подходящую союзную цель'
  const p=g.nav.project(x,z,cart)
  if(!p)return 'Нет пути'
  if(cart.mode==='hitch')cart.delivery={x:p.x,z:p.z}
  else{
    if(cart.support==='evac')cart.autoCollect=false
    dispatch(cart,'move',p)
  }
  return ''
}

function towTick(g,cart,dt){
  if(cart.mode==='pad'&&cart.task==='idle'){
    const p=cart.site
    if(!p||distance(p,cart)>1||!clearSite(g,p,p.angle)||g.gunPads.some(m=>distance(m,p)<9)){
      dispatch(cart,'hold');return
    }
    cart.loading+=dt
    if(cart.loading>=GUN.prepare){
      g.gunPads.push({...p,team:cart.team})
      g.notice(cart.team,'Настил готов · доставьте батарею к отметке')
      dispatch(cart,'hold')
    }
    return
  }
  if(cart.mode!=='hitch')return
  const gun=g.get(cart.jobId)
  if(!hitchable(g,cart,gun)){cancelHook(g,cart);dispatch(cart,'hold');return}
  if(distance(cart,gun)>2.95||!g.nav.line(cart.x,cart.z,gun.x,gun.z)){
    destination(cart,gun);return
  }
  const train=pieces(g,gun)
  if(!cart.hooking){
    cart.hooking=true
    stop(cart)
    for(const u of train){
      const b=u.battery
      u.hook=cart.id
      b.resume={phase:b.phase,left:b.left,duration:b.duration}
      phase(u,'hitch',GUN.hitch)
    }
  }
  const rate=hitchRate(train)
  cart.loading+=dt*rate
  for(const u of train){
    u.battery.hitchRate=rate
    u.battery.left=Math.max(0,GUN.hitch-cart.loading)
  }
  if(cart.loading<GUN.hitch)return
  const goal=cart.delivery
  const axis=goal&&distance(cart,goal)>1?bearing(cart,goal):cart.angle
  cart.trail=[{x:cart.x,z:cart.z},offset(cart,axis,0,-13)]
  for(const u of train){
    g.clearOrder(u,true)
    u.towedBy=cart.id;u.deliveredBy=null;u.hook=null;u.towHeading=axis
    emplace(u)
    phase(u,'limbered')
  }
  cart.hooking=false;cart.towing=gun.id;cart.marchSpeed=GUN.speed
  if(goal)haul(cart,goal)
  else dispatch(cart,'hold')
  g.notice(cart.team,goal?'Батарея на передках · в пути':'Батарея сцеплена · ПКМ для марша · Z для развёртывания')
}

// Follow the wagon's actual wheel tracks through bends. These samples stay
// with the hitch across stops and Shift waypoints, not with the move order.
function trainPosts(g,cart){
  const trail=cart.trail
  if(distance(trail[0],cart)>.24)trail.unshift({x:cart.x,z:cart.z})
  const out=[]
  let p=cart,behind=3.8
  for(const [i,q] of trail.entries()){
    const d=distance(p,q)
    while(d>=behind){
      const anchor=offset(p,bearing(p,q),0,behind)
      out.push(g.nav.free(anchor.x,anchor.z)?anchor:g.nav.project(anchor.x,anchor.z,null,5)??p)
      if(out.length===GUN.pieces){trail.length=i+1;return out}
      behind+=3.6
    }
    behind-=d
    p=q
  }
  return out
}
function pull(g,cart,dt){
  const gun=g.get(cart.towing)
  if(!gun){detach(g,cart);return}
  const train=pieces(g,gun).sort((a,b)=>a.slot-b.slot)
  const last=cart.mode==='deliver'
  if(last&&!clearSite(g,cart.site,cart.site.angle,gun.batteryId)){
    dispatch(cart,'hold')
    g.notice(cart.team,'Позиция занята · выберите другую площадку',true)
    return
  }
  const slots=last?posts(cart.site,cart.site.angle):trainPosts(g,cart)
  let lead=cart,done=last
  for(const u of train){
    let goal=slots[u.slot]??lead
    // Swing a trailer out of the wagon's track on a hairpin turn.
    if(!last&&cart.task==='move'&&distance(goal,cart)<2.7){
      const side=offset(goal,cart.angle,2.35,0)
      if(g.nav.free(side.x,side.z)&&g.nav.line(goal.x,goal.z,side.x,side.z))goal=side
    }
    const old=u.angle
    // Navigation uses the direction of travel. The trail of the gun points
    // toward its drawbar and the muzzle points away from the preceding axle.
    u.angle=u.towHeading
    u.marchSpeed=GUN.speed*1.6;u.rangeCohesion=1
    const arrived=distance(u,goal)>.09?g.approach(u,goal.x,goal.z,0,dt):1
    delete u.marchSpeed
    u.towHeading=u.angle;u.angle=old
    if(last)g.turn(u,Math.sin(cart.site.angle),Math.cos(cart.site.angle),dt*.38)
    else g.turn(u,u.x-lead.x,u.z-lead.z,dt*.48)
    if(arrived<0&&last){
      g.notice(cart.team,'Нет проезда к площадке · батарея осталась на сцепке',true)
      dispatch(cart,'hold');return
    }
    if(!arrived)done=false
    u.anim=arrived?'idle':'walk'
    phase(u,cart.task==='move'||!arrived?'tow':'limbered')
    lead=u
  }
  if(done)detach(g,cart,cart.site)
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
    const injured=(group[0].crew?batteryCrew(group):group).filter(m=>needsCare(g,m,team)&&!busy.has(m.id))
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

// A player's pickup temporarily overrides the patrol, including every trip
// needed for a large selection. Only a stop or a move disables the patrol.
function resumeCollection(cart){
  dispatch(cart,cart.autoCollect?'auto':'hold')
}
function unload(g,cart,rescue){
  const h=g.hospitals[cart.team]
  if(cart.cargo){
    for(const patient of cart.passengers)h.beds.push({...patient,until:g.time+RECOVERY})
    g.records[cart.team].rescued+=cart.cargo
    g.notice(cart.team,'В госпиталь доставлено · '+cart.cargo)
    cart.passengers.length=0
  }
  // A full wagon is just one trip. Keep the same order active until all
  // selected survivors have left the field and the last load is delivered.
  const next=g.get(cart.afterUnload)
  if(next?.wounded&&next.hp>0&&next.team===cart.team)dispatch(cart,'pickup',next,next.id)
  else if(rescue&&rescuePatients(g,cart.team,rescue).length)dispatch(cart,'rescue')
  else resumeCollection(cart)
  cart.nextThink=g.time+1
}

// A fallen defender can overlap the edge of the bank's navigation cells.
// The orderly can reach out from a nearby cell on the same side of the wall.
function handoff(g,from,w){
  const p=g.nav.project(w.x,w.z,from,.86)
  if(!p||p.x===w.x&&p.z===w.z)return p
  return g.fleches.some(f=>built(f)&&inBox(w.x,w.z,f)!==inBox(p.x,p.z,f))?null:p
}

// Keep the team of horses clear of the bayonets. Prefer the gate, then
// try the other banks if the gate faces the enemy or is inaccessible.
function pickupPoint(g,cart,w,zone){
  const nav=g.navigation(cart)
  const fort=g.fleches.find(f=>built(f)&&inBox(w.x,w.z,f,2.1))
  const inside=fort&&inBox(w.x,w.z,fort)
  if(inside&&fort.company&&fort.team!==cart.team)return null
  if(zone&&(zone.danger(w)||!zone.behind(w)&&!cart.orderly&&!(inside&&fort.company)))return null
  const footRoute=(from,to)=>{
    const p=to===w?handoff(g,from,w):g.nav.project(to.x,to.z,from,0)
    return p&&(!zone||safeRoute(g,from,p,{danger:zone.danger}))
  }
  if(cart.orderly){
    const m=cart.orderly
    return (m.leading?footRoute(w,cart):footRoute(m,w))?{x:cart.x,z:cart.z,foot:true}:null
  }
  if(!fort)return !zone||safeRoute(g,cart,w,zone)?w:null
  const door=gate(fort)
  const gap=4.6
  const stops=[post(door,0,gap),post(door,-3.5,gap),post(door,3.5,gap),
    post(fort,-fort.w/2-gap,0),post(fort,fort.w/2+gap,0),post(fort,0,fort.d/2+gap)]
  for(const q of stops){
    const p=nav.project(q.x,q.z,cart,2)
    if(!p||inBox(p.x,p.z,fort,3)||zone&&!safeRoute(g,cart,p,zone))continue
    if(g.units.some(u=>u!==cart&&u.hp&&u.support&&u.team===cart.team&&distance(u,p)<2.1))continue
    if(footRoute(p,w))return {...p,foot:true}
  }
  return null
}

// The orderly uses pedestrian navigation, just like a field medic. The
// patient remains a real, vulnerable unit until he reaches the wagon.
function helpOut(g,cart,w,dt){
  const m=cart.orderly
  if(!m.leading){
    const p=handoff(g,m,w)
    if(!p)return
    if(distance(m,w)>.9||!g.nav.line(m.x,m.z,p.x,p.z)){
      g.approach(m,p.x,p.z,0,dt)
      return
    }
    Object.assign(w,{x:p.x,z:p.z,task:'evac',helpedBy:cart.id,rangeDeadAt:null,path:null,marchSpeed:1.85})
    m.leading=true
  }
  g.approach(w,cart.x,cart.z,0,dt)
  const side=offset(w,w.angle,.6)
  const at=g.nav.line(w.x,w.z,side.x,side.z)?side:w
  Object.assign(m,{x:at.x,z:at.z,angle:w.angle,anim:w.anim})
}

function pickupStalled(g,cart,w){
  const mover=cart.orderly?.leading?w:cart.orderly??cart
  const last=cart.pickupWatch
  if(!last||last.id!==w.id||last.type!==mover.type||distance(last,mover)>.6){
    cart.pickupWatch={id:w.id,type:mover.type,x:mover.x,z:mover.z,since:g.time}
    return false
  }
  return !cart.loading&&g.time-last.since>5
}

function finishPickup(g,cart,queue){
  // Consecutive Shift pickups can share a trip. Skip empty areas here
  // just as advanceOrders does when a different wagon got there first.
  if(cart.cargo<CART_CAPACITY){
    const next=queue?.slice(1).find(o=>o.mode!=='rescue'||rescuePatients(g,cart.team,o).length)
    if(next?.mode==='rescue'){dispatch(cart,'hold');return}
  }
  if(cart.cargo)headHome(g,cart)
  else resumeCollection(cart)
}

function ambulance(g,cart,dt){
  const team=cart.team,h=g.hospitals[team]
  if(!g.camps[team].hp){if(cart.mode!=='move')dispatch(cart,'hold');return}
  if(cart.mode==='hold'||cart.mode==='move')return
  const queue=g.companies.get(cart.rangeSquad)?.orders
  const rescue=queue?.[0]?.mode==='rescue'?queue[0]:null
  if(cart.mode==='home'&&distance(cart,h.entrance)<2.25){unload(g,cart,rescue);return}
  const forced=cart.mode==='pickup'
  let w=g.get(cart.jobId)
  if(!w?.hp||!w.wounded||w.team!==team||w.helpedBy&&w.helpedBy!==cart.id)w=null
  if(g.time>=cart.nextThink){
    cart.nextThink=g.time+.38
    const zone=forced?null:rearArea(g,team,!!rescue)
    if(zone){
      const unsafe=!zone.behind(cart)||zone.danger(cart)
      if(rescue&&cart.mode!=='home'&&unsafe&&cart.cargo<CART_CAPACITY){
        // Withdraw only until clear. Never drop the list or turn on
        // automatic collection when a patrol moves into the area.
        if(!cart.evading)dispatch(cart,'rescue')
        destination(cart,retreatPoint(g,cart,h.entrance,zone))
        cart.evading=true;cart.nextThink=g.time+.38
        return
      }
      if(cart.mode==='home'||unsafe||cart.cargo>=CART_CAPACITY){
        cart.mode='home';cart.evading=unsafe;cart.loading=0;cart.jobId=null
        cart.orderly=null;cart.pickupWatch=null
        destination(cart,retreatPoint(g,cart,h.entrance,zone))
        return
      }
    }
    cart.evading=false;cart.stage=null
    if(w&&pickupStalled(g,cart,w)){
      cart.deferred={id:w.id,until:g.time+12}
      w=null
    }
    let goal=w&&pickupPoint(g,cart,w,zone)
    if(!goal){
      cart.loading=0;cart.orderly=null;cart.pickupWatch=null
      w=null
      if(!forced){
        const claimed=new Set(g.units.filter(u=>u!==cart&&u.hp&&u.team===team&&u.support==='evac').map(u=>u.jobId))
        if(cart.deferred?.until>g.time)claimed.add(cart.deferred.id)
        // The far wall of a long enclosure can lie outside the usual
        // collection radius even though the wagon is still at its gate.
        const nearby=cart.cargo&&g.fleches.find(f=>built(f)&&inBox(cart.x,cart.z,f,6))
        const pool=rescue?rescuePatients(g,team,rescue):g.wounded
        const candidates=pool.filter(q=>q.team===team&&q.hp>0&&!claimed.has(q.id)&&(!q.helpedBy||q.helpedBy===cart.id)&&
          (rescue||!cart.cargo||distance(cart,q)<13||nearby&&inBox(q.x,q.z,nearby))).sort((a,b)=>distance(cart,a)-distance(cart,b))
        for(const q of candidates){
          goal=pickupPoint(g,cart,q,zone)
          if(goal){w=q;break}
        }
        cart.jobId=w?.id??null
        if(rescue&&!w){
          if(!pool.length)finishPickup(g,cart,queue)
          else{
            stop(cart)
            cart.stage=candidates.some(q=>zone.danger(q))?'unsafe':'waiting'
            cart.nextThink=g.time+.65
          }
          return
        }
      }
    }
    if(!w){
      if(forced&&g.get(cart.jobId)?.hp)g.notice(team,'Не удаётся добраться до раненого',true)
      if(cart.cargo||!forced&&distance(cart,h.entrance)>3){
        headHome(g,cart)
        destination(cart,retreatPoint(g,cart,h.entrance,rearArea(g,team)))
      }
      else resumeCollection(cart)
      cart.nextThink=g.time+.65
      return
    }
    if(goal.foot&&distance(cart,goal)<.85){
      stop(cart)
      cart.orderly??={type:'worker',team,x:cart.x,z:cart.z,angle:cart.angle,anim:'idle',marchSpeed:3.2}
    }else destination(cart,goal)
  }
  if(!w||cart.mode==='home')return
  if(distance(cart,w)>(cart.orderly?1.15:2.35)||!g.nav.line(cart.x,cart.z,w.x,w.z)){
    cart.loading=0
    if(cart.orderly)helpOut(g,cart,w,dt)
    return
  }
  stop(cart)
  if(cart.orderly){cart.orderly.anim='idle';w.anim='idle';w.speed=0}
  cart.loading+=dt
  if(cart.loading<LOAD_TIME)return
  if(!forced){
    const zone=rearArea(g,team,!!rescue)
    // At the edge of a friendly corridor, the bearer can be a step
    // ahead of the wagon. The wagon itself must stay behind the line.
    if(!zone.behind(cart)||!cart.orderly&&!zone.behind(w)||zone.danger(w)||zone.danger(cart)){
      if(rescue)dispatch(cart,'rescue')
      else headHome(g,cart)
      return
    }
  }
  w.hp=0;g.byId.delete(w.id)
  cart.passengers.push(w.patient)
  cart.loading=0;cart.jobId=null;cart.nextThink=0;cart.orderly=null;cart.pickupWatch=null
  if(forced||rescue&&!rescuePatients(g,team,rescue).length)finishPickup(g,cart,queue)
  else if(cart.cargo===CART_CAPACITY)headHome(g,cart)
}

export function supportTick(g,cart,dt){
  cart.anim='idle'
  if(cart.support==='supply'&&cart.nextThink<=g.time){
    const auto=cart.mode==='auto'||cart.mode==='supply'
    const p=supplyStep(g,cart)
    if(auto){
      if(p)destination(cart,p)
      else stop(cart)
    }else cart.nextThink=g.time+.5
  }
  if(cart.support==='evac')ambulance(g,cart,dt)
  if(cart.support==='tow')towTick(g,cart,dt)
  if(cart.staff&&cart.mode==='auto'&&cart.nextThink<=g.time)autoMedic(g,cart)
  if(cart.mode==='escort'&&cart.nextThink<=g.time){
    escort(g,cart);cart.nextThink=g.time+.45
  }
  const gun=g.get(cart.towing)
  // The first carriage may swing wide on a hairpin. Only wait for it
  // while it is actually catching up, not once it has reached its mark.
  if(cart.task==='move'&&(!gun||gun.anim==='idle'||distance(cart,gun)<4.45)){
    const a=cart.x,b=cart.z
    const reached=g.approach(cart,cart.goalX,cart.goalZ,0,dt)
    cart.travel+=Math.hypot(cart.x-a,cart.z-b)
    if(reached){
      stop(cart)
      if(cart.mode==='move'||cart.mode==='home'&&cart.support!=='evac'){
        if(cart.towing&&reached===1&&cart.site)cart.mode='deliver'
        else{
          dispatch(cart,'hold')
          if(cart.towing&&reached<0)g.notice(cart.team,'Нет проезда · укажите другой путь',true)
        }
      }
    }
  }
  if(cart.towing)pull(g,cart,dt)
  if(cart.staff)medics(g,cart,dt)
  const camp=g.camps[cart.team]
  if(camp.hp&&distance(cart,camp)<CAMP_RADIUS&&g.time-cart.lastCombat>=5)
    cart.hp=Math.min(cart.maxHp,cart.hp+dt*6)
}
