import {dist} from './map.js'

// Only finished paving carries commercial traffic. Build its connectivity on the
// existing half-metre movement grid, including intersections and bridge decks.
const cache=new WeakMap()
function network(g){
  const roads=g.roads.filter(r=>r.progress===1)
  const nav=g.nav,old=cache.get(g)
  if(old&&old.rev===nav.rev&&old.count===roads.length)return old
  const cells=new Set()
  for(const r of roads){
    const dx=r.x2-r.x,dz=r.z2-r.z,steps=Math.ceil(r.length*3)
    for(let i=0;i<=steps;i++)for(let j=-2;j<=2;j++){
      const x=r.x+dx*i/steps+j*.45*dz/r.length,z=r.z+dz*i/steps-j*.45*dx/r.length
      if(nav.free(x,z))cells.add(nav.cell(x,z))
    }
  }
  const net={rev:nav.rev,count:roads.length,cells,paths:new Map(),gates:new Map(),components:new Map()}
  cache.set(g,net)
  return net
}

// A short driveway may run from the cobbles to a door, never through an obstacle.
function entrances(g,net,b){
  if(net.gates.has(b.id))return net.gates.get(b.id)
  const doors=new Map(),nav=g.nav
  for(const i of net.cells){
    const p=nav.point(i),d=dist(p,b)
    if(d>b.radius+4.5)continue
    const ratio=Math.min(1,(b.radius+.92)/d)
    const door={x:b.x+(p.x-b.x)*ratio,z:b.z+(p.z-b.z)*ratio}
    if(nav.line(p.x,p.z,door.x,door.z))doors.set(i,door)
  }
  net.gates.set(b.id,doors)
  return doors
}
function driveway(g,net,from,to){
  const nav=g.nav,A=entrances(g,net,from),B=entrances(g,net,to)
  if(!A.size||!B.size)return null
  const prev=new Map(),queue=[]
  for(const i of A.keys()){prev.set(i,-1);queue.push(i)}
  for(let head=0;head<queue.length;head++){
    const i=queue[head],p=nav.point(i)
    if(B.has(i)){
      const path=[]
      let first=i
      for(let j=i;j!==-1;j=prev.get(j)){path.push(nav.point(j));first=j}
      path.reverse()
      const result=[A.get(first)]
      for(let j=0;j<path.length;){
        if(dist(result.at(-1),path[j])>.04)result.push(path[j])
        let k=j+1
        // Smooth grid stair-steps without skipping turns or cutting across water.
        for(;k+1<path.length;k++){
          const a=path[j],b=path[k+1]
          if(!nav.line(a.x,a.z,b.x,b.z))break
          const length=dist(a,b)
          let clear=true
          for(let t=1;t<k+1-j;t++){
            const u=t/(k+1-j)
            if(!net.cells.has(nav.cell(a.x+(b.x-a.x)*u,a.z+(b.z-a.z)*u))){clear=false;break}
          }
          if(!clear||length>12)break
        }
        j=k
      }
      if(dist(result.at(-1),B.get(i))>.04)result.push(B.get(i))
      if(result.length>=2)return result
    }
    for(const delta of nav.directions){
      const j=i+delta
      if(prev.has(j)||!net.cells.has(j))continue
      const q=nav.point(j)
      if(!nav.line(p.x,p.z,q.x,q.z))continue
      prev.set(j,i);queue.push(j)
    }
  }
  return null
}
export function cartPath(g,b,to){
  const net=network(g),key=b.id+'-'+to.id
  if(!net.paths.has(key))net.paths.set(key,driveway(g,net,b,to))
  return net.paths.get(key)
}

// Search from the destination back along existing paving. A short spur
// to this component often replaces a second full road into town.
function reachable(g,net,b){
  if(net.components.has(b.id))return net.components.get(b.id)
  const nav=g.nav,set=new Set(entrances(g,net,b).keys())
  for(const i of set){
    const p=nav.point(i)
    for(const delta of nav.directions){
      const j=i+delta
      if(set.has(j)||!net.cells.has(j))continue
      const q=nav.point(j)
      if(nav.line(p.x,p.z,q.x,q.z))set.add(j)
    }
  }
  net.components.set(b.id,set)
  return set
}
function spur(g,net,origin,goal,limit){
  let best=null
  for(const i of reachable(g,net,goal)){
    const q=g.nav.point(i),d=dist(q,origin),len=d-origin.radius-1.12
    if(len<1.5||Math.ceil(len)>=limit)continue
    const a=1-len/d,x=origin.x+(q.x-origin.x)*a,z=origin.z+(q.z-origin.z)*a
    if(!g.nav.line(x,z,q.x,q.z)||g.checkRoad(x,z,q.x,q.z,true))continue
    best=[x,z,q.x,q.z]
    limit=g.roadCost(...best).stone
  }
  return best
}

// The player can pave by hand or order the whole connection. Quote all the
// sections before charging. A paused crew can finish the same paid work order.
export function quoteRoute(g,b,to){
  if(cartPath(g,b,to))return {linked:true}
  const pending=g.roads.find(r=>r.origin===b.id&&r.destination===to.id&&r.progress<1)
  if(pending)return {pending,active:g.units.some(u=>u.task==='road'&&u.targetId===pending.id)}
  const a=Math.atan2(to.x-b.x,to.z-b.z),parts=[]
  let best=Infinity
  for(const angle of [0,.45,-.45,.95,-.95,1.57,-1.57,2.4,-2.4,Math.PI]){
    const p={x:b.x+Math.sin(a+angle)*(b.radius+1.12),z:b.z+Math.cos(a+angle)*(b.radius+1.12)}
    if(!g.nav.free(p.x,p.z))continue
    const path=g.nav.path(p,to.x,to.z,to.radius+1)
    if(!path?.length)continue
    let prev=p,price=0
    const plan=[]
    for(const q of path){
      if(dist(prev,q)<1.5)continue
      const coords=[prev.x,prev.z,q.x,q.z]
      const problem=g.checkRoad(...coords,true)
      if(problem&&problem!=='Здесь уже есть дорога'){price=Infinity;break}
      if(!problem){
        plan.push(coords)
        price+=g.roadCost(...coords).stone
      }
      prev=q
    }
    if(!plan.length||price>=best||dist(prev,to)>to.radius+3.8)continue
    best=price;parts.splice(0,parts.length,...plan)
    if(!angle&&parts.length===1)break
  }
  const net=network(g)
  if(net.cells.size)for(const [start,finish] of [[b,to],[to,b]]){
    const link=spur(g,net,start,finish,best)
    if(!link)continue
    best=g.roadCost(...link).stone
    parts.splice(0,parts.length,link)
  }
  return parts.length?{parts,price:best}:{error:'Проложите путь вручную'}
}
export function connect(g,b,to){
  if(!b||!to||b.type!=='warehouse'||b.team||to.team||b.fire||b.progress!==1||to.progress!==1||g.status!=='playing')return 'Маршрут недоступен'
  const q=quoteRoute(g,b,to)
  if(q.error||q.linked||q.active)return q.error||'Маршрут уже заказан'
  const score=u=>(u.task==='idle'?0:200)+dist(b,u)
  const crew=g.units.filter(u=>!u.team&&u.hp>0&&u.type==='worker'&&['idle','gather'].includes(u.task)&&
    g.nav.region[g.nav.cell(u.x,u.z)]===g.nav.region[g.nav.cell(q.pending?.x??q.parts[0][0],q.pending?.z??q.parts[0][1])])
    .sort((a,b)=>score(a)-score(b)).slice(0,2)
  if(!crew.length)return 'Освободите крестьянина рядом со складом'
  const restore=crew.map(u=>u.task==='gather'?u.targetId:null)
  function start(road){
    crew.forEach((u,i)=>{
      g.assign(u,'road',road)
      if(restore[i])u.resumeNode=restore[i]
    })
    return ''
  }
  if(q.pending)return start(q.pending)
  const missing=g.missing({stone:q.price})
  if(missing)return missing
  let previous
  for(const coords of q.parts){
    const error=g.buildRoad(crew.map(u=>u.id),...coords)
    if(error)return error
    const r=g.roads.at(-1)
    r.origin=b.id;r.destination=to.id
    if(previous)previous.nextSection=r.id
    previous=r
  }
  return start(g.roads.at(-q.parts.length))
}
