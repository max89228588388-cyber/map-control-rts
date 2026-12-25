import {dist} from './map.js'
import {cartPath} from './depot-roads.js'

export const radius=b=>18+(b.level-1)*6
export const capacity=b=>100+(b.level-1)*70
export const payload=b=>18+(b.level-1)*6
export const total=bin=>Object.values(bin||{}).reduce((a,v)=>a+v,0)
export const activeStore=b=>b?.type==='warehouse'&&b.hp>0&&b.progress===1&&!b.fire
export const due=(g,b,key)=>g.supply.loads.reduce((a,f)=>a+(f.target===b.id&&(!key||f.goods===key)?f.amount:0),0)
export const space=(g,b)=>capacity(b)-total(b.bin)-due(g,b)

export function closest(g,source,qty){
  if(!g.depots?.length)return null
  let nearest=null,best=Infinity
  for(const b of g.depots){
    const d=dist(b,source)
    if(!activeStore(b)||d>radius(b)||d>=best||space(g,b)<qty)continue
    nearest=b;best=d
  }
  return nearest
}
export function consignment(g,from,goods,amount,extra={}){
  const load={id:1000000+g.supply.next++,source:from.id,x:from.x,z:from.z,angle:0,travel:0,path:null,
    cart:false,gate:2,goods,amount,depart:g.time,remote:false,...extra}
  g.supply.loads.push(load)
  return load
}
function localPath(g,from,b){
  const path=g.nav.path(from,b.x,b.z,b.radius+.91)
  if(!path)return false
  let length=0,last=from
  for(const pt of path){length+=dist(pt,last);last=pt}
  return length<=radius(b)*1.5
}
export function intake(g,n,worker,key,qty){
  const b=closest(g,n,qty)
  if(!b)return false
  const load=g.supply.loads.find(f=>f.source===n.id&&f.target===b.id&&f.goods===key&&!f.path&&!f.travel)
  if(load){load.amount+=qty;return true}
  let from=worker
  if(!from){
    const a=Math.atan2(b.x-n.x,b.z-n.z)
    from=g.nav.project(n.x+Math.sin(a)*(n.radius+.9),n.z+Math.cos(a)*(n.radius+.9))
  }
  if(!from||!localPath(g,from,b))return false
  consignment(g,from,key,qty,{source:n.id,depart:g.time+(worker?2.2:.25),target:b.id,remote:!!n.remote})
  return true
}

// Connected workshops keep up to two production cycles on hand. Incoming
// deliveries count against their request so several depots cannot overfill it.
export function dispatch(g,b,recipe){
  if(!activeStore(b)||!total(b.bin)||b.nextTrip>g.time)return
  const hall=g.halls[0],choices=[]
  for(const to of g.buildings){
    if(to.team||to.fire||to.hp<=0||to.progress!==1||to.stopped)continue
    const input=recipe(to)?.[2]
    if(!input&&to!==hall)continue
    for(const [key,qty] of Object.entries(b.bin)){
      if(!qty)continue
      const request=to===hall?qty:(input[key]||0)*2-(to.input?.[key]||0)-due(g,to,key)
      if(request<=0)continue
      const path=cartPath(g,b,to)
      if(!path)continue
      const order=(to===hall?1e6:0)+(b.sentAt?.[to.id+'_'+key]??-1)
      choices.push({key,to,path,order,n:Math.min(payload(b),qty,request)})
    }
  }
  const trip=choices.sort((a,b)=>a.order-b.order||b.n-a.n)[0]
  if(!trip)return
  const {key,to,path,n}=trip
  const ore=key===g.map.route?.type?Math.min(b.ore||0,n):0
  b.bin[key]-=n
  if(ore)b.ore-=ore
  b.nextTrip=g.time+4-b.level
  b.sentAt??={}
  b.sentAt[to.id+'_'+key]=g.time
  consignment(g,path[0],key,n,{cart:true,source:b.id,depot:b.id,target:to.id,remote:ore>0,ore,
    path:path.slice(1),rev:g.nav.rev})
}

// Goods already placed in a store or beside a workbench remain recoverable
// after a raid. Move each physical batch once, without touching the treasury.
export function evacuate(g,b){
  const bin=b.bin||b.input
  if(!bin)return
  for(const [key,qty] of Object.entries(bin)){
    if(qty<=0)continue
    const ore=key===g.map.route?.type?Math.min(b.ore||0,qty):0
    consignment(g,b,key,qty,{cart:true,remote:ore>0,ore})
    bin[key]=0
  }
}


// Only idle workers take new gathering orders from the storekeeper.
export function nearby(g,b){
  const sites=g.nodes.filter(n=>dist(n,b)<=radius(b)&&n.amount>0)
  return sites.sort((a,c)=>dist(a,b)-dist(c,b))
}
export function recruitGatherer(g,b,key){
  if(!activeStore(b)||g.status!=='playing')return 'Склад недоступен'
  const sites=nearby(g,b).filter(n=>n.type===key)
  if(!sites.length)return 'Здесь уже нет запасов'
  if(sites.every(n=>n.remote&&!g.supply.open))return 'Сначала проложите тракт к промыслу'
  const candidates=g.units.filter(u=>!u.team&&u.hp>0&&u.task==='idle'&&u.type==='worker').sort((a,c)=>dist(a,b)-dist(c,b))
  if(!candidates.length)return 'Нужен свободный крестьянин'
  for(const node of sites){
    if(node.remote&&!g.supply.open)continue
    for(const u of candidates){
      const start=g.nav.project(node.x,node.z,u,node.radius+1.15)
      if(!start||!localPath(g,start,b))continue
      g.assign(u,'gather',node)
      return ''
    }
  }
  return 'К промыслу нет подхода'
}
