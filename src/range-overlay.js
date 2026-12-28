import {GRENADE,grenadePoint,grenadeStatus} from './range-grenade.js'
import {bearing,centre,gunHalfArc,gunSight,offset,squads} from './range-tactics.js'
import {insignia,roleOf} from './range-hud.js'
import {batteryCrew,posts,dispersion,firingSite,GUN} from './battery.js'
import {isCavalry,roundsPerMan} from './control-rules.js'
import {cartridgeStock} from './control-supply.js'
import {coverFacing,underCover} from './cover-geometry.js'

const paths=new Map()
function symbol(c,name,x,y,size){
  if(!paths.has(name))paths.set(name,new Path2D(insignia[name]))
  c.save()
  c.translate(x-size/2,y-size/2);c.scale(size/24,size/24)
  c.lineCap='round';c.lineJoin='round';c.lineWidth=2.1
  c.stroke(paths.get(name))
  c.restore()
}
function arrow(view,p,length=2.35){
  const c=view.ctx
  c.beginPath()
  for(const [s,f] of [[-.14,.42],[-.14,.61],[-.38,.61],[0,1],[.38,.61],[.14,.61],[.14,.42]]){
    const q=offset(p,p.angle,s*length*.66,f*length),v=view.project(q.x,q.z)
    c.lineTo(v.x,v.y)
  }
  c.closePath();c.fillStyle='#ffe6a5';c.strokeStyle='#352b1d';c.lineWidth=1.5;c.fill();c.stroke()
}

// Short dashes show the frontage only while aiming the order. They are
// oriented in world space, with a cap on their size when zoomed in.
function slot(view,p,angle,tint,wide=false){
  const c=view.ctx,half=Math.min(wide?.7:.32,(wide?16:10)/view.scale)
  const a=offset(p,angle,-half),b=offset(p,angle,half)
  const start=view.project(a.x,a.z),end=view.project(b.x,b.z)
  if(start.behind||end.behind)return
  c.beginPath();c.moveTo(start.x,start.y);c.lineTo(end.x,end.y)
  c.lineWidth=5;c.strokeStyle='#211c15b8';c.stroke()
  c.lineWidth=2.5;c.strokeStyle=tint;c.stroke()
}

function platformPreview(view,pose,valid){
  const c=view.ctx,tint=valid?'#92eaff':'#ff836e'
  c.save()
  for(const p of posts(pose,pose.angle)){
    const screen=(side,depth)=>{
      const q=offset(p,pose.angle,side,depth)
      return view.project(q.x,q.z)
    }
    const corners=[screen(-1.35,-2.1),screen(1.35,-2.1),screen(1.35,1),screen(-1.35,1)]
    if(corners.some(q=>q.behind))continue
    c.beginPath()
    for(const q of corners)c.lineTo(q.x,q.y)
    c.closePath()
    c.fillStyle=valid?'#133e60a6':'#762415a6';c.fill()
    c.lineWidth=1.4;c.strokeStyle=tint;c.stroke()
    slot(view,p,pose.angle,tint,true)
    const a=screen(0,-.96),b=screen(0,1.27)
    c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y)
    c.lineWidth=3.8;c.strokeStyle='#11293e';c.stroke()
    c.lineWidth=2;c.strokeStyle=tint;c.stroke()
  }
  c.restore()
}

function gunSector(view,gun,pose,preview=false){
  const cache=preview?'previewSector':'sector'
  const {game,ctx:c}=view,angle=pose.angle,key=[gun.id,gun.range,Math.round(pose.x*5),Math.round(pose.z*5),Math.round(angle*160)].join('/')
  if(view.lens&&view.project(pose.x,pose.z).behind)return
  if(view[cache]?.key!==key){
    const src={...gun,x:pose.x,z:pose.z},rays=[]
    for(let i=0;i<=72;i++)rays.push(gunSight(game,src,angle+gunHalfArc*(i/36-1)))
    view[cache]={key,rays}
  }
  const {rays}=view[cache]
  const pixel=(ray,r)=>{const p=ray.point(r);return view.project(p.x,p.z)}
  const path=(ray,r)=>{const p=pixel(ray,r);if(!p.behind)c.lineTo(p.x,p.y)}
  c.save()
  // Join adjacent visible spans into strips. Follow the terrain along both
  // fan edges, not just a screen-space chord between origin and end point.
  for(let band=0;band<Math.max(...rays.map(ray=>ray.spans.length));band++){
    for(let i=0;i<rays.length;i++){
      if(!rays[i].spans[band])continue
      const first=i
      while(i+1<rays.length&&rays[i+1].spans[band])i++
      c.beginPath()
      const edge=(r,from,to)=>{for(let k=0;k<=18;k++)path(r,from+(to-from)*k/18)}
      const start=rays[first].spans[band],end=rays[i].spans[band]
      edge(rays[first],start.near,start.far)
      for(let j=first+1;j<=i;j++)path(rays[j],rays[j].spans[band].far)
      edge(rays[i],end.far,end.near)
      for(let j=i-1;j>=first;j--)path(rays[j],rays[j].spans[band].near)
      c.closePath()
      c.fillStyle=preview?'#4abfff42':'#ffcf5c31';c.fill()
      c.lineWidth=3.5;c.strokeStyle=preview?'#063650ad':'#43270a76';c.stroke()
      c.lineWidth=1.5;c.strokeStyle=preview?'#81e4ff':'#ffe19a';c.stroke()
    }
  }
  c.setLineDash([5,6]);c.lineWidth=1;c.strokeStyle=preview?'#bbebffcf':'#ffecb9ad'
  for(const r of [gun.range/3,gun.range*2/3]){
    let started=false
    c.beginPath()
    for(const ray of rays){
      if(!ray.spans.some(s=>s.near<=r&&s.far>=r)){started=false;continue}
      const p=pixel(ray,r)
      if(p.behind){started=false;continue}
      if(started)c.lineTo(p.x,p.y)
      else c.moveTo(p.x,p.y)
      started=true
    }
    c.stroke()
  }
  c.restore()
}

// Anchor badges to the part of each squad in the camera. Strength and
// health include everyone the player can see through the fog of war.
function badgeRosters(view,groups,units){
  const rosters=new Map(groups.map(a=>[a[0].rangeSquad,a.slice()]))
  const rendered=new Set(units)
  for(const u of view.game.units){
    if(u.hp<=0||u.parentId||u.abandoned||rendered.has(u))continue
    const roster=rosters.get(u.rangeSquad)
    if(roster&&view.visible(u))roster.push(u)
  }
  return rosters
}
// Keep the same badge bounds and click target. Start at twelve o'clock,
// draining clockwise one cartridge at a time even for a partial volley.
function ammunitionRing(c,x,ratio,volleys){
  const top=-Math.PI/2,tau=2*Math.PI,r=8.4
  c.save()
  c.lineCap='butt'
  c.beginPath();c.arc(x,0,r,0,tau)
  c.strokeStyle='#526274';c.lineWidth=2.3;c.stroke()
  if(ratio>0){
    c.beginPath();c.arc(x,0,r,top,top+tau*ratio)
    c.strokeStyle=ratio<=.1?'#ff8064':ratio<=.3?'#ffbe57':'#75e7fc'
    c.stroke()
    // Fine marks on the inside edge give a readable five- or ten-shot scale.
    c.beginPath()
    for(let i=0;i<volleys;i++){
      const a=top+i*tau/volleys,dx=Math.cos(a),dy=Math.sin(a)
      c.moveTo(x+dx*(r-1.3),dy*(r-1.3));c.lineTo(x+dx*r,dy*r)
    }
    c.lineWidth=.9;c.strokeStyle='#0b1c28';c.stroke()
  }
  c.restore()
}
function marker(view,group,state,roster){
  // The renderer keeps a seven-metre margin outside the viewport. Do not
  // let that margin pull the badge off screen when only a flank is visible.
  const anchors=group.filter(m=>view.sees(m.x,m.z))
  if(!anchors.length)return
  const {ctx:c}=view,u=anchors[0],gun=u.type==='fieldgun',selected=state.ids.includes(u.id)
  const n=u.support?(u.team?'':u.staff?4:u.support==='evac'?u.cargo:u.towing?'✓':'Ⅱ'):gun?batteryCrew(roster).length:roster.length,position=centre(anchors)
  const hovered=state.hover?.rangeSquad===u.rangeSquad
  const shield=roster.some(underCover)
  const top=u.type==='rider'?2.82:1.9
  const p=view.project(position.x,position.z,view.map.groundY(position.x,position.z)+top)
  if(p.behind)return
  const scale=p.scale??view.scale
  const woods=view.map.control&&roster.some(m=>view.game.inForest(m))
  const extra=u.ambush||u.formation||u.rushing||u.bayonet||shield
  const width=(extra?63:44)+(woods?18:0)
  const feet=anchors.map(m=>view.project(m.x,m.z))
  const vertical=view.cy<.3?Math.max(...feet.map(q=>q.y))-Math.min(...feet.map(q=>q.y))>22:
    p.y-Math.min(...feet.map(q=>q.y))>-.5*scale
  // On a diagonal line, put the badge on the open side above the men.
  // At close zoom keep the badge clear of heads and their individual HP.
  const slope=feet.reduce((sum,q)=>sum+(q.x-p.x)*(q.y-p.y),0)
  const side=scale<36?(u.team?1:-1):Math.sign(slope)||1
  const margin=width/2+4
  const x=Math.round(Math.max(margin,Math.min(innerWidth-margin,p.x+(vertical?side*(width/2+Math.max(17,scale*.8)):0))))
  let y=Math.round(p.y-(vertical?2:gun?36:31))
  if(scale>=36){
    for(const q of feet)if(Math.abs(q.x-x)<width/2+scale*.58)
      y=Math.min(y,Math.round(q.y-top*(q.scale??scale)*view.cy-34))
  }
  const overlaps=b=>Math.abs(b.x-x)<(width+b.width)/2+3&&Math.abs(b.y-y)<35
  const minY=view.map.control?78:28,maxY=innerHeight-21
  const blocked=()=>view.rangeBadges.some(overlaps)||view.controlPins?.some(overlaps)
  y=Math.max(minY,Math.min(y,maxY))
  const base=y
  while(y>=minY&&blocked())y-=36
  if(y<minY){
    y=base+36
    while(y<=maxY&&blocked())y+=36
  }
  if(y>maxY)return
  view.rangeBadges.push({x,y,width,id:u.id})
  c.save()
  c.translate(x,y)
  c.beginPath();c.roundRect(-width/2,-11,width,22,3)
  c.fillStyle=u.team?'#601e19ee':u.support?'#0c443df4':selected?'#19354cf7':'#112a40e8';c.fill()
  c.lineWidth=selected||hovered?2:1
  c.strokeStyle=selected?'#ffda84':hovered?'#fff':u.team?'#e49c76':'#8cbcd7';c.stroke()
  if(selected){
    c.beginPath();c.moveTo(-6,-17);c.lineTo(6,-17);c.lineTo(0,-11);c.closePath()
    c.strokeStyle='#362510';c.lineWidth=1.5;c.stroke();c.fillStyle='#ffda84';c.fill()
  }
  const ammo=u.team===(view.game.playerTeam??0)&&u.rounds!=null?cartridgeStock(roster):null
  const iconX=-width/2+12
  if(ammo?.capacity)ammunitionRing(c,iconX,ammo.cartridges/ammo.capacity,roundsPerMan(u))
  c.strokeStyle=ammo?.cartridges===0?'#ff8064':'#fff0c8'
  symbol(c,roleOf(u),iconX,0,ammo?.capacity?12.5:16)
  c.textAlign='center';c.font='bold 13px system-ui';c.fillStyle='#fff8e9';c.fillText(n,-width/2+32,5)
  if(woods){
    c.save()
    c.translate(-width/2+50,0)
    c.fillStyle='#b8ee9c'
    c.beginPath();c.moveTo(0,-8);c.lineTo(5,0);c.lineTo(3,0);c.lineTo(7,5)
    c.lineTo(-7,5);c.lineTo(-3,0);c.lineTo(-5,0);c.closePath();c.fill()
    c.fillRect(-1,5,2,3)
    c.restore()
  }
  if(extra){
    c.save();if(woods)c.translate(9,0)
    c.strokeStyle=u.formation||u.bayonet?'#ffbc7c':'#9ce696'
    if(u.ambush)symbol(c,'ambush',20,0,17)
    else if(u.rushing||u.formation||u.bayonet)symbol(c,u.rushing?'rush':u.formation||'bayonet',20,0,16)
    else{c.beginPath();c.moveTo(14,-6);c.lineTo(26,-6);c.lineTo(25,2);c.lineTo(20,7);c.lineTo(15,2);c.closePath();c.fillStyle=c.strokeStyle;c.fill()}
    c.restore()
  }
  const people=gun?batteryCrew(roster):roster
  const hp=people.reduce((s,m)=>s+m.hp,0)/people.reduce((s,m)=>s+m.maxHp,0)
  if(u.rank||u.retreating){
    c.font='bold 12px system-ui';c.lineWidth=3;c.strokeStyle='#1c1811';c.fillStyle='#ffdb7a'
    const text=u.retreating?'↩':'★'.repeat(u.rank)
    c.strokeText(text,0,-15,width);c.fillText(text,0,-15,width)
  }
  c.fillStyle='#07151e';c.fillRect(-width/2,12,width,5)
  c.fillStyle=u.team?'#ff8260':'#9ddf99';c.fillRect(1-width/2,13,(width-2)*hp,3)
  c.restore()
}
export function tacticalOverlay(view,state,units){
  const {game,ctx:c}=view,drag=state.drag,plan=drag?.plan,layout=plan?.layout??state.coverPreview
  const selected=game.selected(state.ids)
  const gun=selected.find(u=>u.crew&&!u.abandoned)
  if(gun&&!gun.towedBy&&state.mode!=='grenade'){
    const ghost=plan?.points.find(p=>p.id===gun.id)
    gunSector(view,gun,{x:gun.x,z:gun.z,angle:gun.rangeFacing??gun.angle})
    const dest=state.mode==='face'&&state.cursor
    if(dest&&!dest.sky&&Number.isFinite(dest.x+dest.z)){
      const angle=bearing(centre(selected.filter(u=>u.batteryId===gun.batteryId)),dest)
      gunSector(view,gun,{x:gun.x,z:gun.z,angle},true)
    }else if(ghost&&Number.isFinite(ghost.angle))gunSector(view,gun,ghost,true)
  }
  if(gun&&!gun.towedBy&&gun.battery){
    const dest=state.mode==='attack'||state.mode==='face'?state.cursor:gun.battery.point
    if(dest&&!dest.sky&&Number.isFinite(dest.x+dest.z)){
      const a=bearing(gun,dest),{across,along}=dispersion(gun,dest)
      const visible=Math.hypot(dest.x-gun.x,dest.z-gun.z)<=gun.range
      c.save();c.lineWidth=1.4;c.setLineDash([5,4])
      c.strokeStyle=state.mode==='face'?'#84eaff':visible?'#ffda87':'#ff8260'
      const q=view.project(gun.x,gun.z),v=view.project(dest.x,dest.z)
      if(!q.behind&&!v.behind){
        c.beginPath();c.moveTo(q.x,q.y);c.lineTo(v.x,v.y);c.stroke()
        if(state.mode!=='face'){
          c.setLineDash([]);c.beginPath()
          for(let i=0;i<=48;i++){
            const r=Math.PI*i/24,p=offset(dest,a,Math.sin(r)*across,Math.cos(r)*along)
            const w=view.project(p.x,p.z)
            if(!w.behind)c.lineTo(w.x,w.y)
          }
          c.closePath();c.fillStyle='#ecb94823';c.fill();c.stroke()
        }
      }
      c.restore()
    }
  }
  const cart=selected.find(u=>u.support==='tow')??(gun?.towedBy&&game.get(gun.towedBy))
  if(cart&&(state.mode==='pad'||state.mode==='unlimber')){
    const q=drag?.anchor??state.cursor
    if(q&&!q.sky&&Number.isFinite(q.x+q.z)){
      const site=firingSite(game,cart,q,drag?.angle,state.mode==='pad')
      const pose=site??{...q,angle:drag?.angle??bearing(q,game.camps[1-cart.team])}
      const piece=game.get(cart.towing??cart.jobId)
      if(site)gunSector(view,piece??{type:'fieldgun',range:GUN.range},pose,true)
      platformPreview(view,pose,!!site)
      if(site)arrow(view,pose,4)
    }
  }
  view.rangeBadges=[]
  const groups=squads(units.filter(u=>!u.parentId&&!u.abandoned&&u.hp>0))
  const rosters=badgeRosters(view,groups,units)
  for(const group of groups){
    const u=group[0],active=state.ids.includes(u.id)
    if(u.support||u.rangeRoom||view.scale<36||active||view.lens&&view.project(u.x,u.z).scale<36)marker(view,group,state,rosters.get(u.rangeSquad))
    const goal=active&&!plan&&u.rangePatrol?.destination
    if(goal){
      const p=view.project(goal.x,goal.z)
      if(!p.behind){
        c.save()
        c.beginPath();c.arc(p.x,p.y,10,0,2*Math.PI)
        c.fillStyle='#391e13bd';c.fill();c.strokeStyle='#ffac70';c.lineWidth=1.5;c.stroke()
        symbol(c,'focus',p.x,p.y,16)
        c.restore()
        arrow(view,goal,Math.min(4,34/view.scale))
      }
    }else if(active&&!plan&&u.rangeFacing!=null&&group.some(m=>m.task==='move')){
      const goals=group.map(m=>m.task==='move'?{x:m.goalX,z:m.goalZ}:m)
      arrow(view,{...centre(goals),angle:u.squareFacing??u.rangeFacing},Math.min(1.55,26/view.scale))
    }
  }
  const placement=state.practice?.plan
  if(placement?.points?.length){
    const {spec,points,error}=placement
    const tint=error?'#ff654b':spec.team?'#ff9984':'#8bdfff'
    const wide=points.length===1||isCavalry(spec.role)||spec.role==='fieldgun'
    const mid=centre(points)
    for(const p of points)slot(view,p,p.angle,!error&&p.guard?'#ffb462':tint,wide)
    if(spec.role!=='balloon')arrow(view,{...mid,angle:spec.angle},Math.min(3.5,65/view.scale))
    if(points.length===1)zone(view,mid,spec.role==='balloon'?1.35:2,tint,tint+'22')
  }
  if(plan?.points.length){
    const groups=squads(plan.points.map(p=>game.get(p.id)).filter(Boolean))
    for(const group of groups){
      const slots=plan.points.filter(p=>group.some(u=>u.id===p.id))
      const first=slots[0]
      for(const p of slots)slot(view,p,p.angle,p.guard?'#ffb462':game.map.inForest?.(p.x,p.z)?'#adff83':'#fff1cc',!!group[0].crew)
      arrow(view,{...centre(slots),angle:first.front??first.angle},Math.min(2.35,50/view.scale))
    }
  }
  const spot=layout?.cover??(game.map.shelters??game.map.cover).find(s=>s.id===(state.hover?.rangeRoom??state.hover?.coverId??state.hover?.type))
  if(spot){
    const p=view.project(spot.x,spot.z,game.map.groundY(spot.x,spot.z)+spot.height+.6)
    if(layout)for(const m of layout.points)p.y=Math.min(p.y,view.project(m.x,m.z).y-12)
    p.y=Math.max(30,p.y)
    const defended=layout?.points.filter(m=>m.protectedSlot).length
    const who=spot.indoor?game.units.filter(m=>m.hp>0&&m.rangeRoom===spot.id&&view.visible(m)):[]
    const note=spot.indoor?(who.length?'В здании · '+who.length:'ПКМ · занять пехотой'):
      spot.directional&&layout?'Защищено '+defended+' из '+layout.points.length:''
    const label=spot.name+'   −'+Math.round(100*(1-spot.protection))+'%'+(note?'   '+note:'')
    c.save();c.font='600 12px system-ui';c.textAlign='center'
    const w=c.measureText(label).width+20
    p.x=Math.max(w/2+5,Math.min(innerWidth-w/2-5,p.x))
    c.fillStyle='#0a231ef0';c.fillRect(p.x-w/2,p.y-21,w,23)
    c.fillStyle='#caefab';c.fillText(label,p.x,p.y-5);c.restore()
  }
  for(const p of layout?.points??[]){
    const tint=p.protectedSlot===false?'#ffad6e':p.protectedSlot?'#abff93':p.strength>=1?'#e5e6de':p.strength>.5?'#ffdb79':'#b1ff88'
    slot(view,layout.cover.indoor?{x:p.roomX,z:p.roomZ}:p,p.angle??coverFacing(layout.cover,layout.side),tint)
  }
}

// Sample the terrain in world space so the rings follow the hill in every camera orientation.
function zone(view,point,r,stroke,fill,dashed=false){
  const c=view.ctx
  c.save();c.beginPath()
  for(let i=0;i<96;i++){
    const a=i*Math.PI/48,q=view.project(point.x+r*Math.cos(a),point.z+r*Math.sin(a))
    if(q.behind)continue
    c.lineTo(q.x,q.y)
  }
  c.closePath();c.fillStyle=fill;c.fill()
  if(dashed)c.setLineDash([8,5])
  c.lineWidth=4;c.strokeStyle='#14130db0';c.stroke()
  c.lineWidth=2;c.strokeStyle=stroke;c.stroke();c.restore()
}

function grenadeLabel(c,p,text,color){
  c.save();c.font='bold 13px system-ui';c.textAlign='center'
  const w=c.measureText(text).width+24
  c.fillStyle='#121922f5';c.strokeStyle=color;c.lineWidth=1.5
  c.beginPath();c.roundRect(p.x-w/2,p.y-49,w,25,5);c.fill();c.stroke()
  c.fillStyle=color;c.fillText(text,p.x,p.y-32);c.restore()
}

export function grenadeOverlay(view,state){
  const {ctx:c,game:g,map}=view
  if(state.mode==='grenade'){
    const aim=state.grenadeAim??grenadeStatus(g,state.ids,undefined,g.playerTeam??0)
    if(aim)zone(view,aim.origin,GRENADE.range,'#ffe292','#ffdb6a21',true)
    if(state.grenadeAim){
      const target=state.cursor,p=view.project(target.x,target.z)
      const risk=aim.valid&&g.units.some(u=>u.team===(g.playerTeam??0)&&u.hp>0&&aim.points.some(q=>Math.hypot(u.x-q.x,u.z-q.z)<GRENADE.radius))
      const tint=!aim.valid?'#ff9a89':risk?'#ff9069':'#ffdc89'
      for(const q of aim.points.length?aim.points:[target])
        zone(view,q,GRENADE.radius,tint,risk||!aim.valid?'#e12b1540':'#ff7d294a')
      c.save();c.lineWidth=2;c.strokeStyle=tint
      c.beginPath();c.arc(p.x,p.y,7,0,2*Math.PI);c.stroke()
      for(let i=0;i<4;i++){
        const a=i*Math.PI/2
        c.beginPath();c.moveTo(p.x+4*Math.cos(a),p.y+4*Math.sin(a))
        c.lineTo(p.x+13*Math.cos(a),p.y+13*Math.sin(a));c.stroke()
      }
      c.restore()
      const distance=Math.hypot(aim.origin.x-target.x,aim.origin.z-target.z)
      grenadeLabel(c,p,!aim.valid?'Вне дальности':risk?'Свои в зоне!':Math.ceil(distance)+' / '+GRENADE.range+' м',tint)
    }
  }
  for(const shot of g.inFlight){
    if(shot.type!=='grenade'||map.control&&!g.showGrenade(0,shot))continue
    const target={x:shot.targetX,z:shot.targetZ},p=view.project(target.x,target.z)
    const left=shot.time-g.time,blink=.5+.5*Math.sin(left*13)
    zone(view,target,GRENADE.radius,'#ff714c','rgba(231,45,12,'+(.12+.13*blink)+')')
    const q=grenadePoint(shot,map.groundY,g.time)
    const ball=view.project(q.x,q.z,q.y)
    if(g.time>=shot.release){
      if(g.time<shot.land){
        c.save();c.lineWidth=2;c.strokeStyle='#ffe6aecc';c.beginPath()
        for(let i=0;i<=8;i++){
          const v=grenadePoint(shot,map.groundY,g.time-.013*(8-i)),b=view.project(v.x,v.z,v.y)
          c.lineTo(b.x,b.y)
        }
        c.stroke();c.restore()
      }
      const r=Math.max(4,.11*view.scale)
      view.haze(ball.x+2,ball.y-r,r*2.3,.88,'#ff8624')
      c.save();c.fillStyle='#fff6aa';c.beginPath();c.arc(ball.x+2,ball.y-r,1.5+blink,0,Math.PI*2);c.fill();c.restore()
    }
    const label=g.time<shot.land?'Граната!':(Math.ceil(left*10)/10).toFixed(1).replace('.',',')+' с'
    grenadeLabel(c,p,label,'#ffb391')
  }
}
