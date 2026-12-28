import {GRENADE,grenadeStatus} from './range-grenade.js'
import {icon,timecode} from './emblems.js'
import {batteryCrew,phaseText,CHARGES} from './battery.js'
import {bayonetCapable,isShooter,squads} from './range-tactics.js'
import {bayonetOptions} from './range-melee.js'
import {underCover} from './cover-geometry.js'

export const roles={
  musketeer:'Мушкетёры',jaeger:'Егеря',grenadier:'Гренадеры',pikeman:'Пикенёры',fieldgun:'Батарея',gunner:'Расчёт',
  hussar:'Гусары',reiter:'Рейтары',cuirassier:'Кирасиры'
}
export const roleOf=u=>u.rangeSquad.split(':')[1]
export const insignia={
  victory:'M12 1.7 15 8.3 22.5 9.1 17 14.2 18.5 21.6 12 17.8 5.5 21.6 7 14.2 1.5 9.1 9 8.3Z',
  stop:'M5 5H19V19H5Z M8 8H16V16H8Z',
  chop:'M4 21 16 3 19 5 7 22Z M15 5Q8 3 5 7L10 13 13 10 M18 7 21 9 19 12 16 10',
  stakes:'M2 12H22 M3 20 11 4 11 8 M11 20 3 4 3 8 M13 20 21 4 21 8 M21 20 13 4 13 8',
  dismantle:'M2 19H22 M8 22 15 9 M15 22 7 9 M12 13V2 M8 6 12 2 16 6',
  fleche:'M9 20H3V5H21V20H15 M6 17V8H18V17 M12 15V2 M9 5L12 2L15 5',
  grape:'M5 19H19L16 13H8Z M10 13L8 8H16L14 13 M4 4H5 M11 2H12 M18 4H19 M5 21V18 M19 21V18',
  hook:'M2 19L9 12 11 13 20 4 22 6 12 16 8 15 4 21Z M14 14V21 M11 21H17 M16 7L19 10',
  escort:'M12 2 21 5V11Q21 18 12 22Q3 18 3 11V5Z M12 18V6 M9 10 12 6 15 10',
  unescort:'M12 2 21 5V11Q21 18 12 22Q3 18 3 11V5Z M9 9 15 15 M15 9 9 15',
  horses:'M5 21H21Q17 17 19 11Q19 5 11 4L8 2L8 6L3 12L4 15L7 15L11 12Q12 15 8 17Z M8 9L9 9 M13 6Q19 10 15 17 M4 11L7 14',
  hussar:'M3 20L8 15Q17 12 21 3Q22 12 10 17L5 22Z M5 13L12 20 M5 16Q1 14 2 18L5 21 M4 9L9 9L13 4L8 5Z',
  reiter:'M3 9H20V12H10L8 16L6 21L2 20L5 13L3 12Z M9 16Q15 18 14 13 M6 9L5 5L10 7 M17 9V12 M14 5L22 5',
  cuirassier:'M8 3L4 5L5 13L8 19L12 22L16 19L19 13L20 5L16 3Q12 8 8 3Z M12 6V20 M5 12L12 16L19 12 M4 5L2 10L5 11 M20 5L22 10L19 11',
  medic:'M9 2H15V9H22V15H15V22H9V15H2V9H9Z',
  evac:'M2 15H20V7Q16 1 5 7V15 M1 11H5 M11 7V13 M8 10H14 M5 19A2 2 0 1 0 9 19A2 2 0 1 0 5 19 M15 19A2 2 0 1 0 19 19A2 2 0 1 0 15 19',
  tow:'M1 6H17L15 14H4Z M16 11H22 M22 9V13 M5 18A3 3 0 1 0 11 18A3 3 0 1 0 5 18 M7 6V3H14V6',
  supply:'M2 7H20V15H2Z M20 12H23 M4 7V3H18V7 M7 9V13 M11 9V13 M15 9V13 M4 18A2.5 2.5 0 1 0 9 18A2.5 2.5 0 1 0 4 18 M13 18A2.5 2.5 0 1 0 18 18A2.5 2.5 0 1 0 13 18',
  hospital:'M2 20 12 3 22 20Z M12 10V16 M9 13H15',
  release:'M2 11H7A4 4 0 0 0 7 3H2 M22 13H17A4 4 0 0 0 17 21H22 M12 2V7 M15 10 19 6 M5 18 9 14 M12 17V22',
  balloon:'M9 17C8 14 4 13 4 8A8 7 0 1 1 20 8C20 13 16 14 15 17ZM11 17Q5 6 12 1Q19 6 13 17 M5 10H19 M10 20H14V22H10Z',
  rush:'M3 6H8L13 12 8 18H3L8 12Z M12 6H17L22 12 17 18H12L17 12Z',
  line:'M2 16H22 M3 10V12 M7.5 10V12 M12 10V12 M16.5 10V12 M21 10V12',
  skirmish:'M3 7h1.5 M10 4h1.5 M18 7h1.5 M7 12h1.5 M15 11h1.5 M3 17h1.5 M11 20h1.5 M19 16h1.5',
  ambush:'M2 12Q12 1 22 12Q12 23 2 12Z M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0 M3 21L21 3',
  horseLine:'M2 18H22 M3 7V9 M7.5 7V9 M12 7V9 M16.5 7V9 M21 7V9 M3 12V14 M7.5 12V14 M12 12V14 M16.5 12V14 M21 12V14',
  tercio:'M4 12V3M2 6 4 3 6 6 M12 12V2M10 5 12 2 14 5 M20 12V3M18 6 20 3 22 6 M4 16H6 M11 16H13 M18 16H20 M4 20H6 M11 20H13 M18 20H20',
  ranks:'M2 8 5 3 8 8 M9 8 12 3 15 8 M16 8 19 3 22 8 M3 13H7 M10 13H14 M17 13H21 M3 19H7 M10 19H14 M17 19H21',
  square:'M5 5H19V19H5Z M9 9H15V15H9Z M12 2V6 M12 18V22 M2 12H6 M18 12H22',
  column:'M6 5H7 M11.5 5H12.5 M17 5H18 M6 10H7 M11.5 10H12.5 M17 10H18 M6 15H7 M11.5 15H12.5 M17 15H18 M6 20H7 M11.5 20H12.5 M17 20H18',
  musketeer:'M3 19 9 13 12 13 18 7 19 8 13 15 10 15 6 22Z M12 13 21 3 M10 11 15 16 M5 4 20 20 M4 7 3 3 7 4 M16 19 19 16',
  jaeger:'M6 17C1 11 7 4 16 4L21 2 20 8C19 15 14 19 6 17ZM3 22 17 7 M10 15 10 10 M13 12 17 12',
  grenadier:'M9 10Q4 11 5 17C6 24 18 24 19 17Q20 11 15 10Z M8 10H16 M10 8Q7 5 11 2L12 5 15 2Q17 6 14 8 M8 15 10 13',
  pikeman:'M3 22 16 9 15 6 22 2 19 10 16 9 M9 20 6 17 M5 12 10 7 12 2 7 5 5 12 M8 9 3 14 M11 13 18 19',
  ball:'M12 4A8 8 0 1 0 12 20A8 8 0 1 0 12 4 M8 10Q9 7 12 7',
  skip:'M2 17Q6 2 11 17Q15 7 18 17Q20 13 22 17 M2 21H22',
  platform:'M2 19H22 M4 16V12H20V16Z M8 12V16 M16 12V16 M6 8V5H18V8 M12 5V8',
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
  grenade:['Бросить три гранаты · G',`Укажите точку в пределах ${GRENADE.range} м. Центр и два фланга. Взрыв через ${String(GRENADE.fuse).replace('.',',')} с после падения. Радиус ${GRENADE.radius} м, до ${GRENADE.damage} урона. Задевает своих! Повторный бросок через ${GRENADE.cooldown} с. ПКМ или Esc отменяет прицеливание.`],
  move:['Марш · M','ЛКМ указывает место. Для разворота зажмите ПКМ на земле и потяните в сторону фронта. ПКМ на укрытии занимает его.'],
  attack:['Атака · R','Укажите место на земле для марша с боем. После боя отряд продолжит путь. Щёлкните по врагу для атаки его отряда.'],
  hold:['Стой · X','Прервать приказ и удерживать позицию. Стрелки продолжают вести огонь.'],
  bayonet:['Примкнуть штыки · B','Мушкетёры и гренадеры, ещё не занятые в рукопашной, переходят в штыковую атаку.'],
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
const health=units=>Math.round(100*units.reduce((n,u)=>n+u.hp,0)/Math.max(1,units.reduce((n,u)=>n+u.maxHp,0)))
export function roster(s){
  const {game:g,ids}=s
  return Object.entries(roles).map(([role,label])=>{
    const members=g.units.filter(u=>!u.parentId&&u.rangeSquad==='0:'+role)
    if(!members.length)return ''
    const gun=members[0].crew?members[0]:null
    const count=gun?batteryCrew(members).length:members.length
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
  const title=single&&u.heavy?'Тяж. мушкетёры':single?roles[u.type==='gunner'?'gunner':role]:leader?roles[roleOf(leader)]+' + пики':'Отряды · '+group.length
  const count=gun?batteryCrew(units).length+'/9':units.length
  const sheltered=units.filter(underCover)
  const guns=units.filter(m=>!m.bayonet&&(isShooter(m)||m.crew))
  const cd=Math.max(0,...guns.map(m=>m.cd))
  let state=units.some(u=>u.rangeAttack)?'Атака':units.some(u=>u.task==='move')?'Марш':sheltered.length?'Укрытие':units.some(u=>u.rangeHold)?'Оборона':'В строю'
  if(gun)state=phaseText(gun)
  else if(single&&u.rushing)state='Рывок'
  else if(single&&u.formation==='tercio')state='Терция'
  else if(single&&u.formation==='square')state='Каре'
  else if(single&&u.formation==='ranks')state='Три шеренги'
  else if(single&&u.formation==='column')state='Колонна'
  else if(single&&u.ambush)state='В засаде'
  else if(single&&u.bayonet)state='Штыки'
  else if(single&&u.silent)state='Без огня'
  else if(single&&isShooter(u)&&cd>.1)state='Зарядка'
  if(units.some(m=>m.rangePatrol))state=units.some(m=>m.rangeAttack)?'Бой в пути':'Марш с боем'
  if(single&&g.map.control&&sheltered.length){
    const inside=sheltered[0].rangeRoom
    state=(inside?'В здании ':'Укрытие ')+sheltered.length+'/'+units.length
  }
  const orders=(single||leader)&&g.map.control&&g.companies.get((leader||u).rangeSquad)?.orders
  const fort=single&&u.fortId&&g.fleches.find(f=>f.id===u.fortId)
  if(fort)state=fort.progress<1?'Строим · '+Math.floor(100*fort.progress)+'%':'Полевой редут'
  if(orders?.[0]?.point)state='Захват №'+orders[0].point
  if(u.holdPosition)state='Держать позицию'
  const tied=single&&units.filter(m=>m.rangeDaggerTarget!=null).length
  if(tied)state='В схватке '+tied+'/'+units.length
  const timer=orders?.length>1?' · ещё '+(orders.length-1):single&&cd>.1&&!gun?' · '+Math.ceil(cd)+' с':''
  const range=single&&guns[0]?.range?guns[0].range+' м':''
  return '<span class="commandSeal">'+mark(role,29)+'</span><div><strong>'+title+'</strong><small>'+state+timer+'</small></div>'+
    '<div class="commandCount">'+count+'<small>'+range+'</small></div><i class="commandHp" style="width:'+health(gun?units.flatMap(m=>m.crew):units)+'%"></i>'
}
export function commandGrid(s,units){
  const button=(cmd,key,label,letter,active=false,help=key,disabled=false)=>
    '<button data-do="'+cmd+'" class="orderTile '+key+'" data-info="range-'+help+'" aria-label="'+rangeActions[help][0]+'" aria-pressed="'+active+'" '+(disabled?'disabled':'')+'>'+
      mark(key,25)+'<kbd>'+letter+'</kbd><span>'+label+'</span></button>'
  const grenade=grenadeStatus(s.game,s.ids)
  const cooldown=Math.ceil(grenade?.remaining??0)
  const throwing=s.mode==='grenade'
  const ability=grenade?'<button data-do="rangeGrenade" class="orderTile grenade" data-info="range-grenade" aria-pressed="'+throwing+'" '+(cooldown?'disabled':'')+'>'+
    mark('grenadier',25)+'<span>'+(throwing?'Отмена':'Гранаты')+'</span><b>'+(cooldown?cooldown+' с':GRENADE.range+' м')+'</b><kbd>G</kbd>'+
    (cooldown?'<i style="width:'+(100*(1-cooldown/GRENADE.cooldown))+'%"></i>':'')+'</button>':''
  const blades=units.filter(u=>bayonetCapable(u)&&!u.rangeRoom&&!u.rangeEnter)
  const options=bayonetOptions(s.game,blades),fixed=options.ready.length>0&&!options.fix
  const silent=units.every(u=>u.silent)
  const immobile=units.every(u=>u.crew)
  if(immobile)return button('attack','attack','Огонь','R',s.mode==='attack')+
    button('stop','hold','Стой','X')+button('rangeSilence','silence',silent?'Огонь':'Без огня','V',silent,silent?'allow':'silence')+
    Object.entries(CHARGES).map(([kind,q])=>'<button class="orderTile" data-do="charge:'+kind+'" title="'+q.description+'" aria-pressed="'+(units[0].battery.charge===kind)+'">'+mark(kind,22)+'<span>'+q.label+'</span></button>').join('')
  const armed=units.some(u=>u.type!=='gunner'&&!u.abandoned)
  const fire=units.some(u=>u.type==='fieldgun'||u.type==='musketeer')
  return button('rangeMove','move','Марш','M',s.mode==='move','move',immobile)+
    button('attack','attack','Атака','R',s.mode==='attack','attack',!armed)+
    button('stop','hold','Стой','X',units.every(u=>u.rangeHold))+
    (blades.length?button('rangeBayonet','bayonet',fixed?'Снять':'Штыки','B',fixed,fixed?'detach':'bayonet',!options.ready.length):
      fire?button('rangeSilence','silence',silent?'Огонь':'Не стрелять','V',silent,silent?'allow':'silence',!armed):'<i></i>')+
    button('rangeRetreat','retreat','Отход','Z',false,'retreat',immobile)+button('focus','focus','Найти','H')+ability
}
