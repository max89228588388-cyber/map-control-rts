export const COMPANY_SIZE=21
export const CAVALRY_UNLOCK=300, CAVALRY_SIZE=10, GUN_UNLOCK=600
export const RESOURCES={
  men:{label:'Людские ресурсы',short:'Люди',rate:252,bonus:0},
  firearms:{label:'Огнестрельное оружие',short:'Ружья',rate:7,bonus:5},
  blades:{label:'Холодное оружие',short:'Клинки',rate:4,bonus:5},
  armor:{label:'Доспехи',short:'Доспехи',rate:4,bonus:4},
  ammo:{label:'Боеприпасы',short:'Порох',rate:36,bonus:28},
  guns:{label:'Пушки',short:'Пушки',rate:6,bonus:2.5,opening:10,until:GUN_UNLOCK},
  horses:{label:'Лошади',short:'Лошади',rate:.6,bonus:.5,opening:1,until:CAVALRY_UNLOCK}
}
// Two musket companies, one armoured company and eight full volleys worth of supplies.
export const INITIAL={men:600,firearms:2*COMPANY_SIZE,blades:COMPANY_SIZE,armor:COMPANY_SIZE,ammo:8*COMPANY_SIZE,guns:0,horses:5}
export const MARCH_SPEED={pikeman:2.2,musketeer:2.05,jaeger:2.05,grenadier:2.05,hussar:4.9,reiter:4.6,cuirassier:3.85}
export const COLUMN={speed:1.2,dealt:.75,received:1.25}
export const canColumn=role=>Object.hasOwn(MARCH_SPEED,role)
export const RUSH={pikeman:{duration:6,factor:2.2},musketeer:{duration:3.5,factor:2.2},hussar:{duration:3.5,factor:1.75}}
export const RUSH_COOLDOWN=32
export const AMMO_CAP=12*COMPANY_SIZE, MAX_COMPANIES=10, CAMP_RADIUS=17
export const FOREST={bullet:.8,detection:.7,foot:.85,horse:.65,gun:.5}
export const contactRange=u=>u.kind==='balloon'?62:u.support?26:u.variant==='jaeger'?48:u.type==='fieldgun'?46:u.type==='rider'?38:34
export const forestSpeed=u=>u.variant==='jaeger'?1:u.type==='fieldgun'?FOREST.gun:u.type==='rider'?FOREST.horse:FOREST.foot
export const CAMP_REPAIR_DELAY=15, CAMP_REPAIR_HP=10
export const repairWait=(camp,time)=>Math.max(0,Math.ceil((camp.lastCombat??0)+CAMP_REPAIR_DELAY-time-1e-7))
// Promotion is tied to actual enemy health lost.
// Spread the previous endgame bonuses over five promotions. Percentages
// are shared by combat, replacements and the selected company's panel.
export const RANKS=[0,450,950,1500,2100,2800]
export const MAX_RANK=RANKS.length-1
export const RANK_BONUS=RANKS.map((_,n)=>({damage:5*n,protection:3*n,accuracy:2*n}))
export const RECRUITS={
  musketeer:{name:'Мушкетёры',cost:{men:240,firearms:COMPANY_SIZE},seconds:10,description:'Залп с 22 м. Штыки, каре, три шеренги и рывок.'},
  jaeger:{name:'Егеря',cost:{men:304,firearms:1.5*COMPANY_SIZE},seconds:13,description:'Обзор 48 м, огонь с 28 м. В лесу идут без замедления. Без штыков.'},
  grenadier:{name:'Гренадеры',cost:{men:336,firearms:1.5*COMPANY_SIZE},seconds:15,description:'Штурмовая пехота. Граната, сильные штыки, огонь с 20 м.'},
  pikeman:{name:'Пикенёры',cost:{men:280,blades:COMPANY_SIZE,armor:COMPANY_SIZE},seconds:12,description:'Панцирная пехота с рывком на 6 с. На 35% меньше урона от штыков. Не расходует боеприпасы.'},
  fieldgun:{name:'Пушка',cost:{men:180,guns:100},seconds:0,description:'Орудие с расчётом из трёх человек. Дальность 43 м. Первый выкат с 10:00.'}
}
// attackRecovery starts at impact or discharge, after the weapon windup.
export const CAVALRY={
  hussar:{name:'Гусары',cost:{men:330,blades:10,horses:CAVALRY_SIZE},seconds:16,
    stats:{hp:140,damage:32,range:1.53,attackRecovery:.88},
    description:'Лёгкая конница с саблями. Рывок на 3,5 с. Атакуйте егерей и стрелков в линию. Опасайтесь каре и пик.'},
  reiter:{name:'Рейтары',cost:{men:440,firearms:20,armor:10,horses:CAVALRY_SIZE},seconds:20,
    // Four unmodified hits against 70 HP. A 0.32 s windup completes the 6.5 s cycle.
    stats:{hp:192,damage:20,range:20,attackRecovery:6.18,baseAccuracy:.72},
    description:'Бронированные конные стрелки. Пистолеты бьют на 20 м, один боеприпас за выстрел. Быстро меняют фланг. В открытой перестрелке уступают мушкетёрам в линии.'},
  cuirassier:{name:'Кирасиры',cost:{men:410,blades:10,armor:20,horses:CAVALRY_SIZE},seconds:19,
    stats:{hp:204,damage:40,range:1.55,attackRecovery:1.08},
    description:'Тяжёлая конница с палашами. Выдерживает обстрел и затяжной бой. Медленнее гусар, уязвима для пик.'}
}
export const isCavalry=role=>Object.hasOwn(CAVALRY,role)
export const companySize=role=>role==='fieldgun'?3:isCavalry(role)?CAVALRY_SIZE:COMPANY_SIZE
export const SUPPORT={
  medic:{name:'Санитары',cost:{men:145,blades:4,horses:1},seconds:12,hp:230,speed:3.25,
    description:'Четыре санитара перевязывают бойцов в радиусе 10 м. A — автолечение ближайшего отряда. ПКМ по своему отряду — сопровождать.'},
  evac:{name:'Эвакуация',cost:{men:115,armor:4,horses:2},seconds:10,hp:210,speed:4.1,
    description:'До 6 раненых за рейс. Через 24 с лечения бойцы бесплатно вернутся к своим у штаба. Автосбор в тылу. ПКМ по раненому — забрать даже под огнём.'},
  tow:{name:'Буксир',cost:{men:105,blades:4,armor:2,horses:2},seconds:9,hp:250,speed:4,
    description:'ПКМ по своей пушке с расчётом, затем ПКМ в точку доставки. В пути орудие не стреляет.'}
}
export const JOBS={...RECRUITS,...CAVALRY,...SUPPORT}
export const isSupport=role=>Object.hasOwn(SUPPORT,role)
export const replacement=role=>{
  const {men,...gear}=JOBS[role].cost,size=companySize(role)
  if(role==='fieldgun')return {men:36}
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
// Keep the first gun and ten horses on schedule without subsidising later
// purchases. A tick spanning the unlock earns each rate for its own part.
function baseRate({rate,opening,until},time,dt){
  if(!until)return rate
  if(time+1e-7<until)return opening
  if(!dt||time-dt>=until)return rate
  return rate+(opening-rate)*Math.min(1,(until-time+dt)/dt)
}
export function flow(count,points,team,time=0,dt=0){
  const rate=Object.fromEntries(Object.entries(RESOURCES).map(([k,v])=>[k,baseRate(v,time,dt)]))
  rate.men=Math.max(20,rate.men-count*22)
  for(const p of points)if(p.owner===team&&!p.contested)rate[p.resource]+=RESOURCES[p.resource].bonus
  return rate
}
