import {regions} from './regions.js'

export const clamp=(v,a,b)=>Math.max(a,Math.min(v,b))
export const smooth=(a,b,x)=>{x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x)}
export function rng(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}
export const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
export function makeMap(chapter=0,version=2){
  const region=version===2?regions[chapter]:null, route=region?.route
  const peace=chapter>=3,mission=chapter%3
  const rnd=rng(29761+chapter*773), width=160,height=140,nodes=[],buildings=[],units=[],roads=[],bridges=[]
  const river = region?.river ?? (mission===0 ? z=>108+46*Math.cos((z-8)*.031)+4*Math.sin(z*.12)
    : mission===1 ? z=>81+9*Math.sin((z-15)*.058)+4*Math.cos(z*.105)
    : z=>83+13*Math.cos((z-17)*.055)-6*Math.sin(z*.095))
  const halfWidth=region?.width ?? (z=>5.3+1.4*mission+Math.sin(z*.122+2)+.55*Math.cos(z*.31))
  const bank=(x,z)=>Math.abs(x-river(z))-halfWidth(z)
  for(const z of region?.bridges??[[109],[45,96],[62,111]][mission]){
    const ford=(!region||!peace)&&mission===2&&z===111
    bridges.push({x:river(z),z,r:ford?7:4.15,half:halfWidth(z)+4.2,ford})
  }
  const crossing=(x,z)=>bridges.find(b=>Math.abs(z-b.z)<b.r&&Math.abs(x-b.x)<b.half+2)
  function blocked(x,z){return x<1||z<1||x>159||z>139||(bank(x,z)<.9&&!crossing(x,z))}
  function ground(x,z){
    let h=.24*Math.sin(z*.18+x*.04)*Math.cos(.16*x)+.40*Math.sin(z*.083+x*.1)+.32*Math.sin(x*.17-z*.05)+.06*Math.sin(z*.41)*Math.cos(x*.45)
    if(region){
      // Low marshes, terraced uplands and wind-ridged steppe share the
      // bank/bridge surface so paths and rendered ground stay aligned.
      if(chapter===1)h=h*.54-.14
      if(chapter===2)h+=1.24*(1+Math.cos(.077*x+.039*z)+.61*Math.sin(z*.103))
      if(chapter===3)h=h*.62+.16*Math.cos(z*.13+x*.095)
      if(chapter===4)h+=.69*(1+Math.sin(z*.113-x*.046))
      if(chapter===5)h+=.82*(1+Math.sin(z*.108+x*.05))+.37*Math.cos(x*.17)
    }
    h=Math.max(-.71,h)
    let d=bank(x,z)
    if(d<6)h=h*smooth(1,6,d)-1.9*(1-smooth(-2.2,2,d))-.32*(1-smooth(1,4,d))
    const edge=Math.max(-x,-z,x-width,z-height)
    return h+smooth(-1,21,edge)*(5+2.6*Math.sin(.253*x+.154*z)+1.4*Math.cos(.57*z-.21*x)+1*Math.sin(.5*x+z*.41))
  }
  function groundY(x,z){const b=crossing(x,z);if(!b)return ground(x,z)
    return Math.max(ground(x,z), b.ford?-.83:.14+.7*(1-((x-b.x)/b.half)**2))
  }
  const home=region?{x:region.home[0],z:region.home[1]}:[{x:37,z:102},{x:37,z:90},{x:35,z:105}][mission]
  const foe=[{x:107,z:29},{x:126,z:42},{x:125,z:35}][mission]
  const rad={field:3.85,pasture:3.85,sawmill:3.35,hall:5,tower:2.1,farm:3.8,house:2.6,barracks:3.7,range:3.3,stable:3.6,smithy:3}
  function village(team,p){
    const l=team?1+mission:1
    function add(type,x,z,level=l){buildings.push({team,x:p.x+x,z:p.z+z,level,type,radius:rad[type]})}
    add('hall',0,0)
    if(!team&&region?.outskirts){
      const types=peace?['house','house','farm','field','pasture','sawmill']:['house','house','farm','tower','barracks']
      region.outskirts.forEach(([x,z],i)=>add(types[i],x,z))
    }else{
      add('house',-10,2)
      add('house',-7,-7)
      add('farm',-14,-6)
      if(team){
        add('barracks',-11,12)
        add('house',8,3)
        if(mission>0){add('range',1,12);add('stable',9,-7)}
        if(mission>1){add('smithy',-3,-11);add('farm',14,8)}
      }else if(peace){
        add('field',-1,-9)
        if(mission>0)add('pasture',-11,9)
        if(mission===2)add('sawmill',-1,13)
      }else{
        add('tower',10,-8)
        if(mission>0)add('barracks',11,3)
      }
    }
    const counts=peace?[8+mission,0,0,0]:team?[3,3+mission*2,1+mission*2,mission]:[5+mission,2+mission,1+Math.min(1,mission),+(mission===2)]
    let j=0
    for(const [k,type] of ['worker','guard','archer','rider'].entries()){
      for(let i=0;i<counts[k];i++){
        const x=k? -4+(j%6)*1.58 : -6+i*1.98
        const z=k? (team?6.6:8.25)+Math.floor(j/6)*1.6+i%2*.32:5.7+i%2
        units.push({type,x:p.x+x,z:p.z+z,team})
        if(k)j++
      }
    }
    if(!team&&region?.outskirts){
      for(const [x,z] of region.outskirts)roads.push([[p.x+x,p.z+z],[p.x+x*.52,p.z+z*.55],[p.x,p.z+5]])
    }else roads.push([[-20,-1],[-13,-1],[-5,4],[0,6],[9,7],[20,5]].map(([x,z])=>[x+p.x,z+p.z]),
      [[-4,-12],[-3,-7],[-5,1],[-3,5],[-4,13],[-9,24]].map(([x,z])=>[x+p.x,z+p.z]))
  }
  village(0,home);if(!peace)village(1,foe)
  const towers=[[],[[102,47],[96,91]],[[99,64],[108,103],[111,37],[131,53]]][mission]
  for(const [x,z] of peace?[]:towers)buildings.push({type:'tower',radius:2.1,team:1,x,z,level:2})
  if(region?.lanes)roads.push(...region.lanes)
  else{
    if(mission===0)roads.push([[37,108],[44,102],[43,94],[44,85],[54,77],[59,67],[67,62],[73,50],[81,49],[89,42],[104,35]])
    for(const b of bridges){
      const a=home.x+15,e=foe.x-15
      roads.push([[home.x,home.z+6],[a,home.z+6],[(a+b.x-10)/2,b.z+2],[b.x-10,b.z],[b.x+10,b.z],...(mission?[[e,b.z-6],[e+2,foe.z+12],[foe.x,foe.z+6]]:[[b.x+20,b.z+7],[104,107],[120,98],[147,100]])])
    }
  }
  function nearRoad(x,z){
    if(route){
      const {x:a,z:b,x2,z2}=route,dx=x2-a,dz=z2-b
      const t=clamp(((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz),0,1)
      if((a+t*dx-x)**2+(b+t*dz-z)**2<6.25)return true
    }
    for(const r of roads)for(let i=1;i<r.length;i++){
      const [x0,z0]=r[i-1],dx=r[i][0]-x0,dz=r[i][1]-z0
      const t=clamp(((x-x0)*dx+(z-z0)*dz)/(dx*dx+dz*dz),0,1)
      if((x0+t*dx-x)**2+(z0+t*dz-z)**2<5)return true
    }return false
  }
  const amounts={wood:225,food:490,stone:760,gold:670}
  if(region)Object.keys(amounts).forEach((k,i)=>amounts[k]=Math.round(amounts[k]*region.stock[i]))
  function cluster(type,cx,cz,n,size,remote=false){
    const R={wood:.74,food:1.04,stone:1.23,gold:1.24}[type]
    let count=0
    for(let i=0;i<n*7&&count<n;i++){
      const a=rnd()*Math.PI*2,r=Math.sqrt(rnd())*size,x=cx+Math.cos(a)*r,z=cz+Math.sin(a)*r*.83
      if(blocked(x,z)||bank(x,z)<2||nearRoad(x,z)||x<2||z<2||x>158||z>138)continue
      const node={type,x,z,amount:amounts[type],radius:R}
      if(remote)node.remote=true
      if(buildings.some(b=>dist(b,node)<R+b.radius+1.7)||units.some(b=>dist(b,node)<R+1.6)||nodes.some(b=>(b.x-x)**2+(b.z-z)**2<(R+b.radius+.55)**2))continue
      nodes.push(node);count++
    }
  }
  if(route)cluster(route.type,route.cx,route.cz,9,5.9,true)
  for(const args of region?.deposits??[])cluster(...args)
  for(const p of region?.deposits?(peace?[]:[foe]):[home,foe]){
    const c=(k,x,z,n,r)=>cluster(k,p.x+x,p.z+z,n,r)
    c('food',-14,10,5,4.2);c('gold',11,14,5,4.4);c('stone',3,-15,5,4)
    c('wood',-23,-4,30,8);c('wood',-19,9,16,5.5);c('wood',-8,-18,28,8.5);c('wood',18,-12,16,6.6)
    c('wood',20,18,21,7);c('wood',-17,21,23,7)
  }
  for(let i=0;i<(region?.deposits?[88,83,84,86,67,86][chapter]:88);i++){
    const p={x:rnd()*160,z:rnd()*140}
    if(region?.deposits && (dist(p,home)<46 || (route&&dist(p,{x:route.cx,z:route.cz})<12)))continue
    if(dist(p,home)<29||dist(p,foe)<28)continue
    const type=['stone','food','gold','wood','wood','wood','wood'][i%7]
    if(route?.type===type && peace)continue
    cluster(type,p.x,p.z,type==='wood'?Math.floor(6+rnd()*24):6,type==='wood'?5+rnd()*5:4.6)
  }
  return {version,region,route,mission:chapter,width,height,home,foe,river,halfWidth,bank,bridges,crossing,blocked,ground,groundY,roads,nodes,buildings,units}
}
