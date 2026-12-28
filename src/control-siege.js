import {distance,bearing,offset} from './range-tactics.js'
import {canColumn} from './control-rules.js'
import {fortOf,built} from './field-forts.js'

// Only a sighted garrison can be fired on. Remember the ground it covered
// for a short time after the scout turns away, without tracking hidden men.
export function knownForts(g,team,foes){
  g.operations??=[{},{}]
  const op=g.operations[team],known=op.banks??=new Map()
  const visible=[]
  for(const a of foes){
    const f=fortOf(g,a.u)
    if(!f||!built(f))continue
    const front=f.parts.some(p=>p.armed&&p.weapon==='hook')
    const site={id:f.id,x:f.x,z:f.z,radius:front?42:a.u.variant==='jaeger'?38:33,until:g.time+42}
    known.set(f.id,site)
    visible.push({...site,f,enemy:a})
  }
  for(const [id,site] of known){
    if(visible.some(b=>b.id===id))continue
    if(site.until<g.time||g.canSee(team,site))known.delete(id)
    else visible.push(site)
  }
  return visible
}

function crosses(a,q,site){
  const dx=q.x-a.x,dz=q.z-a.z
  const k=Math.max(0,Math.min(1,((site.x-a.x)*dx+(site.z-a.z)*dz)/(dx*dx+dz*dz||1)))
  return Math.hypot(a.x+k*dx-site.x,a.z+k*dz-site.z)<site.radius
}

// No frontal cavalry charges, including against secondary garrisons. Cover
// a flank or take a different depot when a fortified approach is too costly.
export function divert(g,a,sites,send,canTake){
  const c=a.company,home=g.camps[c.team]
  const close=sites.find(p=>distance(p,a)<p.radius+4)
  let goal=g.points.filter(p=>p.owner!==c.team&&canTake(p)&&sites.every(b=>distance(b,p)>b.radius+8))
    .sort((p,q)=>distance(p,a)-distance(q,a)).find(p=>sites.every(b=>!crosses(a,p,b)))
  if(!goal&&close){
    const dir=bearing(close,home)
    const away=bearing(close,a)
    // First get out of the battery's arc on this side of the rampart.
    goal=offset(close,distance(a,close)<close.radius?away:dir,0,close.radius+12)
  }
  if(!goal)goal=home
  c.goal=goal.id??null;c.focus=null;c.assault=null
  if(distance(a,goal)>4)send(g,a,goal,'move')
  else if(a.u.rangeAttack||a.u.task==='move')send(g,a,a,'stop')
}

function battery(g,a,site,own,send){
  const {u,company:c}=a,{f,enemy}=site,d=distance(a,f)
  const side=f.parts.filter(p=>distance(p,a)<d-1)
  const open=side.some(p=>!p.hp)
  const exposed=side.filter(p=>p.hp&&g.canSee(u.team,p)&&!g.lane(u,p).blocked)
  const value=p=>distance(a,p)-(p.armed?5:0)-(p.hp<p.maxHp?9:0)-(c.bombard===p.id?14:0)
  // Keep the same aim point after a hit has already disabled its weapon.
  const panel=exposed.sort((p,q)=>value(p)-value(q))[0]
  const target=!open&&panel||enemy.group.filter(m=>!g.lane(u,m).blocked)
    .sort((p,q)=>distance(p,a)-distance(q,a))[0]
  const unsafe=!target||own.some(b=>b!==a&&b.men.some(m=>distance(m,target)<5))
  if(unsafe||g.stock[u.team].ammo<8){
    if(u.rangeAttack)send(g,a,a,'stop')
    u.silent=true
    if(!target&&d>27){
      const flank=offset(f,bearing(f,a)+.48,0,40)
      send(g,a,flank,'move')
    }
    return
  }
  u.silent=false;c.bombard=target.id;c.focus=f.id
  send(g,a,target,'attack',target)
}

// Give one group a shared objective. Potential reinforcements decide whether
// to assemble. Only soldiers already in position count towards the assault.
export function planSiege(g,team,ready,foes,sites,strength,send){
  const tasks=new Map(),home=g.camps[team],stock=g.stock[team]
  const mobile=ready.filter(a=>!a.company.fortId&&!a.company.claimGun&&a.u.type!=='rider')
  const nearest=b=>Math.min(...mobile.map(a=>distance(a,b)))
  const site=sites.filter(b=>b.f&&nearest(b)<92).sort((p,q)=>nearest(p)-nearest(q))[0]
  if(!site)return tasks
  const {f,enemy}=site
  const broken=f.parts.filter(p=>!p.hp).length
  const extra=f.parts.filter(p=>p.armed).reduce((n,p)=>n+(p.weapon==='hook'?.16:.21),0)
  const defence=Math.max(.44,strength(enemy))*(broken?1.17:1.86)+extra+
    foes.filter(b=>b!==enemy&&!b.u.support&&!b.u.retreating&&distance(b,f)<28)
      .reduce((n,b)=>n+strength(b)*.85,0)
  const inReach=mobile.filter(a=>distance(a,f)<175)
  const guns=inReach.filter(a=>a.u.crew&&a.men.length>=2&&stock.ammo>=8&&distance(a,f)<64)
  for(const gun of guns)tasks.set(gun,()=>battery(g,gun,site,ready,send))
  const power=a=>strength(a)*(a.u.type==='pikeman'?(broken?1.14:.73):Math.min(1,a.supply.ratio*3,stock.ammo/a.men.length))
  const foot=inReach.filter(a=>!a.u.crew&&a.health>=.48&&power(a)>.34)
    .sort((a,b)=>distance(a,f)-distance(b,f)).slice(0,4)
  const total=list=>list.reduce((n,a)=>n+power(a),0)
  const assemble=total(foot)>=defence||guns.length>0
  const near=foot.filter(a=>distance(a,f)<site.radius+14)
  const op=g.operations[team]
  const pressing=op.storm===f.id&&op.until>g.time
  const storm=total(near)>=defence*(pressing?.71:1)&&
    (broken||near.length>=2||enemy.health<.32)&&
    (broken||!guns.length||enemy.health<.5)
  if(storm&&!pressing){op.storm=f.id;op.until=g.time+18}
  if(!assemble&&!storm)return tasks
  const angle=bearing(f,home)
  for(const [i,a] of foot.entries()){
    const {company:c,u}=a
    const rally=offset(f,angle,(i-(foot.length-1)/2)*11,site.radius+5)
    tasks.set(a,()=>{
      const launch=storm&&near.includes(a)
      const column=!launch&&distance(a,rally)>48&&distance(a,f)>72&&canColumn(c.role)
      if(column&&!c.formation)g.form(a.group,'column',false)
      else if(!column&&c.formation)g.form(a.group,null,false)
      if(launch){
        c.focus=enemy.u.rangeSquad
        send(g,a,enemy,'attack',enemy.u)
      }else if(distance(a,rally)>5){
        c.focus=null
        send(g,a,rally,'move')
      }else if(u.rangeAttack||u.task==='move')send(g,a,a,'stop')
    })
  }
  return tasks
}

export function nearFort(a,sites,margin=0){
  return sites.some(p=>distance(p,a)<p.radius+margin)
}
export function screened(a,goal,sites){
  return sites.some(p=>crosses(a,goal,p))
}
