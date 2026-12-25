import {read,store,$,player} from './menu.js'
import {mac} from './mac.js'
import {account,syncMessage} from './cloud.js'
import {icon,campaign,roman,timecode} from './emblems.js'
import {goods,recipes,petitions} from './economy.js'
import {Game,DEFS} from './sim.js'
import {makeMap} from './map.js'
import {capacity,total} from './depots.js'
const slot=i=>i?'slot-'+i:'save'
export function validate(state){
  if(state)delete state.savedAt
  if(!state||![0,1,2,3,4,5].includes(state.mission)||![0,1,2].includes(state.difficulty)||state.status!=='playing'||typeof state.time!=='number'||state.time<0)throw Error()
  const inspect=(x,depth=0)=>{
    if(depth>13)throw Error()
    if(typeof x==='string'&&(/[<>&"'`\\]/.test(x)||x.length>180))throw Error()
    if(typeof x==='number'&&(!Number.isFinite(x)||Math.abs(x)>1e8))throw Error()
    if(x&&typeof x==='object'){
      if(Object.keys(x).length>4096)throw Error()
      for(const [k,v] of Object.entries(x)){
        if(!/^[a-zA-Z0-9_]+$/.test(k)||['__proto__','constructor','prototype'].includes(k))throw Error()
        inspect(v,depth+1)
      }
    }
  }
  inspect(state)
  if(![1,2].includes(state.mapVersion??1))throw Error()
  const material=k=>['wood','stone','food','gold'].includes(k)||Object.hasOwn(goods,k)
  const quantity=n=>Number.isSafeInteger(n)&&n>=0
  const inventory=bin=>bin&&typeof bin==='object'&&!Array.isArray(bin)&&Object.entries(bin).every(([k,n])=>material(k)&&quantity(n))
  if(state.supply){
    const s=state.supply
    if(!Array.isArray(s.loads)||s.loads.length>3000||!Number.isInteger(s.next)||typeof s.open!=='boolean'||!Number.isInteger(s.delivered))throw Error()
    const point=p=>Number.isFinite(p.x)&&Number.isFinite(p.z)&&p.x>=0&&p.x<=160&&p.z>=0&&p.z<=140
    for(const f of s.loads)if(!point(f)||!material(f.goods)||[f.target,f.depot,f.ore].some(id=>id!=null&&!quantity(id))||!Number.isInteger(f.amount)||f.amount<1||
      ![0,1,2].includes(f.gate)||f.gate<2&&![1,4,5].includes(state.mission)||
      ![f.id,f.depart,f.travel,f.angle].every(Number.isFinite)||f.path!==null&&(!Array.isArray(f.path)||!f.path.every(point)))throw Error()
  }
  const ids=new Set()
  for(const [key,kind] of [['units','unit'],['buildings','building'],['nodes','node'],['roads','road']]){
    if(!Array.isArray(state[key])||state[key].length>(kind==='node'?1400:500))throw Error()
    for(const e of state[key]){
      if(!Number.isInteger(e.id)||ids.has(e.id)||e.kind!==kind||!Number.isFinite(e.x)||!Number.isFinite(e.z)||e.x<0||e.z<0||e.x>160||e.z>140)throw Error()
      if(kind==='node'?!['wood','stone','gold','food'].includes(e.type):DEFS[e.type]?.kind!==kind)throw Error()
      if(kind==='building'&&(![1,2,3].includes(e.level)||!Array.isArray(e.queue)))throw Error()
      if(e.type==='warehouse'&&(!inventory(e.bin)||total(e.bin)>capacity(e)||!quantity(e.received)||!quantity(e.shipped)||!Number.isFinite(e.nextTrip)))throw Error()
      if(e.input&&!inventory(e.input))throw Error()
      ids.add(e.id)
    }
  }
  if(!state.camera||!['x','z','yaw','span'].every(k=>Number.isFinite(state.camera[k]))||state.camera.span<6||state.camera.span>73)throw Error()
  if(!Array.isArray(state.ids)||!state.groups||Object.values(state.groups).some(g=>!Array.isArray(g)))throw Error()
  state.camera=Object.fromEntries(['x','z','yaw','span'].map(k=>[k,state.camera[k]]))
  if(state.city){
    const c=state.city
    if(!Number.isInteger(c.mood)||c.mood<0||c.mood>100||!Number.isFinite(c.faith)||c.faith<0||c.faith>100||
        !Number.isFinite(c.elapsed)||Math.abs(c.elapsed)>1||![0,1,2,3].includes(c.tax)||![0,1,2].includes(c.meal)||
        !Array.isArray(c.log)||!Array.isArray(c.table)||!c.timers||!c.stock||!c.made)throw Error()
    for(const k of Object.keys(goods))if(!Number.isInteger(c.stock[k])||c.stock[k]<0||!Number.isInteger(c.made[k])||c.made[k]<0)throw Error()
    if(c.petition&&!Object.hasOwn(petitions,c.petition.key))throw Error()
    for(const b of state.buildings){
      if(b.type==='pasture'&&![2,3,4,5].includes(b.herd))throw Error()
      if(b.mode!=null&&(!Number.isInteger(b.mode)||!recipes[b.type]?.[b.mode]))throw Error()
    }
  }else if(state.mission>=3)throw Error()
  const copy=new Game(makeMap(state.mission),state.difficulty,state)
  if(!copy.halls[0]||(!copy.peace&&!copy.halls[1]))throw Error()
  for(let i=0;i<30;i++)copy.tick(1/60)
  return state
}
function download(i){
  const game=read(slot(i))
  if(!game)return
  const text=JSON.stringify({title:'NorthCrown',version:1,game})
  const name='Crown-'+(game.mission+1)+'-'+Math.floor(game.time)+'s.json'
  if(mac)return mac('export',{name,text})
  const blob=new Blob([text],{type:'application/json'})
  const url=URL.createObjectURL(blob),a=document.createElement('a')
  a.href=url
  a.download=name
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),20000)
}
export function archive(menu,running,save,message=''){
  const row=i=>{
    const s=read(slot(i)),stamp=s?.savedAt?new Date(s.savedAt).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'}):''
    return '<div class="slot"><div><div class="slotLabel">'+(i?'Ячейка '+i:'Автосохранение')+'</div><h3>'+(s?roman[s.mission+1]+' · '+campaign[s.mission].title:'Свободно')+'</h3>'+
      (s?'<small>'+stamp+' &nbsp;·&nbsp; '+timecode(s.time)+' &nbsp;·&nbsp; '+['История','Обычная','Ветеран'][s.difficulty]+'</small>':'')+'</div>'+
      (running&&i?'<button data-file="write:'+i+'">Сохранить</button>':'')+
      (s?'<button data-file="load:'+i+'">Загрузить</button><button data-file="export:'+i+'" title="Выгрузить в файл" aria-label="Выгрузить в файл">'+icon('save',18)+'</button>':'')+'</div>'
  }
  menu.show('archive',menu.heading('Игрок · '+player().name,'Сохранения')+(account?'<div id="familyNote" data-sync></div>':'')+[0,1,2,3,4].map(row).join('')+
    '<p class="note">'+(message||'Автосохранение каждые 20 игровых секунд. Значок дискеты выгружает файл для другой версии игры.')+'</p>'+
    '<button data-file="import" class="btn">'+icon('book')+' Загрузить из файла</button><input id="importer" type="file" accept=".json,application/json" hidden>')
  const dlg=$('modal'), input=$('importer')
  if(account)$('familyNote').textContent=syncMessage()
  const redraw=msg=>archive(menu,running,save,msg)
  function load(data){
    if(running)menu.show('confirm',menu.heading('Загрузить игру','Сменить партию?')+
      '<p>Загрузка заменит текущую партию и автосохранение. Ручные сохранения останутся.</p><button id="acceptSave" class="btn primary">Загрузить</button><button data-do="archive" class="btn">Отмена</button>')
    const go=()=>menu.api.start(data.mission,data.difficulty,data)
    if(running)$('acceptSave').onclick=go
    else go()
  }
  input.onchange=async()=>{
    const file=input.files[0];if(!file)return
    try{
      if(file.size>3000000)throw Error()
      const data=JSON.parse(await file.text())
      if(data.title!=='NorthCrown'||data.version!==1)throw Error()
      const valid=validate(data.game)
      if(menu.screen==='archive')load(valid)
    }catch{redraw('Не удалось прочитать файл. Выберите сохранение «Венца Севера».')}
  }
  dlg.querySelectorAll('[data-file]').forEach(button=>button.onclick=()=>{
    const [cmd,n]=button.dataset.file.split(':'),i=+n
    if(cmd==='write'){
      if(read(slot(i))&&!button.dataset.ready){button.dataset.ready='1';button.textContent='Заменить?';return}
      redraw(save(slot(i))?'Игра сохранена в ячейке '+i+'.':'Браузер не смог записать сохранение.')
    }else if(cmd==='export')download(i)
    else if(cmd==='import')input.click()
    else if(cmd==='load')load(read(slot(i)))
  })
}
