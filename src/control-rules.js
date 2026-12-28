import {GUN} from './battery-rules.js'
export const COMPANY_SIZE=21
export const CAVALRY_UNLOCK=300, CAVALRY_SIZE=10, GUN_UNLOCK=600
export const VICTORY_SCORE=300
export const isVictory=p=>p.resource==='victory'
export const victoryName=(p,team)=>p.homeTeam===team?'Ближняя точка победы':'Дальняя точка победы'
// Both flags must be secured. A contested circle suspends the countdown.
export function scoringTeam(points){
  let owner=null,count=0
  for(const p of points)if(isVictory(p)){
    if(p.owner==null||p.contested||count&&p.owner!==owner)return null
    owner=p.owner
    count++
  }
  return count===2?owner:null
}
export const RESOURCES={
  men:{label:'Людские ресурсы',short:'Люди',rate:126,bonus:0},
  firearms:{label:'Огнестрельное оружие',short:'Ружья',rate:3.5,bonus:2.5},
  blades:{label:'Холодное оружие',short:'Клинки',rate:2,bonus:2.5},
  armor:{label:'Доспехи',short:'Доспехи',rate:2,bonus:2},
  ammo:{label:'Боеприпасы',short:'Порох',rate:18,bonus:14},
  guns:{label:'Пушки',short:'Пушки',rate:3,bonus:1.25,opening:5,until:GUN_UNLOCK},
  horses:{label:'Лошади',short:'Лошади',rate:.3,bonus:.25,opening:.5,until:CAVALRY_UNLOCK}
}
// Two musket companies, one armoured company and eight full volleys worth of supplies.
export const INITIAL={men:600,firearms:2*COMPANY_SIZE,blades:COMPANY_SIZE,armor:COMPANY_SIZE,ammo:8*COMPANY_SIZE,guns:0,horses:5}
// Base, upkeep and floor share the same time scale, so every army earns
// half its former net income without increasing the relative upkeep.
export const UPKEEP={troops:9,guns:3,carts:2},MIN_MANPOWER=40
export const MARCH_SPEED={pikeman:2.2,musketeer:2.05,jaeger:2.05,grenadier:2.05,hussar:4.9,reiter:4.6,cuirassier:3.85}
export const COLUMN={speed:1.2,dealt:.75,received:1.25}
export const TERCIO={speed:.8,meleeTaken:.7}
export const HEAVY={rank:3,speed:.92,damageTaken:.75}
export const marchSpeed=(c,formation=c.formation)=>MARCH_SPEED[c.role]*(c.heavy?HEAVY.speed:1)*(formation==='column'?COLUMN.speed:formation==='tercio'?TERCIO.speed:1)
export const canRush=c=>!!c&&!c.heavy&&c.formation!=='tercio'&&!!RUSH[c.role]
export const canColumn=role=>Object.hasOwn(MARCH_SPEED,role)
export const canForm=(role,shape)=>shape==='line'||shape==='column'?canColumn(role):
  shape==='tercio'?role==='pikeman':shape==='skirmish'?role==='jaeger':
  role==='musketeer'&&(shape==='ranks'||shape==='square')
export const RUSH={pikeman:{duration:6,factor:2.2},musketeer:{duration:3.5,factor:2.2},hussar:{duration:3.5,factor:1.75}}
export const RUSH_COOLDOWN=32
export const AMMO_CAP=12*COMPANY_SIZE, MAX_COMPANIES=10, CAMP_RADIUS=17
export const ROUNDS=10,LIGHT_ROUNDS=5,SUPPLY_LOAD=COMPANY_SIZE*ROUNDS,SUPPLY_RADIUS=11
export const roundsPerMan=u=>u.variant==='grenadier'?5:ROUNDS
export const GRENADE_LOAD=6
export const grenadeCapacity=c=>c?.role==='grenadier'?(c.rank>=3?2:1):0
export function setCompanyRank(c,rank){
  // Promotion supplies the new pouch once. Spent loads stay spent.
  const spent=grenadeCapacity(c)-(c.grenades??0)
  c.rank=rank
  if(c.role==='grenadier')c.grenades=grenadeCapacity(c)-spent
}
export const FOREST={bullet:.8,detection:.7,foot:.85,horse:.65,gun:.5}
export const contactRange=u=>u.kind==='balloon'?62:u.support?26:u.variant==='jaeger'?48:u.type==='fieldgun'?46:u.type==='rider'?38:34
export const forestSpeed=u=>u.variant==='jaeger'?1:u.type==='fieldgun'?FOREST.gun:u.type==='rider'?FOREST.horse:FOREST.foot
export const CAMP_HP=5200,CAMP_SHELL_DAMAGE=560,CAMP_REPAIR_DELAY=15,CAMP_REPAIR_HP=10
export const repairWait=(camp,time)=>Math.max(0,Math.ceil((camp.lastCombat??0)+CAMP_REPAIR_DELAY-time-1e-7))
// Promotion is tied to actual enemy health lost.
// Spread the previous endgame bonuses over five promotions. Percentages
// are shared by combat, replacements and the selected company's panel.
export const RANKS=[0,900,1900,3000,4200,5600]
export const MAX_RANK=RANKS.length-1
export const RANK_BONUS=RANKS.map((_,n)=>({damage:5*n,protection:3*n,accuracy:2*n}))
export const RECRUITS={
  musketeer:{name:'Мушкетёры',cost:{men:240,firearms:COMPANY_SIZE},seconds:10,description:'Залп с 22 м. Штыки, каре, три шеренги и рывок.'},
  jaeger:{name:'Егеря',cost:{men:304,firearms:1.5*COMPANY_SIZE},seconds:13,description:'Нарезные штуцеры · 28 м. Сильный первый огонь, перезарядка втрое дольше мушкета. Обзор 48 м. В лесу движутся без штрафа и устраивают засаду. С III звезды строят рогатки.'},
  grenadier:{name:'Гренадеры',cost:{men:336,firearms:1.5*COMPANY_SIZE},seconds:15,description:'Пять ружейных залпов с 20 м, сильные штыки. Один залп из трёх гранат, с III звезды — два. Могут занимать готовые редуты и обслуживать орудия.'},
  pikeman:{name:'Пикенёры',cost:{men:280,blades:COMPANY_SIZE,armor:COMPANY_SIZE},seconds:12,description:'Тяжёлая пехота против конницы. Рывок для сближения, терция для ближнего боя.'},
  fieldgun:{name:'Батарея',cost:{men:360,guns:100},seconds:0,description:'Три 12-фунтовые пушки, девять пушкарей. Дальность ядра 64 м. Перевозит только буксир. Наём с 10:00 при наличии ресурсов. Боевой слот не занимает.'}
}
// attackRecovery starts at impact or discharge, after the weapon windup.
export const CAVALRY={
  hussar:{name:'Гусары',cost:{men:330,blades:10,horses:CAVALRY_SIZE},seconds:16,
    stats:{hp:140,damage:32,range:1.53,attackRecovery:.88},
    description:'Лёгкая конница с саблями. Рывок на 3,5 с. Атакуйте егерей и стрелков в линию. Опасайтесь каре и пик.'},
  reiter:{name:'Рейтары',cost:{men:440,firearms:20,armor:10,horses:CAVALRY_SIZE},seconds:20,
    // Four unmodified hits against 70 HP. A 0.32 s windup completes the 6.5 s cycle.
    stats:{hp:192,damage:20,range:20,attackRecovery:6.18,baseAccuracy:.67},
    description:'Бронированные конные стрелки. Пистолеты бьют на 20 м, один боеприпас за выстрел. Быстро меняют фланг. В открытой перестрелке уступают мушкетёрам в линии.'},
  cuirassier:{name:'Кирасиры',cost:{men:410,blades:10,armor:20,horses:CAVALRY_SIZE},seconds:19,
    stats:{hp:204,damage:40,range:1.55,attackRecovery:1.08},
    description:'Тяжёлая конница с палашами. Выдерживает обстрел и затяжной бой. Медленнее гусар, уязвима для пик.'}
}
export const isCavalry=role=>Object.hasOwn(CAVALRY,role)
export const companySize=role=>role==='fieldgun'?GUN.pieces*GUN.men:isCavalry(role)?CAVALRY_SIZE:COMPANY_SIZE
export const SUPPORT={
  medic:{name:'Санитары',cost:{men:145,blades:4,horses:1},seconds:12,hp:230,speed:3.25,
    description:'Четыре санитара перевязывают бойцов в радиусе 10 м. A — автолечение ближайшего отряда. ПКМ по своему отряду — сопровождать.'},
  evac:{name:'Эвакуация',cost:{men:115,armor:4,horses:2},seconds:10,hp:210,speed:4.1,
    description:'W · обведите раненых рамкой ЛКМ или нажмите на крестик. Shift добавляет задания. До 6 человек за рейс. Под огнём повозка ждёт и продолжает, когда путь свободен. ПКМ по раненому — забрать даже под огнём.'},
  tow:{name:'Буксир',cost:{men:105,blades:4,armor:2,horses:4},seconds:9,hp:250,speed:4,
    description:'ПКМ по своей или брошенной батарее для сцепки. ПКМ по земле для марша. Z и протяжка ЛКМ для установки. Может подготовить площадку заранее.'},
  supply:{name:'Снабжение',cost:{men:120,blades:2,horses:2},seconds:10,hp:215,speed:4.05,
    description:'Автоматически подвозит патроны и орудия для редутов. ПКМ по своему отряду или редуту — снабдить вручную. Возвращается за грузом в штаб. Избегает врага.'}
}
export const JOBS={...RECRUITS,...CAVALRY,...SUPPORT}
// With current holdings and no new spending, when will the mounts or
// ordnance be ready? Include the change in base income after the gate.
export function equipmentWait(key,stock,income,time){
  const {opening,rate,until}=RESOURCES[key]
  const needed=(key==='guns'?JOBS.fieldgun.cost.guns:CAVALRY_SIZE)-stock
  const wait=Math.max(0,until-time)
  const steady=wait>1e-7?income-opening+rate:income
  return Math.max(0,Math.ceil(wait+Math.max(0,needed*60-wait*income)/steady-1e-7))
}
export const isSupport=role=>Object.hasOwn(SUPPORT,role)
export const usesSlot=role=>isCavalry(role)||role!=='fieldgun'&&Object.hasOwn(RECRUITS,role)
export const retreatLimit=role=>isCavalry(role)?3:usesSlot(role)?7:0
export const replacement=(role,heavy=false)=>{
  const {men,...gear}=JOBS[role].cost,size=companySize(role)
  if(role==='fieldgun')return {men:36}
  if(role==='musketeer'&&heavy)gear.armor=size
  return {men:Math.round(men*.6/size),...Object.fromEntries(Object.entries(gear).map(([k,n])=>[k,n/size]))}
}
export const shotCost=u=>u.type==='fieldgun'?8:1
export const amountText=n=>String(n).replace('.',',')
export const formatCost=cost=>Object.entries(cost).map(([k,n])=>RESOURCES[k].short+' '+amountText(n)).join(' · ')
export const missing=(stock,cost)=>Object.keys(cost).find(k=>stock[k]+1e-7<cost[k])
export function spend(stock,cost){
  if(missing(stock,cost))return false
  for(const [k,n] of Object.entries(cost))stock[k]=Math.max(0,stock[k]-n)
  return true
}
// A tick spanning the unlock earns each rate for its own part.
function baseRate({rate,opening,until},time,dt){
  if(!until)return rate
  if(time+1e-7<until)return opening
  if(!dt||time-dt>=until)return rate
  return rate+(opening-rate)*Math.min(1,(until-time+dt)/dt)
}
// Count deployed companies, including the initial wagon and captured guns.
// The crew and hospital patients never incur separate upkeep.
export function armyCounts(companies,team){
  const counts={troops:0,guns:0,carts:0}
  for(const c of companies)if(c.team===team){
    if(isSupport(c.role))counts.carts++
    else if(c.role==='fieldgun')counts.guns++
    else counts.troops++
  }
  return counts
}
export function flow(army,points,team,time=0,dt=0){
  const rate=Object.fromEntries(Object.entries(RESOURCES).map(([k,v])=>[k,baseRate(v,time,dt)]))
  const {troops=0,guns=0,carts=0}=typeof army==='number'?{troops:army}:army
  rate.men=Math.max(MIN_MANPOWER,rate.men-troops*UPKEEP.troops-guns*UPKEEP.guns-carts*UPKEEP.carts)
  for(const p of points)if(!isVictory(p)&&p.owner===team&&!p.contested)rate[p.resource]+=RESOURCES[p.resource].bonus
  return rate
}
