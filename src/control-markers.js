import {centre,squads,distance} from './range-tactics.js'
import {routeFor} from './control-orders.js'
import {CAPTURE_RADIUS} from './control-map.js'
import {isVictory} from './control-rules.js'

export const flagRadius=p=>CAPTURE_RADIUS+(isVictory(p)?3:0)

export function squadMarkers(g,ids,scale,reports,now){
  const side=g.playerTeam??0
  const visible=g.units.filter(u=>u.hp>0&&!u.parentId&&!u.abandoned&&(g.map.practice&&!u.ambush||g.canSee(side,u)))
  const occupied=g.points.map(p=>({...p,r:flagRadius(p)*scale}))
  for(const b of g.camps)if(b.hp)occupied.push({x:b.x,z:b.z,r:b.radius*scale*1.45})
  if(reports)for(const [key,end] of reports)if(end<=now)reports.delete(key)
  const marks=squads(visible).map(group=>{
    const mid=centre(group),u=group.reduce((best,v)=>distance(v,mid)<distance(best,mid)?v:best)
    const selected=group.some(m=>ids.includes(m.id))
    const flashes=reports?.get(u.rangeSquad)
    return {...mid,mid,u,selected,flash:flashes?flashes-now:0,r:scale*9.5}
  })
  // Give stacked squads their own clickable badge, without hiding the flag.
  // Offsets are in map space, so drawing and picking survive camera rotation.
  for(const m of marks){
    let best=-Infinity
    for(let i=0;i<90;i++){
      const a=i*2.39996,d=Math.sqrt(i)*m.r*1.42
      const x=m.mid.x+Math.cos(a)*d,z=m.mid.z+Math.sin(a)*d
      const edge=Math.min(x,z,g.map.width-x,g.map.height-z)
      if(edge<m.r&&i>0)continue
      let space=edge
      for(const p of occupied)space=Math.min(space,Math.hypot(x-p.x,z-p.z)-p.r)
      const score=Math.min(space,m.r*1.07)-d*.37
      if(score>best){best=score;m.x=x;m.z=z}
      if(space>=m.r*1.05&&edge>=m.r)break
    }
    occupied.push(m)
  }
  return marks
}
export function miniOrderTarget(g,marks,p,r,side){
  const flag=g.points.find(q=>distance(p,q)<=r*flagRadius(q)/CAPTURE_RADIUS)
  if(flag)return flag
  const mark=marks?.find(m=>distance(m,p)<=m.r)
  if(mark){
    const u=g.get(mark.u.id)
    if(u?.hp>0&&(g.map.practice&&!u.ambush||g.canSee(side,u)))return u
  }
  const camp=g.camps[1-side],fort=g.redoubts?.find(b=>b.team!==side&&b.hp&&distance(b,p)<=Math.max(b.radius,r*.44)&&g.canSee(side,b))
  if(fort&&distance(p,fort)<distance(p,camp))return fort
  if(camp?.hp&&distance(camp,p)<=r*.8)return camp
}
export function selectedRoutes(g,ids){
  const out=[]
  for(const group of g.army(g.playerTeam??0,true)){
    if(!group.some(u=>ids.includes(u.id)))continue
    const c=g.companies.get(group[0].rangeSquad)
    if(c?.escortFor)continue
    const plan=routeFor(g,c)??[]
    if(!plan.length||plan[0].existing){
      const u=group.find(m=>m.rangePatrol)??group.find(m=>m.task==='move'||m.rangeAttack)
      const target=g.get(u?.targetId)
      const q=u?.rangePatrol?.destination??(target&&g.canSee(u.team,target)?target:null)
      if(u)plan[0]={x:q?.x??u.goalX,z:q?.z??u.goalZ,mode:u.rangePatrol?'attack':'move'}
    }
    if(plan.length)out.push({start:centre(group),nodes:plan.filter(p=>p.formation||Number.isFinite(p.x+p.z))})
  }
  return out
}
