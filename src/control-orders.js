import {bearing,centre,companyPositions,distance,frontage,offset,squads} from './range-tactics.js'
import {fortPlan,startFort,fortOf,built} from './field-forts.js'
import {woodPlan,startWood,woodOrder,cancelWood,remainingBranches} from './field-stakes.js'
import {CAPTURE_RADIUS} from './control-map.js'
import {rescuePatients} from './control-medical.js'
import {firingSite} from './battery.js'
import {startRescue,orderCart} from './control-support.js'
import {canForm} from './control-rules.js'
import {fieldCall,hasCavalryCalls,isMusketeer,reportsIn} from './control-calls.js'

const moving=a=>a.some(u=>u.task==='move'||u.rangeEnter||u.rangeAttack||u.rangePatrol||
  u.battery?.face!=null||u.support&&['hitch','pickup','deliver','supply','pad'].includes(u.mode)||
  u.support==='evac'&&(u.mode==='rescue'||u.mode==='home'))
const canCapture=u=>!u.crew&&!u.support&&u.type!=='gunner'&&!u.parentId
const active=(game,a)=>game.companies.get(a[0].rangeSquad)
const present=(g,u,team)=>u&&u.hp>0&&!u.abandoned&&u.team!==team&&g.canSee(team,u)
const queueFull=(g,groups)=>groups.some(a=>active(g,a)?.orders?.length>=64)
const plannedFormation=(g,a)=>active(g,a)?.orders?.findLast((o,i)=>i>0&&o.formation)?.formation??a[0].formation

// Slot zero is the order being carried out, including movement started
// outside the queue (leaving camp, reforming in place, etc.).
function enqueue(c,a,order){
  if(!c.orders?.length){
    if(!moving(a)&&!c.claimGun&&!c.woodwork)return false
    c.orders=[{existing:true}]
  }
  c.orders.push(order)
  return true
}

function applyFormation(g,team,groups,shape,keepOrder){
  if(shape==='skirmish')shape='line' // null uses the company's native deployment
  const changed=groups.filter(([u])=>(u.formation||'line')!==shape)
  for(const a of changed)g.form(a,shape==='line'?null:shape,keepOrder)
  const speaker=changed.find(([u])=>shape!=='column'&&isMusketeer(u)||hasCavalryCalls(u)||u.variant==='grenadier')?.[0]
  if(speaker&&!g.bots[team])fieldCall(g,speaker,shape)
}

export function issueFormation(g,team,ready,cmd){
  const shape=cmd.formation,append=cmd.append===true
  if(!['ranks','square','line','column','skirmish','tercio'].includes(shape))return 'Неизвестный строй'
  const general=shape==='column'||shape==='line'
  const groups=squads(ready).filter(a=>canForm(active(g,a)?.role,shape))
  if(!groups.length)return general?'Выберите пехоту или конницу':shape==='tercio'?'Выберите пикенёров':shape==='skirmish'?'Выберите егерей':'Выберите мушкетёров'
  if(append&&queueFull(g,groups))return 'Очередь заполнена'
  // Resolve a repeat press against the planned formation now. Store a
  // concrete command so intervening orders cannot reverse its meaning.
  const same=groups.every(a=>(append?plannedFormation(g,a):a[0].formation)===shape)
  const formation=same?'line':shape
  const start=groups.filter(a=>!append||!enqueue(active(g,a),a,{mode:'formation',
    formation:formation==='line'&&a[0].variant==='jaeger'?'skirmish':formation}))
  applyFormation(g,team,start,formation,!append)
  return ''
}

// The client selects visible crosses. Resolve only living, friendly patients
// on the server and share the immutable list among the selected wagons.
export function issueRescue(g,team,ready,cmd){
  const groups=squads(ready.filter(u=>u.support==='evac'))
  if(!groups.length)return 'Выберите эвакуацию'
  if(!g.camps[team].hp)return 'Штаб уничтожен'
  const ids=new Set(Array.isArray(cmd.patients)?cmd.patients:[])
  const patients=g.wounded.filter(w=>w.hp>0&&w.team===team&&ids.has(w.id))
  if(!patients.length)return 'В рамке нет своих раненых'
  const append=cmd.append===true
  if(append&&queueFull(g,groups))return 'Очередь заполнена'
  const order={mode:'rescue',...centre(patients),patients:patients.map(w=>w.id)}
  for(const a of groups){
    const c=active(g,a)
    // An automatic patrol has no endpoint. The first explicit pickup
    // should replace it even when the player starts with Shift held.
    if(append&&a[0].mode!=='auto'&&enqueue(c,a,order))continue
    c.orders=[order]
    startRescue(a[0])
  }
  return ''
}

// Keep orders on the company. The original soldier, and even the whole first
// rank, can disappear before a waypoint comes up.
export function issueOrder(g,team,ready,cmd){
  const point=cmd.action==='capture'?g.points.find(p=>p.id===cmd.point):null
  if(cmd.action==='capture'&&!point)return 'Точка не найдена'
  const target=point?null:g.get(cmd.target)
  const mode=point?'move':['move','attack','stop','assist','face'].includes(cmd.mode)?cmd.mode:'auto'
  if(cmd.append===true&&mode!=='move'&&mode!=='stop'&&target?.wounded&&target.team===team&&ready.every(u=>u.support==='evac'))
    return issueRescue(g,team,ready,{patients:[target.id],append:true})
  if(!point&&mode!=='stop'&&cmd.target!=null){
    if(!target)return 'Цель потеряна'
    if(!g.canSee(team,target))return 'Цель вне поля зрения'
    if(target.kind==='balloon')return 'Воздушный шар нельзя атаковать'
  }
  const groups=squads(ready).filter(([u])=>!u.crew||mode==='stop'||mode==='face'||mode==='attack'||target?.team===1-team||Number.isFinite(cmd.angle))
  if(!groups.length)return cmd.cover&&g.map.houses?.some(h=>h.id===cmd.cover)?'Занять здание может только пехота':'Для перевозки батареи нужен буксир'
  const append=mode!=='stop'&&cmd.append===true
  if(append&&queueFull(g,groups))return 'Очередь заполнена'
  const spec={x:point?.x??cmd.x,z:point?.z??cmd.z,mode,point:point?.id,
    ...cmd.action==='hold'&&{hold:cmd.hold},
    target:target?.id,enemy:target?.team===1-team?target.rangeSquad:null,
    cover:!point&&typeof cmd.cover==='string'?cmd.cover:null,
    angle:!point&&Number.isFinite(cmd.angle)?cmd.angle:null}
  const start=[]
  const facing=point&&groups.length>1?bearing(centre(ready),point):null
  // An appended order may start minutes apart for different companies.
  // Give each its place in the line now, while the full selection is known.
  let posts
  if(append&&groups.length>1&&!point&&!target&&!ready.some(u=>u.support)){
    const cover=mode==='auto'&&spec.angle==null&&groups.some(a=>g.coverLayout(a.map(u=>u.id),spec.x,spec.z,spec.cover,a))
    if(!cover){
      const from=centre(groups.map(a=>active(g,a)?.orders?.findLast(o=>Number.isFinite(o.x+o.z))??centre(a)))
      const angle=spec.angle??bearing(from,spec)
      const positions=companyPositions(groups,spec,angle,a=>frontage(a,plannedFormation(g,a)))
      posts=new Map(positions.map(({group,base})=>[group[0].id,{...base,angle}]))
    }
  }
  for(const [i,a] of groups.entries()){
    const c=active(g,a)
    if(!c)continue
    let order=spec
    const post=posts?.get(a[0].id)
    if(post)order={...spec,...post}
    if(point&&groups.length>1){
      // Keep parallel ranks inside the capture circle even when the
      // companies arrive on different legs of their individual routes.
      const spacing=Math.min(3.8,14/(groups.length-1))
      order={...spec,...offset(point,facing,0,((groups.length-1)/2-i)*spacing),angle:facing}
    }
    if(point&&!canCapture(a[0]))order={...order,point:null}
    if(!append||!enqueue(c,a,order))start.push({a,c,order})
  }
  if(!start.length)return ''
  // Share a formation for open-ground moves. Each capturing company must
  // put its own centre in the circle, even with several companies selected.
  if(point){
    for(const item of start){
      const error=execute(g,team,item.a,item.order)
      if(error)return error
      item.c.orders=[item.order]
    }
  }else{
    const error=execute(g,team,start.flatMap(m=>m.a),spec)
    if(error)return error
    for(const {c} of start)c.orders=mode==='stop'?null:[spec]
  }
  return ''
}

export function issueWood(g,a,cmd){
  const c=active(g,a),{action,x,z,endX,endZ}=cmd
  const o={mode:action,action,x,z,endX,endZ}
  if(cmd.append===true){
    if(queueFull(g,[a]))return 'Очередь заполнена'
    const plan=woodPlan(g,c,a,o,remainingBranches(c,a.length))
    if(plan.error)return plan.error
    o.count=plan.parts?.length
    if(enqueue(c,a,o))return ''
  }
  const error=startWood(g,a,o)
  if(!error){o.count=c.woodwork.parts?.length;c.orders=[o]}
  return error
}

export function issueDeployment(g,cart,cmd){
  if(!cart.towing&&cart.mode!=='hitch')return 'Сначала сцепите батарею'
  const c=active(g,[cart]),o={mode:'unlimber',action:'unlimber',x:cmd.x,z:cmd.z,angle:cmd.angle}
  if(cmd.append===true){
    if(queueFull(g,[[cart]]))return 'Очередь заполнена'
    if(!firingSite(g,cart,o,o.angle))return 'Нет места для трёх орудий'
    if(enqueue(c,[cart],o))return ''
  }
  const error=orderCart(g,cart,o)
  if(!error)c.orders=[o]
  return error
}

export function issueFort(g,team,a,cmd){
  const c=active(g,a)
  if(c?.role!=='musketeer')return 'Редут строят только мушкетёры'
  const {x,z,angle}=cmd
  const o={mode:'fortify',x,z,angle}
  if(cmd.append===true){
    const plan=fortPlan(g,team,x,z,angle,c.key)
    if(plan.error)return plan.error
    if(queueFull(g,[a]))return 'Очередь заполнена'
    if(enqueue(c,a,o))return ''
  }
  if(c.woodwork){
    const plan=fortPlan(g,team,x,z,angle,c.key)
    if(plan.error)return plan.error
    cancelWood(g,c,a)
  }
  const error=startFort(g,a,o)
  if(!error)c.orders=[o]
  return error
}

function execute(g,team,a,o){
  if(o.mode==='unlimber')return orderCart(g,a[0],o)
  if(o.mode==='rescue'){
    if(!rescuePatients(g,team,o).length)return 'Раненых уже нет'
    startRescue(a[0])
    return ''
  }
  if(woodOrder(o.mode))return startWood(g,a,o)
  if(o.mode==='fortify')return startFort(g,a,o)
  const target=g.get(o.target)
  const error=g.orderSquads(a.map(u=>u.id),o.x,o.z,o.target,o.mode,o.cover,o.angle,team)
  if(error)return error
  if(g.bots[team])return ''
  if(o.mode==='stop'){
    const u=a.find(m=>isMusketeer(m)||hasCavalryCalls(m)||m.variant==='grenadier')
    if(u?.variant==='grenadier'&&o.hold!==undefined){
      if(o.hold)fieldCall(g,u,'hold')
    }else if(u)fieldCall(g,u,'stop')
  }else if(o.mode==='attack'||target?.team===1-team){
    const attacking=a.filter(u=>u.rangeAttack||u.rangePatrol||u.variant==='grenadier'&&fortOf(g,u)?.focus)
    const u=attacking.find(reportsIn)??attacking[0]
    if(u){
      const charge=(isMusketeer(u)||u.variant==='grenadier')&&a.every(m=>m.rangeSquad!==u.rangeSquad||m.bayonet)
      const pursuit=hasCavalryCalls(u)&&target&&(target.retreating||g.fleeing(u,target))
      fieldCall(g,u,charge?'charge':pursuit?'pursuit':'attack')
    }
  }else if(o.point&&['grenadier','reiter'].includes(a[0].variant))fieldCall(g,a[0],'capture')
  else if(o.mode==='auto'&&a[0].variant==='grenadier'&&a[0].fortId)fieldCall(g,a[0],'fort')
  else if(o.mode==='auto'&&a[0].variant==='grenadier'&&a.some(m=>m.rangeSquad===a[0].rangeSquad&&m.rangeCover))fieldCall(g,a[0],'cover')
  else if(o.mode!=='assist'&&reportsIn(a[0])&&a[0].task==='move')fieldCall(g,a[0],'move')
  return ''
}

export function advanceOrders(g){
  if(![...g.companies.values()].some(c=>c.orders?.length))return
  const groups=squads(g.units.filter(u=>u.hp>0&&!u.parentId&&!u.abandoned&&g.companies.get(u.rangeSquad)?.orders?.length))
  for(const a of groups){
    const c=active(g,a),q=c.orders,first=q[0]
    if(c.woodwork)continue
    if(a[0].retreating||a[0].towedBy){c.orders=null;continue}
    const flag=first.point&&g.points.find(p=>p.id===first.point)
    if(c.fortId&&(fortOf(g,c)?.work||first.mode==='fortify'&&!built(fortOf(g,c))))continue
    if(flag){
      const inside=distance(centre(a),flag)<=CAPTURE_RADIUS
      if(!inside){
        if(!moving(a))g.orderSquads(a.map(u=>u.id),flag.x,flag.z,null,'move',null,null,c.team)
        continue
      }
      if(flag.owner!==c.team||flag.contested||q[1]?.formation&&moving(a))continue
    }else if(c.claimGun||moving(a))continue
    q.shift()
    while(q.length){
      let o=q[0]
      if(o.formation){
        applyFormation(g,c.team,[a],o.formation,false)
        if(moving(a))break
        q.shift()
        continue
      }
      if(o.enemy&&!present(g,g.get(o.target),c.team)){
        const other=g.units.find(u=>u.rangeSquad===o.enemy&&present(g,u,c.team))
        if(!other){q.shift();continue}
        o=q[0]={...o,target:other.id}
      }
      // A building may already be occupied or a gun gone. Do not deadlock
      // the rest of the route on an invalidated order.
      if(!execute(g,c.team,a,o))break
      q.shift()
    }
    if(!q.length)c.orders=null
  }
}

// This snapshot contains no hidden target coordinates or actor references.
export function routeFor(g,c){
  return c?.orders?.map(o=>{
    if(o.existing)return {existing:true}
    if(o.formation)return {mode:'formation',formation:o.formation}
    if(o.mode==='rescue'){
      const men=rescuePatients(g,c.team,o)
      return {mode:o.mode,...(men.length?centre(men):{x:o.x,z:o.z}),patients:men.map(w=>w.id)}
    }
    const t=g.get(o.target)
    const p=o.point?g.points.find(p=>p.id===o.point):t&&g.canSee(c.team,t)?t:o
    return {x:p.x,z:p.z,mode:o.enemy?'attack':o.mode,point:o.point,...o.mode==='stakes'?{count:o.count}:{}}
  })
}
