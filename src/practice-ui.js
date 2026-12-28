import {mark} from './range-hud.js'
import {formationBar} from './formation-ui.js'
import {JOBS,MAX_RANK,MAX_COMPANIES,companySize,isSupport,usesSlot,canForm} from './control-rules.js'
import {timecode} from './emblems.js'
import {CONTROL_TILT,frontYaw} from './control-camera.js'

const side=['Синие','Красные']
const labels={...JOBS,fieldgun:{...JOBS.fieldgun,description:'Три 12-фунтовые пушки и девять пушкарей на готовом настиле. Ядро до 64 м. Для смены позиции добавьте буксир.'},balloon:{name:'Шар',description:'Переместить воздушный шар этой армии.'}}
const roles=['musketeer','pikeman','jaeger','grenadier','hussar','reiter','cuirassier','fieldgun','medic','evac','tow','supply','balloon']
const teams=()=>[{groups:{},numbered:new Set()},{groups:{},numbered:new Set()}]

export function initPractice(s){
  s.practice={formation:'line',rank:0,folded:false,teams:teams()}
  practiceSide(s,0)
  practiceCentre(s.view)
}
export function practiceCentre(view){
  const {map}=view
  Object.assign(view,{x:map.width/2,z:map.height/2,span:49,tilt:CONTROL_TILT,yaw:frontYaw(map)})
  view.update()
}
export function practiceSide(s,team){
  s.game.playerTeam=team
  Object.assign(s,s.practice.teams[team],{ids:[],track:null,campPage:false,hover:null,coverPreview:null})
}
export function practiceSpec(s,p,angle){
  const {role,rank,formation}=s.practice
  return {role,rank,formation,x:p?.sky?NaN:p?.x,z:p?.z,angle}
}
export function practiceCommand(s,key,value,abort){
  const {game:g,view,practice:ui}=s
  const team=g.playerTeam
  if(key==='practiceTeam'){
    const pick=s.mode==='placeSquad'
    abort()
    practiceSide(s,Number(value))
    if(pick)s.mode='placeSquad'
  }else if(key==='practicePick'){
    const cancel=s.mode==='placeSquad'&&ui.role===value
    abort()
    s.track=null;s.ids=[];s.campPage=false
    ui.role=value
    if(!canForm(value,ui.formation)||value==='jaeger'&&ui.formation==='line')
      ui.formation=value==='jaeger'?'skirmish':'line'
    if(!cancel)s.mode='placeSquad'
  }else if(key==='practiceRank')ui.rank=Number(value)
  else if(key==='practiceShape')ui.formation=value
  else if(key==='practiceAuto')g.setAuto(team,!g.autoTeams[team])
  else if(key==='practiceFold'){
    abort()
    ui.folded=!ui.folded
  }else if(key==='practiceCentre'){
    abort()
    s.track=s.returnView=null
    practiceCentre(view)
  }else if(['practiceReset','practiceClear','practiceUndo'].includes(key)){
    let layout=g.layout
    if(key==='practiceClear'){
      if(layout.length){ui.saved=layout;layout=[]}
      else layout=ui.saved??[]
    }else if(key==='practiceUndo'){
      const keys=new Set(g.selected(s.ids).map(u=>u.kind==='balloon'?u.id:u.rangeSquad))
      layout=layout.some(o=>keys.has(o.key))?layout.filter(o=>!keys.has(o.key)):layout.slice(0,-1)
    }
    abort()
    g.restart(layout)
    ui.teams=teams()
    practiceSide(s,team)
    s.acc=0;s.paused=true
    view.fx.length=0;view.hits.clear()
    view.land.traces?.reset()
    s.hud.miniTime=0
    ui.folded=false
  }else return false
  s.hud.tooltip(null)
  s.hud.update(performance.now(),true)
  return true
}

export function practiceScore(g){
  const count=team=>g.units.filter(u=>u.team===team&&u.hp>0&&!u.crew&&!u.support).length
  return '<div class="sideBlue" title="Синие в строю">'+mark('swords',17)+count(0)+'</div>'+
    '<div class="rangeTime">'+timecode(g.time)+'</div>'+
    '<div class="sideRed" title="Красные в строю">'+count(1)+mark('swords',17)+'</div>'
}
export function practiceHeading(s){
  const t=s.game.playerTeam
  return '<button class="rangeScenario practiceHeading team'+t+'" data-do="practiceFold" aria-expanded="'+!s.practice.folded+'">'+
    mark('flag',17)+(s.practice.folded?'Отряды · '+side[t]:'Полигон')+mark(s.practice.folded?'down':'up',14)+'</button>'+
    '<button data-do="practiceCentre" title="Вернуть камеру в центр полигона" aria-label="Центр поля">'+mark('focus',18)+'</button>'
}
export function practiceTools(s){
  const {game:g,practice:p}=s
  if(p.folded)return ''
  const t=g.playerTeam,auto=g.autoTeams[t],pick=s.mode==='placeSquad'?p.role:null
  const count=g.deployed(t),empty=!g.layout.length
  const teams=side.map((name,i)=>'<button class="team'+i+'" data-do="practiceTeam:'+i+'" aria-pressed="'+(t===i)+'">'+
    mark('flag',15)+name+'</button>').join('')
  const units=roles.map(role=>{
    const {name,description}=labels[role],support=isSupport(role)||role==='balloon'
    const size=support?'':companySize(role)
    const full=usesSlot(role)&&count>=MAX_COMPANIES
    return '<button class="practiceUnit" data-do="practicePick:'+role+'" aria-pressed="'+(pick===role)+'" '+
      (full?'disabled ':'')+'title="'+(full?'Уберите один отряд пехоты или конницы':description)+'">'+mark(role,18)+
      '<span>'+name+'</span>'+(size?'<small>'+size+'</small>':'')+'</button>'
  }).join('')
  const rank=Array.from({length:MAX_RANK+1},(_,n)=>'<button data-do="practiceRank:'+n+'" aria-pressed="'+(n===p.rank)+'">'+n+'</button>').join('')
  const shape=formationBar([{role:pick,formation:p.formation}],true)
  return '<div class="practiceTools team'+t+'"><div class="practiceTeams">'+teams+'</div>'+
    '<button class="practiceAuto" data-do="practiceAuto" aria-pressed="'+auto+'" title="Боевые отряды сами сближаются с противником. Приказ движения или атаки возвращает ручное управление. С выключенной автоатакой бойцы по-прежнему ведут огонь с места.">'+
    '<i></i>Автоатака · '+(auto?'вкл.':'выкл.')+'<small>'+count+' / '+MAX_COMPANIES+'</small></button>'+
    '<div class="practiceUnits">'+units+'</div>'+shape+
    '<div class="practiceRank" title="Уровень ветеранства нового боевого отряда"><span>Ветеранство</span>'+rank+'</div>'+
    '<div class="practiceActions"><button data-do="practiceReset" title="Вернуть начальные позиции и здоровье всех отрядов" '+(empty?'disabled':'')+'>Повторить</button>'+
    '<button data-do="practiceUndo" title="Вернуть расстановку без выбранного отряда или без последнего добавленного" '+(empty?'disabled':'')+'>Убрать</button>'+
    '<button data-do="practiceClear" '+(empty&&!p.saved?'disabled':'')+'>'+(empty&&p.saved?'Вернуть':'Очистить')+'</button></div>'+
    '<p>'+(pick?'Потяните ЛКМ, чтобы задать фронт.<br>Shift · ещё отряд &nbsp; ПКМ · отмена':'Выберите отряд и укажите место.<br>ЛКМ · выбрать &nbsp; ПКМ · приказ')+'</p></div>'
}
export function practiceHint(s){
  if(s.mode==='placeSquad')return s.practice.plan?.error||side[s.game.playerTeam]+' · '+labels[s.practice.role].name+' · ЛКМ на поле'
  if(s.paused)return s.game.layout.length?'Пауза · Пробел — в бой':'Расставьте отряды обеих сторон'
  return ''
}
