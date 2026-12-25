import {mark} from './range-hud.js'
import {COLUMN,canColumn,isCavalry} from './control-rules.js'

export const speedBonus='+'+Math.round((COLUMN.speed-1)*100)+'%'
export const columnPenalty='Урон −'+Math.round((1-COLUMN.dealt)*100)+'% · Входящий +'+Math.round((COLUMN.received-1)*100)+'%'

// The drill selector and the field panel share the same diagrams. Only the
// field panel owns hotkeys, even when both selectors are on screen.
export function formationBar(companies,placing=false){
  const groups=companies.filter(c=>canColumn(c.role))
  if(!groups.length)return ''
  const muskets=groups.filter(c=>c.role==='musketeer')
  const mounted=groups.every(c=>isCavalry(c.role))
  const button=(shape,title,key,help,eligible=groups)=>{
    if(!eligible.length)return ''
    const count=eligible.filter(c=>(c.formation||'line')===shape).length
    const state=count===eligible.length?'true':count?'mixed':'false'
    const step=c=>(c.orders?.findIndex((o,i)=>i>0&&o.formation===shape)??-1)+1
    const queued=placing?0:step(eligible[0])
    const number=queued&&eligible.every(c=>step(c)===queued)?queued:0
    const shortcut=placing?'':' data-grid="'+key+'" aria-keyshortcuts="'+key+' Shift+'+key+'"'
    const label=title+(placing?'':' · '+key)
    const tip=label+'. '+help+(state==='mixed'?' В этом строю '+count+' из '+eligible.length+' отрядов.':'')+
      (!placing&&shape!=='line'?' Повторное нажатие возвращает обычный строй.':'')+
      (placing?'':' Shift + щелчок или Shift + '+key+' добавляет строй в очередь.')+
      (number?' Приказ №'+number+'.':'')
    const icon=mounted&&shape==='line'?'horseLine':shape
    return '<button data-do="'+(placing?'practiceShape':'formation')+':'+shape+'"'+shortcut+(number?' data-queued="'+number+'"':'')+
      ' aria-label="'+label+'" aria-pressed="'+state+'" data-hint="'+tip+'">'+mark(icon,22)+'</button>'
  }
  return '<div class="formationBar" role="group" aria-label="'+(placing?'Построение нового отряда':'Построения')+'">'+
    button('line',mounted?'Две шеренги':'Линия','L','Обычный строй. Пехота строится в одну шеренгу, конница в две.')+
    button('column','Колонна','K','По трое в ряд. Скорость '+speedBonus+'. '+columnPenalty+'.')+
    button('ranks','Три шеренги','X','У мушкетёров впереди 7 штыков, за ними стреляют 14 бойцов.',muskets)+
    button('square','Каре','C','У мушкетёров 14 штыков прикрывают периметр, 7 стрелков ведут огонь из центра.',muskets)+
    '</div>'
}
