// A section is one metre of chevaux-de-frise, carried by one surviving ranger.
// The solid footprint, line preview and tests for fire across it use the same axes.
import {bearing,centre,distance} from './range-tactics.js'
import {coverAlong,coverPoint,coverSide,inBox} from './cover-geometry.js'
import {abandonFort} from './field-forts.js'

export const WOOD_TIME={chop:18,stakes:12,dismantle:7}
export const STAKE_RANK=3
export const woodOrder=k=>Object.hasOwn(WOOD_TIME,k)
export const footRole=role=>['jaeger','musketeer','grenadier','pikeman'].includes(role)
export const visibleStake=(g,p,team=g.playerTeam??0)=>g.map.practice||g.canSee(team,p)
const onMap=(g,x,z)=>Number.isFinite(x)&&Number.isFinite(z)&&x>=0&&z>=0&&x<=g.map.width&&z<=g.map.height
export function remainingBranches(c,size){
  let n=c.branches??0
  for(const item of c.orders??[]){
    if(item.mode==='chop')n=size
    if(item.mode==='stakes')n=Math.max(0,n-item.count)
  }
  return n
}

export function stakeAt(g,point,team,radius=1.6){
  let found
  for(const p of g.stakes){
    const d=distance(p,point)
    if(d<radius&&visibleStake(g,p,team)){found=p;radius=d}
  }
  return found
}

export function timber(g,point){
  // Young trees on a cover strip are drawn separately from forest trunks.
  const trees=g.nodes.filter(t=>t.type==='wood'&&distance(t,point)<15)
  for(const c of g.map.cover)if(c.id.startsWith('trees')&&inBox(point.x,point.z,c,14)){
    const n=Math.round(c.d/2)
    for(let i=0;i<n;i++)trees.push(coverPoint(c,0,(i+.5-n/2)*c.d/n))
  }
  trees.sort((a,b)=>distance(a,point)-distance(b,point))
  return trees.length&&distance(trees[0],point)<4.5?trees.filter(t=>distance(t,trees[0])<11):[]
}

function siteError(g,parts,key){
  for(const p of parts){
    if(!g.nav.free(p.x,p.z)||
      g.fleches.some(f=>inBox(p.x,p.z,f,.8))||g.points.some(f=>distance(p,f)<1.4)||
      g.map.shelters.some(b=>inBox(p.x,p.z,b,.3))||
      g.stakes.some(b=>distance(p,b)<.88))return 'Для рогаток нужна свободная полоса земли'
    for(const c of g.companies.values())if(c.key!==key&&c.woodwork?.action==='stakes'&&
      c.woodwork.parts.some(b=>distance(p,b)<.9))return 'На этом месте уже ведутся работы'
  }
  return ''
}

// A long drag previews only the section the company can actually build.
export function stakePlan(g,c,{x,z,endX,endZ},available=c?.branches??0){
  if(!onMap(g,x,z)||!onMap(g,endX,endZ))return {error:'Укажите отрезок на земле'}
  if(!available)return {error:'Сначала нарубите веток у деревьев'}
  const dx=endX-x,dz=endZ-z,length=Math.hypot(dx,dz)
  const nx=length?dz/length:0,nz=length?-dx/length:1
  const count=Math.min(available,Math.max(1,Math.round(length)))
  const parts=Array.from({length:count},(_,i)=>({
    x:x-nz*(i+.5),z:z+nx*(i+.5),nx,nz,w:.46,d:1,angle:Math.atan2(-nz,nx)
  }))
  return {parts,available,error:siteError(g,parts,c.key)}
}

export function markStakes(g){
  for(const p of g.stakes){
    for(let x=Math.floor(p.x)-1.25;x<p.x+1.4;x+=.5)for(let z=Math.floor(p.z)-1.25;z<p.z+1.4;z+=.5)
      if(inBox(x,z,p,.37))g.nav.occupied[g.nav.cell(x,z)]=1
  }
}

// Use the intersection with the spine, so fire parallel to the line and
// two soldiers on the same side receive no protection. Never stack sections.
export function acrossStakes(g,a,b,limit=Infinity){
  for(const p of g.stakes){
    if(Math.abs(p.x-b.x)>limit+1||Math.abs(p.z-b.z)>limit+1)continue
    const y=coverSide(p,b.x,b.z)
    if(Math.abs(y)>limit)continue
    const x=coverSide(p,a.x,a.z)
    if(x*y>=0)continue
    const k=x/(x-y)
    if(Math.abs(coverAlong(p,a.x+(b.x-a.x)*k,a.z+(b.z-a.z)*k))<=.52)return p
  }
}
export function removeStakes(g,parts){
  if(!parts.length)return
  const lost=new Set(parts.map(p=>p.id))
  for(const p of g.stakes)if(lost.has(p.id)){p.hp=0;g.byId.delete(p.id)}
  g.stakes=g.stakes.filter(p=>p.hp)
  g.rebuildNavigation()
}
export function rowAt(g,part){
  const row=g.stakes.filter(p=>p.rangeSquad===part.rangeSquad)
  let lo=row.indexOf(part),hi=lo
  while(lo>0&&distance(row[lo-1],row[lo])<1.1)lo--
  while(hi+1<row.length&&distance(row[hi+1],row[hi])<1.1)hi++
  return row.slice(lo,hi+1)
}

export function cancelWood(g,c,group,drop=false){
  if(!c.woodwork&&!(drop&&c.branches))return
  c.woodwork=null
  if(drop)c.branches=0
  for(const u of group){
    if(drop)u.bundle=false
    if(!u.woodPost)continue
    u.woodPost=null
    u.planting=false
    g.clearOrder(u)
  }
}

export function woodPlan(g,c,group,order,available){
  const {action,x,z}=order
  if(!footRole(c.role))return {error:'Для работы нужна пехота'}
  if(!onMap(g,x,z))return {error:'Укажите место на земле'}
  if(action==='dismantle'){
    const p=stakeAt(g,order,c.team)
    return p?{parts:rowAt(g,p)}:{error:'Укажите рогатки'}
  }
  if(c.role!=='jaeger'||c.rank<STAKE_RANK)return {error:'Нужны егеря с ветеранством III'}
  if(action==='stakes')return stakePlan(g,c,order,available)
  if((available??c.branches)>=group.length)return {error:'Все егеря уже несут колья'}
  const trees=timber(g,order)
  return trees.length?{trees}:{error:'Укажите рощу или полосу молодых деревьев'}
}

// Assign the nearest available men to separate work stations. The others
// follow the party and take up positions behind the working rank.
function stations(g,group,w){
  const at=centre(group),posts=[]
  const free=(p,spacing=.92)=>g.nav.free(p.x,p.z)&&!posts.some(q=>distance(q,p)<spacing)
  if(w.trees){
    for(let j=0;j<8&&posts.length<group.length;j++)for(const tree of w.trees){
      const angle=bearing(tree,at)+j*2.4
      const p={x:tree.x+1.17*Math.sin(angle),z:tree.z+1.17*Math.cos(angle)}
      if(free(p,1.04))posts.push({...p,angle:bearing(p,tree),active:true})
      if(posts.length===group.length)break
    }
  }else{
    for(const part of w.parts){
      const side=coverSide(part,at.x,at.z)<0?-1:1
      for(const sign of [side,-side]){
        const p=coverPoint(part,sign*.96)
        if(free(p)){posts.push({...p,angle:bearing(p,part),active:true});break}
      }
    }
  }
  if(!posts.length)return false
  const facing=posts[0].angle,mid=centre(posts),sn=Math.sin(facing),cs=Math.cos(facing)
  for(let j=0;posts.length<group.length&&j<120;j++){
    const side=(j%9-4)*1.18,back=1.35+Math.floor(j/9)*1.22
    const p={x:mid.x+cs*side-sn*back,z:mid.z-sn*side-cs*back}
    if(free(p,1))posts.push({...p,angle:facing,active:false})
  }
  const remaining=group.slice()
  for(const p of posts){
    if(!remaining.length)break
    const u=remaining.reduce((a,b)=>distance(a,p)<=distance(b,p)?a:b)
    remaining.splice(remaining.indexOf(u),1)
    u.woodPost=p
    g.assign(u,'move',null,p.x,p.z)
  }
  return true
}
export function startWood(g,group,order){
  const c=g.companies.get(group[0].rangeSquad),plan=woodPlan(g,c,group,order)
  if(plan.error)return plan.error
  const w={action:order.action,progress:0,...plan}
  cancelWood(g,c,group)
  if(c.fortId)abandonFort(g,c)
  c.claimGun=null
  for(const u of group){g.clearOrder(u);u.rangeDaggerTarget=null}
  if(!stations(g,group,w))return 'Нет свободного места рядом для работы'
  c.woodwork=w
  return ''
}
export function workStep(g,u,dt){
  const p=u.woodPost,w=g.companies.get(u.rangeSquad).woodwork
  u.cd=Math.max(0,u.cd-dt)
  u.anim='idle'
  if(distance(u,p)>.2){
    u.squeezeUntil=g.time+.35
    if(u.task!=='move')g.assign(u,'move',null,p.x,p.z)
    g.approach(u,p.x,p.z,0,dt)
    return
  }
  if(u.task!=='idle')g.assign(u,'idle')
  g.turn(u,p.x+Math.sin(p.angle)-u.x,p.z+Math.cos(p.angle)-u.z,dt)
  if(p.active&&!w.blocked){
    u.anim=w.action
    u.planting=w.action==='stakes'&&w.progress<.26
  }
}
function finishLine(g,c,w,group){
  const error=siteError(g,w.parts,c.key)
  if(error){g.notice(c.team,error,true);return}
  const row=++g.stakeSerial
  for(const part of w.parts){
    const p={...part,team:c.team,type:'stake',kind:'building',id:-1000000-++g.stakeId,
      rangeSquad:'stakes-'+row,radius:.55,hp:1,maxHp:1}
    g.byId.set(p.id,p);g.stakes.push(p)
  }
  let n=w.parts.length
  for(const u of group.slice().sort((a,b)=>Number(!!b.woodPost?.active)-Number(!!a.woodPost?.active))){
    if(n&&u.bundle){u.bundle=false;n--;c.branches--}
  }
  g.rebuildNavigation()
  // A point can be clear of the timber while the centre of its half-metre
  // cell is under a diagonal rail. Never start the next path inside a wall.
  for(const u of g.units){
    if(!u.hp||u.parentId||u.rangeRoom||g.nav.free(u.x,u.z))continue
    const cell=g.nav.point(g.nav.cell(u.x,u.z))
    const part=w.parts.find(p=>inBox(cell.x,cell.z,p,.37))
    if(!part)continue
    const side=coverSide(part,u.x,u.z)<0?-1:1
    const step=coverPoint(part,side*1.04,coverAlong(part,u.x,u.z))
    const q=g.navigation(u).project(step.x,step.z,null,1)??g.nav.project(u.x,u.z)
    if(q){u.x=q.x;u.z=q.z;u.path=null}
  }
  g.notice(c.team,'Рогатки установлены · '+w.parts.length+' м')
}
export function updateWood(g,dt){
  for(const c of g.companies.values()){
    const w=c.woodwork
    if(!w)continue
    const group=g.units.filter(u=>u.rangeSquad===c.key&&u.hp>0)
    if(!group.length){c.woodwork=null;continue}
    if(w.action==='stakes')w.parts.length=Math.min(w.parts.length,c.branches)
    if(w.action==='dismantle')w.parts=w.parts.filter(p=>p.hp)
    if(!w.trees&&!w.parts.length){cancelWood(g,c,group);continue}
    const active=group.filter(u=>u.woodPost?.active)
    if(!active.length){
      for(const u of group)u.woodPost=null
      if(!stations(g,group,w))cancelWood(g,c,group)
      continue
    }
    const working=active.filter(u=>u.anim===w.action&&distance(u,u.woodPost)<.4).length
    if(w.action==='stakes'){
      w.blocked=g.units.some(u=>u.hp>0&&!u.parentId&&w.parts.some(p=>inBox(u.x,u.z,p,.37)))
      if(w.blocked)continue
    }
    if(!working)continue
    const needed=w.action==='dismantle'?w.parts.length:active.length
    w.progress+=dt*Math.min(1,working/needed)/WOOD_TIME[w.action]
    if(w.progress<1-1e-8)continue
    if(w.action==='chop'){
      for(const u of group)u.bundle=true
      c.branches=group.length
      g.notice(c.team,'Егеря нарубили веток · '+c.branches+' из '+group.length)
    }else if(w.action==='stakes')finishLine(g,c,w,group)
    else{
      removeStakes(g,w.parts)
      g.notice(c.team,'Рогатки разобраны')
    }
    cancelWood(g,c,group)
  }
}
