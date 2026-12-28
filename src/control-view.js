import {GUN} from './battery.js'
import {flagRadius,squadMarkers,selectedRoutes} from './control-markers.js'
import {rescueBox} from './control-selection.js'
import {visibleFort,wallLine} from './field-forts.js'
import * as T from 'three/webgpu'
import {materialColor,mix,positionLocal,sin,smoothstep,texture,uv,vec3} from 'three/tsl'
import {finishSurface,surface} from './field-materials.js'
import {waitingPose} from './wounded-poses.js'
import {MEDIC_RADIUS,LOAD_TIME} from './control-medical.js'
import {SUPPLY_RADIUS} from './control-rules.js'
import {CAPTURE_RADIUS} from './control-map.js'
import {BALLOON_HEIGHT,spot} from './control-vision.js'
import {RESOURCES,CAMP_RADIUS,contactRange,amountText,isVictory,victoryName} from './control-rules.js'
import {insignia,roleOf} from './range-hud.js'

export const CAMP_LABEL_HEIGHT=1.1
const blue='#74c7ff',red='#ff8a70',neutral='#ffe2a3'
const tint=team=>team===0?blue:team===1?red:neutral
export const resourceIcons={men:'people',firearms:'musketeer',blades:'pikeman',armor:'hold',ammo:'grenadier',guns:'fieldgun',horses:'horses'}
const signs=new Map()
function drawIcon(c,key,x,y,size){
  if(!signs.has(key))signs.set(key,new Path2D(insignia[resourceIcons[key]??key]))
  c.save();c.translate(x-size/2,y-size/2);c.scale(size/24,size/24)
  if(key==='victory'){c.fillStyle='#ffdb72';c.fill(signs.get(key))}
  c.lineWidth=key==='victory'?1.2:2;c.stroke(signs.get(key));c.restore()
}
export function createStandards(scene,map,maps,clock){
  const pole=new T.CylinderGeometry(.056,.093,5.2,10)
  const top=new T.LatheGeometry([[.052,-.27],[.112,-.25],[.11,-.19],[.072,-.17],[.072,-.08],[.15,-.06],
    [.15,.008],[.075,.026],[.063,.09],[.156,.14],[0,.44]].map(([r,h])=>new T.Vector2(r,h)),8)
  const axis=pole.attributes.uv
  for(let i=0;i<axis.count;i++)axis.setXY(i,axis.getY(i)*2.75,axis.getX(i)*.77)
  const timber=surface(maps,'oak')
  timber.color=timber.color.mul(vec3(.205,.094,.04))
  const wood=finishSurface(new T.MeshStandardNodeMaterial(),timber)
  const gold=new T.MeshStandardMaterial({color:0xe2b35b,metalness:.38,roughness:.39})
  const linen=new T.PlaneGeometry(2.4,1.42,24,8),p=linen.attributes.position
  for(let i=0;i<p.count;i++){
    const x=p.getX(i)+1.22,y=p.getY(i)
    p.setXYZ(i,x-Math.max(0,x-1.8)*(1-Math.abs(y)/.71),y-.1*x,.16*Math.sin(x*4+y*.6))
  }
  linen.computeVertexNormals()
  // Tint the linen, preserving the metallic thread on all three standards.
  const cloth=texture(maps.standard).rgb
  const dye=smoothstep(.19,.43,cloth.b.div(cloth.r.add(.001)))
  const thread=mix(cloth,cloth.mul(materialColor.rgb).mul(vec3(1.38,1.82,2.65)),dye)
  const stitch=texture(maps['standard-relief']).rgb
  const phase=uv().x.mul(8).sub(clock.mul(3.3)).add(uv().y.mul(1.6))
  const flags=map.points.map(q=>{
    const group=new T.Group(),staff=new T.Mesh(pole,wood),tip=new T.Mesh(top,gold)
    staff.position.y=2.5;tip.position.y=5.2
    const mat=finishSurface(new T.MeshStandardNodeMaterial({side:T.DoubleSide}),{color:thread,relief:stitch},.42)
    mat.metalnessNode=dye.oneMinus().mul(.28)
    mat.positionNode=positionLocal.add(vec3(0,0,sin(phase.add(q.id)).mul(uv().x).mul(.105)))
    const flag=new T.Mesh(linen,mat)
    flag.position.y=4.23
    for(const m of [flag,tip,staff]){m.castShadow=m.receiveShadow=true;group.add(m)}
    group.position.set(q.x,map.groundY(q.x,q.z),q.z)
    if(isVictory(q))group.scale.setScalar(1.24)
    scene.add(group)
    return flag
  })
  const update=g=>flags.forEach((m,i)=>{
    const p=g.points[i]
    m.material.color.setHex(p.owner===null?0xffe8ae:p.owner?0xcf3821:0x285eb4)
    m.rotation.y=.15*Math.sin(g.time*2+i)-.31
    m.position.y=4.23-(p.owner!==null?p.progress:0)*2.3
  })
  // The capture circle is a HUD path. Cut out the cloth in screen space
  // using only its perimeter and the same wind as the vertex shader above.
  const edge=[],{widthSegments:w,heightSegments:h}=linen.parameters
  for(let x=0;x<w;x++)edge.push(x)
  for(let y=0;y<h;y++)edge.push(y*(w+1)+w)
  for(let x=w;x>0;x--)edge.push(h*(w+1)+x)
  for(let y=h;y>0;y--)edge.push(y*(w+1))
  const v=new T.Vector3(),coords=linen.attributes.uv
  function clip(view,id){
    const flag=flags[id-1],path=new Path2D()
    path.rect(0,0,innerWidth,innerHeight)
    for(const i of edge){
      const u=coords.getX(i)
      v.fromBufferAttribute(p,i)
      v.z+=Math.sin(u*8-clock.value*3.3+coords.getY(i)*1.6+id)*u*.105
      v.applyMatrix4(flag.matrixWorld)
      const q=view.project(v.x,v.z,v.y)
      if(q.behind)return
      if(i===0)path.moveTo(q.x,q.y)
      else path.lineTo(q.x,q.y)
    }
    path.closePath()
    view.ctx.clip(path,'evenodd')
  }
  return {update,clip}
}
function area(view,p,r,color,fill){
  const c=view.ctx
  let pen=false,clipped=false
  c.beginPath()
  for(let i=0;i<=64;i++){
    const a=i*Math.PI/32,q=view.project(p.x+r*Math.sin(a),p.z+r*Math.cos(a))
    if(q.behind){pen=false;clipped=true;continue}
    if(pen)c.lineTo(q.x,q.y)
    else c.moveTo(q.x,q.y)
    pen=true
  }
  if(!clipped){c.closePath();c.fillStyle=fill;c.fill()}
  c.strokeStyle='#15212c88';c.lineWidth=3.5;c.stroke()
  c.strokeStyle=color;c.lineWidth=1.6;c.setLineDash([10,5]);c.stroke();c.setLineDash([])
}
export function controlOverlay(view,state){
  const {game:g,ctx:c}=view
  view.controlPins=[]
  view.ids=state.ids
  view.patientPins=[]
  c.save()
  drawRoutes(c,g,state.ids,view)
  c.lineJoin=c.lineCap='round'
  function label(p,y,text,team,progress=null,icon=null,barColor=null){
    const q=view.project(p.x,p.z,view.map.groundY(p.x,p.z)+y)
    if(q.behind||q.x<0||q.x>innerWidth||q.y<0||q.y>innerHeight+28)return
    q.y-=16
    c.font='600 12px system-ui';c.textAlign='center'
    const width=Math.ceil(c.measureText(text).width)+(icon?38:20)
    const x=Math.round(q.x)
    let top=Math.round(q.y)
    if(view.lens){
      // Clear the previous label by the minimum distance. In particular
      // keep the hospital badge below the battery on smaller screens.
      let overlap
      while((overlap=view.controlPins.find(pin=>Math.abs(pin.x-x)<(pin.width+width)/2+5&&Math.abs(pin.y-top)<32)))top=overlap.y-33
      if(top<18)return
    }
    c.fillStyle=team===1?'#421d1aed':team===0?'#112f47ed':'#211e17e8'
    c.strokeStyle=tint(team);c.lineWidth=1.3
    c.beginPath();c.roundRect(x-width/2,top-12,width,24,4);c.fill();c.stroke()
    c.fillStyle='#fff1cf';c.fillText(text,x+(icon?9:0),top+4)
    if(icon)drawIcon(c,icon,x-width/2+13,top,16)
    if(progress!==null){
      c.fillStyle='#0b1722';c.fillRect(x-width/2,top+13,width,6)
      c.fillStyle=barColor??tint(team);c.fillRect(x-width/2+1,top+14,(width-2)*progress,4)
    }
    view.controlPins.push({x,y:top,width,target:p})
  }
  for(const raw of g.points)if(view.sees(raw.x,raw.z,CAPTURE_RADIUS+4)){
    const p=g.pointStatus(0,raw)
    if(view.lens&&Math.hypot(p.x-view.x,p.z-view.z)>Math.max(view.span*1.4,65))continue
    const star=isVictory(p),r=RESOURCES[p.resource],t=p.contested?'Спорная':p.progress?Math.round(p.progress*100)+'%':''
    const color=p.contested?'#ffbb61':tint(p.owner)
    c.save()
    if(view.scale>20)view.standards?.clip(view,p.id)
    area(view,p,CAPTURE_RADIUS,color,color+'15')
    c.restore()
    const q=view.project(p.x,p.z,view.map.groundY(p.x,p.z)+(star?7:5.6))
    if(q.behind||q.x<0||q.y<0||q.x>innerWidth||q.y>innerHeight+28)continue
    const hover=state.hover?.resource&&state.hover.id===p.id
    const x=Math.round(q.x),y=Math.round(q.y)-17,rad=(hover?15:13)+(star?4:0)
    c.save();c.translate(x,y)
    const disc=(radius,stroke,w,portion=1)=>{
      c.beginPath();c.arc(0,0,radius,-Math.PI/2,Math.PI*(portion*2-.5))
      c.strokeStyle=stroke;c.lineWidth=w;c.stroke()
    }
    // A round brass seal, visually separate from the rectangular troop badges.
    c.fillStyle=p.owner==null?'#352615':p.owner?'#67281c':'#123d60'
    c.beginPath();c.arc(0,0,rad,0,2*Math.PI);c.fill()
    disc(rad+.5,'#1b1814de',3.5);disc(rad,color,star?3:1.7)
    if(star)disc(rad-3,'#efc266',1)
    c.strokeStyle=hover?'#ffffff':'#fff0c1';drawIcon(c,p.resource,0,0,rad*1.36)
    if(p.progress||p.contested){
      disc(rad+3.2,'#111916cc',3.5)
      disc(rad+3.2,p.contested?'#ffbd4d':tint(p.claim),2.8,p.contested?1:p.progress)
    }
    if(hover||p.contested||p.progress){
      c.font='bold 12px system-ui';c.textAlign='center'
      const label=star?victoryName(p,0):r.label+'  +'+amountText(r.bonus)+'/мин'
      const title=hover?label+(t?' · '+t:''):t
      const dx=Math.min(innerWidth-x-8-c.measureText(title).width/2,Math.max(0,8-x+c.measureText(title).width/2))
      const dy=y<42?rad+22:-rad-10
      c.lineWidth=3.5;c.strokeStyle='#151911';c.strokeText(title,dx,dy)
      c.fillStyle='#fff0bc';c.fillText(title,dx,dy)
    }
    c.restore()
    view.controlPins.push({x,y,width:rad*2,radius:rad,target:p})
  }
  for(const b of g.balloons)if(b&&view.visible(b)&&view.sees(b.x,b.z,23)){
    const selected=state.ids.includes(b.id)
    if(selected){
      area(view,b,contactRange(b),blue,'#7ad5ff0b')
      area(view,b,1.35,blue,'#76c9ff29')
      if(b.goalX!==b.x||b.goalZ!==b.z){
        const q=view.project(b.x,b.z),to=view.project(b.goalX,b.goalZ)
        if(!q.behind&&!to.behind){
          c.setLineDash([7,6]);c.strokeStyle=blue;c.lineWidth=1.6
          c.beginPath();c.moveTo(q.x,q.y);c.lineTo(to.x,to.y);c.stroke();c.setLineDash([])
          view.ellipse(b.goalX,b.goalZ,1.12,blue,'#76c9ff29')
        }
      }
    }
    if(selected||state.hover?.kind==='balloon'&&!b.team)label(b,BALLOON_HEIGHT+3.4,'Разведка · '+contactRange(b)+' м',b.team)
  }
  for(const b of g.redoubts)if(view.sees(b.x,b.z,8)){
    if(!b.hp){
      if(b.team===(g.playerTeam??0)&&g.camps[b.team].hp){
        const wait=Math.ceil((b.repairAt??0)-g.time)
        label(b,1.8,wait>0?'Ремонт через '+wait+' с':'Ждём свободной зоны',b.team)
      }
      continue
    }
    if(!g.canSee(0,b))continue
    const hover=state.hover?.id===b.id
    if(hover)area(view,b,b.range,tint(b.team),tint(b.team)+'10')
    if(hover||b.hp<b.maxHp){
      const n=b.guards.filter(u=>u.hp>0).length
      label(b,3.1,'Редут · '+n+'/9'+(hover?' · '+b.hp+' ОЗ':''),b.team,b.hp/b.maxHp,'hold')
    }
  }
  for(const b of g.buildings)if(view.sees(b.x,b.z,21)){
    if(view.lens&&Math.hypot(b.x-view.x,b.z-view.z)>Math.max(view.span*1.4,80))continue
    const selected=state.ids.includes(b.id)
    if(selected||b.team===(g.playerTeam??0)&&g.army(g.playerTeam??0).some(gr=>gr[0].retreating))area(view,b,CAMP_RADIUS,blue,blue+'0c')
    if(selected&&b.rally)view.ellipse(b.rally.x,b.rally.z,.95,neutral,'#efcf702f',true)
    const known=g.map.practice||!b.team||spot(g,0,b)
    // Anchor HQ on its facade. At the initial pitch a roof-high label
    // covers the starting guns and intercepts clicks on the crew.
    label(b,CAMP_LABEL_HEIGHT,(g.map.practice?(b.team?'Штаб красных':'Штаб синих'):b.team?'Штаб врага':'Ваш штаб')+(known?'  '+Math.ceil(100*b.hp/b.maxHp)+'%':''),b.team,known?b.hp/b.maxHp:null)
  }
  const evacuation=state.ids.some(id=>g.get(id)?.support==='evac')
  const team=g.playerTeam??0,h=g.hospitals[team]
  if(g.camps[team].hp&&view.sees(h.x,h.z,9)&&(!view.lens||Math.hypot(h.x-view.x,h.z-view.z)<Math.max(80,view.span*1.4))){
    const ready=h.lost.filter(c=>h.reserve.some(p=>p.squad===c.key)).length
    const summary=ready?' · восстановить '+ready:h.beds.length||h.reserve.length?' · '+h.beds.length+' / '+h.reserve.length:''
    label(h,4.4,'Госпиталь'+summary,team,null,'medic')
  }
  for(const u of g.units)if(u.support&&u.team===team&&view.sees(u.x,u.z,14)){
    const selected=state.ids.includes(u.id)
    if(selected&&u.staff)area(view,u,MEDIC_RADIUS,'#92ebc1','#45e99813')
    if(selected&&u.support==='supply')area(view,u,SUPPLY_RADIUS,'#ffd78a','#ffcf6013')
    if(u.support==='tow'&&u.loading>0)label(u,3.1,u.mode==='pad'?'Настил':'Сцепка',team,u.loading/(u.mode==='pad'?GUN.prepare:GUN.hitch),'tow')
    else if(u.loading>0)label(u,3.1,'Погрузка',team,u.loading/LOAD_TIME,'evac','#82e6b1')
    for(const m of u.staff??[])if(m.treating){
      const q=view.project(m.x,m.z,view.map.groundY(m.x,m.z)+1.84)
      if(q.behind)continue
      c.strokeStyle='#8effb7';drawIcon(c,'medic',q.x,q.y,11)
    }
  }
  const marked=new Map()
  if(evacuation)for(const id of state.ids){
    const cart=g.get(id)
    if(cart?.support!=='evac')continue
    for(const [i,o] of (g.companies.get(cart.rangeSquad)?.orders??[]).entries()){
      if(o.mode!=='rescue')continue
      for(const patient of o.patients)if(!marked.has(patient))
        marked.set(patient,i?'#ffdf96':cart.stage==='unsafe'?'#ffad69':'#76f8b5')
    }
  }
  for(const w of g.wounded){
    if(!w.hp||!view.visible(w)||!view.sees(w.x,w.z,3))continue
    const down=Math.max(0,Math.min(1,g.time-(w.rangeDeadAt??g.time)))
    const q=view.project(w.x,w.z,view.map.groundY(w.x,w.z)+2.05-1.22*down)
    if(q.behind)continue
    if(down){
      // The head can lie a metre behind the actor's origin. Keep the
      // clickable cross clear of the hat, including in a top-down view.
      const {hip,back,seat}=waitingPose(w.id)
      const dz=-.47+.135*Math.sin(hip)+.52*Math.sin(back)
      const x=w.x+Math.sin(w.angle)*dz,z=w.z+Math.cos(w.angle)*dz
      const head=view.project(x,z,view.map.groundY(x,z)+seat+.135*Math.cos(hip)+.52*Math.cos(back))
      if(!head.behind)q.y+=down*Math.min(0,head.y-q.y-.35*(head.scale??view.scale)-6)
    }
    const on=state.hover===w||w.team===team&&evacuation
    const r=on?8:Math.min(6,Math.max(3,(q.scale??view.scale)*.35))
    c.save();c.translate(q.x,q.y)
    c.globalAlpha=on?1:.72+.18*Math.sin(g.time*3+w.id)
    c.fillStyle=w.team?'#602d22':'#103d36'
    c.strokeStyle=w.team?'#ff976e':'#a8f5cd'
    c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.fill()
    c.lineWidth=1;c.stroke()
    c.lineWidth=on?2:1.5;c.beginPath();c.moveTo(-r*.58,0);c.lineTo(r*.58,0);c.moveTo(0,-r*.58);c.lineTo(0,r*.58);c.stroke()
    if(marked.has(w.id)){
      c.strokeStyle=marked.get(w.id);c.lineWidth=2
      c.beginPath();c.arc(0,0,r+4,0,Math.PI*2);c.stroke()
    }
    c.restore()
    view.patientPins.push({x:q.x,y:q.y,target:w})
  }
  if(state.drag?.rescue&&state.drag.box)drawRescueBox(view,state.drag,team)
  for(const p of g.gunPads??[])if(view.sees(p.x,p.z,5)&&(p.team===team||g.canSee(team,p))&&!g.guns.some(u=>Math.hypot(u.x-p.x,u.z-p.z)<4))
    label(p,1,'Настил · 12 фн',null,null,'guns')
  for(const u of g.guns)if(u.abandoned&&!u.slot&&!u.towedBy&&view.visible(u)&&view.sees(u.x,u.z,5))
    label(u,2,'Батарея · занять 3–9 бойцами',null,null,'guns')
  c.restore()
}
function drawRescueBox(view,d,team){
  const c=view.ctx,pins=rescueBox(view,d,team)
  c.save()
  c.strokeStyle='#9affc9';c.lineWidth=1.5;c.fillStyle='#2ef39122'
  c.fillRect(d.x,d.y,d.dx,d.dy);c.strokeRect(d.x,d.y,d.dx,d.dy)
  for(const p of pins){
    c.beginPath();c.arc(p.x,p.y,12,0,Math.PI*2);c.stroke()
  }
  const x=Math.max(4,Math.min(innerWidth-117,d.x+d.dx+12)),y=Math.max(4,d.y+d.dy-31)
  c.fillStyle='#0c2827ef';c.beginPath();c.roundRect(x,y,112,24,5);c.fill();c.stroke()
  c.fillStyle='#ceffe7';c.textAlign='center';c.font='bold 13px system-ui'
  c.fillText('Забрать · '+pins.length,x+56,y+17)
  c.restore()
}
function drawRoutes(c,g,ids,view,scale=1){
  for(const {start,nodes} of selectedRoutes(g,ids)){
    if(view&&nodes.length<2&&!nodes[0]?.point)continue
    const project=p=>view?view.project(p.x,p.z):{x:p.x,y:p.z}
    let from=project(start),tags=0
    for(const [i,p] of nodes.entries()){
      if(p.formation){
        // A formation belongs at the preceding stop. It has no map position
        // of its own and must not bend the route on either map.
        if(view&&!from.behind){
          const x=from.x+14+tags++*43,y=from.y
          c.save();c.lineWidth=1.4;c.fillStyle='#102231';c.strokeStyle='#a5ead9'
          c.beginPath();c.roundRect(x,y-10,40,20,5);c.fill();c.stroke()
          c.font='bold 12px system-ui';c.textAlign='center';c.fillStyle=c.strokeStyle
          c.fillText(i+1,x+10,y+4);drawIcon(c,p.formation,x+28,y,17)
          c.restore()
        }
        continue
      }
      tags=0
      const q=project(p),tone=p.point||p.mode==='rescue'?'#80ecb1':p.mode==='attack'?'#ff9b65':'#ffdf96'
      if(!q.behind&&!from.behind){
        c.save();c.lineWidth=1.6*scale;c.strokeStyle=tone;c.setLineDash([5*scale,4*scale])
        c.beginPath();c.moveTo(from.x,from.y);c.lineTo(q.x,q.y);c.stroke();c.setLineDash([])
        c.fillStyle='#102231';c.beginPath();c.arc(q.x,q.y,view?10:3.1*scale,0,Math.PI*2);c.fill();c.stroke()
        if(view){
          c.font='bold 12px system-ui';c.textAlign='center';c.fillStyle=tone
          c.fillText(i+1,q.x,q.y+4)
        }
        c.restore()
      }
      from=q
    }
  }
}
export function controlMinimap(c,g,ids,yaw,markerScale,reports){
  c.save()
  drawRoutes(c,g,ids,null,markerScale)
  for(const f of g.fleches??[])if(visibleFort(g,f)){
    c.save();c.translate(f.x,f.z);c.rotate(-f.angle)
    c.strokeStyle=f.company?tint(f.team):neutral;c.lineWidth=1.4*markerScale
    c.beginPath()
    for(const [x,z] of wallLine(f))c.lineTo(x,z)
    c.stroke();c.restore()
  }
  for(const b of g.redoubts)if(b.hp&&g.canSee(0,b)){
    c.save();c.translate(b.x,b.z);c.rotate(-yaw);c.scale(markerScale,markerScale)
    c.strokeStyle=tint(b.team);c.lineWidth=1.5
    c.fillStyle=b.team?'#53171a':'#103963'
    c.fillRect(-3.3,-3.3,6.6,6.6);c.strokeRect(-3.3,-3.3,6.6,6.6)
    c.restore()
  }
  for(const raw of g.points){
    const p=g.pointStatus(0,raw)
    const star=isVictory(p),radius=flagRadius(p)
    c.save();c.translate(p.x,p.z);c.rotate(-yaw);c.scale(markerScale,markerScale)
    c.beginPath();c.arc(0,0,radius,0,Math.PI*2)
    c.fillStyle=p.owner===null?'#251f17':p.owner?'#6a2115':'#103d68';c.fill()
    c.strokeStyle=p.contested?'#ffbd4d':tint(p.owner);c.lineWidth=star?3:1.7;c.stroke()
    c.strokeStyle='#fff3db';drawIcon(c,p.resource,0,0,star?19:13)
    if(p.progress){
      c.beginPath();c.arc(0,0,radius+1.9,-Math.PI/2,Math.PI*(p.progress*2-.5))
      c.strokeStyle=tint(p.claim);c.lineWidth=2;c.stroke()
    }
    c.restore()
  }
  for(const w of g.wounded)if(w.hp&&(g.map.practice||!w.team)){
    c.fillStyle='#91faba'
    c.fillRect(w.x-2.2,w.z-.68,4.4,1.36);c.fillRect(w.x-.68,w.z-2.2,1.36,4.4)
  }
  const marks=squadMarkers(g,ids,markerScale,reports,performance.now())
  for(const m of marks)if(m.x!==m.mid.x||m.z!==m.mid.z){
    c.lineWidth=1.1*markerScale;c.strokeStyle=tint(m.u.team)+'aa'
    c.beginPath();c.moveTo(m.mid.x,m.mid.z);c.lineTo(m.x,m.z);c.stroke()
  }
  for(const {u,x,z,selected,flash} of marks){
    c.save();c.translate(x,z);c.rotate(-yaw);c.scale(markerScale,markerScale)
    const blink=flash>0&&flash%600<320
    if(flash){
      c.beginPath();c.arc(0,0,12+5*(1-flash%600/600),0,Math.PI*2)
      c.strokeStyle=blink?'#fff9ac':'#ffc764aa';c.lineWidth=2.4;c.stroke()
    }
    c.fillStyle=blink?'#ffcd51':u.team?'#7c251e':u.support?'#13554c':'#104570'
    c.strokeStyle=blink?'#fff8c3':selected?'#ffdb7e':tint(u.team);c.lineWidth=selected?2.6:1.6
    c.beginPath();c.roundRect(-9.5,-9.5,19,19,5);c.fill();c.stroke()
    c.strokeStyle=blink?'#102332':'#fff8e8';drawIcon(c,u.support??roleOf(u),0,0,16)
    c.restore()
  }
  for(const b of g.balloons)if(b&&(g.map.practice||g.canSee(0,b))){
    c.save()
    if(ids.includes(b.id)){
      c.beginPath();c.arc(b.x,b.z,contactRange(b),0,Math.PI*2)
      c.strokeStyle=blue;c.lineWidth=1.45;c.stroke()
      c.setLineDash([4,3]);c.beginPath();c.moveTo(b.x,b.z);c.lineTo(b.goalX,b.goalZ);c.stroke();c.setLineDash([])
    }
    c.translate(b.x,b.z);c.rotate(-yaw);c.scale(markerScale,markerScale)
    c.beginPath();c.arc(0,-2,6,0,Math.PI*2)
    c.fillStyle=b.team?'#a33624':'#186594';c.fill()
    c.strokeStyle=ids.includes(b.id)?'#fff':tint(b.team);c.lineWidth=1.9;c.stroke()
    c.fillStyle=c.strokeStyle;c.fillRect(-2.7,5,5.4,3.5)
    c.restore()
  }
  c.restore()
  return marks
}
