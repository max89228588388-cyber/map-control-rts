import './council.css'
import {DEFS} from './sim.js'
import {art,icon,timecode,campaign} from './emblems.js'
import {recipes,trades,goods,formula,jobStatus,orders,festivals,taxes,meals,active,tier,rates,moodTarget,moodFactors,salePrice,petitions,civic} from './economy.js'

const pages={works:'Хозяйство',trade:'Склад и торговля',policy:'Указы и налоги',news:'Летопись'}
const tabs={food:'Еда и напитки',craft:'Скот и ремёсла',town:'Город'}
const groups={food:['field','farm','bakery','brewery','tavern','pasture','dairy'],craft:['field','pasture','tannery','tailor','sawmill','joiner'],town:['warehouse','house','church','market','tavern','sawmill','farm']}
const button=(key,text,mode='',tip='')=>'<button type="button" class="cb '+mode+'" data-city="'+key+'" title="'+tip+'">'+text+'</button>'
const sign=v=>(v>0?'+':'')+v
const price=obj=>Object.entries(obj).map(([k,n])=>art(k)+n).join(' ')
function industry(g,group){
 const choices=Object.entries(tabs).map(([k,v])=>button('group:'+k,v,k===group?'chosen':'')).join('')
 const paths={food:'Нива → зерно → помол на ферме → мука → хлеб. Пивоварня варит эль из того же зерна.',craft:'Зерно → стадо → молоко или шкуры. Дерево → доски → мебель или луки. Лесопилка оставляет 40 дерева.',town:'Склад собирает ресурсы с окрестных промыслов. Выберите его на карте и откройте «Снабжение», чтобы проложить дороги.'}
 const cards=groups[group].map(type=>{
    const d=DEFS[type],built=g.buildings.filter(b=>!b.team&&b.type===type)
    const r=recipes[type]?.[0]
    const notes={warehouse:'Приём в радиусе 18 м · до 100 ед.',pasture:'2 зерна → молоко или мясо и шкуры',joiner:'2 доски → 1 мебель или 2 лука',tavern:'Хлеб и эль → довольство +12',farm:'2 зерна → 3 муки',sawmill:'6 дерева → 3 доски',church:'Вера +1/с · открывает праздник',market:'Продажа товаров и ярмарки',house:'6 мест для жителей'}
    const info=notes[type]||(r?(formula(r[2])||'Урожай')+' → '+formula(r[3]):d.desc)
    return '<section class="ciwork"><div class="cipic">'+art(type)+'</div><div class="cidesc"><h4>'+d.name+(built.length?' · '+built.length:'')+'</h4><div>'+info+(r?' · '+r[1]+' с':'')+'</div>'+
      '<div class="cibuy">'+price(d.cost)+button('build:'+type,icon('plus',14)+' Строить',g.missing(d.cost)?'short':'',d.desc)+'</div></div>'+
      (built.length?'<div class="ciprods">'+built.map((b,i)=>{
        const rs=recipes[type],switchable=rs?.length>1&&b.progress===1
        const caption=b.progress<1?'Стройка '+Math.floor(b.progress*100)+'%':b.fire?'Пожар':type==='sawmill'&&!g.peace&&!tier(g,'joiner')?'Нужна столярня':jobStatus(g,b)||'Действует'
        return '<div>'+button('locate:'+b.id,(built.length>1?'№'+(i+1)+' · ':'')+caption,'jumpTo','Найти на карте')+
          (switchable?button('switch:'+b.id,rs[b.mode||0][0]+' ↻','mode','Переключить продукцию и начать цикл заново'):'')+
          (rs&&b.progress===1?button('suspend:'+b.id,icon(b.stopped?'play':'pause',12),'',b.stopped?'Запустить':'Приостановить'):'')+'</div>'
      }).join('')+'</div>':'')+'</section>'
 }).join('')
 return '<div class="cichoices">'+choices+'</div><div class="cinote">'+paths[group]+'</div><div class="cigrid">'+cards+'</div><div class="cinote">Для стройки совет выберет крестьянина. Нажмите на состояние постройки, чтобы найти её на карте. Кнопка ↻ меняет продукцию.</div>'
}
function festivalsBox(g,key){
 const [title,site,cost,desc]=festivals[key]
 return '<div class="cifest"><div class="cipic">'+art(site)+'</div><div><h4>'+title+' · '+trades[site][0]+'</h4>'+desc+'<div class="cifoot">'+formula(cost)+button('festival:'+key,active(g,key)?'Ещё '+Math.ceil(g.city.timers[key]-g.time)+' с':'Устроить')+'</div></div></div>'
}
function trade(g){
 const has=tier(g,'market')
 return '<div class="cinote">'+(has?'За один раз купцы заберут до пяти единиц. На кнопке указана сумма за партию.':'Для продажи и ярмарок нужен рынок. Откройте «Хозяйство» → «Город».')+'</div>'+
  '<div class="cistocks">'+Object.entries(goods).map(([k,v])=>{
    const count=g.city.stock[k],units=Math.min(5,count)
    return '<div><section>'+v+' <b>'+count+'</b><small>Произведено '+g.city.made[k]+'</small></section>'+
     (has&&units?button('sell:'+k,'−'+units+' → '+(units*salePrice(g,k))+art('gold'),'','Продать'):'<small>'+ (has?salePrice(g,k)+' за шт.':'')+'</small>')+'</div>'
  }).join('')+'</div>'+festivalsBox(g,'fair')
}
function policy(g){
 const c=g.city,rate=rates(g)
 const choice=(k,options)=>options.map(([label,value,mood],i)=>button(k+':'+i,label+' <small>'+sign(mood)+'</small>',i===c[k]?'chosen':'')).join('')
 return '<div class="cicolumns"><div><h4>Налог с жителя каждые 20 с</h4><div class="cichoices">'+choice('tax',taxes)+'</div>'+
  '<div class="cinote">В казну поступит '+rate.income+' золота. Число у ставки показывает влияние на довольство.</div>'+
  (g.peace?'<h4>Питание · '+rate.food+' еды за 20 с</h4><div class="cichoices">'+choice('meal',meals)+'</div>':'')+
  '<h4>Городской указ</h4><div class="ciorders">'+button('order:none','Отменить указ',c.policy==='none'?'chosen':'')+
  Object.entries(orders).map(([k,[name,note]])=>button('order:'+k,name+'<small>'+note+'</small>',c.policy===k?'chosen':'')).join('')+'</div></div>'+
  '<div class="cimood"><h4>Довольство · '+c.mood+' → '+moodTarget(g)+'</h4>'+
  moodFactors(g).filter(([,v])=>v).map(([k,v])=>'<div class="ciline">'+k+'<b class="'+(v<0?'bad':'good')+'">'+sign(v)+'</b></div>').join('')+
  '<div class="cinote">'+(g.peace?'От 65 приезжают жители, если хватает еды и мест. Ниже 35 люди уезжают. Проверка каждые 20 секунд.':'В военной главе переезд семей и обязательная раздача еды отключены.')+'</div>'+
  '<div class="cinote">Хлеб, сыр, мясо, куртки и мебель сверх резерва поступают семьям. В трактире подают хлеб и эль.</div></div></div>'+festivalsBox(g,'feast')
}
function news(g){
 const c=g.city,p=c.petition
 let s=''
 if(p){
   const [title,desc,...options]=petitions[p.key]
   s='<section class="ciask"><h4>'+title+' · '+Math.ceil(p.until-g.time)+' с</h4>'+desc+'<div class="cichoices">'+options.map(([text,cost,mood,gold],i)=>button('answer:'+i,text+'<small>'+(formula(cost)||'Без затрат')+' · '+sign(mood)+' к настроению'+(gold?' · +'+gold+' золота':'')+'</small>')).join('')+'</div></section>'
 }
 const hurt=g.buildings.filter(b=>!b.team&&b.progress===1&&(b.fire||b.hp<b.maxHp))
 s+=hurt.map(b=>'<div class="ciline">'+DEFS[b.type].name+' · '+Math.ceil(b.hp*100/b.maxHp)+'%'+(b.fire?' · Пожар':'')+'<span>'+button('locate:'+b.id,'Найти')+button('dispatch:'+b.id,b.fire?'Тушить':'Починить')+'</span></div>').join('')
 return s+'<h4>Летопись города</h4>'+c.log.map(e=>'<div class="cirecord"><time>'+timecode(e.at)+'</time>'+e.text+'</div>').join('')+'<div class="cirecord"><time>00∶00</time>'+campaign[g.mission].story+'</div>'
}
export function council(menu,s,tab,go){
 const g=s.game,c=g.city
 let group=g.mission===4?'craft':g.mission===5?'town':'food'
 const modal=document.getElementById('modal')
 function draw(page,keep=false){
   tab=page
   const y=keep?modal.scrollTop:0
   menu.show('council','<div class="citop"><h2>Городской совет</h2><span>'+price(g.res)+'</span></div>'+
    '<div class="cibar"><span>Довольство <b>'+c.mood+'</b></span><span>Вера <b>'+Math.floor(c.faith)+'</b></span><span>Население <b>'+g.pop+' / '+g.cap+'</b></span><span>'+timecode(g.time)+' · Пауза</span></div>'+
    '<div class="citabs">'+Object.entries(pages).map(([k,label])=>button('tab:'+k,label+(k==='news'&&c.petition?' •':''),tab===k?'chosen':'')).join('')+'</div>'+
    ({trade,policy,news,works:industry})[tab](g,group)+
    '<div class="cibottom"><span role="alert" id="cierror"></span>'+button('close','К городу · Esc')+'</div>')
   modal.scrollTop=y
   for(const el of modal.querySelectorAll('[data-city]'))el.onclick=()=>{
     const [action,k]=el.dataset.city.split(':')
     if(action==='tab')return draw(k)
     if(action==='group'){group=k;return draw('works')}
     const exit=['close','build','locate','dispatch'].includes(action)
     const err=(exit||action==='switch'||action==='suspend')?go(action,k):civic(g,action,k)
     if(err){document.getElementById('cierror').textContent=err;return}
     if(!exit)draw(tab,true)
   }
 }
 draw(tab||'works')
}
