import {mark} from './range-hud.js'
import {COLUMN,TERCIO,canColumn,isCavalry} from './control-rules.js'
import {ROAD_FACTOR,CAVALRY_ROAD_FACTOR} from './control-roads.js'

const bonus=factor=>'+'+Math.round((factor-1)*100)+'%'
export const speedBonus=bonus(COLUMN.speed),roadBonus=bonus(ROAD_FACTOR),cavalryRoadBonus=bonus(CAVALRY_ROAD_FACTOR)
export const columnPenalty='Урон −'+Math.round((1-COLUMN.dealt)*100)+'% · Входящий +'+Math.round((COLUMN.received-1)*100)+'%'

export const tercioBonus='Скорость −'+Math.round((1-TERCIO.speed)*100)+'% · Получаемый урон в рукопашной −'+Math.round((1-TERCIO.meleeTaken)*100)+'%'

// The drill selector and the field panel share the same diagrams. Only the
// field panel owns hotkeys, even when both selectors are on screen.
export function formationBar(companies,placing=false){
  const groups=companies.filter(c=>canColumn(c.role))
  if(!groups.length)return ''
  const muskets=groups.filter(c=>c.role==='musketeer')
  const pikes=groups.filter(c=>c.role==='pikeman')
  const mounted=groups.every(c=>isCavalry(c.role))
  const rifles=groups.every(c=>c.role==='jaeger')
  const mixedRifles=!rifles&&groups.some(c=>c.role==='jaeger')
  const shapeOf=form=>!form||form==='line'||form==='skirmish'?rifles?'skirmish':'line':form
  const road=mounted?'Коннице на дороге '+cavalryRoadBonus+' в любом строю.':
    groups.some(c=>isCavalry(c.role))?'На дороге пехоте ещё '+roadBonus+', коннице '+cavalryRoadBonus+'.':'На дороге ещё '+roadBonus+'.'
  const button=(shape,title,key,help,eligible=groups)=>{
    if(!eligible.length)return ''
    const count=eligible.filter(c=>shapeOf(c.formation)===shape).length
    const state=count===eligible.length?'true':count?'mixed':'false'
    const step=c=>(c.orders?.findIndex((o,i)=>i>0&&o.formation&&shapeOf(o.formation)===shape)??-1)+1
    const queued=placing?0:step(eligible[0])
    const number=queued&&eligible.every(c=>step(c)===queued)?queued:0
    const shortcut=placing?'':' data-grid="'+key+'" aria-keyshortcuts="'+key+' Shift+'+key+'"'
    const label=title+(placing?'':' · '+key)
    const tip=label+'. '+help+(state==='mixed'?' В этом строю '+count+' из '+eligible.length+' отрядов.':'')+
      (!placing&&shape!=='line'&&shape!=='skirmish'?' Повторное нажатие возвращает обычный строй.':'')+
      (placing?'':' Shift + щелчок или Shift + '+key+' добавляет строй в очередь.')+
      (number?' Приказ №'+number+'.':'')
    const icon=mounted&&shape==='line'?'horseLine':shape
    return '<button data-do="'+(placing?'practiceShape':'formation')+':'+shape+'"'+shortcut+(number?' data-queued="'+number+'"':'')+
      ' aria-label="'+label+'" aria-pressed="'+state+'" data-hint="'+tip+'">'+mark(icon,22)+'</button>'
  }
  return '<div class="formationBar" role="group" aria-label="'+(placing?'Построение нового отряда':'Построения')+'">'+
    button('column','Колонна','T','По трое в ряд. Скорость '+speedBonus+'. '+road+' '+columnPenalty+'.')+
    (rifles?button('skirmish','Рассыпной строй','Y','Егеря держат интервалы. Каждый сам выходит на дистанцию выстрела и открывает огонь.'):
      button('line',mounted?'Линия в две шеренги':mixedRifles?'Линия и рассыпной строй':'Линия','Y','Пехота строится в одну шеренгу, конница в две. Егеря действуют врассыпную.'))+
    button('ranks','Три шеренги','U','У мушкетёров впереди 7 штыков, за ними стреляют 14 бойцов.',muskets)+
    button('square','Каре','I','У мушкетёров 14 штыков прикрывают периметр, 7 стрелков ведут огонь из центра.',muskets)+
    button('tercio','Терция','O','Пикенёры идут плотным строем без рывка. '+tercioBonus+'.',pikes)+
    '</div>'
}
