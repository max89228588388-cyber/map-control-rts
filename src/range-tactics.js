import {inBox} from './cover-geometry.js'

// A formation is expressed in ground coordinates. +Z is forward at angle zero.
export const distance=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z)
export const bearing=(from,to)=>Math.atan2(to.x-from.x,to.z-from.z)
export const centre=units=>({
  x:units.reduce((n,u)=>n+u.x,0)/units.length,
  z:units.reduce((n,u)=>n+u.z,0)/units.length
})
export const bayonetCapable=u=>u.type==='musketeer'&&u.variant!=='jaeger'
export const isShooter=u=>u.type==='musketeer'||u.variant==='reiter'
export const isMelee=u=>u.type==='pikeman'||u.type==='rider'&&(u.variant==='hussar'||u.variant==='cuirassier')||!!u.bayonet
export const gunHalfArc=Math.PI/5
export function inGunArc(gun,target){
  const angle=gun.rangeFacing??gun.angle
  return Math.cos(angle-bearing(gun,target))>=Math.cos(gunHalfArc)-1e-8
}
export function reachFrom(map,u,from,target){
  if(isMelee(u))return u.guard?1.78:u.bayonet?1.36:u.range
  if(!map.relief)return u.range
  const drop=map.groundY(from.x,from.z)-map.groundY(target.x,target.z)
  return u.range+Math.min(5,Math.max(-3.5,drop*1.05))
}

export function squads(units){
  const groups=new Map()
  for(const u of units){
    if(!groups.has(u.rangeSquad))groups.set(u.rangeSquad,[])
    groups.get(u.rangeSquad).push(u)
  }
  return [...groups.values()]
}
export function offset(p,angle,side,forward=0){
  const s=Math.sin(angle),c=Math.cos(angle)
  return {x:p.x+c*side+s*forward,z:p.z-s*side+c*forward}
}
const spacing=1.14
const across=angle=>(a,b)=>(a.x-b.x)*Math.cos(angle)-(a.z-b.z)*Math.sin(angle)

// Fit whole ranks between the same two flanks. Put extra files in the
// middle first, so 21 men form 4 / 4 / 5 / 4 / 4 with 7 inside.
export function squarePlan(n,tercio=false){
  const rows=Math.round(Math.sqrt(n+1)),extra=n%rows
  const start=Math.floor((rows-extra)/2)
  // Pikes face forward in closely spaced files. Muskets keep an unbroken
  // perimeter, even when some ranks contain fewer men than the others.
  const gap=tercio?1.04:spacing
  const half=Math.max(rows-1,Math.ceil(n/rows)-1)*gap/2
  const slots=[]
  for(let row=0;row<rows;row++){
    const count=Math.floor(n/rows)+Number(row>=start&&row<start+extra)
    const z=rows===1?0:half*(1-2*row/(rows-1))
    const end=rows===1?0:row===0?1:row===rows-1?-1:0
    for(let i=0;i<count;i++){
      const x=tercio?(i-(count-1)/2)*gap:count===1?0:half*(2*i/(count-1)-1)
      const flank=count===1?0:i===0?-1:i===count-1?1:0
      // At corners the bayonet covers the diagonal between two faces.
      slots.push({x,z,guard:!tercio&&(!!(end||flank)||n===1),angle:tercio?0:Math.atan2(flank,end)})
    }
  }
  const mid=centre(slots)
  for(const p of slots)p.z-=mid.z
  return {half,slots}
}

export function squareLine(group,p,angle){
  const start=centre(group),pairs=[],taken=new Set()
  const slots=squarePlan(group.length,group[0].formation==='tercio').slots.map(q=>({
    ...offset(p,angle,q.x,q.z),angle:angle+q.angle,front:angle,guard:q.guard
  }))
  // Keep occupied posts first. Match relative positions (not distance to the
  // destination) so a march or one casualty cannot swap entire sides.
  for(const slot of slots){
    const x=start.x+slot.x-p.x,z=start.z+slot.z-p.z
    for(const u of group)pairs.push({slot,id:u.id,change:!!u.guard!==slot.guard,d:(u.x-x)**2+(u.z-z)**2})
  }
  pairs.sort((a,b)=>a.change-b.change||a.d-b.d||a.id-b.id)
  for(const {slot,id} of pairs){
    if(slot.id!=null||taken.has(id))continue
    slot.id=id
    taken.add(id)
    if(taken.size===group.length)break
  }
  return slots
}
const horseSpacing=1.85
// Three abreast. Use the centre of mass as the order point even when the
// last rank is incomplete. Put a lone rider in the middle of that rank.
function columnLine(group,p,angle){
  const mounted=group[0].type==='rider',width=mounted?horseSpacing:spacing,step=mounted?3.2:1.45
  const n=group.length,full=Math.floor(n/3),tail=n%3
  const mid=(3*full*(full-1)/2+tail*full)/n
  const depth=u=>u.x*Math.sin(angle)+u.z*Math.cos(angle)
  const files=group.slice().sort(across(angle))
  const slots=[]
  // Split a wide line into left, middle and right files before marching.
  // Within each file, keep the men at the front in front.
  for(const side of [-1,0,1]){
    const count=full+Number(tail===1?side===0:tail===2&&side!==0)
    const file=files.splice(0,count).sort((a,b)=>depth(b)-depth(a)||a.id-b.id)
    for(const [row,u] of file.entries()){
      const lateral=side*width*(row===full&&tail===2?.5:1)
      slots.push({...offset(p,angle,lateral,(mid-row)*step),angle,id:u.id})
    }
  }
  return slots
}
// Stagger the riflemen in depth. Stable offsets keep a preview, the real
// order and a replay identical without drawing from the battle RNG.
const skirmishWidth=n=>Math.ceil(Math.sqrt(n*2))
function skirmish(group,p,angle){
  const n=group.length,cols=skirmishWidth(n),rows=Math.ceil(n/cols)
  const depth=u=>u.x*Math.sin(angle)+u.z*Math.cos(angle)
  const men=group.slice().sort((a,b)=>depth(b)-depth(a)||a.id-b.id)
  const slots=[]
  for(let r=0;r<rows;r++){
    const row=men.splice(0,Math.ceil(men.length/(rows-r))).sort(across(angle))
    for(const [j,u] of row.entries()){
      const i=slots.length+1
      const side=(j-(row.length-1)/2)*2.35+.49*Math.sin(i*2.4)+.63*(r%2)
      const forward=-r*2.65+.71*Math.cos(i*4.1)
      slots.push({...offset(p,angle,side,forward),angle,id:u.id})
    }
  }
  const mid=centre(slots)
  for(const q of slots){q.x+=p.x-mid.x;q.z+=p.z-mid.z}
  return slots
}
export function frontage(group,formation=group[0].formation){
  if(formation==='column')return Math.min(group.length,3)*(group[0].type==='rider'?horseSpacing:spacing)
  if(group[0].variant==='jaeger')return skirmishWidth(group.length)*2.35
  if(group[0].type==='rider')return Math.ceil(group.length/2)*horseSpacing
  if(formation==='square'||formation==='tercio')return 2*squarePlan(group.length,formation==='tercio').half+1
  return (formation==='ranks'?Math.ceil(group.length/3):group.length)*spacing
}
function line(group,p,angle){
  if(group[0].formation==='column')return columnLine(group,p,angle)
  if(group[0].variant==='jaeger')return skirmish(group,p,angle)
  if(group[0].type==='rider'){
    // Preserve the front rank when wheeling and leave room for necks and tails.
    const depth=u=>u.x*Math.sin(angle)+u.z*Math.cos(angle)
    const riders=group.slice().sort((a,b)=>depth(b)-depth(a)||a.id-b.id)
    const n=Math.ceil(riders.length/2)
    return [riders.slice(0,n),riders.slice(n)].flatMap((rank,row)=>rank.sort(across(angle)).map((u,i)=>({
      ...offset(p,angle,(i-(rank.length-1)/2)*horseSpacing,riders.length===1?0:row?-1.6:1.6),id:u.id,angle
    })))
  }
  const formation=group[0].formation
  if(formation==='square'||formation==='tercio')return squareLine(group,p,angle)
  if(formation==='ranks'){
    const slots=[]
    for(const row of [0,1,2]){
      const members=group.filter(u=>u.fileRow===row).sort(across(angle))
      for(const [i,u] of members.entries()){
        const pos=offset(p,angle,(i-(members.length-1)/2)*spacing,(1-row)*1.45)
        slots.push({...pos,id:u.id,angle,guard:u.guard})
      }
    }
    return slots
  }
  return group.map((u,i)=>({...offset(p,angle,(i-(group.length-1)/2)*spacing),id:u.id,angle}))
}
function free(nav,p,taken){
  return nav.free(p.x,p.z)&&!taken.some(q=>distance(p,q)<1.01)
}

// Reserve the centre of each company independently of individual slots.
// A later waypoint can require a different frontage after a change of formation.
export function companyPositions(groups,anchor,angle,width=frontage){
  const guns=groups.filter(g=>g[0].type==='fieldgun')
  const foot=groups.filter(g=>!g[0].crew).sort((a,b)=>across(angle)(centre(a),centre(b)))
  const span=group=>width(group)+.9
  let cursor=-foot.reduce((n,g)=>n+span(g),0)/2
  return [...foot,...guns].map(group=>{
    const gun=guns.indexOf(group)
    const side=gun>=0?(gun-(guns.length-1)/2)*4:cursor+span(group)/2
    const base=offset(anchor,angle,side,gun>=0&&foot.length?-5:0)
    cursor+=span(group)
    return {group,base}
  })
}

// Move the entire frontage off an obstruction before considering individual
// slots. The same points are used for the mouse preview and the actual order.
export function deployment(game,units,x,z,facing){
  if(!units.length||!Number.isFinite(x+z))return []
  const anchor={x,z},angle=facing??bearing(centre(units),anchor)
  const result=[]
  for(const {group,base} of companyPositions(squads(units),anchor,angle)){
    const nav=game.navigation?.(group[0])??game.nav
    group.sort(across(angle))
    const post=group[0].type==='rider'?nav.project(base.x,base.z,group[0])??base:base
    let slots=line(group,post,angle)
    // A wall can push one formation aside but leave another free. Preserve
    // each company's intended centre through a mid-march change of shape.
    if(game.map?.control){
      const destination={...post,angle}
      for(const slot of slots)slot.destination=destination
    }
    if(!slots.every(p=>free(nav,p,result))){
      // Prefer a parallel line on the near side of a wall. At a map edge
      // also try sliding sideways, leaving the requested angle unchanged.
      search:for(let step=1;step<=12;step++){
        for(const [s,f] of [[0,-1],[0,1],[1,0],[-1,0],[-.7,-.7],[.7,-.7],[.7,.7],[-.7,.7]]){
          const delta=offset({x:0,z:0},angle,s*step*.55,f*step*.55)
          const moved=slots.map(q=>({...q,x:q.x+delta.x,z:q.z+delta.z}))
          if(moved.every(p=>free(nav,p,result))){slots=moved;break search}
        }
      }
    }
    for(const p of slots){
      if(free(nav,p,result)){result.push(p);continue}
      // A whole army can be wider than the space near a corner.
      const q=nav.project(p.x,p.z,group[0].rangeSquad==='preview'?null:game.get(p.id))
      if(!q)continue
      find:for(let r=0;r<=group.length+result.length;r++){
        for(let j=0;j<=r*8;j++){
          const spot=offset(q,j*Math.PI/(4*r||1),r*1.1)
          if(free(nav,spot,result)){result.push({...p,...spot});break find}
        }
      }
    }
  }
  return result
}

// Plan one line for the squad. Look down the approach first, then around
// the actual obstruction. Never use an unrelated landmark as a flank.
export function firingLine(game,group,targets){
  const start=centre(group),aim=centre(targets),angle=bearing(start,aim),d=distance(start,aim)
  const sorted=group.slice().sort(across(angle)),shooter=group.find(u=>!isMelee(u))??group[0]
  const nav=game.navigation?.(shooter)??game.nav
  const marksmen=group.filter(u=>!u.guard).length
  // A square can shoot to the rear without wheeling or swapping posts.
  const facing=shooter.squareFacing??angle
  const layout=line(sorted,{x:0,z:0},facing)
  const advance=Math.max(0,d-shooter.range+1.35)
  let best=null,bestScore=Infinity
  function consider(base,side){
    const p=offset(start,angle,side,base)
    const points=layout.map(q=>({...q,x:q.x+p.x,z:q.z+p.z}))
    if(!points.every(q=>nav.free(q.x,q.z)))return false
    const n=points.filter(q=>!q.guard&&game.canFireFrom(q,game.get(q.id)??shooter,targets,.36)).length
    if(!n)return false
    const cost=Math.hypot(side*1.35,base)+(marksmen-n)*6
    if(cost<bestScore){best=points;bestScore=cost}
    return n===marksmen
  }
  // The nominal range is a guide. A slope can move the effective line by
  // several metres. Do not walk backwards just because a target is close.
  const first=Math.max(0,advance-(game.map.relief?4:0)),last=Math.max(0,d-2)
  for(let f=Math.min(first,last);f<=last;f+=1){
    if(consider(f,0))return best
    if(f>=bestScore)break
  }
  for(let side=1.5;side<=12;side+=1.5){
    if(side*1.35>=bestScore)break
    for(let f=Math.min(first,last);f<=last&&f<bestScore;f+=1.5){
      consider(f,side);consider(f,-side)
    }
  }
  if(best)return best
  // The target may stand in a narrow pass or on the far side of a house.
  // Follow the real path to the first accessible bend that opens fire.
  const route=nav.path(shooter,aim.x,aim.z)??[]
  const p=route.find(q=>game.canFireFrom(q,shooter,targets))??route[0]??aim
  return deployment(game,group,p.x,p.z,facing)
}

// Trace the silhouette of the ground once per ray. A target is visible
// above that horizon until the next ridge or an opaque building. Each
// visible run is separate, so the far hillside can emerge from shadow.
export function gunSight(game,gun,angle){
  const {map}=game,eye=map.groundY(gun.x,gun.z)+1.06
  const house=map.cover.find(q=>q.id==='house')
  const houses=map.houses?.filter(q=>distance(gun,q)<gun.range+15)
  let horizon=-Infinity,run=null
  const spans=[],s=Math.sin(angle),c=Math.cos(angle)
  const point=r=>({x:gun.x+s*r,z:gun.z+c*r})
  for(let i=1;i<=(gun.range+5)*4;i++){
    const r=i/4,p=point(r)
    if(p.x<1||p.z<1||p.x>map.width-1||p.z>map.height-1)break
    if(r>game.combatReach(gun,p))break
    const y=map.groundY(p.x,p.z)
    if(house&&Math.abs(p.x-house.x)<house.w/2&&Math.abs(p.z-house.z)<house.d/2)break
    if(houses?.some(b=>inBox(p.x,p.z,b)))break
    if(!map.relief||(y+1.48-eye)/r>=horizon){
      if(!run){run={near:i===1?0:r-.125};spans.push(run)}
      run.far=r
    }else run=null
    horizon=Math.max(horizon,(y+.035-eye)/r)
  }
  return {point,spans}
}
