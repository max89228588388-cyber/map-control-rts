import {sampleRoad} from './field-layout.js'
import {centre,distance,bearing,offset} from './range-tactics.js'

// Measure road and cross-country routes in seconds at unit base speed.
// Both the search and actual steps use the same painted spline mask.
export const ROAD_FACTOR=1.6,CAVALRY_ROAD_FACTOR=1.15
export const roadFactor=u=>u.type==='rider'?CAVALRY_ROAD_FACTOR:ROAD_FACTOR
export const roadUser=u=>!u.wounded&&(u.formation==='column'||u.type==='rider'||!!u.support||!!u.towedBy)
export function roadNetwork(map,nav){
  if(!map.roads?.length)return null
  const mask=new Uint8Array(nav.occupied.length),points=[]
  for(const lane of map.roads){
    const samples=sampleRoad(lane)
    for(const [i,[x,z]] of samples.entries()){
      if(i%8===0||i===samples.length-1)points.push({x,z})
      for(let j=Math.floor(z*2-4);j<=z*2+4;j++)for(let k=Math.floor(x*2-4);k<=x*2+4;k++){
        const dx=(k+.5)/2-x,dz=(j+.5)/2-z
        if(dx*dx+dz*dz<3.42&&j>=0&&j<nav.h&&k>=0&&k<nav.w)mask[j*nav.w+k]=1
      }
    }
  }
  const on=(x,z)=>!!mask[nav.cell(x,z)]
  const graphs=new WeakMap()
  function time(a,b,u){
    const len=distance(a,b),n=Math.ceil(len/1.4),dx=b.x-a.x,dz=b.z-a.z,factor=roadFactor(u)
    let t=0
    for(let i=0;i<n;i++){
      const x=a.x+dx*(i+.5)/n,z=a.z+dz*(i+.5)/n
      t+=len/n/(map.travelFactor?.(x,z,dx,dz,u)??1)/(on(x,z)?factor:1)
    }
    return t
  }
  function cost(u,path){
    let p=u,value=0
    for(const to of path){value+=time(p,to,u);p=to}
    return value
  }
  // The road network is much smaller than the navigation lattice. Edges
  // must still clear every wall, tree and (for riders) forest interior.
  function graph(grid){
    const cached=graphs.get(grid)
    if(cached?.rev===grid.rev)return cached.nodes
    const nodes=[],bins=new Map()
    for(const {x,z} of points){
      if(!grid.free(x,z))continue
      const node={x,z,id:nodes.length,edges:[]},key=Math.floor(x/12)+1000*Math.floor(z/12)
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
        for(const q of bins.get(key+i*1000+j)??[]){
          if(distance(node,q)>12||!grid.line(x,z,q.x,q.z))continue
          node.edges.push(q);q.edges.push(node)
        }
      }
      nodes.push(node)
      if(!bins.has(key))bins.set(key,[])
      bins.get(key).push(node)
    }
    graphs.set(grid,{nodes,rev:grid.rev})
    return nodes
  }
  function choose(grid,u,plain){
    const end=plain.at(-1),factor=roadFactor(u)
    if(!end||distance(u,end)<12)return null
    let best=cost(u,plain),last=null
    if(best<=distance(u,end)/factor+.7)return null
    const nodes=graph(grid),open=[],prev=[],scores=new Float64Array(nodes.length).fill(Infinity)
    const entry=Math.min(90,best*.65)
    for(const p of nodes){
      const d=distance(u,p)
      if(d>entry||(d+distance(p,end))/factor>=best||!grid.line(u.x,u.z,p.x,p.z))continue
      scores[p.id]=time(u,p,u);open.push(p)
    }
    const closed=new Uint8Array(nodes.length)
    while(open.length){
      let k=0
      for(let i=1;i<open.length;i++)if(scores[open[i].id]<scores[open[k].id])k=i
      const p=open[k],t=scores[p.id],left=distance(p,end)
      open[k]=open.at(-1);open.pop()
      closed[p.id]=1
      if(t+left/factor>=best)continue
      if(left<entry&&grid.line(p.x,p.z,end.x,end.z)){
        const total=t+time(p,end,u)
        if(total<best){best=total;last=p}
      }
      for(const q of p.edges){
        if(closed[q.id])continue
        const next=t+time(p,q,u)
        if(next>=scores[q.id])continue
        if(scores[q.id]===Infinity)open.push(q)
        scores[q.id]=next;prev[q.id]=p
      }
    }
    if(!last||best+.65>=cost(u,plain))return null
    const reverse=[]
    for(let p=last;p;p=prev[p.id])reverse.push({x:p.x,z:p.z})
    return [...reverse.reverse(),end]
  }
  // Loaded trains use the road spine even when a straight trip across
  // fields would be shorter. Only the two approaches may leave the road.
  function haul(grid,from,end){
    if(distance(from,end)<=18)return grid.shortest(from,end.x,end.z)
    const nodes=graph(grid)
    const links=p=>{
      const nearest=nodes.slice().sort((a,b)=>distance(a,p)-distance(b,p)).slice(0,36)
      const out=[]
      for(const q of nearest){
        if(out.length>=7)break
        if(grid.line(p.x,p.z,q.x,q.z))out.push({q,cost:distance(p,q),via:[]})
      }
      if(!out.length)for(const q of nearest.slice(0,4)){
        const route=grid.shortest(p,q.x,q.z)
        if(route?.length){out.push({q,cost:cost(from,route),via:route.slice(0,-1)});break}
      }
      return out
    }
    const entry=links(from),exit=links(end),scores=new Float64Array(nodes.length).fill(Infinity)
    const prev=[],open=[],closed=new Set()
    for(const {q,cost} of entry){scores[q.id]=cost*4;open.push(q)}
    while(open.length){
      let k=0
      for(let i=1;i<open.length;i++)if(scores[open[i].id]<scores[open[k].id])k=i
      const p=open[k]
      open[k]=open.at(-1);open.pop();closed.add(p)
      for(const q of p.edges){
        if(closed.has(q))continue
        const d=distance(p,q),n=Math.ceil(d),dx=(q.x-p.x)/n,dz=(q.z-p.z)/n
        let gap=0
        for(let i=1;i<n;i++)if(!on(p.x+dx*i,p.z+dz*i))gap++
        // Short connections between splines and shoulders around a tree.
        if(gap>3)continue
        const value=scores[p.id]+d+gap*5
        if(value>=scores[q.id])continue
        if(scores[q.id]===Infinity)open.push(q)
        scores[q.id]=value;prev[q.id]=p
      }
    }
    const total=e=>scores[e.q.id]+4*e.cost
    const last=exit.sort((a,b)=>total(a)-total(b))[0]
    if(!last||!Number.isFinite(total(last)))return null
    const route=[]
    for(let p=last.q;p;p=prev[p.id])route.push(p)
    const first=entry.find(e=>e.q===route.at(-1))
    return [...first.via,...route.reverse().map(({x,z})=>({x,z})),...last.via.reverse(),end]
  }
  return {on,choose,cost,haul}
}

// Route a formation once. Offset the three files along bends and let
// each man navigate independently around blocked shoulders and exits.
export function roadMarch(g,men){
  const u=men[0],grid=g.navigation(u),roads=grid.tracks
  if(!roads||!roadUser(u)||!men.every(m=>m.task==='move'&&m.rangePost))return false
  const start=centre(men),end=centre(men.map(m=>m.rangePost))
  if(distance(start,end)<12)return false
  const from=grid.project(start.x,start.z,u,8),to=grid.project(end.x,end.z,u,8)
  if(!from||!to)return false
  const plain=grid.shortest(from,to.x,to.z)
  if(!plain?.length)return false
  const route=roads.choose(grid,{...u,...from},plain)
  if(!route)return false
  const turns=route.slice(0,-1).map((p,i)=>({...p,angle:bearing(route[i-1]??from,route[i+1])}))
  for(const m of men){
    const dest=m.rangePost,angle=dest.angle??bearing(start,end)
    const cross=(dest.x-end.x)*Math.cos(angle)-(dest.z-end.z)*Math.sin(angle)
    const lateral=Math.max(-1.18,Math.min(1.18,cross))
    const path=[]
    let last=m
    for(const turn of turns){
      const side=offset(turn,turn.angle,lateral)
      const q=grid.line(last.x,last.z,side.x,side.z)?side:turn
      if(distance(last,q)<.5)continue
      if(!grid.line(last.x,last.z,q.x,q.z)){
        const leg=grid.shortest(last,q.x,q.z)
        if(!leg)break
        path.push(...leg)
      }else path.push(q)
      last=q
    }
    const finish=grid.shortest(last,dest.x,dest.z)
    if(!finish)continue
    path.push(...finish)
    Object.assign(m,{path,pathX:dest.x,pathZ:dest.z,rev:grid.rev,reach:0,slow:0,closest:Infinity})
  }
  return true
}
