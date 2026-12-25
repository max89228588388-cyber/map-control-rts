import {bearing,centre,companyPositions,distance,frontage,offset,squads} from './range-tactics.js'
import {livingCrew} from './range-crew.js'
import {CAPTURE_RADIUS} from './control-map.js'
import {canColumn} from './control-rules.js'
import {fieldCall,hasCavalryCalls,isMusketeer,reportsIn} from './control-calls.js'

const moving=a=>a.some(u=>u.task==='move'||u.rangeEnter||u.rangeAttack||u.rangePatrol||
  u.support&&['hitch','pickup','deliver'].includes(u.mode))
const canCapture=u=>!u.support&&u.type!=='gunner'&&!u.parentId
const active=(game,a)=>game.companies.get(a[0].rangeSquad)
const present=(g,u,team)=>u&&u.hp>0&&!u.abandoned&&u.team!==team&&g.canSee(team,u)
const queueFull=(g,groups)=>groups.some(a=>active(g,a)?.orders?.length>=64)
const plannedFormation=(g,a)=>active(g,a)?.orders?.findLast((o,i)=>i>0&&o.formation)?.formation??a[0].formation

// Slot zero is the order being carried out, including movement started
// outside the queue (leaving camp, reforming in place, etc.).
function enqueue(c,a,order){
  if(!c.orders?.length){
    if(!moving(a)&&!c.claimGun)return false
    c.orders=[{existing:true}]
  }
  c.orders.push(order)
  return true
}

function applyFormation(g,team,groups,shape,keepOrder){
  const changed=groups.filter(([u])=>(u.formation||'line')!==shape)
  for(const a of changed)g.form(a,shape==='line'?null:shape,keepOrder)
  const speaker=changed.find(([u])=>shape!=='column'&&isMusketeer(u)||hasCavalryCalls(u))?.[0]
  if(speaker&&!g.bots[team])fieldCall(g,speaker,shape)
}

export function issueFormation(g,team,ready,cmd){
  const shape=cmd.formation,append=cmd.append===true
  if(!['ranks','square','line','column'].includes(shape))return 'Неизвестный строй'
  const general=shape==='column'||shape==='line'
  const groups=squads(ready).filter(a=>{
    const role=active(g,a)?.role
    return general?canColumn(role):role==='musketeer'
  })
  if(!groups.length)return general?'Выберите пехоту или конницу':'Выберите мушкетёров'
  if(append&&queueFull(g,groups))return 'Очередь заполнена'
  // Resolve a repeat press against the planned formation now. Store a
  // concrete command so intervening orders cannot reverse its meaning.
  const same=groups.every(a=>(append?plannedFormation(g,a):a[0].formation)===shape)
  const formation=same?'line':shape
  const order={mode:'formation',formation}
  const start=groups.filter(a=>!append||!enqueue(active(g,a),a,order))
  applyFormation(g,team,start,formation,!append)
  return ''
}

// Keep orders on the company. The original soldier, and even the whole first
// rank, can disappear before a waypoint comes up.
export function issueOrder(g,team,ready,cmd){
  const point=cmd.action==='capture'?g.points.find(p=>p.id===cmd.point):null
  if(cmd.action==='capture'&&!point)return 'Точка не найдена'
  const target=point?null:g.get(cmd.target)
  const mode=point?'move':['move','attack','stop','assist'].includes(cmd.mode)?cmd.mode:'auto'
  if(!point&&mode!=='stop'&&cmd.target!=null){
    if(!target)return 'Цель потеряна'
    if(!g.canSee(team,target))return 'Цель вне поля зрения'
    if(target.kind==='balloon')return 'Воздушный шар нельзя атаковать'
  }
  const groups=squads(ready).filter(([u])=>!u.crew||mode==='stop'||livingCrew(u).length>=2||target?.team===1-team)
  if(!groups.length)return 'Для движения нужны два артиллериста'
  const append=mode!=='stop'&&cmd.append===true
  if(append&&queueFull(g,groups))return 'Очередь заполнена'
  const spec={x:point?.x??cmd.x,z:point?.z??cmd.z,mode,point:point?.id,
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

function execute(g,team,a,o){
  const target=g.get(o.target)
  const error=g.orderSquads(a.map(u=>u.id),o.x,o.z,o.target,o.mode,o.cover,o.angle,team)
  if(error)return error
  if(g.bots[team])return ''
  if(o.mode==='stop'){
    const u=a.find(m=>isMusketeer(m)||hasCavalryCalls(m))
    if(u)fieldCall(g,u,'stop')
  }else if(o.mode==='attack'||target?.team===1-team){
    const attacking=a.filter(u=>u.rangeAttack||u.rangePatrol)
    const u=attacking.find(reportsIn)??attacking[0]
    if(u){
      const charge=isMusketeer(u)&&a.every(m=>m.rangeSquad!==u.rangeSquad||m.bayonet)
      const pursuit=hasCavalryCalls(u)&&target&&(target.retreating||g.fleeing(u,target))
      fieldCall(g,u,charge?'charge':pursuit?'pursuit':'attack')
    }
  }else if(o.point&&a[0].variant==='reiter')fieldCall(g,a[0],'capture')
  else if(o.mode!=='assist'&&reportsIn(a[0])&&a[0].task==='move')fieldCall(g,a[0],'move')
  return ''
}

export function advanceOrders(g){
  if(![...g.companies.values()].some(c=>c.orders?.length))return
  const groups=squads(g.units.filter(u=>u.hp>0&&!u.parentId&&!u.abandoned&&g.companies.get(u.rangeSquad)?.orders?.length))
  for(const a of groups){
    const c=active(g,a),q=c.orders,first=q[0]
    if(a[0].retreating||a[0].towedBy||a[0].crew&&livingCrew(a[0]).length<2&&!first.enemy){c.orders=null;continue}
    const flag=first.point&&g.points.find(p=>p.id===first.point)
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
    const t=g.get(o.target)
    const p=o.point?g.points.find(p=>p.id===o.point):t&&g.canSee(c.team,t)?t:o
    return {x:p.x,z:p.z,mode:o.enemy?'attack':o.mode,point:o.point}
  })
}
