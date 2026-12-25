import {controlHUD} from './control-hud.js'
import {controlMinimap} from './control-view.js'
import {mapTransform} from './control-camera.js'
import {viewFootprint} from './control-lens.js'
import {GRENADE,grenadeStatus} from './range-grenade.js'
import {TEXTURE_MODELS} from './range-review.js'
import {rangeMenu,rangeActions,scoreboard,roster,rangeStatus,commandGrid} from './range-hud.js'
import {inventoryText} from './depot-panel.js'
import {cartPath} from './depot-roads.js'
import {radius,total} from './depots.js'
import {labels} from './economy.js'
import {routeRoad} from './logistics.js'
import {jobStatus,recipe,recipes,active as isActive,trades} from './economy.js'
import {DEFS} from './sim.js'
import {$,prefs,small,player} from './menu.js'
import {clamp} from './map.js'
import {canvas} from './terrain.js'
import {icon,art,raw,campaign,roman,timecode,types,star} from './emblems.js'
const jobs={road:'Мощение дороги',idle:'Ожидает приказа',move:'В пути',attack:'В бою',patrol:'Движение с боем',gather:'Добыча',build:'Строительство',repair:'Ремонт'}
const actions={
  ...Object.fromEntries(Object.entries(rangeActions).map(([k,v])=>['range-'+k,v])),
  depot:['Снабжение','Пути снабжения. Посмотрите запасы, заказы мастерских и стоимость дороги до каждого здания.'],
  crafts:['Хозяйство','Все гражданские постройки и цепочки. Клавиша C.'],
  switch:['Сменить','Переключить продукцию. Прогресс неполного цикла сбросится.'],
  suspend:['Пауза','Приостановить переработку сырья.'],
  resume:['Пуск','Продолжить переработку.'],
  dispatch:['Тушить','Отправить ближайшего свободного крестьянина или отвлечь сборщика.'],
  council:['Совет','Торговля, налоги и указы. Клавиша C.'],
  stop:['Стоп','Прервать текущий приказ или сбросить точку сбора.'],
  attack:['В бой','Выберите цель на карте. Отряд вступит в бой с врагами по пути. Клавиша R.'],
  rally:['Сбор','Щёлкните по местности, чтобы отправлять туда новых бойцов.'],
  halt:['Отмена','Отменить размещение. Клавиша Esc.']
}
const builds=['house','farm','barracks','range','stable','smithy','tower','sawmill','warehouse','road']
const patch=(el,s)=>{if(el._markup!==s){el.innerHTML=s;el._markup=s}}
const name=k=>DEFS[k]?.name||raw[k]||k
const costText=(cost,time)=>'<div class="cost">'+Object.entries(cost).map(([k,n])=>art(k)+n).join('')+(time?icon('clock',15)+Math.ceil(time)+' с':'')+'</div>'
function card(cmd,id,n=0,cls=''){
  const action=actions[id],label=action?.[0]??(id==='upgrade'?'Улучшить':name(id))
  const sym=action?({depot:'freight',crafts:'home',switch:'next',dispatch:'flag',suspend:'pause',resume:'play',council:'crown',rally:'flag',halt:'dismiss'}[id]||id):'upgrade'
  return '<button class="card '+cls+'" data-do="'+cmd+'" data-info="'+id+'" aria-label="'+label+'">'+
   (id==='upgrade'||action?'<div class="symbol">'+icon(sym,32)+'</div>':art(id))+
   '<span>'+label+'</span>'+(n?'<b>'+n+'</b>':'')+'</button>'
}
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
function freight(g){
  if(g.map.version!==2&&!g.depots.length)return ''
  const r=g.map.route,s=g.supply,road=routeRoad(g),loads=s.loads.filter(f=>f.travel>0)
  const n=loads.filter(f=>f.cart).length
  const working=r&&s.open&&g.units.some(u=>g.get(u.targetId)?.remote)
  const goods={}
  for(const f of loads)goods[f.goods]=(goods[f.goods]||0)+f.amount
  const items=Object.entries(goods).map(([k,amount])=>labels[k]+' +'+amount).join(' · ')
  let line=''
  if(r&&!s.open){
    const show=road&&g.units.some(u=>u.targetId===road.id)
    const label=show?'Стройка · '+Math.floor(road.progress*100)+'%':road?'Продолжить тракт':'Проложить тракт · '+g.roadCost(r.x,r.z,r.x2,r.z2).stone+art('stone')
    line='<button data-do="route" class="tract" title="'+(show?'Показать бригаду':'Цена указана в камне. Бригада проложит дорогу и начнёт добычу')+'">'+icon('flag',15)+label+'</button>'
  }else if(r&&!working&&g.nodes.some(t=>t.remote)){
    line='<button data-do="route" class="tract">Отправить сборщиков</button>'
  }
  return '<section class="shipment">'+(r?'<span>'+r.name+' · '+(r.type==='stone'?'камень':'золото')+'</span>':'')+line+
    '<button data-do="freight" title="'+items+'&#10;Сопровождать груз до ратуши. Двиньте карту, чтобы остановить слежение.">'+icon('freight',16)+'В пути · носильщики '+(loads.length-n)+' · повозки '+n+'</button></section>'
}
export class Hud{
  constructor(s){
    this.s=s
    this.base=terrainMap(s.game.map,s.view.land.base)
    const map=$('map'),ratio=s.game.map.control?2:1
    map.width=480*ratio;map.height=420*ratio
    this.context=map.getContext('2d')
    this.context.scale(ratio,ratio)
    this.miniTime=0;this.next=0;this.fold=false;this.tip=null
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
    const tract=g.map.route
    if(tract){
      const r=tract
      c.save();c.strokeStyle='#ffda7a';c.lineWidth=1.6
      c.beginPath();c.arc(r.cx,r.cz,6.1,0,Math.PI*2);c.stroke()
      if(!g.supply.open){c.setLineDash([2.5,2]);c.beginPath();c.moveTo(r.x,r.z);c.lineTo(r.x2,r.z2);c.stroke()}
      c.restore()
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
      if(b&&(e.type==='hall'||(e.type==='tower'&&g.mission===1&&e.team))){
        c.strokeStyle='#fee5ac';c.lineWidth=.76;c.beginPath();c.arc(e.x,e.z,r+2.5,0,Math.PI*2);c.stroke()
      }
    }
    for(const b of g.depots){
      c.strokeStyle='#fffdcd';c.lineWidth=1;c.strokeRect(b.x-3,b.z-3,6,6)
      if(ids.includes(b.id)){c.beginPath();c.arc(b.x,b.z,radius(b),0,Math.PI*2);c.stroke()}
    }
    for(const f of g.supply.loads)if(f.cart&&f.travel>0){
      c.fillStyle='#ffef95';c.strokeStyle='#3c2616';c.lineWidth=.6
      c.fillRect(f.x-1.6,f.z-1.6,3.2,3.2);c.strokeRect(f.x-1.6,f.z-1.6,3.2,3.2)
    }
    if(g.map.range&&this.s.mode==='grenade'){
      const aim=grenadeStatus(g,ids)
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
    const t=$('tip'),{game:g,ids}=this.s
    this.tip=button
    if(!button?.isConnected){t.hidden=true;return}
    if(button.dataset.hint){
      t.textContent=button.dataset.hint;t.hidden=false
      const r=button.getBoundingClientRect()
      t.style.left=clamp(r.left+r.width/2-t.offsetWidth/2,8,innerWidth-t.offsetWidth-8)+'px'
      t.style.bottom=innerHeight-r.top+9+'px'
      return
    }
    const k=button.dataset.info, e=g.get(ids[0])
    let d=DEFS[k],label=name(k),warn=''
    if(k==='road')label='Дорога · за метр'
    if(k==='upgrade'&&e){
      label='Уровень '+roman[e.level+1];d=g.upgradeInfo(e.id)
      if(e.type!=='hall'&&g.halls[0]?.level<=e.level)warn='Требуется ратуша уровня '+roman[e.level+1]
    }
    if(!d&&!actions[k])return
    const a=actions[k]||[label,d.desc],cost=k==='archer'?g.recruitCost(k):d?.cost
    if(k==='archer'&&g.city.stock.bow)a[1]+=' Будет использован готовый лук вместо дерева.'
    const time=d?.time/(d?.kind==='unit'&&e?.kind==='building'?1+.25*(e.level-1):1)
    if(cost&&!warn)warn=g.missing(cost)
    t.innerHTML='<h3>'+a[0]+'</h3>'+a[1]+(cost?costText(cost,time):'')+(warn?'<p>'+warn+'</p>':'')
    const r=button.getBoundingClientRect();t.hidden=false
    t.style.left=clamp(r.left+r.width/2-t.offsetWidth/2,8,innerWidth-t.offsetWidth-8)+'px'
    t.style.bottom=innerHeight-r.top+9+'px'
  }
  update(now,force=false){
    const {game:g,ids,placing,mode,paused,speed,valid,reason}=this.s
    if(force||now>=this.miniTime||g.map.control&&this.mapYaw!==this.s.view.yaw){
      this.map();this.mapYaw=this.s.view.yaw;this.miniTime=now+95
    }
    if(!force&&this.next>now)return
    this.next=now+140
    if(g.map.control){controlHUD(this.s,patch,$,small);return}
    if(g.map.range){this.renderRange();return}
    const selected=ids.map(i=>g.get(i)).filter(Boolean),e=selected[0]
    const active=g.units.filter(q=>!q.team&&q.type==='worker')
    const army=g.pop-active.length, idle=active.filter(u=>u.task==='idle').length
    patch($('resources'),Object.keys(raw).map(k=>'<div title="'+raw[k]+'">'+art(k)+'<span>'+Math.floor(g.res[k])+'</span></div>').join('')+
    '<div title="Население и вместимость'+(g.reserved?' · В очереди '+g.reserved:'')+'">'+icon('people',23)+'<span>'+g.pop+'<small> / '+g.cap+'</small></span></div>')
    patch($('tools'),small('pause',paused?'Продолжить (Пробел)':'Пауза (Пробел)',paused?'play':'pause')+
      '<button data-do="speed" title="Скорость игры">'+speed+'×</button>'+small('audio',prefs.sound?'Выключить звук':'Включить звук',prefs.sound?'sound':'muted')+small('menu','Меню (Esc)','menu'))
    const c=g.city, fire=g.buildings.find(b=>b.fire)
    patch($('civic'),'<div class="metal"><button data-do="city:works" class="cititle">'+icon('crown',17)+'Городской совет <kbd>C</kbd></button>'+
      '<button class="cistats" data-do="city:policy">Довольство <b class="'+(c.mood>=65?'good':c.mood<35?'bad':'')+'">'+c.mood+'</b> · Вера <b>'+Math.floor(c.faith)+'</b></button>'+
      '<button class="cistore" data-do="city:trade">Склад и торговля '+icon('next',13)+'</button></div>'+
      (fire?'<button class="urgent" data-do="locate:'+fire.id+'">Пожар · '+name(fire.type)+'</button>':'')+
      (c.petition?'<button class="petition" data-do="city:news">Прошение · '+Math.ceil(c.petition.until-g.time)+' с</button>':'')+
      (isActive(g,'fair')||isActive(g,'feast')?'<button class="petition" data-do="city:policy">'+(isActive(g,'fair')?'Ярмарка':'Праздник')+' · '+Math.ceil((isActive(g,'fair')?c.timers.fair:c.timers.feast)-g.time)+' с</button>':''))
    patch($('shortcuts'),small('hall','К ратуше (H)','home')+
      '<button data-do="worker" title="Выбрать крестьянина (B)">'+icon('worker')+' '+active.length+(idle?'<em>'+idle+'</em>':'')+'</button>'+
      (g.peace?small('city:news','Городская летопись','book'):'<button data-do="army" title="Выбрать войско (F)">'+icon('swords')+' '+army+'</button>'))
    const header='<button data-do="fold" class="journalHead">'+star+'<h3>'+campaign[g.mission].title+'</h3>'+icon(this.fold?'down':'up',15)+'</button>'
    patch($('journal'),header+(this.fold?'':'<div class="goals">'+g.objectives.map(o=>'<div class="'+(o.done?'done':'')+'">'+(o.done?icon('check',15):'<i></i>')+o.text+'</div>').join('')+
      freight(g)+(g.peace?'<div class="timer">'+icon('clock',15)+'Сбор налога <b>'+timecode(20-Math.floor(g.time)%20)+'</b></div>':'<div class="timer '+(g.nextWave<=25?'red':'')+'">'+icon('flag',15)+'До набега <b>'+timecode(Math.max(0,Math.ceil(g.nextWave)))+'</b></div>')+'</div><div class="helpbar"><button data-do="advisor" title="Слушать совет (V)"><i class="advisor"></i>Советник</button>'+small('wiki','Энциклопедия (F1)','book')+'</div>'))
    const details=placing==='road'?(this.s.anchor?(valid?'Щёлкните для укладки · Камень '+g.roadCost(this.s.anchor.x,this.s.anchor.z,this.s.cursor.x,this.s.cursor.z).stone:reason):'Укажите начало дороги'):placing?(valid?(placing==='warehouse'?'Склад · сбор в радиусе 18 м · для вывоза нужна дорога':'Поставьте здание щелчком мыши'):reason):mode==='attack'?'Укажите цель для движения с боем':mode==='rally'?'Укажите точку сбора':paused?'Пауза · Пробел для продолжения':''
    $('alert').textContent=details;$('alert').hidden=!details
    this.panel(e,selected)
    if(this.tip)this.tooltip(this.tip)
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
  panel(e,sel){
    const {game:g,placing,mode}=this.s
    let cmd='',queue='',subtitle='',title='',portrait='',hp='',hint=''
    if(e){
      const team=e.team===0,unit=e.kind==='unit',many=sel.length>1
      portrait=art(e.type)
      title=many?'Отряд · '+sel.length:name(e.type)
      if(e.maxHp&&!many){
        hp='<div class="life '+(e.team?'enemy':'')+'"><i style="width:'+100*e.hp/e.maxHp+'%"></i></div>'
        subtitle='<span>'+Math.ceil(e.hp)+' / '+e.maxHp+'</span> &nbsp;·&nbsp; '+roman[e.level]+' ур.'
      }
      if(e.kind==='road'){subtitle='Готово · '+Math.floor(e.progress*100)+'%';hint='Бонус скорости +30%. Для возобновления направьте сюда крестьянина.'}else if(e.kind==='node'){
        subtitle='Запас · '+e.amount;hint=e.remote&&!g.supply.open?'Сначала проложите тракт к промыслу через журнал.':'Выберите крестьянина и щёлкните правой кнопкой по ресурсу.'
      }else if(!team){hint='Войска Ральда. Для атаки выберите отряд и щёлкните правой кнопкой по цели.'}
      else if(unit){
        const groups=types.slice(0,4).map(k=>[k,sel.filter(u=>u.type===k).length]).filter(q=>q[1])
        if(many)subtitle=groups.map(([k,n])=>name(k)+' ×'+n).join(' · ')
        if(placing||mode){cmd=card('abort','halt');hint='ПКМ — отмена<br>Тяните ПКМ, чтобы двигать карту.'}
        else if(sel.every(u=>u.type==='worker')){
          cmd=(g.peace?['house','field','pasture','dairy','farm','sawmill','warehouse','road']:builds).map(k=>card('build:'+k,k,0,(g.missing(DEFS[k].cost)?'poor ':'')+(k==='barracks'&&!g.objectives[0].done&&g.mission===0?'target':''))).join('')+(g.peace?card('city:works','crafts',0,'target'):'')
        }else{
          if(many)cmd=groups.map(([k,n])=>card('group:'+k,k,n)).join('')
          cmd+=card('attack','attack')+card('stop','stop')
          hint='ПКМ — приказ<br>R — движение с боем'
        }
      }else if(e.progress<1){
        hint='Строительство · '+Math.floor(e.progress*100)+'%<br>'+(e.builders?'Строителей на площадке · '+e.builders:g.units.some(q=>q.targetId===e.id&&q.task==='build')?'Крестьянин идёт к площадке':'Направьте крестьянина на стройку правой кнопкой.')
      }else{
        const d=DEFS[e.type],up=g.upgradeInfo(e.id)
        cmd=d.train.map(k=>card('train:'+k,k,0,g.missing(g.recruitCost(k))?'poor':'')).join('')
        if(up&&!e.queue.some(j=>j.type==='upgrade'))cmd+=card('upgrade','upgrade',0,(e.type!=='hall'&&g.halls[0]?.level<=e.level)||g.missing(up.cost)?'poor':'')
        if(d.train.length)cmd+=card(mode==='rally'?'abort':'rally',mode==='rally'?'halt':'rally')
        if(e.fire)cmd=card('dispatch:'+e.id,'dispatch')
        else if(recipe(e)){
          if(recipes[e.type].length>1)cmd+=card('switch:'+e.id,'switch')
          cmd+=card('suspend:'+e.id,e.stopped?'resume':'suspend')
        }
        if(!e.fire&&e.type==='warehouse')cmd=card('depot','depot',0,'target')+cmd
        else if(!e.fire&&(trades[e.type]||e.type==='hall'))cmd+=card('city:'+(e.type==='market'?'trade':recipe(e)?'works':'policy'),'council')
        if(e.fire)hint=jobStatus(g,e)
        else if(e.queue.length){
          queue='<div class="queue">'+e.queue.map((j,i)=>'<button data-do="cancel:'+i+'" title="Отменить и вернуть ресурсы">'+(j.type==='upgrade'?icon('upgrade',21):art(j.type))+'<i style="width:'+0+'%"></i></button>').join('')+'</div>'
          hint='Очередь · '+e.queue.length+' / 5'+queue
        }else hint=d.train.length?'Выберите новобранца.<br>ПКМ — точка сбора.':({
          sawmill:'За цикл лесоруба · +'+e.level+' ед. дерева',
          farm:'Доход еды · +'+(1+e.level)+' в секунду',
          tower:'Урон · '+e.damage+' &nbsp; Дальность · '+e.range+' м',
          house:'Вместимость · '+(3+3*e.level),
          smithy:'Урон войска · +'+e.level*10+'%'
        }[e.type]||d.desc)
        if(!e.queue.length&&recipe(e))hint=(e.type==='farm'?('Еда +'+(1+e.level)+'/с<br>'):e.type==='sawmill'?'Лесорубы +'+e.level+'<br>':'')+(e.type==='sawmill'&&!g.peace&&!g.buildings.some(b=>b.type==='joiner')?'Доски для столярни':jobStatus(g,e))
        if(!e.fire&&!e.queue.length&&e.type==='warehouse'){
          hint=jobStatus(g,e)+' · '+radius(e)+' м<br>'+(cartPath(g,e,g.halls[0])?'Ратуша подключена':'Снабжение → дорога к ратуше')
        }else if(!e.fire&&!e.queue.length&&total(e.input))hint=jobStatus(g,e)+'<br>Подвезли · '+inventoryText(e.input)
      }
    }else{
      title=player().name==='Гость'?'Ваши владения':player().name;subtitle='Глава '+roman[g.mission+1];portrait=star
      hint='Левой кнопкой выделяйте отряд рамкой. Правой перетаскивайте карту.'
    }
    const job=sel.length===1&&e?.kind==='unit'?'<small>'+(e.team?'Стража Ральда':e.anim==='attack'||e.focusId?'В бою':jobs[e.task]||'В пути')+'</small>':''
    patch($('panel'),'<div class="identity"><div class="portrait" data-do="focus">'+portrait+'</div><div class="caption"><h3>'+title+'</h3>'+hp+'<div>'+subtitle+'</div>'+job+'</div></div>'+
      (cmd?'<div class="actions">'+cmd+'</div>':'')+(hint?'<div class="hint">'+hint+'</div>':''))
    const bar=$('panel').querySelector('.queue i')
    if(bar&&e?.queue?.length)bar.style.width=100*e.queue[0].progress+'%'
  }
}
