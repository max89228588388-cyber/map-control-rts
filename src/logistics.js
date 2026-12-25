import {dist} from './map.js'
import {dispatch,intake} from './depots.js'
import {recipe,stores} from './economy.js'

// The reserved tract may be laid all at once or covered with several strokes.
export function routeRoad(g){
  const r=g.map.route
  return r && g.roads.find(t=>!t.team&&((dist(r,t)<1.5&&Math.hypot(t.x2-r.x2,t.z2-r.z2)<1.5)||
    (Math.hypot(t.x2-r.x,t.z2-r.z)<1.5&&Math.hypot(t.x-r.x2,t.z-r.z2)<1.5)))
}
export function openRoute(g){
  const r=g.map.route
  if(!r||g.supply.open)return
  const n=Math.ceil(Math.hypot(r.x2-r.x,r.z2-r.z)*2)
  for(let i=0;i<=n;i++){
    const x=r.x+(r.x2-r.x)*i/n,z=r.z+(r.z2-r.z)*i/n
    if(!g.roads.some(t=>t.progress===1&&covers(t,x,z)))return
  }
  g.supply.open=true
}
function covers(t,x,z){
  const dx=t.x2-t.x,dz=t.z2-t.z
  const a=Math.max(0,Math.min(1,((x-t.x)*dx+(z-t.z)*dz)/(dx*dx+dz*dz)))
  return (x-t.x-a*dx)**2+(z-t.z-a*dz)**2<=t.radius**2
}
export function workMine(g,u){
  const r=g.map.route
  const node=g.nodes.filter(t=>t.remote&&g.nav.project(t.x,t.z,u,t.radius+1.15))
    .sort((a,b)=>Math.hypot(a.x-r.x2,a.z-r.z2)-Math.hypot(b.x-r.x2,b.z-r.z2))[0]
  g.assign(u,node?'gather':'idle',node)
}
export function sendCrew(g){
  const r=g.map.route
  if(!r||g.status!=='playing')return 'Тракт недоступен'
  const road=routeRoad(g)
  const score=u=>(u.task==='idle'?0:200)+dist(u,r)
  const crew=g.units.filter(u=>!u.team&&u.hp>0&&u.type==='worker'&&['idle','gather'].includes(u.task)&&!g.get(u.targetId)?.remote)
    .sort((a,b)=>score(a)-score(b)).slice(0,2)
  if(!crew.length)return 'Освободите хотя бы одного крестьянина'
  if(g.supply.open){
    if(!g.nodes.some(t=>t.remote))return 'Запасы исчерпаны'
    crew.forEach(u=>workMine(g,u))
  }else if(road){
    crew.forEach(u=>g.assign(u,'road',road))
  }else return g.buildRoad(crew.map(u=>u.id),r.x,r.z,r.x2,r.z2)
  return ''
}

export function cargoState(){
  return {next:1,open:false,delivered:0,loads:[]}
}
// A site consolidates the work of its pickers into one consignment. Keep it
// independent of workers and nodes so reassignment and exhaustion lose nothing.
export function collect(g,u,n,amount){
  if(!u.team&&intake(g,n,u,n.type,amount))return
  if(u.team||g.map.version===1){
    const stock=u.team?g.enemyRes:g.res
    stock[n.type]+=amount
    if(!u.team&&n.type==='wood')g.city.harvest+=amount
    return
  }
  const store=g.supply
  let load=store.loads.find(f=>f.source===n.id&&!f.target&&!f.path&&!f.travel)
  if(!load){
    const cart=!!n.remote||dist(n,g.map.home)>=25
    load={id:1000000+store.next++,cart,source:n.id,goods:n.type,amount:0,remote:!!n.remote,
      x:u.x,z:u.z,angle:0,travel:0,path:null,depart:g.time+(cart?6:2.7),gate:n.remote?0:2}
    store.loads.push(load)
  }
  load.amount+=amount
}
function plan(g,f){
  const r=g.map.route,h=g.map.home
  if(!g.nav.free(f.x,f.z))Object.assign(f,g.nav.project(f.x,f.z))
  const recipient=f.target&&g.get(f.target)
  if(recipient?.hp>0)return g.nav.path(f,recipient.x,recipient.z,recipient.radius+.91)
  if(f.gate===0)return g.nav.path(f,r.x2,r.z2)
  if(f.gate===1)return g.nav.path(f,r.x,r.z)
  return g.nav.path(f,h.x,h.z,5.55)
}
export function transport(g,dt){
  if(g.depots.length&&(g.supply.nextCheck??0)<=g.time){
    g.supply.nextCheck=g.time+1
    for(const b of g.depots)dispatch(g,b,recipe)
  }
  const list=g.supply.loads
  for(let i=list.length-1;i>=0;i--){
    const f=list[i]
    if(f.depart>g.time)continue
    if(f.target&&!g.get(f.target)){
      f.target=null;f.path=null;f.cart=true
    }
    if(f.depot&&f.path&&f.rev!==g.nav.rev){
      // A distant tree may have been felled. Preserve the paid road route
      // unless one of the remaining sections is actually obstructed.
      const clear=(q,j)=>{const a=j?f.path[j-1]:f;return g.nav.line(a.x,a.z,q.x,q.z)}
      if(f.path.every(clear))f.rev=g.nav.rev
    }
    if(!f.path||f.rev!==g.nav.rev){
      f.path=plan(g,f)
      f.rev=g.nav.rev
      if(!f.path){f.depart=g.time+2;continue}
    }
    const p=f.path[0]
    if(!p){
      if(f.gate<2){f.gate++;f.path=plan(g,f);continue}
      const dest=g.get(f.target)||g.halls[0]
      if(dest.fire&&dest.type!=='hall')continue
      if(dest.type==='warehouse'){
        dest.bin[f.goods]=(dest.bin[f.goods]||0)+f.amount
        dest.received+=f.amount
        if(f.remote)dest.ore=(dest.ore||0)+f.amount
      }else{
        const stock=dest.type==='hall'?stores(g,f.goods):(dest.input??={})
        stock[f.goods]=(stock[f.goods]||0)+f.amount
        if(f.goods==='wood')g.city.harvest+=f.amount
        if(f.remote)g.supply.delivered+=f.ore??f.amount
        const depot=g.get(f.depot)
        if(depot)depot.shipped+=f.amount
      }
      g.event('delivery',dest,{x:f.x,z:f.z,amount:f.amount,resource:f.goods,remote:!!f.remote&&dest.type!=='warehouse'})
      list.splice(i,1)
      continue
    }
    const d=dist(f,p),step=Math.min(d,dt*(f.cart?3.7:2.85)*(g.onRoad(f.x,f.z)?1.3:1))
    if(d>0){
      const angle=Math.atan2(p.x-f.x,p.z-f.z),delta=angle-f.angle
      f.angle=f.travel?f.angle+Math.atan2(Math.sin(delta),Math.cos(delta))*Math.min(1,dt*11):angle
      f.x+=(p.x-f.x)*step/d;f.z+=(p.z-f.z)*step/d
      f.travel+=step
    }
    if(d<=step)f.path.shift()
  }
}
