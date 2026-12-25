// The settlement is part of the simulation. All clocks below use game seconds.
import {intake,capacity,total} from './depots.js'
export const trades={
 warehouse:['Склад','Носильщики собирают грузы в радиусе 18 м. Повозки доставляют их по мощёным дорогам в ратушу и мастерские.',3.45,{wood:80,stone:20},15,660],
 field:['Нива','Выращивает зерно для мельницы, стада и пивоварни.',3.85,{wood:55},12,390],
 pasture:['Скотный двор','В загоне три коровы. Выберите удой, разведение или получение мяса и шкур.',3.85,{wood:90,food:35},18,620],
 dairy:['Сыроварня','Перерабатывает молоко в сыр. Его едят горожане и покупают на рынке.',3.05,{wood:75,stone:15},15,480],
 tannery:['Кожевня','Мастер выделывает шкуры со скотного двора.',3.15,{wood:70,stone:15},16,540],
 tailor:['Портной','Шьёт из выделанной кожи куртки для семей и на продажу.',2.92,{wood:70,gold:15},14,470],
 joiner:['Столярня','Мастер делает из досок мебель или луки. Луки снижают стоимость найма лучников.',3.17,{wood:85,stone:15},16,560],
 bakery:['Пекарня','Выпекает хлеб из муки. Нужен для ярмарки и сытного стола.',3.08,{wood:70,stone:20},15,520],
 brewery:['Пивоварня','Варит из зерна эль для трактира и праздников.',3.26,{wood:80,stone:25},18,590],
 tavern:['Трактир','Подаёт эль и хлеб. Каждая подача радует город на 35 секунд.',3.49,{wood:100,stone:25,gold:10},20,690],
 church:['Церковь','Поддерживает веру. При вере от 40 можно устроить праздник.',3.65,{wood:90,stone:75,gold:20},22,900],
 market:['Рынок','Открывает торговлю товарами и ярмарки. Улучшение повышает выручку.',3.72,{wood:95,stone:25},17,570]
}
export const goods={grain:'Зерно',flour:'Мука',bread:'Хлеб',ale:'Эль',milk:'Молоко',cheese:'Сыр',meat:'Мясо',hide:'Шкуры',leather:'Кожа',coat:'Куртки',board:'Доски',chair:'Мебель',bow:'Луки'}
export const prices={grain:1,flour:2,bread:3,ale:5,milk:2,cheese:6,meat:5,hide:5,leather:8,coat:16,board:3,chair:15,bow:12}
export const labels={wood:'Дерево',food:'Еда',stone:'Камень',gold:'Золото',...goods}
export const recipes={
 field:[['Жатва',12,{}, {grain:8}]],
 farm:[['Помол',12,{grain:2},{flour:3}]],
 bakery:[['Выпечка',12,{flour:2},{bread:5}]],
 brewery:[['Варка',15,{grain:2},{ale:4}]],
 tavern:[['Угощение',24,{bread:1,ale:1},{}]],
 pasture:[['Удой',12,{grain:2},{milk:4}],['Мясо и шкуры',12,{grain:2},{meat:4,hide:2}],['Разведение',12,{grain:2},{}]],
 dairy:[['Сыр',12,{milk:3},{cheese:3}]],
 tannery:[['Выделка',11,{hide:1},{leather:2}]],
 tailor:[['Пошив',11,{leather:1},{coat:1}]],
 sawmill:[['Распил',12,{wood:6},{board:3}]],
 joiner:[['Мебель',13,{board:2},{chair:1}],['Луки',11,{board:2},{bow:2}]]
}
export const orders={
 rest:['Воскресный отдых','Довольство +7, мастерские работают на 15% медленнее.'],
 shift:['Длинный день','Производство быстрее на 30%, довольство −10.'],
 tithe:['Церковная десятина','Вера растёт быстрее. По 4 золота каждые 20 с при наличии церкви.'],
 watch:['Ночной дозор','Ущерб от пожара вчетверо меньше. Содержание стоит 3 золота каждые 20 с.']
}
export const festivals={
 fair:['Ярмарка','market',{bread:3,chair:2},'Купцы платят 65 золота. На 60 с довольство +12 и цены продажи выше на 50%.'],
 feast:['Праздник','church',{food:55,gold:25,ale:3},'Нужна вера от 40. Вера +15, довольство +20 на 80 с.']
}
export const taxes=[['Льготы',0,8],['Обычный',1,0],['Высокий',2,-13],['Поборы',3,-31]]
export const meals=[['Скромный',.5,-8],['Обычный',1,0],['Сытный',1.5,8]]
const bounded=x=>Math.min(100,Math.max(0,x))
const blank=()=>Object.fromEntries(Object.keys(goods).map(k=>[k,0]))
export function settlement(peace){
 return {stock:blank(),made:blank(),timers:{},policy:'none',faith:0,mood:60,tax:peace?1:0,meal:1,
   harvest:0,earned:0,spent:0,elapsed:0,day:0,peaceTime:0,fair:0,feast:0,
   next:52,index:0,log:[],petition:null,table:[],hungry:false,blessing:0}
}
export const stores=(g,k)=>Object.hasOwn(goods,k)?g.city.stock:g.res
export const amount=(g,k)=>stores(g,k)[k]
export const active=(g,key)=>g.city.timers[key]>g.time
export const ready=b=>!b.team&&b.progress===1&&b.hp>0&&!b.fire
export const tier=(g,k)=>g.buildings.reduce((n,b)=>b.type===k&&ready(b)?Math.max(n,b.level):n,0)
export const formula=(obj)=>Object.entries(obj).map(([k,n])=>labels[k]+' × '+n).join(' · ')
export const enough=(g,obj)=>Object.entries(obj).every(([k,n])=>amount(g,k)>=n)
function pay(g,obj){for(const [k,n] of Object.entries(obj))stores(g,k)[k]-=n}
export const recipe=b=>recipes[b.type]?.[b.mode||0]
export function speed(g,b){
 return (1+.25*(b.level-1))*(g.city.policy==='shift'?1.3:g.city.policy==='rest'?.85:1)
}
export function delay(g,b){
 if(b.fire)return 'Пожар'
 if(b.progress<1)return 'Строится'
 if(b.stopped)return 'Остановлено'
 const r=recipe(b)
 if(!r)return ''
 if(b.type==='pasture'&&b.mode===2&&b.herd>=5)return 'Загон полон'
 const need=Object.entries(r[2]).find(([k,n])=>amount(g,k)+(b.input?.[k]||0)<n)
 if(need)return 'Ждём · '+labels[need[0]].toLowerCase()+' × '+need[1]
 if(b.type==='sawmill'&&(b.input?.wood||0)<6&&g.res.wood+(b.input?.wood||0)<46)return 'Оставлено 40 дерева'
 if(Object.keys(r[3]).some(k=>g.city.stock[k]>=100))return 'Склад полон'
 return ''
}
export function jobStatus(g,b){
 if(b.type==='warehouse'&&!b.fire)return 'Запасы · '+total(b.bin)+' / '+capacity(b)
 if(b.fire)return 'Огонь · '+Math.ceil(b.fire)+' с тушения'
 const r=recipe(b)
 if(!r)return ''
 const herd=b.type==='pasture'?'Стадо '+b.herd+'/5 · ':''
 return herd+(delay(g,b)||(b.type==='pasture'&&b.mode===1&&b.herd<=2?'Приплод':r[0])+' · '+Math.ceil((r[1]-(b.work||0))/speed(g,b))+' с')
}
function produce(g,b){
 const c=g.city,r=recipe(b)
 if(!r||delay(g,b))return
 if(!g.peace&&b.type==='sawmill'&&!tier(g,'joiner'))return
 b.work=(b.work||0)+speed(g,b)
 if(b.work+1e-8<r[1])return
 b.work=Math.max(0,b.work-r[1])
 for(const [key,n] of Object.entries(r[2])){
   const local=Math.min(b.input?.[key]||0,n)
   if(local)b.input[key]-=local
   stores(g,key)[key]-=n-local
 }
 let out=r[3]
 if(b.type==='pasture'){
   if(b.mode===2||b.mode===1&&b.herd<=2){b.herd++;out={}}
   else if(b.mode===1)b.herd--
   else out={milk:b.herd+1}
 }
 for(const [k,n] of Object.entries(out)){
   if(!intake(g,b,null,k,n))c.stock[k]+=n
   c.made[k]+=n
 }
 if(b.type==='tavern')c.timers.inn=g.time+35
}
export function moodFactors(g){
 const c=g.city
 return [
  ['Житьё в городе',58],['Налоги',taxes[c.tax][2]],['Стол',c.hungry?-33:meals[c.meal][2]],
  ['Разнообразие еды',c.table.filter(k=>['bread','cheese','meat'].includes(k)).length*4],
  ['Одежда и мебель',c.table.filter(k=>['coat','chair'].includes(k)).length*5],
  ['Вера',Math.floor(c.faith/10)],['Трактир',active(g,'inn')?12:0],
  ['Ярмарка',active(g,'fair')?12:0],['Праздник',active(g,'feast')?20:0],
  ['Указ',c.policy==='shift'?-10:c.policy==='rest'?7:0],
  ['Нет жилья',g.pop>=g.cap?-10:0],['Горит здание',g.buildings.some(b=>b.fire)?-18:0],
  ['Решение совета',active(g,'favor')?c.blessing:0]
 ]
}
export const moodTarget=g=>bounded(moodFactors(g).reduce((a,b)=>a+b[1],0))
export const census=g=>g.units.filter(u=>!u.team&&u.type==='worker'&&u.hp>0).length
export function rates(g){
 const n=census(g)
 return {income:n*taxes[g.city.tax][1],food:g.peace?Math.ceil(n*meals[g.city.meal][1]):0}
}
export function notice(g,text,b=g.halls[0],type='news'){
 if(!b)return
 g.city.log.unshift({at:Math.floor(g.time),text})
 g.city.log.length=Math.min(14,g.city.log.length)
 g.event(type,b,{text})
}
function payDay(g){
 const c=g.city,{food,income}=rates(g)
 c.day++
 c.hungry=g.res.food<food
 g.res.food=Math.max(0,g.res.food-food)
 c.table=[]
 if(!c.hungry){
   for(const k of ['bread','cheese','meat','coat','chair']){
     // Keep a small reserve for town events and trade.
     if(c.stock[k]>(k==='bread'?4:k==='chair'?2:1)){
       if(!['coat','chair'].includes(k)||c.day%3===0)c.stock[k]--
       c.table.push(k)
     }
   }
 }
 const tax=c.hungry?0:income
 g.res.gold+=tax;c.earned+=tax
 const due=c.policy==='watch'?3:c.policy==='tithe'&&tier(g,'church')?4:0
 if(due>g.res.gold){c.policy='none';notice(g,'Не хватило золота. Расходный указ отменён.')}
 else g.res.gold-=due
 if(!g.peace)return
 if(c.mood>=65&&g.pop+g.reserved<g.cap&&!c.hungry){
   const u=g.spawn(g.halls[0],'worker')
   if(u){g.pop++;g.findResource(u,c.day%3===0?'stone':'wood');notice(g,'Новый житель прибыл в город.')}
 }else if(c.mood<35&&census(g)>4){
   const u=g.units.filter(u=>!u.team&&u.type==='worker'&&u.task!=='repair').sort((a,b)=>Number(b.task==='idle')-Number(a.task==='idle'))[0]
   if(u){u.hp=0;g.casualties=true;notice(g,'Недовольный житель покинул город. Снизьте налог или улучшите стол.')}
 }
}
export const petitions={
 birth:['В графской семье родился наследник','Графиня просит накормить всех горожан в честь рождения сына.',
   ['Открыть амбар',{food:40},15,0],['Огласить весть',{},3,0]],
 envoy:['Прибыл посол из Тарны','Соседям нужны тёплые куртки для горного перехода. Посол готов заплатить за них.',
   ['Отправить обоз',{coat:2},8,90],['Дать провизию',{food:20},4,15],['Отказать',{},-5,0]],
 pilgrims:['Паломники у моста','Путники ищут кров. Братство обещает пожертвование за ночлег.',
   ['Принять гостей',{bread:2,cheese:1},12,42],['Закрыть ворота',{},-4,0]]
}
export function weather(g,kind){
 const c=g.city
 const sites=g.buildings.filter(b=>ready(b)&&b.type!=='hall')
 if(!sites.length)return
 const pick=i=>sites[(Math.floor(g.time)+i+c.index*7)%sites.length]
 if(kind==='fire'){
   const b=pick(0)
   b.fire=8;b.hp=Math.max(1,b.hp-5)
   notice(g,'Пожар! '+(trades[b.type]?.[0]||({house:'Дом',farm:'Ферма',sawmill:'Лесопилка'})[b.type]||'Постройка')+'. Направьте крестьянина на тушение.',b,'fire')
 }else{
   for(let i=0;i<Math.min(sites.length,3);i++){
     const b=pick(i)
     b.hp=Math.max(.21*b.maxHp,b.hp-b.maxHp*[.18,.29,.41][g.difficulty])
   }
   c.timers.storm=g.time+10
   notice(g,'Ураган повредил здания. Выберите крестьянина и щёлкните правой кнопкой по зданию.',pick(0),'fire')
 }
}
function chronicle(g){
 const c=g.city
 if(c.petition&&g.time>=c.petition.until){
   c.petition=null;notice(g,'Срок прошения истёк. Совет разошёлся.')
 }
 if(g.time<c.next)return
 const cycle=['birth','fire','envoy','storm','pilgrims','fire','storm','envoy']
 const event=cycle[(c.index+(g.mission-3)*2)%cycle.length]
 c.index++;c.next+=([101,80,64][g.difficulty]+(c.index*17%19))
 if(petitions[event]){
   c.petition={key:event,until:g.time+60}
   notice(g,petitions[event][0]+'. Совет ждёт решения.')
 }else weather(g,event)
}
export const salePrice=(g,k)=>Math.floor(prices[k]*(1+.25*(tier(g,'market')-1))*(active(g,'fair')?1.5:1))
export function civic(g,action,key){
 const c=g.city
 if(g.status!=='playing')return 'Глава закончена'
 if(action==='tax'&&taxes[+key])c.tax=+key
 else if(action==='meal'&&meals[+key]&&g.peace)c.meal=+key
 else if(action==='order'&&(key==='none'||Object.hasOwn(orders,key)))c.policy=key
 else if(action==='sell'&&Object.hasOwn(goods,key)){
   if(!tier(g,'market'))return 'Постройте рынок'
   const n=Math.min(5,c.stock[key])
   if(!n)return 'Товар закончился'
   const earned=n*salePrice(g,key)
   c.stock[key]-=n;g.res.gold+=earned;c.earned+=earned
   notice(g,'Купцы приняли товар «'+goods[key]+'» × '+n+'. Выручка '+earned+' золота.')
 }else if(action==='festival'&&Object.hasOwn(festivals,key)){
   const [label,site,cost]=festivals[key]
   if(!tier(g,site))return 'Нужна постройка «'+trades[site][0]+'»'
   if(active(g,key))return 'Гулянье ещё идёт'
   if(key==='feast'&&c.faith<40)return 'Нужна вера 40'
   if(!enough(g,cost))return 'Нужны припасы — '+formula(cost)
   pay(g,cost);c[key]++
   if(key==='fair'){g.res.gold+=65;c.earned+=65}
   else c.faith=bounded(c.faith+15)
   c.timers[key]=g.time+(key==='fair'?60:80)
   notice(g,label+' в разгаре!',g.halls[0],'feast')
 }else if(action==='answer'&&c.petition&&Number.isInteger(+key)&&+key>=0){
   const option=petitions[c.petition.key][+key+2]
   if(!option)return 'Нет такого решения'
   const [title,cost,approval,gold]=option
   if(!enough(g,cost))return 'Не хватает припасов'
   pay(g,cost);c.blessing=approval;c.timers.favor=g.time+60
   c.petition=null;g.res.gold+=gold;c.earned+=gold
   notice(g,'Решение совета «'+title+'». Довольство '+(approval>0?'+':'')+approval+' на минуту.')
 }else return 'Недоступно'
 return ''
}
export function townTick(g,dt){
 const c=g.city
 c.elapsed+=dt
 while(c.elapsed>=1-1e-8){
   c.elapsed-=1
   const second=Math.round(g.time-c.elapsed)
   if(g.peace)chronicle(g)
   for(const b of g.buildings){
     if(b.fire)b.hp=Math.max(b.maxHp*.12,b.hp-(c.policy==='watch'?1:4)*[.75,1,1.35][g.difficulty])
     else if(ready(b))produce(g,b)
   }
   const level=tier(g,'church')
   c.faith=bounded(c.faith+(level?(.8+.2*level)*(c.policy==='tithe'?1.5:1):-.5))
   if(second%20===0)payDay(g)
   const target=moodTarget(g)
   c.mood+=Math.max(-2,Math.min(2,target-c.mood))
   c.peaceTime=c.mood>=80?c.peaceTime+1:0
 }
}
export function peacefulGoals(g){
 const c=g.city
 const goal=(label,value,total)=>({text:label+' · '+Math.min(total,value)+'/'+total,done:value>=total})
 const pop=goal('Жители',census(g),g.mission===3?16:30)
 if(g.mission===3)return [pop,goal('Добыть дерево',c.harvest,220),goal('Изготовить сыр',c.made.cheese,8)]
 if(g.mission===4)return [...(g.map.route?[goal('Привезти золото с жилы',g.supply.delivered,10)]:[]),goal('Сшить куртки',c.made.coat,6),goal('Сделать мебель',c.made.chair,5),goal('Устроить ярмарку',c.fair,1)]
 return [pop,goal('Вера',Math.floor(c.faith),60),goal('Устроить праздник',c.feast,1),goal('Довольство ≥ 80',c.peaceTime,40)]
}
