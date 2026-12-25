import {GRENADE,grenadeStatus} from './range-grenade.js'
import {icon,timecode} from './emblems.js'
import {livingCrew,crewRate} from './range-crew.js'
import {reloadStage} from './range-reload.js'
import {bayonetCapable,isShooter,squads} from './range-tactics.js'
import {underCover} from './cover-geometry.js'

export const roles={
  musketeer:'Мушкетёры',jaeger:'Егеря',grenadier:'Гренадеры',pikeman:'Пикенёры',fieldgun:'Пушка',gunner:'Расчёт',
  hussar:'Гусары',reiter:'Рейтары',cuirassier:'Кирасиры'
}
export const roleOf=u=>u.rangeSquad.split(':')[1]
export const insignia={
  escort:'M12 2 21 5V11Q21 18 12 22Q3 18 3 11V5Z M12 18V6 M9 10 12 6 15 10',
  unescort:'M12 2 21 5V11Q21 18 12 22Q3 18 3 11V5Z M9 9 15 15 M15 9 9 15',
  horses:'M5 21H21Q17 17 19 11Q19 5 11 4L8 2L8 6L3 12L4 15L7 15L11 12Q12 15 8 17Z M8 9L9 9 M13 6Q19 10 15 17 M4 11L7 14',
  hussar:'M3 20L8 15Q17 12 21 3Q22 12 10 17L5 22Z M5 13L12 20 M5 16Q1 14 2 18L5 21 M4 9L9 9L13 4L8 5Z',
  reiter:'M3 9H20V12H10L8 16L6 21L2 20L5 13L3 12Z M9 16Q15 18 14 13 M6 9L5 5L10 7 M17 9V12 M14 5L22 5',
  cuirassier:'M8 3L4 5L5 13L8 19L12 22L16 19L19 13L20 5L16 3Q12 8 8 3Z M12 6V20 M5 12L12 16L19 12 M4 5L2 10L5 11 M20 5L22 10L19 11',
  medic:'M9 2H15V9H22V15H15V22H9V15H2V9H9Z',
  evac:'M2 15H20V7Q16 1 5 7V15 M1 11H5 M11 7V13 M8 10H14 M5 19A2 2 0 1 0 9 19A2 2 0 1 0 5 19 M15 19A2 2 0 1 0 19 19A2 2 0 1 0 15 19',
  tow:'M1 6H17L15 14H4Z M16 11H22 M22 9V13 M5 18A3 3 0 1 0 11 18A3 3 0 1 0 5 18 M7 6V3H14V6',
  hospital:'M2 20 12 3 22 20Z M12 10V16 M9 13H15',
  release:'M2 11H7A4 4 0 0 0 7 3H2 M22 13H17A4 4 0 0 0 17 21H22 M12 2V7 M15 10 19 6 M5 18 9 14 M12 17V22',
  balloon:'M9 17C8 14 4 13 4 8A8 7 0 1 1 20 8C20 13 16 14 15 17ZM11 17Q5 6 12 1Q19 6 13 17 M5 10H19 M10 20H14V22H10Z',
  rush:'M3 6H8L13 12 8 18H3L8 12Z M12 6H17L22 12 17 18H12L17 12Z',
  line:'M2 16H22 M3 10V12 M7.5 10V12 M12 10V12 M16.5 10V12 M21 10V12',
  horseLine:'M2 18H22 M3 7V9 M7.5 7V9 M12 7V9 M16.5 7V9 M21 7V9 M3 12V14 M7.5 12V14 M12 12V14 M16.5 12V14 M21 12V14',
  ranks:'M2 8 5 3 8 8 M9 8 12 3 15 8 M16 8 19 3 22 8 M3 13H7 M10 13H14 M17 13H21 M3 19H7 M10 19H14 M17 19H21',
  square:'M5 5H19V19H5Z M9 9H15V15H9Z M12 2V6 M12 18V22 M2 12H6 M18 12H22',
  column:'M6 5H7 M11.5 5H12.5 M17 5H18 M6 10H7 M11.5 10H12.5 M17 10H18 M6 15H7 M11.5 15H12.5 M17 15H18 M6 20H7 M11.5 20H12.5 M17 20H18',
  musketeer:'M3 19 9 13 12 13 18 7 19 8 13 15 10 15 6 22Z M12 13 21 3 M10 11 15 16 M5 4 20 20 M4 7 3 3 7 4 M16 19 19 16',
  jaeger:'M6 17C1 11 7 4 16 4L21 2 20 8C19 15 14 19 6 17ZM3 22 17 7 M10 15 10 10 M13 12 17 12',
  grenadier:'M9 10Q4 11 5 17C6 24 18 24 19 17Q20 11 15 10Z M8 10H16 M10 8Q7 5 11 2L12 5 15 2Q17 6 14 8 M8 15 10 13',
  pikeman:'M3 22 16 9 15 6 22 2 19 10 16 9 M9 20 6 17 M5 12 10 7 12 2 7 5 5 12 M8 9 3 14 M11 13 18 19',
  fieldgun:'M3 10 18 4 21 9 13 12 M17 4 20 10 M4 11 2 20 6 20 9 16 M18 16A5.5 5.5 0 1 0 7 16A5.5 5.5 0 1 0 18 16 M12.5 11V21 M7 16H18',
  gunner:'M3 19 18 4 21 7 6 22Z M3 6 6 3 21 18 18 21Z',
  move:'M4 20 18 6 M5 8 21 3 16 19 13 11Z M3 15 7 11 M9 21 13 17',
  bayonet:'M3 21 11 13 10 10 14 14 21 3 17 4 11 11 M7 10 14 17 M6 16 9 19 M2 19 5 22',
  retreat:'M11 4 3 12 11 20V15H14Q19 15 21 21V16Q21 9 14 9H11Z',
  focus:'M3 9V3H9 M15 3H21V9 M21 15V21H15 M9 21H3V15 M16 12A4 4 0 1 1 8 12A4 4 0 1 1 16 12',
  silence:'M5 19 18 6 M17 4 20 7 M9 19 20 8 M3 3 21 21 M16 2 22 8',
  hold:'M12 2 21 5V11Q21 18 12 22Q3 18 3 11V5Z M9 9H15V15H9Z'
}
export const mark=(key,size=27)=>insignia[key]?
  '<svg aria-hidden="true" viewBox="0 0 24 24" width="'+size+'" height="'+size+'" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round"><path d="'+insignia[key]+'"/></svg>':icon(key,size)

export const rangeActions={
  grenade:['Бросить гранату · G',`Укажите точку в пределах ${GRENADE.range} м. Взрыв через ${String(GRENADE.fuse).replace('.',',')} с после падения. Радиус ${GRENADE.radius} м, до ${GRENADE.damage} урона. Задевает своих! Повторный бросок через ${GRENADE.cooldown} с. ПКМ или Esc отменяет прицеливание.`],
  move:['Марш · M','ЛКМ указывает место. Для разворота зажмите ПКМ на земле и потяните в сторону фронта. ПКМ на укрытии занимает его.'],
  attack:['Атака · R','Укажите место на земле для марша с боем. После боя отряд продолжит путь. Щёлкните по врагу для атаки его отряда.'],
  hold:['Стой · X','Прервать приказ и удерживать позицию. Стрелки продолжают вести огонь.'],
  bayonet:['Примкнуть штыки · B','Мушкетёры и гренадеры переходят в ближний бой. Укажите цель для атаки.'],
  detach:['Снять штыки · B','Вернуться к стрельбе.'],
  silence:['Не стрелять · V','Прекратить автоматический огонь до смены режима или приказа атаковать.'],
  allow:['Огонь по готовности · V','Стрелять по противнику в секторе огня.'],
  retreat:['Отход · Z','Вернуться на исходную позицию и развернуться к противнику.'],
  focus:['Найти отряд · H','Переместить камеру к выделенным бойцам.']
}
export const scenarios={battle:'Встречный бой',hill:'Штурм холма',free:'Свободный бой',open:'Открытое поле',fallen:'У дерева',bank:'У вала',defence:'Под огнём',reserve:'Смена в укрытии',continue:'После потерь'}
export function rangeMenu(s){
  const g=s.game
  const head='<button class="rangeScenario" data-do="rangeSettings" aria-expanded="'+!!s.rangeSettings+'">'+icon('flag',18)+scenarios[g.map.scenario]+icon(s.rangeSettings?'up':'down',15)+'</button>'
  if(!s.rangeSettings)return head
  const button=(key,label,on=false)=>'<button data-do="'+key+'" aria-pressed="'+on+'">'+label+'</button>'
  return head+'<div class="rangePresets">'+Object.entries(scenarios).map(([id,label])=>button('rangeStart:'+id,label,g.map.scenario===id)).join('')+
    '</div><div class="rangeOptions">'+button('rangeReset','Начать заново')+button('rangeOverview','Обзор карты')+button('rangeInspect','Осмотр отряда')+
    (g.map.hill?button('rangeHillView','Гребень крупно'):'')+button('rangeReview','Сравнение бойцов')+button('rangeStart:practice','Свободный полигон')+
    (g.map.battle?'':button('rangeEnemy',g.redAdvance?'Остановить красных':'В атаку красными')+button('rangeEnemyRetreat','Отвести красных'))+'</div>'
}
export function scoreboard(g){
  const count=team=>g.units.filter(u=>u.team===team&&!u.abandoned&&(u.type!=='gunner'||u.parentId)).length
  return '<div class="sideBlue" title="Ваше войско">'+icon('shield',20)+count(0)+'</div><div class="rangeTime">'+timecode(Math.floor(g.rangeEndedAt??g.time))+'</div><div class="sideRed" title="Противник">'+count(1)+icon('shield',20)+'</div>'
}
const health=units=>Math.round(100*units.reduce((n,u)=>n+u.hp,0)/units.reduce((n,u)=>n+u.maxHp,0))
export function roster(s){
  const {game:g,ids}=s
  return Object.entries(roles).map(([role,label])=>{
    const members=g.units.filter(u=>!u.parentId&&u.rangeSquad==='0:'+role)
    if(!members.length)return ''
    const gun=members[0].crew?members[0]:null
    const count=gun?livingCrew(gun).length:members.length
    const key=Object.keys(s.groups).find(k=>s.groups[k].includes(members[0].id)&&s.groups[k].length&&s.groups[k].every(id=>!g.get(id)||roleOf(g.get(id))===role))
    return '<button class="company" data-do="rangeSelect:'+role+'" aria-label="'+label+'" title="'+label+(key?' · '+key:'')+'" aria-pressed="'+ids.includes(members[0].id)+'" '+(count?'':'disabled')+'>'+
      '<span class="regiment '+role+'">'+mark(role,25)+'</span><span>'+label+'</span><b>'+count+'</b>'+(key?'<kbd>'+key+'</kbd>':'')+
      '<i style="width:'+health(members)+'%"></i></button>'
  }).join('')
}
export function rangeStatus(s,units){
  const g=s.game,group=squads(units),u=units[0],single=group.length===1
  const gun=single&&u.crew?u:null,role=single?roleOf(u):'swords'
  const leader=group.length===2&&group.find(([m])=>g.companies?.get(m.rangeSquad)?.escortBy)?.[0]
  const title=single?roles[u.type==='gunner'?'gunner':role]:leader?roles[roleOf(leader)]+' + пики':'Отряды · '+group.length
  const count=gun?livingCrew(gun).length+'/3':units.length
  const sheltered=units.filter(underCover)
  const guns=units.filter(m=>!m.bayonet&&(isShooter(m)||m.crew))
  const cd=Math.max(0,...guns.map(m=>m.cd))
  let state=units.some(u=>u.rangeAttack)?'Атака':units.some(u=>u.task==='move')?'Марш':sheltered.length?'Укрытие':units.some(u=>u.rangeHold)?'Оборона':'В строю'
  if(gun)state=gun.abandoned?'Нет расчёта':livingCrew(gun).length===1?'Только с места':reloadStage(gun,g.time).label
  else if(single&&u.rushing)state='Рывок'
  else if(single&&u.formation==='square')state='Каре'
  else if(single&&u.formation==='ranks')state='Три шеренги'
  else if(single&&u.formation==='column')state='Колонна'
  else if(single&&u.bayonet)state='Штыки'
  else if(single&&u.silent)state='Без огня'
  else if(single&&isShooter(u)&&cd>.1)state='Зарядка'
  if(units.some(m=>m.rangePatrol))state=units.some(m=>m.rangeAttack)?'Бой в пути':'Марш с боем'
  if(single&&g.map.control&&sheltered.length){
    const inside=sheltered[0].rangeRoom
    state=(inside?'В здании ':'Укрытие ')+sheltered.length+'/'+units.length
  }
  const orders=(single||leader)&&g.map.control&&g.companies.get((leader||u).rangeSquad)?.orders
  if(orders?.[0]?.point)state='Захват №'+orders[0].point
  const timer=orders?.length>1?' · ещё '+(orders.length-1):single&&cd>.1&&!gun?.abandoned?' · '+Math.ceil(cd/(gun?crewRate(gun):1))+' с':''
  const range=single&&guns[0]?.range?guns[0].range+' м':''
  return '<span class="commandSeal">'+mark(role,29)+'</span><div><strong>'+title+'</strong><small>'+state+timer+'</small></div>'+
    '<div class="commandCount">'+count+'<small>'+range+'</small></div><i class="commandHp" style="width:'+health(gun&&g.map.control?gun.crew:units)+'%"></i>'
}
export function commandGrid(s,units){
  const button=(cmd,key,label,letter,active=false,help=key,disabled=false)=>
    '<button data-do="'+cmd+'" class="orderTile '+key+'" data-info="range-'+help+'" aria-label="'+rangeActions[help][0]+'" aria-pressed="'+active+'" '+(disabled?'disabled':'')+'>'+
      mark(key,25)+'<kbd>'+letter+'</kbd><span>'+label+'</span></button>'
  const grenade=grenadeStatus(s.game,s.ids)
  const cooldown=Math.ceil(grenade?.remaining??0)
  const throwing=s.mode==='grenade'
  const ability=grenade?'<button data-do="rangeGrenade" class="orderTile grenade" data-info="range-grenade" aria-pressed="'+throwing+'" '+(cooldown?'disabled':'')+'>'+
    mark('grenadier',25)+'<span>'+(throwing?'Отмена':'Граната')+'</span><b>'+(cooldown?cooldown+' с':GRENADE.range+' м')+'</b><kbd>G</kbd>'+
    (cooldown?'<i style="width:'+(100*(1-cooldown/GRENADE.cooldown))+'%"></i>':'')+'</button>':''
  const blades=units.filter(u=>bayonetCapable(u)&&!u.rangeRoom&&!u.rangeEnter)
  const fixed=blades.length>0&&blades.every(u=>u.bayonet)
  const silent=units.every(u=>u.silent)
  const immobile=units.every(u=>u.crew&&livingCrew(u).length<2)
  const armed=units.some(u=>u.type!=='gunner'&&!u.abandoned)
  const fire=units.some(u=>u.type==='fieldgun'||u.type==='musketeer')
  return button('rangeMove','move','Марш','M',s.mode==='move','move',immobile)+
    button('attack','attack','Атака','R',s.mode==='attack','attack',!armed)+
    button('stop','hold','Стой','X',units.every(u=>u.rangeHold))+
    (blades.length?button('rangeBayonet','bayonet',fixed?'Снять':'Штыки','B',fixed,fixed?'detach':'bayonet'):
      fire?button('rangeSilence','silence',silent?'Огонь':'Не стрелять','V',silent,silent?'allow':'silence',!armed):'<i></i>')+
    button('rangeRetreat','retreat','Отход','Z',false,'retreat',immobile)+button('focus','focus','Найти','H')+ability
}
