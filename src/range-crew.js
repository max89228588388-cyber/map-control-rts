import {offset,distance} from './range-tactics.js'
import {reloadStage} from './range-reload.js'

export const livingCrew=gun=>gun.crew.filter(m=>m.hp>0)
export const crewRate=gun=>livingCrew(gun).length/3
const mix=(a,b,f)=>a+(b-a)*f
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)}
const idle=[[-1.29,-.72],[1.22,.51],[.21,-1.89]]
const moving=[[-1.07,.18],[1.07,.18],[.30,-1.55]]
const brace=[[-1.36,-.74],[1.46,.76],[.43,-1.92]]
const clean=[[-.46,1.62],[1.12,.97],[.72,-1.37]]
const powder=[[-1.06,1.51],[.48,1.13],[1.37,.52]]
const ball=[[-1.08,1.59],[1.31,.71],[.47,1.40]]
const seat=[[-.46,1.62],[1.28,.99],[1.29,-.21]]

const stations={idle,work:[[-1.26,-.18],[1.20,-.09],[.10,-2.02]],push:moving,aim:brace,recoil:brace,clean,powder,ball,seat,return:idle}
const next={recoil:'clean',clean:'powder',powder:'ball',ball:'seat',seat:'return',return:'idle'}
export const duty={clean:0,powder:1,ball:2,seat:0}

// With two men the right-hand loader also carries the ball. With one
// man, interpolate between successive work stations before changing tools.
function role(id,index,count){
  if(count===1)return duty[id]??0
  if(count===2&&index===1&&id==='ball')return 2
  return index
}
// Keep the three crews in files behind the last carriage. Their hitboxes
// follow the same path as the rendered men, including on the network.
function marchBehind(g,gun,members,dt){
  const tail=g.guns.find(u=>u.batteryId===gun.batteryId&&u.slot===2)??gun
  const facing=tail.angle+Math.PI
  for(const [i,m] of members.entries()){
    const p=offset(tail,facing,(i-(members.length-1)/2)*1.02,-2.35-gun.slot*1.06)
    const q=g.nav.free(p.x,p.z)?p:g.nav.project(p.x,p.z,m,2)??tail
    // A fixed work station can be just inside the edge of an impassable
    // tile. Start the foot path from the nearest walkable point in that case.
    if(!g.nav.free(m.x,m.z)){
      const start=g.nav.project(m.x,m.z,gun,3)??gun
      m.x=start.x;m.z=start.z;m.path=null
    }
    const d=distance(m,q)
    m.marchSpeed=Math.min(5.3,3.25+d*.5)
    const arrived=d<=.14||g.approach(m,q.x,q.z,0,dt)!==0
    delete m.marchSpeed
    m.anim=arrived?'idle':'walk'
    if(arrived)m.speed=0
    if(arrived||d<.85){
      m.angle=facing
      if(tail.anim==='walk'){m.anim='walk';m.speed=tail.speed}
    }
    m.crewRole=i
  }
}

export function positionCrew(gun,time,dt,g=null){
  const members=livingCrew(gun),{id,p}=reloadStage(gun,time)
  if(gun.towedBy&&g&&dt>0)return marchBehind(g,gun,members,dt)
  // If the left-hand man fell, send the rear man to his station.
  // The loader already at the right wheel keeps his position.
  if(members.length===2&&members[0]===gun.crew[1])members.reverse()
  const after=next[id]??id,blend=id==='recoil'?smooth(p):smooth((p-.76)/.24)
  const c=Math.cos(gun.angle),s=Math.sin(gun.angle)
  members.forEach((m,i)=>{
    const current=role(id,i,members.length),following=role(after,i,members.length)
    const a=stations[id][current],b=stations[after][following]
    const aroundWheel=i===0&&(id==='recoil'||id==='seat')
    const x=mix(a[0],b[0],blend)-(aroundWheel?.48*Math.sin(Math.PI*blend):0)
    const z=mix(a[1],b[1],blend)
    // Limit travel on an interrupted order or a casualty mid-cycle.
    const distance=Math.hypot(x-m.localX,z-m.localZ)
    const step=Number.isFinite(distance)&&distance>0?Math.min(1,dt*4/distance):1
    m.localX=step===1?x:mix(m.localX,x,step)
    m.localZ=step===1?z:mix(m.localZ,z,step)
    m.x=gun.x+c*m.localX+s*m.localZ
    m.z=gun.z-s*m.localX+c*m.localZ
    m.crewRole=current
    m.anim=id==='push'||distance>.005?'walk':'idle'
    m.angle=gun.angle+(id==='push'?0:distance>.25?Math.atan2(x-m.localX,z-m.localZ):Math.atan2(-m.localX,(current===duty[id]?1.1:.41)-m.localZ))
  })
}
