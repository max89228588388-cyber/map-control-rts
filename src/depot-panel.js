import {capacity,total,radius,payload,due,nearby} from './depots.js'
import {quoteRoute} from './depot-roads.js'
import {labels,recipe,formula} from './economy.js'
import {art,icon,roman} from './emblems.js'
import {DEFS} from './sim.js'
import {dist} from './map.js'

export const inventoryText=stock=>formula(Object.fromEntries(Object.entries(stock||{}).filter(([,n])=>n>0)))
export function depotPanel(menu,g,b,error=''){
  const used=total(b.bin),limit=capacity(b),inbound=due(g,b)
  const loads=g.supply.loads.filter(f=>f.depot===b.id)
  const resources=[...new Set(nearby(g,b).map(n=>n.type))]
  const gather=resources.map(key=>{
    const assigned=g.units.filter(u=>u.task==='gather'&&!u.team&&u.resource===key&&g.get(u.targetId)&&dist(b,g.get(u.targetId))<=radius(b)).length
    return '<button data-do="collect:'+key+'" title="Отправить свободного крестьянина · '+labels[key]+'">'+art(key)+labels[key]+' · '+assigned+icon('plus',14)+'</button>'
  }).join('')
  const ways=g.buildings.filter(t=>!t.team&&t.progress===1&&(t.type==='hall'||Object.keys(recipe(t)?.[2]||{}).length))
  ways.sort((a,c)=>(a.type==='hall'?-1:c.type==='hall'?1:dist(b,a)-dist(b,c)))
  const list=ways.map(t=>{
    const route=quoteRoute(g,b,t),raw=recipe(t)?.[2]
    const stock=inventoryText(t.input)
    const transit=loads.filter(f=>f.target===t.id).map(f=>labels[f.goods]+' × '+f.amount)
    const status=route.linked?'Дорога готова':route.active?'Мостят · '+Math.floor(route.pending.progress*100)+'%':route.error||''
    const action=status?'<span class="'+(route.linked?'openRoad':'')+'">'+status+'</span>':
      '<button class="btn" data-do="connect:'+t.id+'">'+icon('road',16)+(route.pending?'Продолжить':'Проложить · '+route.price+art('stone'))+'</button>'
    return '<div class="depRow">'+art(t.type)+'<div><b>'+DEFS[t.type].name+'</b> · '+Math.round(dist(b,t))+' м'+
      '<small>'+(raw?'За цикл · '+formula(raw):'Общие запасы города')+'</small>'+
      (stock?'<small>В мастерской · '+stock+'</small>':'')+
      (t.stopped||t.fire?'<small>Работа остановлена</small>':'')+
      (transit.length?'<small class="openRoad">В пути · '+transit.join(', ')+'</small>':'')+'</div>'+action+'</div>'
  }).join('')
  const goods=Object.entries(b.bin).filter(([,qty])=>qty>0).map(([k,v])=>'<span>'+labels[k]+' <b>'+v+'</b></span>').join('')
  menu.show('depot',
    '<div class="depTitle">'+art('warehouse')+'<div><div class="eyebrow">Склад · '+roman[b.level]+' уровень</div><h2>Пути снабжения</h2></div><div class="stoneCost">'+art('stone')+g.res.stone+'</div></div>'+
    '<div class="depMeta"><span>Сбор до <b>'+radius(b)+' м</b></span><span>В повозке до <b>'+payload(b)+'</b></span><span>Принято <b>'+b.received+'</b></span><span>Доставлено <b>'+b.shipped+'</b></span></div>'+
    '<div class="depMeter"><b>Запасы · '+used+' / '+limit+'</b><span>Несут на склад · '+inbound+'</span></div>'+
    '<div class="depProgress"><div style="width:'+Math.min(100,used*100/limit)+'%"></div></div>'+
    '<div class="depGoods">'+(goods||'Склад пуст. Отправьте крестьян на добычу в пределах круга.')+'</div>'+
    (gather?'<div class="depGather"><span>Сборщики</span>'+gather+'</div>':'')+
    '<h3>Куда везти груз</h3><div class="depList">'+list+'</div>'+
    '<p>Повозки сначала пополняют запас мастерских на два цикла. Остальное везут в ратушу. Цена дороги указана в камне. Рабочие начнут стройку после закрытия окна.</p>'+
    '<div class="depEnd"><span class="depError" role="alert">'+error+'</span><button class="btn" data-do="back">К городу · Esc</button></div>')
}
