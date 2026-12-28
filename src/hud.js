import {controlHUD,musterTip} from './control-hud.js'
import {controlMinimap} from './control-view.js'
import {mapTransform} from './control-camera.js'
import {viewFootprint} from './control-lens.js'
import {GRENADE,grenadeStatus} from './range-grenade.js'
import {TEXTURE_MODELS} from './range-review.js'
import {rangeMenu,rangeActions,scoreboard,roster,rangeStatus,commandGrid} from './range-hud.js'
import {$,small} from './menu.js'
import {clamp} from './map.js'
import {canvas} from './terrain.js'
import {icon} from './emblems.js'
const patch=(el,s)=>{if(el._markup!==s){el.innerHTML=s;el._markup=s}}
function terrainMap(map,base){
  const c=canvas(480,420),k=2048/(map.width+80),l=2048/(map.height+100)
  c.drawImage(base,40*k,50*l,map.width*k,map.height*l,0,0,480,420)
  c.fillStyle='#77562f43';c.fillRect(0,0,480,420)
  for(let i=0;i<420;i++){
    const z=i*map.height/420,w=map.halfWidth(z)
    c.fillStyle='#2c667f';c.fillRect((map.river(z)-w)*3,i,6*w,1)
  }
  for(const b of map.bridges){
    c.fillStyle='#d5b27a';c.fillRect((b.x-b.half)*3,(b.z-b.r)*3,b.half*6,b.r*6)
  }
  for(const n of map.nodes){
    c.fillStyle={wood:'#24452aaf',stone:'#bdb8ae',gold:'#ffd34e',food:'#a33b1f'}[n.type]
    c.beginPath();c.arc(n.x*480/map.width,n.z*420/map.height,n.radius*4.6,0,Math.PI*2);c.fill()
  }return c.canvas
}
export class Hud{
  constructor(s){
    this.s=s
    this.base=terrainMap(s.game.map,s.view.land.base)
    const map=$('map'),ratio=s.game.map.control?2:1
    map.width=480*ratio;map.height=420*ratio
    this.context=map.getContext('2d')
    this.context.scale(ratio,ratio)
    this.miniTime=0;this.next=0;this.tip=null
    $('flashes').replaceChildren()
  }
  map(){
    const {view:v,game:g,ids}=this.s,c=this.context
    const {width:w,height:h,control}=g.map
    c.save()
    if(control){
      c.fillStyle='#081824';c.fillRect(0,0,480,420)
      const {a,b,tx,ty,scale}=this.transform=mapTransform(g.map,v.yaw)
      c.transform(a,b,-b,a,tx,ty)
      c.beginPath();c.rect(0,0,w,h);c.clip()
      this.markerScale=this.s.mapFull?1:Math.max(1,1.5/scale)
    }else c.scale(480/w,420/h)
    c.drawImage(this.base,0,0,w,h)
    c.fillStyle='#04142065';c.fillRect(0,0,w,h)
    if(control){
      c.strokeStyle='#ceaf78';c.lineWidth=2/this.transform.scale
      c.strokeRect(0,0,w,h)
    }
    if(g.map.range){
      c.fillStyle='#49321c'
      for(const {x,z,w,d,nx=1,nz=0} of g.map.cover){
        const width=Math.max(w,1.25)
        c.save();c.transform(nx,nz,-nz,nx,x,z)
        c.fillRect(-width/2,-d/2,width,d);c.restore()
      }
      for(const b of g.map.houses??[]){
        c.save();c.transform(b.nx,b.nz,-b.nz,b.nx,b.x,b.z)
        c.fillStyle=b.style==='mill'?'#eed695':'#ac6447'
        c.strokeStyle='#361f14';c.lineWidth=1.4
        c.fillRect(-b.w/2,-b.d/2,b.w,b.d);c.strokeRect(-b.w/2,-b.d/2,b.w,b.d)
        c.fillStyle='#623925';c.fillRect(-.65,-b.d/2,1.3,b.d)
        if(b.style==='mill')c.fillRect(-b.w/2,-.65,b.w,1.3)
        c.restore()
      }
    }
    for(const r of g.roads){
      c.strokeStyle='#e7d3a3';c.lineWidth=1.5;c.beginPath();c.moveTo(r.x,r.z);c.lineTo(r.x+(r.x2-r.x)*r.progress,r.z+(r.z2-r.z)*r.progress);c.stroke()
    }
    for(const e of g.nodes)if(e.type!=='wood'&&e.amount>0){
      c.fillStyle={gold:'#fbd65a',stone:'#c8c0b9',food:'#be5745'}[e.type]
      c.fillRect(e.x-1,e.z-1,2.1,2.1)
    }
    if(control&&v.land.veil)c.drawImage(v.land.veil,0,0,w,h)
    for(const e of g.buildings.concat(g.units)){
      const b=e.kind==='building'
      if(control&&!b&&!e.abandoned)continue
      if(e.team&&!v.visible(e)&&!e.known&&!(b&&(e.type==='hall'||e.type==='tower')))continue
      c.fillStyle=e.abandoned?'#ffe2a3':ids.includes(e.id)?'#fff':e.team?'#ff5743':'#4eb3ff'
      c.strokeStyle='#091928';c.lineWidth=.68
      const r=(b?e.radius*(control?1.65:.84):e.abandoned?4:1.55)*(control?this.markerScale:1)
      c.beginPath();if(b)c.rect(e.x-r,e.z-r,r*2,r*2);else c.arc(e.x,e.z,r,0,Math.PI*2)
      c.stroke();c.fill()
      if(b&&e.type==='hall'){
        c.strokeStyle='#fee5ac';c.lineWidth=.76;c.beginPath();c.arc(e.x,e.z,r+2.5,0,Math.PI*2);c.stroke()
      }
    }
    if(this.s.mode==='grenade'){
      const aim=grenadeStatus(g,ids,undefined,g.playerTeam??0)
      if(aim){
        c.beginPath();c.arc(aim.origin.x,aim.origin.z,GRENADE.range,0,Math.PI*2)
        c.fillStyle='#ffd46430';c.strokeStyle='#ffe48b';c.lineWidth=.85;c.fill();c.stroke()
      }
    }
    if(control)this.marks=controlMinimap(c,g,ids,v.yaw,this.markerScale,this.s.reports)
    c.strokeStyle='#fffae5';c.lineWidth=.91
    if(v.lens){
      c.beginPath()
      for(const p of viewFootprint(v))c.lineTo(p.x,p.z)
      c.closePath();c.stroke()
    }else{
      c.translate(v.x,v.z);c.rotate(-v.yaw)
      c.strokeRect(-v.span*v.aspect/2,-v.span*.5/v.sy,v.span*v.aspect,v.span/v.sy)
    }
    c.restore()
  }
  flash(text,alarm=false){
    const p=document.createElement('div')
    p.className=alarm?'alarm':'';p.textContent=text;$('flashes').append(p)
    while($('flashes').childElementCount>3)$('flashes').firstChild.remove()
    setTimeout(()=>p.remove(),alarm?4900:3100)
  }
  tooltip(button){
    const t=$('tip')
    this.tip=button
    if(!button?.isConnected){t.hidden=true;return}
    if(button.dataset.do?.startsWith('muster:')){
      t.innerHTML=musterTip(this.s.game,button.dataset.do.slice(7))
    }else if(button.dataset.hint){
      t.textContent=button.dataset.hint
    }else{
      const key=button.dataset.info
      const info=key?.startsWith('range-')&&rangeActions[key.slice(6)]
      if(!info){t.hidden=true;return}
      t.innerHTML='<h3>'+info[0]+'</h3>'+info[1]
    }
    const r=button.getBoundingClientRect();t.hidden=false
    t.style.left=clamp(r.left+r.width/2-t.offsetWidth/2,8,innerWidth-t.offsetWidth-8)+'px'
    t.style.bottom=innerHeight-r.top+9+'px'
  }
  update(now,force=false){
    const g=this.s.game
    if(force||now>=this.miniTime||g.map.control&&this.mapYaw!==this.s.view.yaw){
      this.map();this.mapYaw=this.s.view.yaw;this.miniTime=now+95
    }
    if(!force&&this.next>now)return
    this.next=now+140
    if(g.map.control){controlHUD(this.s,patch,$,small);return}
    this.renderRange()
  }
  renderRange(){
    const {game:g,ids,paused,speed,mode}=this.s
    if(this.s.review){
      const {wide,mode,textures,team,detail,variant}=this.s.review
      const selected=textures&&TEXTURE_MODELS.find(m=>m.variant===variant)
      const mounted=selected?.type==='rider'
      const drill=mounted?(variant==='reiter'?'Шаг и выстрел':'Шаг и удар'):variant==='veteran'?'Шаг и выпад':'Шаг и залп'
      patch($('resources'),'<div><strong>'+(selected?(selected.title??selected.label):'Сравнение бойцов')+'</strong></div>')
      patch($('journal'),'<div class="rangeJournal'+(textures?' textureReview':'')+'"><h3>Строевой смотр</h3><div class="rangePresets">'+
        TEXTURE_MODELS.map(m=>'<button data-do="'+m.action+'">'+(m===selected?'Все бойцы':m.button)+'</button>').join('')+
        (textures?'<button data-do="rangeDetail">'+(detail?'В полный рост':'Крупный план')+'</button><button data-do="rangeTeam">'+(team?'Синяя форма':'Красная форма')+'</button><button data-do="rangeTurn">Повернуть на 90°</button>':'')+
        '<button data-do="rangeReviewScale">'+(wide?'Рассмотреть вблизи':'Игровой масштаб')+'</button>'+
        (textures&&!wide?'<button data-do="rangeReviewRun" aria-pressed="'+(mode==='run')+'">'+(mounted?(mode==='run'?'Остановить галоп':'Галоп'):(mode==='run'?'Остановить бег':'Бег'))+'</button>':'')+
        '<button data-do="rangeReviewDrill">'+(mode==='drill'?'Остановить показ':drill)+'</button><button data-do="rangeReview">Вернуться в бой</button></div></div>')
      for(const id of ['tools','civic','shortcuts','panel'])patch($(id),'')
      $('alert').hidden=true
      return
    }
    patch($('resources'),scoreboard(g))
    const playback=g.rangeResult?'<button class="rangePlay" data-do="rangeReset">Заново</button>':
      (paused?'<button class="rangePlay" data-do="pause" title="Пробел">'+icon('play',17)+'В бой</button>':small('pause','Пауза (Пробел)','pause'))+
        '<button data-do="speed" title="Скорость игры">'+speed+'×</button>'
    patch($('tools'),playback+small('rangeOverview','Обзор карты','fullscreen')+small('menu','Меню (Esc)','menu'))
    patch($('civic'),'')
    patch($('journal'),rangeMenu(this.s))
    patch($('shortcuts'),g.rangeResult?'':roster(this.s))
    const units=g.rangeResult?[]:g.selected(ids),panel=$('panel')
    if(units.length){
      patch(panel,'<div class="commandStatus"></div><div class="commandGrid"></div>')
      patch(panel.firstElementChild,rangeStatus(this.s,units))
      patch(panel.lastElementChild,commandGrid(this.s,units))
    }else patch(panel,'')
    if(this.tip&&!this.tip.isConnected)this.tooltip(null)
    $('alert').textContent=g.rangeResult||(mode==='grenade'?'Граната · Укажите точку'+(paused?' · Пауза':''):mode==='attack'?'ЛКМ по земле — марш с боем · по врагу — атака':mode==='move'?'Укажите позицию':paused?'Пауза · Пробел':'')
    $('alert').hidden=!$('alert').textContent
  }
}
