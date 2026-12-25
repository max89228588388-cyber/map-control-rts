import {practiceHeading,practiceTools,practiceScore,practiceHint} from './practice-ui.js'
import {formationBar,speedBonus,columnPenalty} from './formation-ui.js'
import {mark,rangeStatus,roleOf} from './range-hud.js'
import {altKeyLabel,screenButton,screenShortcut} from './fullscreen.js'
import {CONTROL_TILT,aligned,frontYaw} from './control-camera.js'
import {minTilt,tiltDegrees} from './control-lens.js'
import {timecode} from './emblems.js'
import {livingCrew} from './range-crew.js'
import {bayonetCapable,isShooter,squads,centre,distance} from './range-tactics.js'
import {grenadeStatus} from './range-grenade.js'
import {resourceIcons} from './control-view.js'
import {CART_CAPACITY,LOAD_TIME,reinforcement,restoredRank} from './control-medical.js'
import {RESOURCES,RECRUITS,SUPPORT,JOBS,RANKS,RANK_BONUS,MAX_RANK,MAX_COMPANIES,GUN_UNLOCK,AMMO_CAP,CAMP_RADIUS,CAMP_REPAIR_DELAY,CAMP_REPAIR_HP,
  companySize,isCavalry,CAVALRY,CAVALRY_SIZE,CAVALRY_UNLOCK,RUSH,RUSH_COOLDOWN,contactRange,FOREST,forestSpeed,amountText,formatCost,repairWait,replacement,missing,shotCost} from './control-rules.js'

export const GRID='QWEASDZXC'
const titles={
  hospital:'Открыть госпиталь и восстановить отряд из спасённых бойцов.',wagons:'Выбрать все свои повозки.',
  release:'Остановиться и отцепить пушку.',automatic:'Автоматически забирать раненых в безопасном тылу.',
  unload:'Отвезти раненых в госпиталь и возобновить автоматическую эвакуацию.',
  fly:'ЛКМ укажите место наблюдения. Можно отправить шар правой кнопкой по мини-карте.',
  hover:'Остановить шар над текущей позицией.',recall:'Вернуть шар к лагерю.',
  rangeMove:'Марш без остановки для огня. Укажите место левой кнопкой мыши.',
  attack:'ЛКМ по земле — отправить через атаку. Отряд вступит в бой по пути и продолжит марш, когда угроза минует. ЛКМ по врагу — атаковать его отряд.',
  stop:'Остановить отряд и удерживать позицию.',
  rangeBayonet:'Переключить мушкетёров и гренадеров между стрельбой и штыковой атакой.',
  rangeSilence:'Включить или выключить автоматическую стрельбу. Прямой приказ атаковать разрешает огонь.',
  rangeGrenade:'Бросок на 16 м, радиус 4 м. Стоит 6 боеприпасов. Задевает своих.',
  rangeRetreat:'Отступить с поля боя. Отряд бежит в лагерь, там лечится и получает подкрепления.',
  focus:'Перейти к выделению.', camp:'Штаб и найм · H (Р) или F1. Повторное нажатие H переносит камеру.',
  undoMuster:'Снять последнее задание с полным возвратом ресурсов.',rally:'Укажите точку сбора новых отрядов.',
  clearRally:'Отменить сбор. Новые отряды останутся у штаба.',army:'Выбрать всю армию.'
}
const costLine=(cost,mounted)=>Object.entries(cost).filter(([key])=>!mounted||key!=='horses').map(([k,n])=>mark(resourceIcons[k],12)+amountText(n)).join(' ')
function tiles(rows){
  return rows.map(([cmd,key,label,enabled=true,pressed=false,help=titles[cmd],detail=''],i)=>
    !cmd?'<i></i>':'<button class="orderTile '+key+'" data-do="'+cmd+'" data-grid="'+GRID[i]+'" aria-label="'+label+' · '+GRID[i]+
    '" aria-pressed="'+pressed+'" data-hint="'+help+'" '+(enabled?'':'aria-disabled="true"')+'>'+
    '<kbd>'+GRID[i]+'</kbd>'+mark(key,detail?19:23)+'<span>'+label+'</span>'+detail+'</button>').join('')
}
function musterGrid(g,page){
  const camp=g.camps[0],support=page==='support',mounted=page==='cavalry'
  const jobs=Object.entries(support?SUPPORT:mounted?CAVALRY:RECRUITS).map(([role,job])=>{
    const error=g.recruitError(0,role)
    const tip=(support||role==='fieldgun'?'':mounted?CAVALRY_SIZE+' всадников. ':companySize(role)+' боец. ')+job.description+' Найм · '+formatCost(job.cost)+(job.seconds?' · '+job.seconds+' с':'')+
      (support?'. Боевой слот не занимает. ':'. Пополнение за бойца · '+formatCost(replacement(role))+'. ')+error
    const detail='<small>'+costLine(job.cost,mounted)+'</small>'
    return ['muster:'+role,role,job.name,!error,false,tip,detail]
  })
  if(support)jobs.push(['hospital','hospital','Госпиталь'],['wagons','tow','Все повозки',g.units.some(u=>!u.team&&u.support)])
  if(mounted)jobs.push(['horsemen','horses','Все конные',g.army(0).some(a=>a[0].type==='rider'),false,'Выбрать всю свою конницу.'],['army','swords','Войско',!!g.army(0).length])
  return tiles([...jobs,['undoMuster','dismiss','Отменить',!!camp.queue.length],
    [camp.rally?'clearRally':'rally','flag',camp.rally?'Снять сбор':'Сбор'],['supportPage',support?'swords':'medic',support?'К войскам':'Поддержка',true,support,support?'Вернуться к найму войск.':'Нанять санитаров, эвакуацию и буксир.'],
    ['cavalryPage',mounted?'swords':'horses',mounted?'К войскам':'Конница',true,mounted,mounted?'Вернуться к найму войск.':'С 5:00 доступны гусары, рейтары и кирасиры. На отряд нужно 10 лошадей.']])
}
function hospitalPanel(s){
  const g=s.game,side=g.playerTeam??0,h=g.hospitals[side],lost=h.lost
  const pages=Math.max(1,Math.ceil(lost.length/6)),page=Math.min(s.wardPage??0,pages-1)
  const full=g.slotsUsed(side)>=MAX_COMPANIES
  const jobs=lost.slice(page*6,page*6+6).map(c=>{
    const {ready,treating,riding}=reinforcement(g,c,0)
    const name=c.role==='fieldgun'?'Расчёт':JOBS[c.role].name
    const number=c.key.split(':').at(-1),rank=c.rank+' → '+restoredRank(c)+' ★'
    const status=ready?'Готовы '+ready:treating?'Лечатся '+treating:riding?'В пути '+riding:'На поле'
    const reason=full?'Нужен свободный боевой слот.':!ready?'Сначала эвакуируйте и вылечите бойца.':
      'Восстановить отряд из выздоровевших бесплатно. Дальнейшее пополнение в лагере по обычным правилам.'
    const tip=name+' №'+number+' · '+status+' · Ветеранство '+rank+'. '+reason+
      (c.role==='fieldgun'?' Расчёту потребуется брошенная пушка.':'')
    return ['restore:'+encodeURIComponent(c.key),c.role,name,ready&&!full,false,tip,
      '<small>'+(ready?ready+' · '+rank:status)+'</small>']
  })
  while(jobs.length<6)jobs.push([])
  jobs.push(page?['wardPrev','focus','Назад',true,false,'Предыдущая страница.']:[],
    ['backSupport','medic','Поддержка',true,false,'Вернуться к найму поддержки.'],
    page+1<pages?['wardNext','focus','Далее',true,false,'Следующая страница.']:['camp','home','Штаб'])
  const help=!lost.length?'Пока нет отрядов для восстановления':full?'Нужен свободный боевой слот':'Выберите отряд для восстановления'
  return '<div class="controlSummary"><div class="commandStatus"><span class="commandSeal">'+mark('hospital',24)+'</span>'+
    '<div><strong>Госпиталь'+(pages>1?' · '+(page+1)+'/'+pages:'')+'</strong><small>Лечатся '+h.beds.length+' · Ждут отряд '+h.reserve.length+
    '</small></div></div><div class="unitDetail">'+help+'<br>Возврат бесплатно · −2 ★ при разгроме</div></div>'+
    '<div class="commandGrid">'+tiles(jobs)+'</div>'
}
function supportPanel(s,u,count){
  const {game:g,mode}=s,side=g.playerTeam??0,h=g.hospitals[side],tow=u.support==='tow',evac=u.support==='evac'
  const job=SUPPORT[u.support],working=u.staff?.filter(m=>m.treating).length??0
  const autoCare=working?'Авто · перевязка':u.jobId?'Авто · к отряду':'Авто · ожидание'
  const state=u.evading?'Уход из-под огня':u.loading?'Погрузка':u.towing?'Пушка на сцепке':
    ({move:'Марш',home:evac?'В госпиталь':'В лагерь',auto:u.staff?autoCare:u.jobId?'За ранеными':'Автосбор · в тылу',pickup:'Ручная эвакуация',
      escort:'Сопровождение',hitch:'К орудию',hold:evac?'Автосбор выключен':'На позиции'})[u.mode]
  const extra=evac?'В повозке '+u.cargo+'/'+CART_CAPACITY+' · Лечатся '+h.beds.length+' · Ждут '+h.reserve.length+
    (u.loading?'<progress max="'+LOAD_TIME+'" value="'+u.loading+'"></progress>':''):
    tow?u.towing?'ПКМ по земле · доставить и отцепить':'ПКМ по своей пушке с расчётом':
      'Перевязывают '+working+'/4 · Радиус 10 м'
  const title='<div class="commandStatus"><span class="commandSeal">'+mark(u.support,23)+'</span><div><strong>'+
    job.name+(count>1?' × '+count:'')+'</strong><small>'+state+'</small></div><div class="commandCount">'+Math.ceil(u.hp)+
    '<small>из '+u.maxHp+'</small></div><i class="commandHp" style="width:'+100*u.hp/u.maxHp+'%"></i></div>'+
    '<div class="unitDetail" data-hint="'+job.description+'">'+extra+'</div>'
  const commands=tiles([
    ['rangeMove','move','Марш',true,mode==='move'],
    ['assist',u.support,tow?'Сцепить':evac?'Забрать':'Сопровожд.',!u.towing,mode==='assist',job.description],
    ['stop','hold','Стой',true,u.mode==='hold',evac?'Остановить и выключить автосбор.':'Удерживать позицию.'],
    evac?['automatic','evac','Автосбор',true,u.mode==='auto'||u.mode==='home']:tow?['release','release','Отцепить',!!u.towing]:
      ['automatic','medic','Авто',true,u.mode==='auto','Ехать к ближайшему отряду с ранеными и лечить его. Избегать огня. Повторное нажатие или ручной приказ выключает режим.'],
    evac?['unload','hospital','Доставить',!!g.camps[side].hp]:[],[],
    ['rangeRetreat','retreat','В лагерь',!!g.camps[side].hp,false,'Вернуться к штабу.'],['focus','focus','Найти'],['camp','home','Штаб',g.camps[side].hp>0]
  ])
  return '<div class="controlSummary">'+title+'</div><div class="commandGrid">'+commands+'</div>'
}
function orders(s,units,companies){
  const {game:g,mode}=s,side=g.playerTeam??0,ready=units.filter(u=>!u.retreating)
  if(units.every(u=>u.type==='gunner'))return tiles([
    ['rangeMove','move','Марш',!!ready.length],[],['stop','hold','Стой',!!ready.length],[],[],[],
    ['rangeRetreat','retreat','В лагерь',ready.length&&g.camps[side].hp>0],['focus','focus','Найти'],['camp','home','Штаб',g.camps[side].hp>0]
  ])
  if(ready.length&&ready.every(u=>u.support))return tiles([
    ['rangeMove','move','Марш',true,mode==='move','Отправить повозки в выбранную точку.'],[],
    ['stop','hold','Стой',true,false,'Остановить повозки и выключить автосбор.'],[],[],[],
    ['rangeRetreat','retreat','В лагерь',!!g.camps[side].hp,false,'Вернуть повозки в лагерь.'],
    ['focus','focus','Найти'],['camp','home','Штаб',g.camps[side].hp>0]
  ])
  if(ready.length===1&&ready[0].towedBy)return tiles([['release','release','Отцепить'],['company:'+ready[0].towedBy,'tow','Буксир',true,false,'Выбрать буксир.']])
  const blades=ready.filter(bayonetCapable),fixed=blades.length&&blades.every(u=>u.bayonet)
  const fire=ready.filter(u=>u.crew||isShooter(u)),silent=fire.length&&fire.every(u=>u.silent)
  const grenade=grenadeStatus(g,s.ids,undefined,side),canMove=ready.some(u=>!u.crew||livingCrew(u).length>=2)
  const muskets=companies.some(c=>c.role==='musketeer')
  const pair=units.some(u=>g.companies.get(u.rangeSquad)?.escortFor)&&squads(units).length===2
  const pike=companies.length===1&&companies[0].role==='pikeman'
  const runners=companies.filter(c=>RUSH[c.role]&&!(c.escortFor&&grenade))
  const wait=runners.length?Math.max(0,Math.ceil(Math.min(...runners.map(c=>c.readyAt-g.time)))):0
  const active=Math.ceil(Math.max(0,...runners.map(c=>c.rushUntil-g.time)))
  const rush=['rush','rush',active>0?'Бег '+active+' с':wait?wait+' с':'Рывок',!wait,active>0,
    'Пикенёры ускоряются в 2,2 раза на 6 с, мушкетёры на 3,5 с. Гусары ускоряются в 1,75 раза на 3,5 с. Повтор через '+RUSH_COOLDOWN+' с. При атаке срабатывает само в зоне огня цели.']
  const mounted=units.every(u=>u.type==='rider')
  return tiles([
    ['rangeMove','move','Марш',canMove,mode==='move'],['attack','attack','Атака',ready.length,mode==='attack'],
    ['stop','hold','Стой',ready.length,ready.every(u=>u.rangeHold)],
    pair?['unescort','unescort','Снять',true,true,'Снять охрану. Пикенёры останутся выделены, стрелки продолжат выполнять свой приказ.']:
      pike?['escort','escort','Охрана',!companies[0].escortFor,mode==='escort','Выберите союзных стрелков на поле, мини-карте или в списке. Пикенёры прикроют оба фланга и перехватят рукопашников.']:
      mounted?[]:['rangeBayonet','bayonet',fixed?'Снять':'Штыки',blades.length,!!fixed],
    mounted&&!fire.length?[]:['rangeSilence','silence',silent?'Огонь':'Не стрелять',fire.length,!!silent],
    runners.length?rush:mounted?[]:['rangeGrenade','grenadier',grenade?.remaining?Math.ceil(grenade.remaining)+' с':'Граната',grenade?.valid&&g.stock[side].ammo>=6||false,mode==='grenade'],
    ['rangeRetreat','retreat','Отступить',ready.length&&g.camps[side].hp>0],
    ...(muskets?[]:[['focus','focus','Найти'],['camp','home','Штаб',g.camps[side].hp>0]])
  ])
}
function resources(g){
  const rates=g.rates(0)
  return Object.entries(RESOURCES).map(([k,r])=>{
    const scale=k==='firearms'?2:1
    const stock=Math.floor(g.stock[0][k]*scale+1e-7)/scale
    const base=r.until&&g.time+1e-7<r.until?'+'+r.opening+' до '+timecode(r.until)+', затем +'+amountText(r.rate):'+'+amountText(r.rate)
    const hint=r.label+' · +'+amountText(rates[k])+'/мин. '+(k==='men'?'Базовый приток 252 в минуту, содержание отряда 22.':
      'База '+base+', точка +'+amountText(r.bonus)+' в минуту.')+
      (k==='ammo'?' Запас до '+AMMO_CAP+'. Пуля стоит 1, граната 6, ядро 8.':'')+(k==='guns'?' Выкат с 10:00, нужно 100.':'')+
      (k==='horses'?' 10 на конный отряд, 1 на санитаров, 2 на эвакуацию или буксир. Найм конницы с 5:00.':'')
    return '<div title="'+hint+'" class="stock '+(k==='ammo'&&stock<8?'low':'')+'">'+mark(resourceIcons[k],22)+
      '<span><small>'+r.short+'</small><b>'+amountText(stock)+'</b> <em>+'+amountText(rates[k])+'</em></span></div>'
  }).join('')+'<div class="rangeTime">'+timecode(g.time)+'</div>'
}
function roster(s){
  const {game:g}=s,side=g.playerTeam??0
  const team=g.army(side,true),button=g.camps[side].hp>0?'<button class="company" data-do="camp" title="Штаб · H (Р) или F1. На Mac также Fn + F1" aria-pressed="'+s.ids.includes(g.camps[side].id)+'"><kbd>H</kbd>'+
    mark('home',24)+'<span>Штаб</span><b>'+g.camps[side].queue.length+'</b></button>':''
  const b=g.balloons[side]
  const air='<button class="company" data-do="balloon" aria-pressed="'+s.ids.includes(b.id)+'" title="Воздушный шар · F2. Отправьте его на разведку правой кнопкой мыши"><kbd>F2</kbd>'+
    mark('balloon',22)+'<span>Шар</span></button>'
  const sections={'Пехота':[],'Конница':[],'Артиллерия':[],'Поддержка':[]}
  for(const group of team){
    const u=group[0],men=u.crew?livingCrew(u):group,role=roleOf(u)
    const hp=men.reduce((n,m)=>n+m.hp/m.maxHp,0)/(u.support?1:companySize(role))
    const key=Object.keys(s.groups).find(k=>s.groups[k].some(id=>g.get(id)?.rangeSquad===u.rangeSquad))
    const label=u.type==='gunner'?'Расчёт':JOBS[role].name
    const company=g.companies.get(u.rangeSquad)
    const partner=g.companies.get(company?.escortFor??company?.escortBy)
    const link=partner?' · '+(company.escortFor?'Охраняет':'Под охраной')+' · '+JOBS[partner.role].name:''
    const section=u.support?'Поддержка':isCavalry(role)?'Конница':role==='fieldgun'||u.type==='gunner'?'Артиллерия':'Пехота'
    sections[section].push('<button class="company" data-do="company:'+u.id+'" title="'+label+link+(u.support?' · поддержка':' · ветеранство '+u.rank+' из '+MAX_RANK)+
      '" aria-label="'+label+'" aria-pressed="'+s.ids.includes(u.id)+'"><span class="regiment '+role+'">'+mark(role,22)+'</span>'+
      '<span>'+(u.retreating?'Отход':u.support==='evac'?'Эвак.':label)+'</span><kbd>'+ (key??'')+'</kbd><b>'+(u.support?(u.support==='evac'?u.cargo:''):men.length)+'</b>'+
      '<strong>'+(partner?mark('escort',12):'')+'★'.repeat(u.rank)+'</strong><i style="width:'+100*hp+'%"></i></button>')
  }
  const quick='<div class="rosterQuick">'+button+air+'</div>'
  return quick+Object.entries(sections).map(([title,cards])=>
    '<div class="rosterGroup" role="group" aria-label="'+title+'" style="--columns:'+cards.length+'">'+
      '<div class="rosterTitle">'+title+'</div><div class="rosterCards">'+cards.join('')+'</div></div>'
  ).join('')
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
    const blades=shooters.filter(bayonetCapable)
    const state=units.some(u=>u.retreating)?'Отход в штаб':c.intercepting?'Перехват':'Охрана флангов'
    return '<div class="unitDetail escortDetail"><b>'+mark('escort',15)+state+'</b>'+
      (blades.length?'<button class="mixedGrenade" data-do="rangeBayonet">'+(blades.every(u=>u.bayonet)?'Снять штыки':'Штыки')+' · B</button>':'')+
      '<div class="fieldIntel">Стрелки '+shooters.length+' · Пикенёры '+guards.length+'</div>'+woods+'</div>'
  }
  if(squads(units).length!==1)return '<div class="unitDetail">Выбрано бойцов · '+units.length+(units.some(u=>u.variant==='grenadier')?'<button class="mixedGrenade" data-do="rangeGrenade">Граната · G</button>':'')+woods+'</div>'
  const u=units[0],c=g.companies.get(u.rangeSquad)
  if(!c)return ''
  const n=c.rank,full=companySize(c.role),count=u.crew?livingCrew(u).length:units.length
  const near=distance(centre(units),g.camps[side])<=CAMP_RADIUS&&g.camps[side].hp>0
  const {cost,ready,treating,riding,waiting}=reinforcement(g,c,full-count),key=missing(g.stock[side],cost)
  const patients=[riding?'В пути '+riding:'',treating?'Лечатся '+treating:'',ready?'Ждут отряд '+ready:''].filter(Boolean).join(' · ')
  const refill=ready?'Возврат без затрат':waiting?'Ждём своих бойцов':key?'Нужны '+RESOURCES[key].short.toLowerCase():'Пополнение · '+formatCost(cost)
  const state=u.towedBy?'На буксире · Q, чтобы отцепить':u.retreating?'Отход в штаб':near&&count<full?refill:
    u.type==='gunner'?(count<3?'Доведите расчёт до 3 человек':'ПКМ по брошенной пушке'):
    (u.crew||isShooter(u)&&units.some(m=>!m.bayonet))&&g.stock[side].ammo<shotCost(u)?'Нет боеприпасов':''
  const bonus=RANK_BONUS[n],next=RANKS[n+1],xp=Math.floor(c.xp)
  const accuracy=isShooter(u)?'<span>Точность +'+bonus.accuracy+' п.п.</span>':''
  const hint=next?'До следующей звезды нужно '+(next-xp)+' опыта. Отряд получает опыт за урон бойцам противника.':'Достигнут высший уровень ветеранства.'
  return '<div class="unitDetail"><div class="rankLine" data-hint="'+hint+'"><b>Ветеранство '+n+'/'+MAX_RANK+'</b>'+
    '<span aria-hidden="true"><b>'+'★'.repeat(n)+'</b>'+'☆'.repeat(MAX_RANK-n)+'</span>'+
    '<span>'+xp+(next?' / '+next:' опыта')+'</span></div>'+
    '<div class="rankBonus"><span>Урон +'+bonus.damage+'%</span><span>Защита +'+bonus.protection+'%</span>'+accuracy+'</div>'+
    '<div class="fieldIntel">Обзор '+contactRange(u)+' м'+(c.formation&&c.formation!=='column'?' · Штыки '+units.filter(m=>m.guard).length+' · Ружья '+units.filter(m=>!m.guard).length:'')+'</div>'+
    (c.formation==='column'?'<div class="columnPenalty">'+columnPenalty+'</div>':'')+
    woods+(patients?'<div class="fieldIntel" data-hint="Эти бойцы вернутся бесплатно только в свой отряд у штаба.">'+patients+'</div>':'')+
    (state?'<b>'+state+'</b>':'')+'</div>'
}
function headquarters(g,page){
  const h=g.hospitals[0],mounted=page==='cavalry',support=page==='support'
  const b=g.camps[0],job=b.queue[0]
  const wait=repairWait(b,g.time)
  const status=wait===CAMP_REPAIR_DELAY?'Под атакой':wait?'Ремонт через '+wait+' с':'Ремонт +'+CAMP_REPAIR_HP+' ХП/с'
  const repair=b.hp<b.maxHp?' <span class="campRepair">'+status+'</span>':''
  return '<div class="commandStatus"><span class="commandSeal">'+mark('home',26)+'</span><div><strong>Штаб'+repair+'</strong>'+
    '<small>'+b.hp+' / '+b.maxHp+' · Боевые '+g.army(0).length+' / '+MAX_COMPANIES+'</small></div>'+
    '<i class="commandHp" style="width:'+100*b.hp/b.maxHp+'%"></i></div>'+
    '<div class="unitDetail">'+(job?'<b>'+JOBS[job.role].name+' · '+Math.ceil((1-job.progress)*JOBS[job.role].seconds)+' с</b> · В очереди '+b.queue.length+
    '<progress max="1" value="'+job.progress+'"></progress>':mounted?'На отряд нужно '+CAVALRY_SIZE+' лошадей':support?'Поддержка · без боевых слотов':'Выберите отряд для найма')+
    (mounted?'<br>Лошадей в запасе '+Math.floor(g.stock[0].horses+1e-7)+(g.time<CAVALRY_UNLOCK?' · Найм через '+timecode(Math.ceil(CAVALRY_UNLOCK-g.time)):' · +'+g.rates(0).horses+'/мин'):
      support||h.reserve.length||h.beds.length?'<br>Лечатся '+h.beds.length+' · Ждут свой отряд '+h.reserve.length:
      g.time<GUN_UNLOCK?'<br>Пушки через '+timecode(Math.ceil(GUN_UNLOCK-g.time)):'<br>Артиллерия доступна')+'</div>'
}
const cameraOptions='<div class="cameraOptions"><label for="cameraTilt">Наклон камеры</label>'+
  '<input type="range" id="cameraTilt" min="'+minTilt+'" max="90" step="1">'+
  '<div><button data-do="cameraPreset:shoulder" title="Следовать за выбранным отрядом">Из-за спин</button>'+
  '<button data-do="cameraPreset:top">Сверху</button><button data-do="cameraPreset:auto">Авто</button></div>'+
  '<p>'+altKeyLabel+' + колесо · наклон<br>'+altKeyLabel+' + ЛКМ · вращение и наклон<br>Home · ромб и наклон '+CONTROL_TILT+'°</p></div>'

export function controlHUD(s,patch,$,small){
  const {game:g,mode,ids,paused,link}=s,side=g.playerTeam??0,done=g.rangeResult
  const mine=g.points.filter(p=>p.owner===0).length,theirs=g.points.filter(p=>p.owner===1).length
  patch($('resources'),s.practice?practiceScore(g):resources(g))
  const toggle=paused?'<button class="rangePlay" data-do="pause">В бой</button>':small('pause','Пауза · Пробел','pause')
  const facing=aligned(s.view.yaw,frontYaw(g.map,link?.team))
  const turn=(facing?'Показать карту без поворота':'Повернуть карту своим штабом вниз')+' · T'
  const compass='<button data-do="alignFront" title="'+turn+'" aria-label="'+turn+'" aria-pressed="'+facing+'">'+
    mark('compass',18)+'<kbd>T</kbd></button>'
  patch($('tools'),(done?(link?'':'<button data-do="rangeReset">Заново</button>'):link?'':toggle+'<button data-do="speed">'+s.speed+'×</button>')+
    compass+small('rangeOverview','Обзор карты · Tab','map')+screenButton()+small('menu','Меню · Esc','menu'))
  patch($('civic'),'')
  patch($('journal'),'<div class="fieldBar"></div><div id="fieldHelp"></div>')
  const heading=s.practice?practiceHeading(s):'<button class="rangeScenario" data-do="rangeSettings" title="Синие точки · всего · красные точки. Открыть памятку" aria-expanded="'+!!s.rangeSettings+'">'+
    mark('flag',17)+'<b>'+mine+'</b> / '+g.points.length+' <strong>'+theirs+'</strong>'+mark(s.rangeSettings?'up':'down',14)+'</button>'
  patch($('journal').firstElementChild,heading+
    '<button class="cameraButton" data-do="cameraPanel" title="Наклон камеры · '+altKeyLabel+' + колесо" aria-expanded="'+!!s.cameraOpen+'">'+
    mark('camera',17)+Math.round(tiltDegrees(s.view))+'°</button>')
  patch($('fieldHelp'),s.cameraOpen?cameraOptions:s.practice?practiceTools(s):
    (s.rangeSettings?'<div class="fieldGuide"><h3>Контроль карты</h3>Займите круг на 12 с. Враг внутри останавливает захват. Перехват чужой точки начинается с 6 с нейтрализации.'+
      '<p>Уничтожьте вражеский штаб и все отряды. Захват точек увеличивает доход в минуту.</p>'+
      '<p>Shift добавляет приказ в очередь на поле и мини-карте. ПКМ по флагу — захват до конца. Для перестроения в конце маршрута зажмите Shift и нажмите значок строя или его клавишу. E отменяет маршрут. Мигает отряд, который докладывает об опасности или потерях.</p>'+
      '<p>Выберите пикенёров, нажмите A и укажите своих стрелков. Оба отряда движутся и отступают вместе. При атаке стреляют стрелки, пикенёры перехватывают рукопашников. Повторное A снимает охрану.</p>'+
      '<p>Четыре редута защищают штаб. Наведите на редут, чтобы увидеть его дальность, гарнизон и прочность. Гарнизоны получают пополнение первыми. Разрушенные редуты остаются в руинах.</p>'+
      '<p>ПКМ отдаёт приказ. ПКМ по брошенной пушке выделяет трёх пехотинцев. Отход в лагерь сохраняет опыт.</p>'+
      '<p>ПКМ по дому размещает внутри один отряд пехоты. Наведите курсор на крышу, чтобы увидеть бойцов. У стены зелёные штрихи отмечают места за укрытием, оранжевые — открытые фланги.</p>'+
      '<p>Ель у отряда отмечает бойцов в лесу. Они получают на 20% меньше урона от пуль. Дальность обнаружения снижена на 30%, дальность огня прежняя.</p>'+
      '<p>В штабе C открывает конницу. С 5:00 можно потратить 10 лошадей на отряд. Гусары сильны против егерей, каре и пики останавливают конницу. Рейтары ведут огонь с седла, кирасиры сражаются палашами.</p>'+
      '<p>В штабе X открывает поддержку, затем A открывает госпиталь. Выберите там разгромленный отряд, чтобы восстановить его из вылеченных бойцов с потерей двух звёзд. ПКМ по раненому отправляет эвакуацию вручную. Клавиша A возвращает автосбор. Буксиру укажите пушку и точку доставки.</p>'+
      '<p>Построения над командами отряда. Наведите курсор на значок, чтобы узнать название и клавишу. K (Л) · колонна по трое. Скорость '+speedBonus+'. '+columnPenalty+'. L (Д) · обычный строй.</p>'+
      'H (Р) или F1 · штаб &emsp; F2 · шар<br>F · войско &emsp; D · рывок / граната<br>X · три шеренги &emsp; C · каре<br>Повтор X или C · вернуть линию<br>Tab · обзор всей карты<br>T · ромб / карта без поворота<br>Shift + колесо или [ ] · поворот<br>'+altKeyLabel+' + колесо · наклон камеры<br>'+screenShortcut+' · полный экран<br>Стрелки · камера &emsp; Колесо · масштаб</div>':''))
  if(s.cameraOpen)$('cameraTilt').value=Math.round(tiltDegrees(s.view))
  patch($('shortcuts'),done?'':roster(s))
  const units=g.selected(ids).filter(u=>u.kind==='unit'),panel=$('panel')
  const air=g.balloons[side],airSelected=ids[0]===air.id
  const camp=!airSelected&&!units.length&&g.camps[side].hp>0
  if(done){
    const text=g.winner===null?'Обе армии и оба штаба уничтожены.':g.winner?'Ваша армия и штаб уничтожены.':'Штаб и армия противника уничтожены.'
    patch(panel,'<div class="battleEnd">'+mark('flag',32)+'<h2>'+done+'</h2><p>'+text+'</p><small>Время '+timecode(g.time)+' · Под контролем '+mine+' из '+g.points.length+'</small>'+
      (link?'':'<button class="btn primary" data-do="rangeReset">Новый бой</button>')+
      '<button class="btn" data-do="home">В главное меню</button></div>')
  }else if(airSelected){
    const travel=air.x!==air.goalX||air.z!==air.goalZ
    const info='<div class="commandStatus"><span class="commandSeal">'+mark('balloon',23)+'</span><div><strong>Воздушный шар</strong><small>'+
      (travel?'В полёте':'Наблюдение')+' · '+contactRange(air)+' м</small></div></div>'+
      '<div class="unitDetail">Показывает врагов за холмами. Неуязвим. ПКМ по полю или мини-карте задаёт маршрут.</div>'
    patch(panel,'<div class="controlSummary">'+info+'</div><div class="commandGrid">'+tiles([
      ['fly','move','Лететь',true,mode==='flight'],['recall','home','В лагерь'],['hover','hold','Стой',travel]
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
    patch(panel.firstElementChild,camp?headquarters(g,s.campPage):
      '<div class="commandStatus">'+rangeStatus(s,units)+'</div>'+detail(g,units)+formationBar(companies.filter(c=>!c.escortFor)))
    patch(panel.lastElementChild,camp?musterGrid(g,s.campPage):orders(s,units,companies))
  }else patch(panel,'')
  if(s.hud.tip&&!s.hud.tip.isConnected)s.hud.tooltip(null)
  const message={escort:'Выберите своих стрелков на поле, мини-карте или в списке отрядов',assist:'Укажите своего раненого, отряд или пушку',flight:'Укажите место наблюдения',move:'Укажите позицию',attack:'ЛКМ по земле — марш с боем · по врагу — атака',rally:'Укажите место сбора',grenade:'Укажите место броска'}
  $('alert').textContent=done?'':link?.status||message[mode]||(s.practice?practiceHint(s):paused?'Пауза · Пробел — в бой':'')
  $('alert').hidden=!$('alert').textContent
}
