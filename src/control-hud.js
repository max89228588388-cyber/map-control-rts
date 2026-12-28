import {footRole,STAKE_RANK,WOOD_TIME} from './field-stakes.js'
import {practiceHeading,practiceTools,practiceScore,practiceHint} from './practice-ui.js'
import {formationBar,speedBonus,columnPenalty,tercioBonus,roadBonus,cavalryRoadBonus} from './formation-ui.js'
import {ambushError,DETECTION_DISTANCE} from './control-ambush.js'
import {AMBUSH_ACCURACY} from './combat-range.js'
import {RIFLE_RELOAD} from './range-reload.js'
import {fortOf,built,canCrewFort,upgradeInfo,deliveryInfo,LIGHT,BUILD_TIME,TURN_TIME} from './field-forts.js'
import {reserves} from './control-supply.js'
import {roundsPerMan,canRush,HEAVY,GRENADE_LOAD,LIGHT_ROUNDS,SUPPLY_LOAD,SUPPLY_RADIUS,armyCounts,UPKEEP,MIN_MANPOWER,
  usesSlot,VICTORY_SCORE,isVictory,victoryName,scoringTeam,equipmentWait} from './control-rules.js'
import {mark,rangeStatus,roleOf} from './range-hud.js'
import {altKeyLabel,screenButton,screenShortcut} from './fullscreen.js'
import {CONTROL_TILT,aligned,frontYaw} from './control-camera.js'
import {minTilt,tiltDegrees} from './control-lens.js'
import {timecode} from './emblems.js'
import {livingCrew} from './range-crew.js'
import {GUN,CHARGES,batteryCrew,phaseText} from './battery.js'
import {bayonetCapable,isShooter,squads,centre,distance} from './range-tactics.js'
import {bayonetOptions} from './range-melee.js'
import {grenadeStatus} from './range-grenade.js'
import {resourceIcons} from './control-view.js'
import {CART_CAPACITY,LOAD_TIME,reinforcement,restoredRank,rescuePatients} from './control-medical.js'
import {RESOURCES,RECRUITS,SUPPORT,JOBS,RANKS,RANK_BONUS,MAX_RANK,MAX_COMPANIES,AMMO_CAP,CAMP_RADIUS,CAMP_REPAIR_DELAY,CAMP_REPAIR_HP,
  companySize,isCavalry,CAVALRY,CAVALRY_SIZE,RUSH_COOLDOWN,contactRange,FOREST,forestSpeed,amountText,formatCost,repairWait,missing,shotCost} from './control-rules.js'

export const GRID='QWERASDFZXCV'
const titles={
  hospital:'Открыть госпиталь и восстановить отряд из спасённых бойцов.',wagons:'Выбрать все свои повозки.',
  unlimber:'Зажмите ЛКМ в центре площадки, потяните в сторону огня и отпустите. Полный расчёт развернёт орудия за '+GUN.deploy+' с и подготовит настил за '+GUN.prepare+' с.',automatic:'Автоматически забирать раненых в безопасном тылу.',
  unload:'Отвезти раненых в госпиталь и возобновить автоматическую эвакуацию.',
  fly:'ЛКМ укажите место наблюдения. Можно отправить шар правой кнопкой по мини-карте.',
  hover:'Остановить шар над текущей позицией.',recall:'Вернуть шар к лагерю.',
  rangeMove:'Марш без остановки для огня. Укажите место левой кнопкой мыши.',
  attack:'ЛКМ по земле — отправить через атаку. Отряд вступит в бой по пути и продолжит марш, когда угроза минует. ЛКМ по врагу — атаковать его отряд.',
  stop:'Остановить отряд, отменить текущую задачу и очередь приказов.',
  hold:'Удерживать позицию. Бойцы атакуют в пределах досягаемости и не идут в погоню. Повторное нажатие отменяет приказ.',
  chop:'Егеря с III звезды. Укажите деревья. Заготовка занимает от '+WOOD_TIME.chop+' с. Одна связка на бойца. Ход −20%, стрельба без изменений. При отходе связки теряются.',
  stakes:'С III звезды. Зажмите ЛКМ и протяните линию. Одна связка на метр. Строительство от '+WOOD_TIME.stakes+' с. Защита от пуль 7%. Через колья достают только пики. Ядра пробивают бреши.',
  dismantle:'Укажите свои или чужие рогатки. Пехота подойдёт и разберёт непрерывный участок вручную.',
  fortify:'Полевой редут. Зажмите ЛКМ на свободном месте и потяните к противнику. Вход будет сзади. Бесплатно, от '+BUILD_TIME+' с. Новый приказ движения прервёт работу.',
  rangeBayonet:'В линии и колонне примкнуть штыки могут только свободные бойцы. В каре и трёх шеренгах можно примкнуть штыки и в бою.',
  rangeSilence:'Включить или выключить автоматическую стрельбу. Прямой приказ атаковать разрешает огонь.',
  rangeGrenade:'Z или G · залп из трёх гранат на 16 м. Одна в цель, две по бокам. Радиус каждой 3,4 м, взрыв через 1,15 с. Задевает своих. Расход 6 боеприпасов. С III звезды отряд носит два залпа. Между бросками 8 с. Пополнение у штаба и повозки.',
  turnFort:'Выберите длинную или короткую сторону. За '+TURN_TIME+' с гарнизон перенесёт орудия и устроит вход напротив фронта.',
  rangeRetreat:'Отряд бежит в лагерь для лечения и пополнения. При потерях пехота отходит автоматически, когда остаётся 7 бойцов, конница — 3.',
  focus:'Перейти к выделению.', camp:'Штаб и найм · H (Р) или F1. Повторное нажатие H переносит камеру.',
  undoMuster:'Снять последнее задание с полным возвратом ресурсов.',rally:'Укажите точку сбора новых отрядов.',
  clearRally:'Отменить сбор. Новые отряды останутся у штаба.',army:'Выбрать всю армию.'
}
const costLine=(cost,mounted)=>Object.entries(cost).filter(([key])=>!mounted||key!=='horses').map(([k,n])=>mark(resourceIcons[k],12)+amountText(n)).join(' ')
function tiles(rows){
  while(rows.length<GRID.length)rows.push([])
  return rows.map(([cmd,key,label,enabled=true,pressed=false,help=titles[cmd],detail=''],i)=>
    !cmd?'<i></i>':'<button class="orderTile '+key+'" data-do="'+cmd+'" data-grid="'+GRID[i]+'" aria-keyshortcuts="'+GRID[i]+'" aria-label="'+label+' · '+GRID[i]+
    '" aria-pressed="'+pressed+'" data-hint="'+help+'" '+(enabled?'':'aria-disabled="true"')+'>'+
    '<kbd>'+GRID[i]+'</kbd>'+mark(key,detail?19:23)+'<span>'+label+'</span>'+detail+'</button>').join('')
}
function armourTile(g,c,units){
  if(c?.role!=='musketeer'||c.heavy)return []
  const price=units.filter(u=>u.rangeSquad===c.key).length
  const short=g.stock[c.team].armor<price,locked=c.rank<HEAVY.rank
  const tip='С III звезды · нагрудники и морионы. Один комплект на бойца. Урон по отряду −25%, скорость −8%. Отряд навсегда потеряет рывок.'+(short?' Не хватает доспехов.':'')
  return ['heavy','cuirassier','Тяжёлые',!short&&!locked,false,tip,'<small>'+(locked?'★ III':mark(resourceIcons.armor,12)+price)+'</small>']
}
function woodStatus(companies,units){
  const c=companies.find(c=>c.woodwork)??companies.find(c=>c.role==='jaeger'&&c.rank>=STAKE_RANK)
  if(!c)return ''
  const count=units.filter(u=>u.rangeSquad===c.key).length
  const stock=c.role==='jaeger'?'Связки '+(c.branches||0)+'/'+count+(c.branches?' · Ход −20%':''):''
  const w=c.woodwork
  const job=w&&({chop:'Рубка',stakes:'Установка',dismantle:'Демонтаж'})[w.action]
  return '<div class="woodStatus">'+(stock?'<span>'+mark('stakes',15)+stock+'</span>':'')+
    (w?'<b>'+(w.blocked?'Освободите линию':job+' '+Math.floor(w.progress*100)+'%')+'</b><progress max="1" value="'+w.progress+'"></progress>':'')+'</div>'
}
const grenadeInfo=ammo=>ammo.grenades!=null?' · Броски '+ammo.grenades+'/'+ammo.grenadeLimit:''
function grenadeTile(status,ammo,mode){
  if(!status)return []
  const label=status.empty?'Нет гранат':status.remaining?Math.ceil(status.remaining)+' с':'Гранаты'
  return ['rangeGrenade','grenadier',label,status.valid&&ammo>=GRENADE_LOAD,mode==='grenade']
}
// Leave both buttons in the DOM while a battery is being installed.
// Replacing the grid between mouse down and mouse up loses the click.
const artilleryTile=kind=>['armFort:'+kind,kind,LIGHT[kind].name,false,false,'','<small></small>']
function updateArtillery(s,f,button,patch){
  const g=s.game,kind=button.dataset.do.split(':')[1],spec=LIGHT[kind]
  const {parts,cost,error,short}=upgradeInfo(g,f,kind)
  const guns=f.parts.filter(p=>p.weapon===kind&&p.armed)
  const pending=f.parts.some(p=>p.weapon===kind&&p.ordered)
  const status=deliveryInfo(g,f,kind)
  const ready=parts.length>0,installed=!ready&&!pending&&guns.length>0
  const rounds='Заряды '+guns.reduce((sum,p)=>sum+p.rounds,0)+'/'+guns.length*LIGHT_ROUNDS
  const replace=parts.some(p=>p.lost)
  const name=replace?'Заменить ×'+parts.length:spec.name
  const label=button.querySelector('span')
  if(label.textContent!==name)label.textContent=name
  const feedback=ready?error:pending?'Заказ принят. '+status.note:
    f.parts.some(p=>p.weapon===kind&&!p.hp)?'Сначала восстановите вал · W':installed?'Установлено орудий · '+guns.length+'. '+rounds:'Вал разрушен'
  const caption=ready?costLine(cost):pending?status.label:installed?rounds:'Вал разрушен'
  const hint=(replace?spec.name+' · заменить орудий '+parts.length+'. ':'')+(feedback?feedback+'. ':'')+(ready?'Стоимость · '+formatCost(cost)+'. ':'')+
    (kind==='grape'?'Две картечницы прикрывают вход. ':'Четыре гаковницы ведут огонь по фронту. ')+
    'Дальность '+spec.range+' м. На ствол нужен один боец и '+spec.ammo+' ед. пороха за выстрел. Запас '+LIGHT_ROUNDS+' залпов.'+
    (ready?' Доставка из штаба повозкой снабжения.'+(status.blocked?' '+status.note+'.':''):'')
  if(error)button.setAttribute('aria-disabled','true')
  else button.removeAttribute('aria-disabled')
  button.setAttribute('aria-pressed',String(installed))
  button.dataset.state=ready?(error?'blocked':'ready'):pending?(status.blocked?'delayed':'pending'):installed?'armed':'blocked'
  button.dataset.feedback=feedback?spec.name+' · '+feedback:''
  const detail=button.lastElementChild
  detail.classList.toggle('shortage',ready&&!!short.length)
  patch(detail,caption)
  if(button.dataset.hint!==hint){
    button.dataset.hint=hint
    if(s.hud.tip===button)s.hud.tooltip(button)
  }
}
// Keep recruitment costs in resource order and use the same icons as the
// stock bar. Only known job definitions provide markup for this tooltip.
const brief={
  jaeger:'Дальнобойные стрелки. Устраивают засады в лесу и стреляют с 28 м.',
  grenadier:'Стрелки с гранатами и штыками. Могут оборонять редуты.',
  fieldgun:'Три 12-фунтовых орудия и девять пушкарей. Для перевозки нужен буксир.',
  hussar:'Быстрая конница с рывком. Догоняет стрелков, уязвима для пик.',
  reiter:'Конные стрелки в доспехах. Стреляют из пистолетов с 20 м.',
  cuirassier:'Тяжёлая конница с палашами для затяжного ближнего боя.',
  medic:'Четыре санитара лечат бойцов на поле в радиусе 10 м.',
  evac:'Доставляет раненых в госпиталь. До шести человек за рейс.',
  tow:'Перевозит батарею из трёх пушек и готовит орудийные площадки.',
  supply:'Подвозит патроны, гранаты и лёгкие орудия для редутов.'
}
export function musterTip(g,role){
  if(!Object.hasOwn(JOBS,role))return ''
  const job=JOBS[role],stock=g.stock[0]
  const cost=Object.entries(job.cost).map(([k,n])=>{
    const low=stock[k]+1e-7<n
    return '<span data-resource="'+k+'" class="'+(low?'shortage':'')+'" aria-label="'+RESOURCES[k].label+' '+amountText(n)+'">'+
      mark(resourceIcons[k],18)+amountText(n)+'</span>'
  }).join('')
  const error=g.recruitError(0,role)
  return '<div class="hireCost">'+cost+'</div><div class="hireDesc">'+(brief[role]??job.description)+'</div>'+
    (error&&!error.startsWith('Не хватает ресурса')?'<p>'+error+'</p>':'')
}
function musterGrid(g,page){
  const camp=g.camps[0],support=page==='support',mounted=page==='cavalry'
  const jobs=Object.entries(support?SUPPORT:mounted?CAVALRY:RECRUITS).map(([role,job])=>{
    const error=g.recruitError(0,role)
    const tip=job.name
    const detail='<small>'+costLine(job.cost,mounted)+'</small>'
    return ['muster:'+role,role,job.name,!error,false,tip,detail]
  })
  const utility=support?jobs.splice(jobs.findIndex(row=>row[0]==='muster:supply'),1)[0]:
    [camp.rally?'clearRally':'rally','flag',camp.rally?'Снять сбор':'Сбор']
  if(support)jobs.push(['hospital','hospital','Госпиталь'],['wagons','tow','Все повозки',g.units.some(u=>!u.team&&u.support)])
  if(mounted)jobs.push(['horsemen','horses','Все конные',g.army(0).some(a=>a[0].type==='rider'),false,'Выбрать всю свою конницу.'],['army','swords','Войско',!!g.army(0).length])
  return tiles([...jobs.slice(0,3),[],...jobs.slice(3),['undoMuster','dismiss','Отменить',!!camp.queue.length],[],
    utility,['supportPage',support?'swords':'medic',support?'К войскам':'Поддержка',true,support,support?'Вернуться к найму войск.':'Нанять санитаров, эвакуацию, буксир и снабжение.'],
    ['cavalryPage',mounted?'swords':'horses',mounted?'К войскам':'Конница',true,mounted,mounted?'Вернуться к найму войск.':'С 5:00 доступны гусары, рейтары и кирасиры. На отряд нужно 10 лошадей.']])
}
function hospitalPanel(s){
  const g=s.game,side=g.playerTeam??0,h=g.hospitals[side],lost=h.lost
  const pages=Math.max(1,Math.ceil(lost.length/6)),page=Math.min(s.wardPage??0,pages-1)
  const atLimit=g.slotsUsed(side)>=MAX_COMPANIES
  const jobs=lost.slice(page*6,page*6+6).map(c=>{
    const full=atLimit&&usesSlot(c.role)
    const {ready,treating,riding}=reinforcement(g,c,0)
    const name=c.role==='fieldgun'?'Расчёт':JOBS[c.role].name
    const number=c.key.split(':').at(-1),rank=c.rank+' → '+restoredRank(c)+' ★'
    const status=ready?'Готовы '+ready:treating?'Лечатся '+treating:riding?'В пути '+riding:'На поле'
    const reason=full?'Нужен свободный боевой слот.':!ready?'Сначала эвакуируйте и вылечите бойца.':
      'Восстановить отряд из выздоровевших бесплатно. Дальнейшее пополнение в лагере по обычным правилам.'
    const tip=name+' №'+number+' · '+status+' · Ветеранство '+rank+'. '+reason+
      (c.role==='fieldgun'?' Расчёту потребуется брошенная батарея.':'')
    return ['restore:'+encodeURIComponent(c.key),c.role,name,ready&&!full,false,tip,
      '<small>'+(ready?ready+' · '+rank:status)+'</small>']
  })
  while(jobs.length<6)jobs.push([])
  jobs.splice(3,0,[])
  jobs.push([],page?['wardPrev','focus','Назад',true,false,'Предыдущая страница.']:[],
    ['backSupport','medic','Поддержка',true,false,'Вернуться к найму поддержки.'],
    page+1<pages?['wardNext','focus','Далее',true,false,'Следующая страница.']:['camp','home','Штаб'])
  const help=!lost.length?'Пока нет отрядов для восстановления':atLimit&&lost.every(c=>usesSlot(c.role))?'Нужен свободный боевой слот':'Выберите отряд для восстановления'
  return '<div class="controlSummary"><div class="commandStatus"><span class="commandSeal">'+mark('hospital',24)+'</span>'+
    '<div><strong>Госпиталь'+(pages>1?' · '+(page+1)+'/'+pages:'')+'</strong><small>Лечатся '+h.beds.length+' · Ждут отряд '+h.reserve.length+
    '</small></div></div><div class="unitDetail">'+help+'<br>Возврат бесплатно · −2 ★ при разгроме</div></div>'+
    '<div class="commandGrid">'+tiles(jobs)+'</div>'
}
function supportPanel(s,u,count){
  const {game:g,mode}=s,side=g.playerTeam??0,h=g.hospitals[side],tow=u.support==='tow',evac=u.support==='evac'
  const job=SUPPORT[u.support],working=u.staff?.filter(m=>m.treating).length??0
  const autoCare=working?'Авто · перевязка':u.jobId?'Авто · к отряду':'Авто · ожидание'
  const supply=u.support==='supply'
  const queue=evac&&g.companies.get(u.rangeSquad)?.orders
  const rescue=queue?.[0]?.mode==='rescue'
  const left=rescue&&rescuePatients(g,side,queue[0]).length
  const mission=({kit:'Везём орудия',travel:'Везём патроны',depot:'За грузом в штаб',unload:'Разгрузка',unsafe:'Путь под огнём',idle:'Ожидание'})[u.stage]
  const train=tow&&u.towing?g.guns.filter(m=>m.towedBy===u.id):null
  const crew=train?batteryCrew(train).length:null
  const coupling=tow&&u.mode==='hitch'&&u.loading?g.get(u.jobId):null
  const seconds=coupling?Math.ceil((GUN.hitch-u.loading)/(coupling.battery.hitchRate??.5)):0
  const state=tow&&mode==='unlimber'?'ЛКМ · потяните к фронту':tow&&u.mode==='deliver'?'Расстановка орудий':tow&&u.site&&u.towing?'К позиции':tow&&u.mode==='pad'?(u.loading?'Стелют настил':'К площадке'):tow&&u.loading?'Сцепка · '+seconds+' с':evac&&mode==='assist'?'ЛКМ · обведите раненых':u.evading?'Уход из-под огня':supply&&['auto','supply'].includes(u.mode)?(u.mode==='auto'?'Авто · ':'')+mission:u.loading?'Погрузка':
    u.orderly?(u.orderly.leading?'Выводим раненого':'Санитар идёт за раненым'):u.towing?(crew?'На сцепке · '+crew+'/'+companySize('fieldgun'):'Пушки без расчёта'):
    u.mode==='rescue'?(u.stage==='unsafe'?'Ждём · под огнём':u.stage==='waiting'?'Ждём свободный путь':'Сбор в зоне'):
    ({move:'Марш',home:evac?'В госпиталь':'В лагерь',auto:u.staff?autoCare:u.jobId?'За ранеными':'Автосбор · в тылу',pickup:'Ручная эвакуация',
      escort:'Сопровождение',hitch:'К орудию',hold:evac?'Автосбор выключен':'На позиции'})[u.mode]
  const extra=supply?'Груз '+u.load+'/'+SUPPLY_LOAD+' · Радиус '+SUPPLY_RADIUS+' м'+(u.kit?' · Орудия':'')+(u.onTrack?' · Дорога':''):
    evac?'В повозке '+u.cargo+'/'+CART_CAPACITY+(rescue?' · Осталось '+left+(queue.length>1?' · Ещё '+(queue.length-1):''):
      ' · Лечатся '+h.beds.length+' · Ждут '+h.reserve.length)+
    (u.loading?'<progress max="'+LOAD_TIME+'" value="'+u.loading+'"></progress>':''):
    tow?(u.loading?'<progress max="'+(u.mode==='pad'?GUN.prepare:GUN.hitch)+'" value="'+u.loading+'"></progress>':
        crew===0&&mode!=='unlimber'?'R · в лагерь за расчётом　 Z · разложить':
        u.towing||u.mode==='hitch'?'ПКМ · марш　 Z · разложить пушки':'ПКМ по своей или брошенной батарее'):
      'Перевязывают '+working+'/4 · Радиус 10 м'
  const title='<div class="commandStatus"><span class="commandSeal">'+mark(u.support,23)+'</span><div><strong>'+
    job.name+(count>1?' × '+count:'')+'</strong><small>'+state+'</small></div><div class="commandCount">'+Math.ceil(u.hp)+
    '<small>из '+u.maxHp+'</small></div><i class="commandHp" style="width:'+100*u.hp/u.maxHp+'%"></i></div>'+
    '<div class="unitDetail" data-hint="'+job.description+'">'+extra+'</div>'
  const commands=tiles([
    ['rangeMove','move','Марш',true,mode==='move'],
    ['assist',u.support,supply?'Снабдить':tow?'Сцепить':evac?'Забрать':'Сопровожд.',!u.towing,mode==='assist',job.description],
    evac?['unload','hospital','Доставить',!!g.camps[side].hp]:['focus','focus','Найти'],
    ['rangeRetreat','retreat','В лагерь',!!g.camps[side].hp,false,'Вернуться к штабу.'],
    [],['stop','stop','Стоп',true,u.mode==='hold',evac?'Остановить и выключить автосбор.':'Остановить повозку.'],[],[],
    supply?['automatic','supply','Авто',true,u.mode==='auto',job.description]:
    evac?['automatic','evac','Автосбор',true,!!u.autoCollect,'После заданий игрока повозка продолжит автосбор. Нажмите, чтобы сразу вернуться к нему. S выключает автосбор.']:tow?['unlimber','release','Разложить',!!u.towing||u.mode==='hitch',mode==='unlimber']:
      ['automatic','medic','Авто',true,u.mode==='auto','Ехать к ближайшему отряду с ранеными и лечить его. Избегать огня. Повторное нажатие или ручной приказ выключает режим.'],
    evac?['focus','focus','Найти']:tow?['pad','platform','Настил',!u.towing&&u.mode!=='hitch',mode==='pad'||u.mode==='pad','Укажите место ЛКМ и потяните к фронту. Буксир подготовит настил за '+GUN.prepare+' с. Привезённая сюда батарея развернётся за '+GUN.deploy+' с.']:[],['camp','home','Штаб',g.camps[side].hp>0]
  ])
  return '<div class="controlSummary">'+title+'</div><div class="commandGrid">'+commands+'</div>'
}
function orders(s,units,companies){
  const {game:g,mode}=s,side=g.playerTeam??0,ready=units.filter(u=>!u.retreating)
  const leads=companies.filter(c=>!c.escortFor),single=leads.length===1?leads[0]:null
  const f=fortOf(g,single),heavy=armourTile(g,single,ready)
  const retreat=['rangeRetreat','retreat','Отступить',ready.length&&g.camps[side].hp>0]
  const stop=['stop','stop','Стоп',ready.length]
  const detach=['unescort','unescort','Снять',true,true,'Снять охрану. Пикенёры останутся выделены, стрелки продолжат выполнять свой приказ.']
  if(f){
    const work=!built(f)||!!f.work,crew=canCrewFort(single.role)
    const damaged=f.parts.filter(p=>p.hp<p.maxHp).length
    const silent=ready.every(u=>u.silent||u.bayonet||u.type==='pikeman')
    return tiles([
      ['rangeMove','move','Выйти',true,mode==='move','Укажите место для выхода. Готовый редут останется на карте.'],
      crew?['repairFort','fleche','Ремонт',!work&&!!damaged,!!f.work?.indices,damaged?'Восстановить повреждённые валы · '+damaged+'. Работы бесплатны. Выбитые орудия заказываются отдельно.':'Все валы целы.']:[],
      crew?['turnFort','compass','Фронт',!work,mode==='turnFort'||f.work?.kind==='turn']:single.escortBy?detach:[],retreat,
      ['attack','attack','Атака',!work,mode==='attack','Сосредоточить огонь по врагу, оставаясь в редуте.'],
      ['stop','stop',work?'Отменить':'Стоп',true,false,work?'Отменить работы.':'Снять приоритет цели.'],
      ['hold','hold','Держать',false,true,'Гарнизон уже удерживает позицию.'],
      ['rangeSilence','silence',silent?'Огонь':'Не стрелять',!work,silent],
      single.role==='grenadier'?grenadeTile(grenadeStatus(g,s.ids,undefined,side),g.stock[side].ammo,mode):[],
      crew?artilleryTile('grape'):[],crew?artilleryTile('hook'):[],heavy
    ])
  }
  if(units.every(u=>u.type==='gunner'||u.support))return tiles([
    ['rangeMove','move','Марш',!!ready.length,mode==='move'],[],['focus','focus','Найти'],retreat,[],stop
  ])
  if(ready[0]?.towedBy&&ready.every(u=>u.towedBy===ready[0].towedBy))return tiles([['unlimber','release','Разложить',true,mode==='unlimber'],['company:'+ready[0].towedBy,'tow','Буксир',true,false,'Выбрать буксир.'],[],['rangeRetreat','retreat','Отход',!!g.camps[side].hp,false,'Расчёт уходит пешком. Буксир продолжит перевозить пустые орудия.']])
  if(ready.length&&ready.every(u=>u.battery)){
    const b=ready[0].battery,free=ready.every(u=>u.battery.phase!=='hitch'&&!u.towedBy)
    const cancel=ready.some(u=>u.battery.phase==='prepare'||u.battery.phase==='deploy'&&u.battery.autoPrep&&!u.battery.platform)
    const tow=g.units.filter(u=>u.support==='tow'&&u.team===side&&u.hp>0&&!u.towing&&!['hitch','pad'].includes(u.mode))
      .sort((a,b)=>distance(a,ready[0])-distance(b,ready[0]))[0]
    return tiles([
      ['face','compass','Повернуть',free,mode==='face','ЛКМ укажите направление. Жёлтый сектор показывает текущий обстрел, голубой — новый. Разворот свыше 10° выводит колёса с настила. В тесноте и на склонах разворот ограничен.'],
      ['platform','platform',cancel?'Без настила':'Настил',free&&ready.some(u=>!u.battery.platform),cancel,
        cancel?'Остановить работы и открыть огонь с грунта. После выстрелов прицел сбивается, поворот вдвое медленнее.':'Уложить настил под колёса за '+GUN.prepare+' с. Потери замедляют работы.'],
      ['callTow','tow','Буксир',free&&!!tow&&!!single,false,tow?'Подозвать ближайший свободный буксир и выбрать его. ПКМ задаёт маршрут, Z разворачивает батарею.':'Наймите буксир в штабе или освободите занятый.'],
      ['rangeRetreat','retreat','Отход',!!g.camps[side].hp,false,'Пушкари уйдут пешком. Брошенные орудия может забрать любая сторона.'],
      ['attack','attack','Огонь',free,mode==='attack','ЛКМ по цели или участку земли. Расчёт пристреляется за три выстрела. Учитывайте риск задеть своих.'],
      stop,['hold','hold','Держать',free,ready[0].holdPosition,'Автоматический огонь только без большого разворота.'],
      ['rangeSilence','silence',ready[0].silent?'Разрешить':'Без огня',free,ready[0].silent],
      ...Object.entries(CHARGES).map(([kind,q])=>['charge:'+kind,kind,q.label,free,b.charge===kind,q.description+' Дальность '+q.range+' м. На выстрел '+shotCost(ready[0])+' боеприпасов.']),
      ['focus','focus','Найти',true,false,'Переместить камеру к батарее.']
    ])
  }
  const blades=bayonetOptions(g,ready),fixed=blades.ready.length>0&&!blades.fix
  const fire=ready.filter(u=>u.crew||isShooter(u)),silent=fire.length&&fire.every(u=>u.silent)
  const grenade=grenadeStatus(g,s.ids,undefined,side),canMove=ready.some(u=>!u.crew)
  const pair=units.some(u=>g.companies.get(u.rangeSquad)?.escortFor)&&squads(units).length===2
  const pike=companies.length===1&&companies[0].role==='pikeman'
  const runners=companies.filter(c=>canRush(c)&&!(c.escortFor&&grenade))
  const wait=runners.length?Math.max(0,Math.ceil(Math.min(...runners.map(c=>c.readyAt-g.time)))):0
  const active=Math.ceil(Math.max(0,...runners.map(c=>c.rushUntil-g.time)))
  const rush=['rush','rush',active>0?'Бег '+active+' с':wait?wait+' с':'Рывок',!wait,active>0,
    'Пикенёры ускоряются в 2,2 раза на 6 с, мушкетёры на 3,5 с. Гусары ускоряются в 1,75 раза на 3,5 с. Повтор через '+RUSH_COOLDOWN+' с. При атаке срабатывает само в зоне огня цели.']
  const ranger=single?.role==='jaeger',veteran=ranger&&single.rank>=STAKE_RANK
  const rifles=ranger?ready.filter(u=>u.rangeSquad===single.key):[]
  const hidden=!!rifles[0]?.ambush,reason=ranger&&ambushError(g,rifles)
  const ambush=['ambush','ambush',hidden?'Выйти':'Засада',!reason,hidden,
    (reason?reason+'. ':hidden?'Повторное нажатие отменяет засаду. ':'Егеря встанут на одно колено и скроются в лесу. ')+
    'ПКМ по цели в радиусе огня или F для свободной стрельбы. Первый выстрел каждого стрелка получает до +'+
    Math.round(100*AMBUSH_ACCURACY)+' п. п. точности. Выстрел, движение или враг в '+DETECTION_DISTANCE+' м раскрывают отряд.']
  const load=single?.branches||0,held=ready.length>0&&ready.every(u=>u.holdPosition)
  const chop=['chop','chop','Рубить',veteran&&load<ready.filter(u=>u.rangeSquad===single.key).length,mode==='chop'||single?.woodwork?.action==='chop',titles.chop,veteran?'':'<small>★ III</small>']
  const build=['stakes','stakes','Рогатки',veteran&&!!load,mode==='stakes'||single?.woodwork?.action==='stakes',titles.stakes,'<small>'+(veteran?load+' м':'★ III')+'</small>']
  const escort=['escort','escort','Охрана',true,mode==='escort','Укажите стрелков. Пикенёры прикроют фланги и перехватят рукопашников.']
  const bayonet=['rangeBayonet','bayonet',fixed?'Снять':'Штыки',!!blades.ready.length,fixed,
    (blades.blocked?'В рукопашной занято '+blades.blocked+'. ':'')+titles.rangeBayonet]
  return tiles([
    ['rangeMove','move','Марш',canMove,mode==='move'],
    footRole(single?.role)?['dismantle','dismantle','Демонтаж',true,mode==='dismantle'||single.woodwork?.action==='dismantle']:[],
    pair?detach:['focus','focus','Найти'],retreat,
    ['attack','attack','Атака',ready.length,mode==='attack'],stop,
    ['hold','hold','Держать',ready.length,held],
    fire.length?['rangeSilence','silence',silent?'Огонь':'Не стрелять',true,!!silent]:[],
    ranger?ambush:runners.length?rush:pike&&single?.formation==='tercio'?
      ['rush','rush','Рывок',false,false,'В терции рывок недоступен. Y возвращает линию.']:grenadeTile(grenade,g.stock[side].ammo,mode),
    ranger?chop:pike?escort:single?.role==='musketeer'?['fortify','fleche','Редут',true,mode==='fortify']:[],
    ranger?build:ready.some(bayonetCapable)?bayonet:[],heavy
  ])
}
function manpowerHint(g,rate){
  const counts=armyCounts(g.companies.values(),0)
  const row=(key,name)=>{
    const n=counts[key],price=UPKEEP[key]
    return '<span>'+name+'</span><span>'+n+' × '+price+'</span><b>'+(n?'−'+n*price:'0')+'</b>'
  }
  return '<span class="upkeepHint metal"><strong>Люди в минуту</strong><b>+'+rate+'</b>'+
    '<span>Базовый приток</span><span></span><b>+'+RESOURCES.men.rate+'</b>'+
    row('troops','Пехота и конница')+row('guns','Пушки')+row('carts','Поддержка')+
    '<span class="upkeepFloor">'+(rate===MIN_MANPOWER?'Действует минимум':'Минимальный приток')+' · +'+MIN_MANPOWER+'/мин</span></span>'
}
function resources(g){
  const rates=g.rates(0)
  return Object.entries(RESOURCES).map(([k,r])=>{
    const scale=k==='firearms'?2:1
    const stock=Math.floor(g.stock[0][k]*scale+1e-7)/scale
    const base=r.until&&g.time+1e-7<r.until?'+'+amountText(r.opening)+' до '+timecode(r.until)+', затем +'+amountText(r.rate):'+'+amountText(r.rate)
    const wait=r.until?equipmentWait(k,g.stock[0][k],rates[k],g.time):0
    const hint=r.label+' · +'+amountText(rates[k])+'/мин. База '+base+', точка +'+amountText(r.bonus)+' в минуту.'+
      (k==='ammo'?' Запас до '+AMMO_CAP+'. Пуля стоит 1, бросок трёх гранат 6, ядро 8.':'')+(k==='guns'?' Для следующей батареи нужно 100. Наём с 10:00.':'')+
      (k==='horses'?' 10 на конный отряд, 1 на санитаров, 2 на эвакуацию или снабжение, 4 на буксир. Найм конницы с 5:00.':'')+
      (wait?' При текущем доходе запас для найма будет готов через '+timecode(wait)+'.':'')
    return '<div '+(k==='men'?'aria-label="'+r.label+'"':'title="'+hint+'"')+' class="stock '+(k==='ammo'&&stock<8?'low':'')+'">'+mark(resourceIcons[k],22)+
      '<span><small>'+r.short+'</small><b>'+amountText(stock)+'</b> <em>+'+amountText(rates[k])+'</em></span>'+
      (k==='men'?manpowerHint(g,rates.men):'')+'</div>'
  }).join('')+'<div class="rangeTime">'+timecode(g.time)+'</div>'
}
// Add a row before the grid gets wider than tall by more than one card.
// A pair of support wagons already fits neatly in a single column.
function rosterGroup(title,cards){
  const singleRow=title==='Поддержка'?1:3
  let rows=cards.length>singleRow?2:1
  while(rows>1&&cards.length>rows*(rows+1))rows++
  const columns=Math.max(1,Math.ceil(cards.length/rows))
  const density=rows>2?' compact dense':rows>1?' compact':''
  return '<div class="rosterGroup'+density+'" role="group" aria-label="'+title+'" style="--columns:'+columns+'">'+
    '<div class="rosterTitle">'+title+'</div><div class="rosterCards">'+cards.join('')+'</div></div>'
}
export function roster(s){
  const {game:g}=s,side=g.playerTeam??0
  const team=g.army(side,true),button=g.camps[side].hp>0?'<button class="company" data-do="camp" title="Штаб · H (Р) или F1. На Mac также Fn + F1" aria-pressed="'+s.ids.includes(g.camps[side].id)+'"><kbd>H</kbd>'+
    mark('home',24)+'<span>Штаб</span><b>'+g.camps[side].queue.length+'</b></button>':''
  const b=g.balloons[side]
  const air='<button class="company" data-do="balloon" aria-pressed="'+s.ids.includes(b.id)+'" title="Воздушный шар · F2. Двойной щелчок — перейти к шару. ПКМ — лететь к цели"><kbd>F2</kbd>'+
    mark('balloon',22)+'<span>Шар</span></button>'
  const sections={'Пехота':[],'Конница':[],'Артиллерия':[],'Поддержка':[]}
  for(const group of team){
    const u=group[0],men=u.crew?batteryCrew(group):group,role=roleOf(u)
    const hp=men.reduce((n,m)=>n+m.hp/m.maxHp,0)/(u.support?1:companySize(role))
    const key=Object.keys(s.groups).find(k=>s.groups[k].some(id=>g.get(id)?.rangeSquad===u.rangeSquad))
    const label=u.heavy?'Тяж. мушк.':u.type==='gunner'?'Расчёт':JOBS[role].name
    const company=g.companies.get(u.rangeSquad)
    const partner=g.companies.get(company?.escortFor??company?.escortBy)
    const link=partner?' · '+(company.escortFor?'Охраняет':'Под охраной')+' · '+JOBS[partner.role].name:''
    const section=u.support?'Поддержка':isCavalry(role)?'Конница':role==='fieldgun'||u.type==='gunner'?'Артиллерия':'Пехота'
    const ammo=reserves(g,group),low=ammo.ratio<=.3
    const info=ammo.capacity?' · Патроны '+ammo.cartridges+'/'+ammo.capacity+grenadeInfo(ammo):''
    sections[section].push('<button class="company'+(low?' lowRounds':'')+(u.support?' cart':'')+'" data-do="company:'+u.id+'" title="'+label+link+info+' · Двойной щелчок — перейти к отряду'+(u.support?' · поддержка':' · ветеранство '+u.rank+' из '+MAX_RANK)+
      '" aria-label="'+label+'" aria-pressed="'+s.ids.includes(u.id)+'"><span class="regiment '+role+'">'+mark(role,22)+'</span>'+
      '<span>'+(u.retreating?'Отход':u.support==='evac'?'Эвак.':label)+'</span><kbd>'+ (key??'')+'</kbd><b>'+(u.support?(u.support==='evac'?u.cargo:''):men.length)+'</b>'+
      '<strong>'+(low?'! ':partner?mark('escort',12):'')+'★'.repeat(u.rank??0)+'</strong><i style="width:'+100*hp+'%"></i></button>')
  }
  const quick='<div class="rosterQuick">'+button+air+'</div>'
  return quick+Object.entries(sections).map(([title,cards])=>rosterGroup(title,cards)).join('')
}
const loss=factor=>'−'+Math.round((1-factor)*100)+'%'
function woodsInfo(g,units){
  const inside=units.filter(u=>g.inForest(u))
  if(!inside.length)return ''
  const pace=forestSpeed(inside[0]),same=inside.every(u=>forestSpeed(u)===pace)
  const speed=!same?'':pace===1?' · Полный ход':' · Скорость '+loss(pace)
  const count=units.length===1?'': ' '+inside.length+'/'+units.length
  const help='В лесу урон от пуль '+loss(FOREST.bullet)+', дальность обнаружения '+loss(FOREST.detection)+
    '. Пехота движется на 15% медленнее, пушки на 50%. Конница заходит только на опушку и замедляется там на 35%. Егеря идут без замедления. Дальность стрельбы прежняя.'
  return '<div class="woodsInfo" data-hint="'+help+'">Лес'+count+' · Пули '+loss(FOREST.bullet)+speed+'</div>'
}
function detail(g,units){
  const side=g.playerTeam??0
  if(units.every(u=>u.support))return '<div class="unitDetail">'+Object.entries(SUPPORT).map(([key,job])=>
    job.name+' × '+units.filter(u=>u.support===key).length).join(' · ')+'</div>'
  const woods=woodsInfo(g,units)
  const guards=units.filter(u=>g.companies.get(u.rangeSquad)?.escortFor)
  if(guards.length&&squads(units).length===2){
    const c=g.companies.get(guards[0].rangeSquad),shooters=units.filter(u=>u.rangeSquad===c.escortFor)
    const blades=bayonetOptions(g,shooters)
    const state=units.some(u=>u.retreating)?'Отход в штаб':c.intercepting?'Перехват':'Охрана флангов'
    return '<div class="unitDetail escortDetail"><b>'+mark('escort',15)+state+'</b>'+
      (shooters[0]?.fortId&&canCrewFort(g.companies.get(c.escortFor)?.role)?'<button class="mixedGrenade" data-do="unescort">Снять охрану</button>':shooters.some(bayonetCapable)?'<button class="mixedGrenade" data-do="rangeBayonet" '+(blades.ready.length?'':'disabled')+'>'+(blades.fix||!blades.ready.length?'Штыки':'Снять штыки')+' · B</button>':'')+
      '<div class="fieldIntel">Стрелки '+shooters.length+' · Пикенёры '+guards.length+grenadeInfo(reserves(g,shooters))+'</div>'+woods+'</div>'
  }
  if(squads(units).length!==1)return '<div class="unitDetail">Выбрано бойцов · '+units.length+(units.some(u=>u.variant==='grenadier')?'<button class="mixedGrenade" data-do="rangeGrenade">Граната · G</button>':'')+woods+'</div>'
  const u=units[0],c=g.companies.get(u.rangeSquad)
  if(!c)return ''
  const n=c.rank,full=companySize(c.role),count=u.crew?batteryCrew(units).length:units.length
  if(u.battery){
    const b=u.battery
    const marks=b.marks.map((m,i)=>'<button data-do="mark:'+i+'" data-hint="Возобновить обстрел отмеченной точки · '+Math.round(m.range)+' м" aria-label="Цель '+(i+1)+'">'+(i+1)+'</button>').join('')
    const lines=units.map((m,i)=>{
      const p=m.battery,stars=Math.min(p.h,p.v)
      const floor=p.platform===2?'Укреплённая площадка':p.platform?'Настил':'Грунт'
      return '<div class="pieceLine" data-hint="'+floor+' · направление '+p.h+'/3 · дальность '+p.v+'/3 · разброс от отката +'+Math.round(p.drift*100)+'%"><b>'+['I','II','III'][i]+
        '</b><span>'+livingCrew(m).length+'/3</span><span>'+phaseText(m)+'</span><small>'+(m.towedBy?'':p.platform===2?'Укреплено':p.platform?'Настил':'Грунт')+'</small><em>'+'●'.repeat(stars)+'○'.repeat(3-stars)+'</em></div>'
    }).join('')
    return '<div class="unitDetail gunDetail"><div class="rankLine"><b>3 × 12 фн · '+CHARGES[b.charge].label+'</b><span>'+'★'.repeat(n)+'</span></div>'+lines+
      '<div class="gunMarks" data-hint="Три последних пристрелянных направления. После смены позиции отметки стираются.">'+(marks?'Цели '+marks:u.towedBy?'Q · разложить пушки':'ПКМ по врагу · A по земле')+'</div></div>'
  }
  const ammo=reserves(g,units),volleys=roundsPerMan(u)
  const rifles=c.role==='jaeger'
  const loading=rifles?units.filter(m=>m.rounds>0&&m.cd>0):[]
  const loaded=rifles?units.filter(m=>m.rounds>0&&m.cd<=0).length:0
  const stock=!ammo.capacity?'':rifles?'Готовы '+loaded+'/'+count+(loading.length?' · +1 через '+Math.ceil(Math.min(...loading.map(m=>m.cd)))+' с':''):
    (ammo.cartridges*volleys/ammo.capacity).toFixed(1).replace(".",",")+' залп.'+grenadeInfo(ammo)
  const cartridges=ammo.capacity?'<div class="rounds'+(ammo.ratio<=.3?' low':'')+'" data-hint="По '+volleys+' патронов у каждого стрелка. Пополнение у штаба или повозки снабжения. Порох расходуется при выстреле.">Патроны '+ammo.cartridges+'/'+ammo.capacity+' · '+stock+'</div>':''
  const near=distance(centre(units),g.camps[side])<=CAMP_RADIUS&&g.camps[side].hp>0
  const {cost,ready,treating,riding,waiting}=reinforcement(g,c,full-count),key=missing(g.stock[side],cost)
  const patients=[riding?'В пути '+riding:'',treating?'Лечатся '+treating:'',ready?'Ждут отряд '+ready:''].filter(Boolean).join(' · ')
  const refill=ready?'Возврат без затрат':waiting?'Ждём своих бойцов':key?'Нужны '+RESOURCES[key].short.toLowerCase():'Пополнение · '+formatCost(cost)
  const state=u.towedBy?'На буксире · Q разложить':u.retreating?'Отход в штаб':near&&count<full?refill:
    u.type==='gunner'?(count<3?'Доведите расчёт до 3 человек':'ПКМ по брошенной батарее'):
    ammo.capacity&&!ammo.cartridges?'Нужно снабжение':(u.crew||isShooter(u)&&units.some(m=>!m.bayonet))&&g.stock[side].ammo<shotCost(u)?'Нет пороха':''
  const bonus=RANK_BONUS[n],next=RANKS[n+1],xp=Math.floor(c.xp)
  const protection=c.heavy?Math.round(100-(100-bonus.protection)*HEAVY.damageTaken):bonus.protection
  const accuracy=isShooter(u)?'<span>Точность +'+bonus.accuracy+' п.п.</span>':''
  const hint=next?'До следующей звезды нужно '+(next-xp)+' опыта. Отряд получает опыт за урон бойцам противника.':'Достигнут высший уровень ветеранства.'
  return '<div class="unitDetail"><div class="rankLine" data-hint="'+hint+'"><b>Ветеранство '+n+'/'+MAX_RANK+'</b>'+
    '<span aria-hidden="true"><b>'+'★'.repeat(n)+'</b>'+'☆'.repeat(MAX_RANK-n)+'</span>'+
    '<span>'+xp+(next?' / '+next:' опыта')+'</span></div>'+
    '<div class="rankBonus"><span>Урон +'+bonus.damage+'%</span><span>Защита +'+protection+'%</span>'+accuracy+'</div>'+
    '<div class="fieldIntel">Обзор '+contactRange(u)+' м'+(rifles?' · Штуцер '+u.range+' м'+(u.ambush?' · Точность до +'+Math.round(100*AMBUSH_ACCURACY)+' п. п.':''):c.role==='musketeer'&&c.formation&&c.formation!=='column'?' · Штыки '+units.filter(m=>m.guard).length+' · Ружья '+units.filter(m=>!m.guard).length:'')+'</div>'+
    (c.heavy?'<div class="fieldIntel">Доспехи · урон по отряду −25% · ход −8%</div>':'')+
    cartridges+(units.some(u=>u.onTrack)?'<div class="fieldIntel">По дороге · ускорение</div>':'')+
    (c.formation==='tercio'?'<div class="fieldIntel">'+tercioBonus+'</div>':'')+
    (c.formation==='column'?'<div class="columnPenalty">'+columnPenalty+'</div>':'')+
    woods+(patients?'<div class="fieldIntel" data-hint="Эти бойцы вернутся бесплатно только в свой отряд у штаба.">'+patients+'</div>':'')+
    (state?'<b>'+state+'</b>':'')+'</div>'
}
function headquarters(g,page){
  const h=g.hospitals[0],mounted=page==='cavalry',support=page==='support'
  const b=g.camps[0],job=b.queue[0]
  const key=mounted?'horses':'guns',waitGear=equipmentWait(key,g.stock[0][key],g.rates(0)[key],g.time)
  const wait=repairWait(b,g.time)
  const status=wait===CAMP_REPAIR_DELAY?'Под атакой':wait?'Ремонт через '+wait+' с':'Ремонт +'+CAMP_REPAIR_HP+' ХП/с'
  const repair=b.hp<b.maxHp?' <span class="campRepair">'+status+'</span>':''
  return '<div class="commandStatus"><span class="commandSeal">'+mark('home',26)+'</span><div><strong>Штаб'+repair+'</strong>'+
    '<small title="Пехота и конница с учётом очереди. Пушки и поддержка без лимита.">'+b.hp+' / '+b.maxHp+' · Слоты '+g.slotsUsed(0)+' / '+MAX_COMPANIES+'</small></div>'+
    '<i class="commandHp" style="width:'+100*b.hp/b.maxHp+'%"></i></div>'+
    '<div class="unitDetail">'+(job?'<b>'+JOBS[job.role].name+' · '+Math.ceil((1-job.progress)*JOBS[job.role].seconds)+' с</b> · В очереди '+b.queue.length+
    '<progress max="1" value="'+job.progress+'"></progress>':mounted?'На отряд нужно '+CAVALRY_SIZE+' лошадей':support?'Поддержка · без боевых слотов':'Выберите отряд для найма')+
    (mounted?'<br>'+(waitGear?'10 лошадей через '+timecode(waitGear):'Лошадей в запасе '+Math.floor(g.stock[0].horses+1e-7)):
      support||h.reserve.length||h.beds.length?'<br>Лечатся '+h.beds.length+' · Ждут свой отряд '+h.reserve.length:
      waitGear?'<br>Наём батареи через '+timecode(waitGear):'<br>Хватает орудий на батарею')+'</div>'
}
const cameraOptions='<div class="cameraOptions"><label for="cameraTilt">Наклон камеры</label>'+
  '<input type="range" id="cameraTilt" min="'+minTilt+'" max="90" step="1">'+
  '<div><button data-do="cameraPreset:shoulder" title="Следовать за выбранным отрядом">Из-за спин</button>'+
  '<button data-do="cameraPreset:top">Сверху</button><button data-do="cameraPreset:auto">Авто</button></div>'+
  '<p>'+altKeyLabel+' + колесо · наклон<br>'+altKeyLabel+' + ЛКМ · вращение и наклон<br>Home · ромб и наклон '+CONTROL_TILT+'°</p></div>'

function scoreBar(g,expanded){
  const stars=g.points.filter(isVictory).sort((a,b)=>a.homeTeam-b.homeTeam)
  const team=scoringTeam(stars)
  const markers=stars.map(p=>{
    const label=victoryName(p,0)+' · '+(p.contested?'идёт бой':p.owner==null?'нейтральная':p.owner?'у противника':'наша')
    const tone=p.contested?'contested':p.owner==null?'free':p.owner?'enemy':'ours'
    return '<span class="scoreStar '+tone+'" title="'+label+'">'+mark('victory',17)+'</span>'
  }).join('')
  const score=i=>'<span class="tickets '+(i?'enemy':'ours')+(team===1-i&&!g.rangeResult?' draining':'')+'">'+g.scores[i]+'</span>'
  const stores=g.points.filter(p=>!isVictory(p))
  const hint=(team===null?'Удерживайте обе звезды.':team?'Теряем 1 очко в секунду.':'Противник теряет 1 очко в секунду.')+
    ' Наши склады '+stores.filter(p=>p.owner===0).length+' из '+stores.length+', у противника '+stores.filter(p=>p.owner===1).length+'. Открыть памятку'
  return '<button class="rangeScenario scoreBar" data-do="rangeSettings" title="'+hint+'" aria-expanded="'+!!expanded+'">'+
    score(0)+markers+score(1)+mark(expanded?'up':'down',14)+'</button>'
}
export function controlHUD(s,patch,$,small){
  const {game:g,mode,ids,paused,link}=s,side=g.playerTeam??0,done=g.rangeResult
  patch($('resources'),s.practice?practiceScore(g):resources(g))
  const toggle=paused?'<button class="rangePlay" data-do="pause">В бой</button>':small('pause','Пауза · Пробел','pause')
  const facing=aligned(s.view.yaw,frontYaw(g.map,link?.team))
  const turn=(facing?'Показать карту без поворота':'Повернуть карту своим штабом вниз')+' · K'
  const compass='<button data-do="alignFront" title="'+turn+'" aria-label="'+turn+'" aria-pressed="'+facing+'">'+
    mark('compass',18)+'<kbd>K</kbd></button>'
  patch($('tools'),(done?(link?'':'<button data-do="rangeReset">Заново</button>'):link?'':toggle+'<button data-do="speed">'+s.speed+'×</button>')+
    compass+small('rangeOverview','Обзор карты · Tab','map')+screenButton()+small('menu','Меню · Esc','menu'))
  patch($('civic'),'')
  patch($('journal'),'<div class="fieldBar"></div><div id="fieldHelp"></div>')
  const heading=s.practice?practiceHeading(s):scoreBar(g,s.rangeSettings)
  patch($('journal').firstElementChild,heading+
    '<button class="cameraButton" data-do="cameraPanel" title="Наклон камеры · '+altKeyLabel+' + колесо" aria-expanded="'+!!s.cameraOpen+'">'+
    mark('camera',17)+Math.round(tiltDegrees(s.view))+'°</button>')
  patch($('fieldHelp'),s.cameraOpen?cameraOptions:s.practice?practiceTools(s):
    (s.rangeSettings?'<div class="fieldGuide"><h3>Контроль карты</h3>Займите круг на 12 с. Враг внутри останавливает захват. Перехват чужой точки начинается с 6 с нейтрализации.'+
      '<p>У каждой стороны '+VICTORY_SCORE+' очков. Удерживайте обе звезды, чтобы противник терял по очку в секунду. При нуле он проиграет. Нейтральная или спорная звезда останавливает отсчёт. Слева показана ближняя звезда, справа дальняя.</p>'+
      '<p>Остальные точки приносят ресурсы. Можно также победить, уничтожив штаб и все отряды противника.</p>'+
      '<p>Лимит 10 отрядов общий для пехоты и конницы. Расчёты пушек и поддержка слотов не занимают. При потерях до 7 пехотинцев или 3 всадников отряд автоматически отходит в штаб.</p>'+
      '<p>Shift добавляет приказ в очередь на поле и мини-карте. ПКМ по флагу — захват до конца. Для перестроения в конце маршрута зажмите Shift и нажмите значок строя или его клавишу. S отменяет маршрут. Мигает отряд, который докладывает об опасности или потерях.</p>'+
      '<p>Выберите пикенёров, нажмите X и укажите своих стрелков. Оба отряда движутся и отступают вместе. При атаке стреляют стрелки, пикенёры перехватывают рукопашников. E снимает охрану.</p>'+
      '<p>Четыре редута защищают штаб. Наведите на редут, чтобы увидеть его дальность, гарнизон и прочность. Гарнизоны получают пополнение первыми. Без врагов поблизости валы ремонтируются через 20 с, разрушенные редуты отстраиваются через 60 с.</p>'+
      '<p>Двойной щелчок по бойцу или плашке на поле выбирает все свои отряды этого типа в кадре. Shift добавляет их к выделению. На нижней панели щелчок выбирает отряд, двойной переносит к нему камеру.</p>'+
      '<p>ПКМ по крестику раненого врага приказывает атаковать его.</p>'+
      '<p>С III звезды егеря рубят ветки по X и щелчку по деревьям. Каждый боец несёт связку на метр рогаток. Ход −20%, при отходе запас пропадает. Нажмите C и протяните ЛКМ линию. Остаток можно поставить отдельно. Через рогатки достают только пики, урон от пуль за ними меньше на 7%. W и щелчок по рогаткам — демонтаж пехотой. Пушкой можно пробить брешь.</p>'+
      '<p>Редут строят мушкетёры. Нажмите X и потяните ЛКМ в сторону фронта. ПКМ по пустому редуту отправляет туда мушкетёров, гренадеров или егерей. Q выводит гарнизон.</p>'+
      '<p>В редуте мушкетёры и гренадеры держат вход штыками. W чинит валы, X заказывает две картечницы на вход, C — четыре гаковницы на фронт. Повозка доставляет орудия, гарнизон их устанавливает. Нажмите E и выберите любую сторону редута для фронта. Вход будет напротив. Пушке укажите участок вала для пробития.</p>'+
      '<p>У гренадеров 5 ружейных залпов и один залп из трёх гранат, с III звезды — два. Z или G для броска в поле и в редуте. У остальных стрелков 10 залпов, у лёгких орудий по 5 зарядов. Снабжение у штаба или с повозки. Первая уже в лагере, следующая по H → X → Z. У повозки Z включает авторежим, W задаёт получателя.</p>'+
      '<p>На дорогах конница получает '+cavalryRoadBonus+' к скорости в любом строю, пехота в колонне и повозки — '+roadBonus+'. Отряд сам сравнивает время в пути.</p>'+
      '<p>На старте у вас одна батарея и буксир. Выберите батарею и нажмите E. ПКМ задаёт маршрут буксира. Нажмите Z и протяните ЛКМ от центра позиции в сторону огня. A — огонь, Z / X / C — заряд. R уводит расчёт пешком. ПКМ по брошенной батарее отправляет к орудиям от 3 до 9 бойцов.</p>'+
      '<p>ПКМ по дому размещает внутри один отряд пехоты. Наведите курсор на крышу, чтобы увидеть бойцов. У стены зелёные штрихи отмечают места за укрытием, оранжевые — открытые фланги.</p>'+
      '<p>Ель у отряда отмечает бойцов в лесу. Они получают на 20% меньше урона от пуль. Дальность обнаружения снижена на 30%, дальность огня прежняя.</p>'+
      '<p>Егеря стреляют по одному с 28 м. После первых выстрелов отведите их на перезарядку ('+RIFLE_RELOAD.toFixed(2).replace(".",",")+' с). Когда половина отряда под деревьями, нажмите Z. Засада скрывает отряд до выстрела, движения или сближения врага на '+DETECTION_DISTANCE+' м. ПКМ по цели в пределах досягаемости открывает огонь, F разрешает стрелять по готовности.</p>'+
      '<p>В штабе C открывает конницу. С 5:00 можно потратить 10 лошадей на отряд. Гусары сильны против егерей, каре и пики останавливают конницу. Рейтары ведут огонь с седла, кирасиры сражаются палашами.</p>'+
      '<p>В штабе X открывает поддержку, затем A открывает госпиталь. Выберите там разгромленный отряд, чтобы восстановить его из вылеченных бойцов с потерей двух звёзд. ПКМ по раненому отправляет эвакуацию вручную. Автосбор возобновится после последнего задания, если был включён. Z возвращает к автосбору сразу. Буксиру укажите пушку и точку доставки.</p>'+
      '<p>Из штаба и после отхода отряды строятся по трое. T (Е) · колонна. Скорость '+speedBonus+'. '+columnPenalty+'. Y (Н) · линия, у егерей рассыпной строй. U (Г) · три шеренги. I (Ш) · каре. O (Щ) · терция пикенёров без рывка. '+tercioBonus+'.</p>'+
      '<p>С III звезды V превращает мушкетёров в тяжёлых. По одному доспеху на бойца. Входящий урон −25%, скорость −8%, рывок недоступен.</p>'+
      'H (Р) или F1 · штаб &emsp; F2 · шар &emsp; J · войско<br>A · атака &emsp; S · стоп &emsp; D · держать позицию<br>F · не стрелять &emsp; Z · рывок / граната<br>R · отход &emsp; V · улучшение<br>Tab · обзор всей карты<br>K · ромб / карта без поворота<br>Shift + колесо или [ ] · поворот<br>'+altKeyLabel+' + колесо · наклон камеры<br>'+screenShortcut+' · полный экран<br>Стрелки · камера &emsp; Колесо · масштаб</div>':''))
  if(s.cameraOpen)$('cameraTilt').value=Math.round(tiltDegrees(s.view))
  patch($('shortcuts'),done?'':roster(s))
  const units=g.selected(ids).filter(u=>u.kind==='unit'),panel=$('panel')
  const air=g.balloons[side],airSelected=ids[0]===air.id
  const camp=!airSelected&&!units.length&&g.camps[side].hp>0
  if(done){
    const text=g.victoryReason==='points'?(g.winner?'Противник удержал обе точки. Ваши очки закончились.':'Вы удержали обе точки. У противника закончились очки.'):
      g.winner===null?'Обе армии и оба штаба уничтожены.':g.winner?'Ваша армия и штаб уничтожены.':'Штаб и армия противника уничтожены.'
    patch(panel,'<div class="battleEnd">'+mark('flag',32)+'<h2>'+done+'</h2><p>'+text+'</p><small>Время '+timecode(g.time)+' · Очки '+g.scores.join(' — ')+'</small>'+
      (link?'':'<button class="btn primary" data-do="rangeReset">Новый бой</button>')+
      '<button class="btn" data-do="home">В главное меню</button></div>')
  }else if(airSelected){
    const travel=air.x!==air.goalX||air.z!==air.goalZ
    const info='<div class="commandStatus"><span class="commandSeal">'+mark('balloon',23)+'</span><div><strong>Воздушный шар</strong><small>'+
      (travel?'В полёте':'Наблюдение')+' · '+contactRange(air)+' м</small></div></div>'+
      '<div class="unitDetail">Показывает врагов за холмами. Неуязвим. ПКМ по полю или мини-карте задаёт маршрут.</div>'
    patch(panel,'<div class="controlSummary">'+info+'</div><div class="commandGrid">'+tiles([
      ['fly','move','Лететь',true,mode==='flight'],[],[],['recall','home','В лагерь'],[],['hover','stop','Стоп',travel]
    ])+'</div>')
  }else if(camp&&s.campPage==='hospital'){
    patch(panel,hospitalPanel(s))
  }else if(s.practice&&!units.length){
    const home=ids[0]===g.camps[g.playerTeam].id
    patch(panel,home?'<div class="controlSummary"><div class="commandStatus"><strong>Штаб · '+(g.playerTeam?'Красные':'Синие')+'</strong></div>'+
      '<button class="practiceWard" data-do="hospital">'+mark('hospital',19)+'Госпиталь</button></div>':'')
  }else if(units[0]?.support&&units.every(u=>u.support===units[0].support)){
    patch(panel,supportPanel(s,units[0],units.length))
  }else if(camp||units.length){
    const companies=squads(units.filter(u=>!u.retreating)).map(([u])=>g.companies.get(u.rangeSquad)).filter(Boolean)
    patch(panel,'<div class="controlSummary"></div><div class="commandGrid"></div>')
    const fort=fortOf(g,companies.find(c=>c.fortId))
    const duties=units.filter(u=>u.fortId===fort?.id)
    const status=fort?'<div class="fieldIntel fortIntel">'+(built(fort)?
      'Штыки '+duties.filter(m=>m.bayonet).length+' · Ружья '+duties.filter(m=>m.duty==='fire').length+
      ' · Расчёт '+duties.filter(m=>m.station!=null).length+
      (fort.work?'<br>'+(fort.work.kind==='turn'?'Смена фронта':'Ремонт')+' · '+Math.floor(fort.work.progress*100)+'%'+(fort.work.paused?' · приостановлено':''):'')+
      (fort.parts.some(p=>!p.hp)?'<br>Пробоин · '+fort.parts.filter(p=>!p.hp).length:''):
      '<progress max="100" value="'+Math.round(100*fort.progress)+'"></progress>')+'</div>':''
    patch(panel.firstElementChild,camp?headquarters(g,s.campPage):
      '<div class="commandStatus">'+rangeStatus(s,units)+'</div>'+detail(g,units)+status+woodStatus(companies,units)+(fort?'':formationBar(companies.filter(c=>!c.escortFor))))
    patch(panel.lastElementChild,camp?musterGrid(g,s.campPage):orders(s,units,companies))
    if(camp&&s.hud.tip?.dataset.do?.startsWith('muster:')){
      // Resource changes can enable a job while the pointer stays still.
      // The grid may have replaced the hovered button in that same tick.
      const tip=s.hud.tip
      if(!tip.isConnected)s.hud.tooltip(panel.querySelector('[data-do^="muster:"]:hover'))
      else for(const price of $('tip').querySelectorAll('[data-resource]')){
        const key=price.dataset.resource
        price.classList.toggle('shortage',g.stock[0][key]+1e-7<JOBS[tip.dataset.do.slice(7)].cost[key])
      }
    }
    if(fort)for(const button of panel.lastElementChild.querySelectorAll('[data-do^="armFort:"]'))updateArtillery(s,fort,button,patch)
  }else patch(panel,'')
  if(s.hud.tip&&!s.hud.tip.isConnected)s.hud.tooltip(null)
  const message={escort:'Выберите своих стрелков на поле, мини-карте или в списке отрядов',assist:'Укажите своего раненого, отряд или пушку',flight:'Укажите место наблюдения',move:'Укажите позицию',attack:'ЛКМ по земле — марш с боем · по врагу — атака',rally:'Укажите место сбора',grenade:'Укажите место броска'}
  if(units[0]?.support==='evac')message.assist='Зажмите ЛКМ и обведите раненых · Shift добавляет в очередь · ПКМ отменяет выбор'
  message.chop='ЛКМ по деревьям · рубка веток · ПКМ для отмены'
  message.dismantle='ЛКМ по рогаткам · разобрать участок · ПКМ для отмены'
  message.stakes=s.woodPreview?.error||'Зажмите ЛКМ и протяните линию · отпустите для установки · ПКМ для отмены'
  message.turnFort=s.fortPlan?.error||'ЛКМ — выбрать сторону редута для фронта · ПКМ — отмена'
  message.fortify=s.fortPlan?.error||'ЛКМ — поставить редут · потяните к противнику, чтобы задать фронт · ПКМ — отмена'
  $('alert').textContent=done?'':link?.status||message[mode]||(s.practice?practiceHint(s):paused?'Пауза · Пробел — в бой':'')
  $('alert').hidden=!$('alert').textContent
}
