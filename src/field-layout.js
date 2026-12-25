// Only used by the renderer. Neither navigation nor the line of fire reads
// these sites. All offsets are in metres, with +z pointing out of the tent.
import {inBox} from './cover-geometry.js'

const {cos,sin,hypot,PI}=Math

// Match the quadratic path painted by meadows(). Samples also give the
// wheel tracks a local tangent through the bends and across junctions.
function sampleRoad(path){
  const out=[path[0]]
  let [x,z]=path[0]
  for(let i=1;i<path.length;i++){
    const [a,b]=path[i],[c,d]=path[i+1]??path[i]
    const ex=(a+c)/2,ez=(b+d)/2
    const n=Math.ceil((hypot(a-x,b-z)+hypot(ex-a,ez-b))/.72)
    for(let k=1;k<=n;k++){
      const t=k/n,u=1-t
      out.push([x*u*u+2*a*u*t+ex*t*t,z*u*u+2*b*u*t+ez*t*t])
    }
    x=ex;z=ez
  }
  return out
}

function site(kind,x,z,yaw,rx,rz,height,team){
  return {kind,x,z,yaw,rx,rz,height,team}
}

function depot(map,point,edges){
  // Pick a level shoulder, leaving the flag, cover and the road centre clear.
  // Start the search toward the middle of the map for half-turn symmetry.
  const angle=Math.atan2(map.width/2-point.x,map.height/2-point.z)
  let best,score=-Infinity
  for(const r of [3.6,4.25,4.9])for(let i=0;i<32;i++){
    const yaw=angle+2*PI*i/32,x=point.x-r*sin(yaw),z=point.z-r*cos(yaw)
    if(map.shelters.some(c=>inBox(x,z,c,1.93)))continue
    let dist=36
    for(const [a,b] of edges)dist=Math.min(dist,(x-a)**2+(z-b)**2)
    const slope=hypot(map.ground(x+1,z)-map.ground(x-1,z),map.ground(x,z+1)-map.ground(x,z-1))
    const quality=Math.min(Math.sqrt(dist),3.15)-r*.39-slope*4.5
    if(quality>score+1e-6){
      score=quality
      best=site(point.resource,x,z,yaw,1.58,.93,point.resource==='blades'?2.2:1.68)
    }
  }
  return best
}

export function fieldLayout(map){
  const roads=map.roads.map(sampleRoad),edges=roads.flat()
  const sites=map.points.map(p=>depot(map,p,edges)).filter(Boolean)
  for(const b of map.buildings){
    const yaw=b.team?-PI/4:3*PI/4
    function place(kind,a,t,turn,rx,rz,height){
      sites.push(site(kind,b.x+cos(yaw)*a+sin(yaw)*t,b.z-sin(yaw)*a+cos(yaw)*t,yaw+turn,rx,rz,height,b.team))
    }
    // Keep the gate, the forward apron and the six reinforcement stations clear.
    for(const sign of [-1,1]){
      // Leave the near left pitch and its approach for the field hospital.
      if(sign<0)place('tent',-4.55,-6.7,.085,1.96,2.12,2.45)
      else place('tent',7.48,-1.1,-.085,1.96,2.12,2.45)
      place('tent',sign*12.18,-1.34,-sign*.145,1.96,2.12,2.45)
      place('supplies',sign*7.65,sign<0?-4.92:2.06,-sign*.17,1.3,.86,1.06)
      place('cart',sign*12.1,2.84,sign*.65,1.08,1.35,1.57)
    }
  }
  return {roads,sites}
}
