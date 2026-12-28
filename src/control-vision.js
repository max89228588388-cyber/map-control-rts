import {contactRange,FOREST} from './control-rules.js'
import {buildingBetween} from './cover-geometry.js'

export const BALLOON_SPEED=4.4
export const BALLOON_HEIGHT=14
export function balloon(camp){
  const side=camp.team?-1:1
  const x=camp.x-10*side,z=camp.z-11*side
  return {id:-100-camp.team,team:camp.team,type:'balloon',kind:'balloon',x,z,goalX:x,goalZ:z,angle:camp.gateAngle}
}

export function fly(b,dt){
  const dx=b.goalX-b.x,dz=b.goalZ-b.z,d=Math.hypot(dx,dz)
  if(!d)return
  b.angle=Math.atan2(dx,dz)
  if(d<=BALLOON_SPEED*dt){b.x=b.goalX;b.z=b.goalZ;return}
  b.x+=dx*BALLOON_SPEED*dt/d
  b.z+=dz*BALLOON_SPEED*dt/d
}

// Elevation changes sight, never weapon reach. The same ray is used for
// targeting, the network filter and the landscape/minimap visibility mask.
export function seesFrom(map,q,x,z,air=false,smoke=false){
  const dx=x-q.x,dz=z-q.z,d2=dx*dx+dz*dz,base=contactRange(q)
  if(d2>(base+6)**2)return false
  if(d2<36)return true
  const high=q.kind==='balloon',forest=!air&&map.inForest(x,z)
  const concealment=forest&&!smoke?FOREST.detection:1
  if(high||air)return d2<=(base*concealment)**2
  const a=map.groundY(q.x,q.z),b=map.groundY(x,z)
  const limit=(base+Math.min(6,Math.max(0,a-b-.6)*1.45))*concealment
  if(d2>limit*limit||buildingBetween(map.houses,q,{x,z}))return false
  const n=Math.ceil(Math.sqrt(d2)/1.9)
  const eye=a+(q.type==='hall'?5.3:1.68),slope=(b+1.45-eye)/n
  let woods=0
  for(let i=1;i<n;i++){
    const sx=q.x+dx*i/n,sz=q.z+dz*i/n,h=map.groundY(sx,sz),y=eye+i*slope
    if(h+.08>=y)return false
    // A few trunks at either end give concealment. A belt of trees
    // between the armies blocks sight across it, even on open ground.
    if(i>2&&i<n-2&&h+4>y&&map.inForest(sx,sz)&&++woods>=5&&!forest&&!map.inForest(q.x,q.z))return false
  }
  return true
}
export function observers(g,team){
  const out=[]
  const camp=g.camps[team]
  if(camp.hp>0)out.push(camp)
  for(const b of g.redoubts??[])if(b.team===team&&b.hp>0)out.push(b)
  if(g.balloons[team])out.push(g.balloons[team])
  for(const u of g.units)if(u.team===team&&!u.parentId&&!u.abandoned&&u.hp>0)out.push(u)
  return out
}
export function spot(g,team,p){
  if(!Number.isFinite(p.x+p.z))return false
  const air=p.kind==='balloon',sources=g.sight?.[team],smoke=p.revealedUntil>g.time
  if(sources){
    for(const q of sources)if((q.hp>0||q.kind==='balloon')&&seesFrom(g.map,q,p.x,p.z,air,smoke))return true
    return false
  }
  // Render and network queries run between simulation ticks. Avoid
  // allocating an array of every observer for each candidate they draw.
  const camp=g.camps[team],b=g.balloons[team]
  if(camp.hp>0&&seesFrom(g.map,camp,p.x,p.z,air,smoke)||b&&seesFrom(g.map,b,p.x,p.z,air,smoke))return true
  for(const q of g.redoubts??[])if(q.team===team&&q.hp>0&&seesFrom(g.map,q,p.x,p.z,air,smoke))return true
  for(const q of g.units)if(q.team===team&&q.hp>0&&!q.parentId&&!q.abandoned&&seesFrom(g.map,q,p.x,p.z,air,smoke))return true
  return false
}

// Sample a two-metre grid. Nearby scouts share samples only for shading.
// Entity visibility is always tested from each living observer above.
export function fogMemory(map){
  const w=map.width/2,h=map.height/2
  const cells=new Uint8Array(w*h)
  function update(g){
    for(let k=0;k<cells.length;k++)if(cells[k])cells[k]=74
    const sources=[],bins=new Set()
    for(const u of observers(g,0)){
      const r=contactRange(u),key=r*100000+Math.floor(u.x/4)+Math.ceil(map.width/4)*Math.floor(u.z/4)
      if(bins.has(key))continue
      bins.add(key);sources.push(u)
    }
    for(const u of sources){
      const r=contactRange(u)+6
      const left=Math.max(0,Math.floor((u.x-r)/2)),right=Math.min(w,(u.x+r)/2)
      const top=Math.max(0,Math.floor((u.z-r)/2)),bottom=Math.min(h,(u.z+r)/2)
      for(let j=top;j<bottom;j++)for(let i=left;i<right;i++){
        const k=i+j*w
        if(cells[k]!==255&&seesFrom(g.map,u,2*i+1,2*j+1))cells[k]=255
      }
    }
    return cells
  }
  return {w,h,update,cells}
}
