import {miniOrderTarget} from './control-markers.js'
import './control.css'
import './practice.css'
import {PracticeGame} from './practice.js'
import {initPractice,practiceSide,practiceSpec,practiceCommand} from './practice-ui.js'
import {refreshScreenButtons} from './fullscreen.js'
import {inBox} from './cover-geometry.js'
import {ControlGame} from './control.js'
import {CONTROL_TILT,frontYaw,mapTarget,startControlCamera,toggleFront} from './control-camera.js'
import {setTilt,tiltDegrees} from './control-lens.js'
import {CAPTURE_RADIUS} from './control-map.js'
import {openDuel} from './duel-client.js'
import {GRID} from './control-hud.js'
import {fieldVoice,FieldCalls} from './field-voices.js'
import {grenadeStatus,throwGrenade} from './range-grenade.js'
import {bearing,squads,centre,isShooter} from './range-tactics.js'
import {REVIEW_X,REVIEW_Z,REVIEW_YAW,TEXTURE_MODELS} from './range-review.js'
import {CombatRange,RANGE_TITLE,ASSAULT_HILL} from './combat-range.js'
import {council} from './council.js'
import {recipes,labels} from './economy.js'
import {prologue,firstViewing} from './prologue.js'
import {Menus,$,prefs,store,read} from './menu.js'
import {recruitGatherer} from './depots.js'
import {connect} from './depot-roads.js'
import {depotPanel} from './depot-panel.js'
import {sendCrew,routeRoad} from './logistics.js'
import {makeMap,clamp} from './map.js'
import {DEFS,Game} from './sim.js'
import {makeRenderer} from './view.js'
import {Battle} from './battle.js'
import {Hud} from './hud.js'
import {Speech} from './speech.js'
import {archive} from './saves.js'
import {openWiki} from './wiki.js'
import {Sound} from './audio.js'
import {campaign} from './emblems.js'

let state=null,loading=false,now=performance.now(),frames=0,sample=now,stats=false,mouse={x:0,y:0,field:false}
const sound=new Sound(),speech=new Speech(sound),keys=new Set()
const menu=new Menus({start,async duel(code,host){
  if(menu.connecting)return
  menu.connecting=true
  try{
    const link=await openDuel(code,host)
    if(menu.screen==='controlLobby')await start(0,1,null,'control',link)
    else link.close()
  }catch(error){if($('duelError'))$('duelError').textContent=error.message}
  finally{menu.connecting=false}
},startRange:(scenario='battle')=>start(0,1,null,scenario),options(){sound.options(prefs);if(!prefs.voice||!prefs.sound)speech.stop();else if(speech.bus)speech.bus.gain.value=.84*prefs.voice;state?.hud.update(performance.now(),true)}})
const gesture=()=>sound.unlock(prefs)
const playable=()=>state&&!loading&&!menu.screen&&state.game.status==='playing'
const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
function clearInput(){
  keys.clear();mouse.field=false
  if(state){state.drag=null;state.mapDrag=false;$('world').style.cursor='default'}
}
function save(slot='save'){
  if(!state||state.game.status!=='playing'||state.game.map.range)return false
  const {game,view:v,ids,groups}=state
  if(slot==='save')state.lastSave=game.time
  return store(slot,{...game.save(),savedAt:Date.now(),camera:{x:v.x,z:v.z,yaw:v.yaw,span:v.span},ids,groups})
}
function end(){
  $('game').classList.remove('rangeCompare','rangeMode','controlMode','controlMap','practiceMode')
  speech.stop()
  clearInput()
  if(state){state.link?.close();state.view.dispose();state=null}
  $('game').hidden=true;$('world').replaceWith($('world').cloneNode(false))
}
function back(){
  if(menu.switching)return
  if(loading||menu.screen==='result')return
  if(state?.review&&!menu.screen){command('rangeReview');return}
  if(!state){menu.hide();return}
  if(menu.screen==='depot'||menu.screen==='council'||menu.screen==='pause'||(['wiki','archive'].includes(menu.screen)&&!menu.fromPause)){
    menu.hide();clearInput();return
  }
  if(menu.screen){menu.pause(state.game);return}
  if(state.mapFull){command('rangeOverview');return}
  if(state.cameraOpen){command('cameraPanel');return}
  if(state.rangeSettings){state.rangeSettings=false;state.hud.update(performance.now(),true);return}
  if(state.placing||state.mode||state.drag){abort();return}
  speech.stop();clearInput();menu.pause(state.game)
}
function overviewSpan(view){
  const {region,battle}=view.map
  return battle?clamp(70/view.aspect,region.span,72):region.span
}
async function start(mission,difficulty,saved=null,scenario=null,link=null){
  if(loading)return
  loading=true
  const practice=scenario==='practice',control=practice||scenario==='control'
  menu.loading(practice?'Свободный полигон':control?'Контроль карты':scenario?RANGE_TITLE:campaign[mission].title)
  try{
    await nextFrame();end()
    const game=practice?new PracticeGame():control?new ControlGame(link?{bots:[false,false]}:{}):scenario?new CombatRange(scenario):new Game(makeMap(mission),difficulty,saved)
    if(link)game.network=true
    // Orient the empty lobby snapshot before the first fog update too.
    if(link?.team){
      game.camps=game.halls=game.camps.slice().reverse()
      game.balloons.reverse()
      game.hospitals.reverse()
      for(const b of game.redoubts){
        b.team=1-b.team
        for(const u of b.guards)u.team=b.team
      }
      for(const [team,b] of game.camps.entries()){
        b.team=team;game.balloons[team].team=team;game.hospitals[team].team=team
      }
    }
    const renderer=await makeRenderer($('world'),prefs.light)
    const view=new Battle(game,renderer)
    if(control)startControlCamera(view,link?.team)
    else if(game.map.battle){view.span=overviewSpan(view);view.update()}
    if(saved?.camera){Object.assign(view,saved.camera);view.update()}
    await Promise.all([view.prepare(link?.team),scenario&&sound.battle.load()])
    $('game').classList.toggle('rangeMode',!!scenario)
    $('game').classList.toggle('controlMode',control)
    $('game').classList.toggle('practiceMode',practice)
    const ids=practice?[]:control?[game.camps[0].id]:scenario?game.units.filter(q=>!q.team&&!q.parentId&&(!game.map.battle||q.rangeSquad==='0:musketeer')).map(q=>q.id):saved?.ids??[game.units.find(q=>q.type==='worker'&&!q.team).id]
    state={game,view,ids,link,paused:!!scenario&&!link,groups:saved?.groups||{},speed:1,acc:0,lastSave:game.time,
      hover:null,drag:null,mapDrag:false,placing:null,mode:null,cursor:{x:0,z:0},valid:false,reason:'',lastClick:-1}
    if(control)state.calls=new FieldCalls()
    if(practice)initPractice(state)
    if(scenario&&!control){
      for(const [i,role] of ['musketeer','jaeger','grenadier','pikeman','fieldgun'].entries())
        state.groups[i+1]=game.units.filter(u=>u.rangeSquad==='0:'+role&&!u.parentId).map(u=>u.id)
    }
    const hud=state.hud=new Hud(state)
    view.draw(0,state)
    // Keep the briefing and inputs behind the loading screen until the
    // full scene, including shadows, has actually reached the display.
    await renderer.waitForGPU()
    await nextFrame()
    view.draw(0,state)
    await renderer.waitForGPU()
    await nextFrame()
    $('menu').hidden=true;$('game').hidden=false
    $('stats').hidden=!stats;$('tip').hidden=true
    menu.hide()
    if(link)link.connect(state)
    hud.update(performance.now(),true)
    if(!scenario)save()
    if(!scenario&&game.map.version===1)hud.flash('Старая карта сохранена. Новые земли и обозы доступны через «Выбор главы».')
    if(!scenario&&!saved){
      speech.say('intro'+mission,2)
      if(!mission)hud.flash('Выберите казарму внизу и укажите место для стройки.')
      else if(mission===4)hud.flash('Начните с тракта к золотой жиле. Кнопка в журнале слева.')
      else if(game.peace)hud.flash('C · Откройте городской совет для строительства и управления')
      else hud.flash(campaign[mission].goal)
    }
    now=performance.now();sample=now;frames=0
  }catch(err){
    console.error(err)
    if(!state)link?.close()
    if(state)end()
    menu.home()
    menu.show('error','<h2>Не удалось открыть карту</h2><p>Попробуйте перезапустить игру в актуальной версии Chrome или Edge с аппаратным ускорением.</p><button class="btn" data-do="home">Главное меню</button>',false)
  }finally{loading=false}
}
function abort(){
  if(!state)return
  const s=state
  if(s.practice)s.practice.plan=null
  s.follow=null;s.anchor=s.mode=s.placing=s.drag=null;s.view.preview(null);s.valid=false;s.reason=''
  $('world').style.cursor='default'
}
const sideOf=g=>g.playerTeam??0
function reply(s,unit,event){
  const line=fieldVoice(unit,sideOf(s.game),event)
  if(line)speech.say(line,0,sound.location(unit,s.view)[0])
}
function select(ids,center=false){
  const s=state,g=s.game,side=sideOf(g)
  abort()
  s.detaching=null
  const special=g.map.control&&(ids[0]===g.balloons[side].id||ids[0]===g.camps[side].id&&g.camps[side].hp>0)
  s.ids=special?[ids[0]]:g.map.range?g.squadSelection(ids):[...new Set(ids)].filter(id=>g.get(id))
  if(center)focusOn(s.ids)
  if(s.track&&!s.ids.some(id=>s.game.get(id)?.rangeSquad===s.track))s.track=null
  if(s.ids.length){
    sound.play('select')
    const u=s.game.get(s.ids[0])
    if(g.map.control)reply(s,u,'select')
    else if(!g.map.range&&u?.kind==='unit'&&u.team===side)speech.say(u.type,0,sound.location(u,s.view)[0])
  }
  s.hud.update(performance.now(),true)
}
function selectCompany(ids,add=false,center=false){
  const s=state,group=s.game.squadSelection(ids)
  if(!group.length)return
  if(add){
    const selected=group.every(id=>s.ids.includes(id))
    select(selected?s.ids.filter(id=>!group.includes(id)):s.ids.concat(group))
  }else select(group,center)
}
function focusOn(ids){
  const s=state,group=ids.map(id=>s.game.get(id)).filter(Boolean)
  if(!group.length)return
  s.follow=null
  for(const a of ['x','z'])s.view[a]=group.reduce((v,q)=>v+q[a],0)/group.length
  s.view.update()
}
function cameraPreset(s,preset){
  const {game:g,view:v}=s
  s.track=null
  if(preset==='shoulder'){
    s.returnView??={span:v.span,yaw:v.yaw}
    const group=squads(g.selected(s.ids).filter(u=>u.kind==='unit'&&!u.parentId))[0]
    if(group){
      const u=group[0]
      s.track=u.rangeSquad
      Object.assign(v,centre(group))
      v.yaw=(u.rangeFacing??u.angle)+Math.PI
    }else{
      v.yaw=frontYaw(g.map,s.link?.team)
      const home=s.link?.team?g.map.foe:g.map.home
      if(v.sees(home.x,home.z)){
        v.x=home.x-Math.sin(v.yaw)*16;v.z=home.z-Math.cos(v.yaw)*16
      }
    }
    v.span=5.4
    setTilt(v,5)
  }else{
    if(s.returnView){Object.assign(v,s.returnView);s.returnView=null}
    if(preset==='default'){
      v.yaw=frontYaw(g.map,s.link?.team)
      setTilt(v,CONTROL_TILT)
    }else setTilt(v,preset==='top'?90:null)
  }
  s.lastHover=0;s.cameraOpen=false
  s.hud.update(performance.now(),true)
}
function placeError(type,p){
  const {game:g,view}=state
  if(!view.sources.some(q=>Math.hypot(q.x-p.x,q.z-p.z)<(q.kind==='building'?25:15)))return 'Разведайте этот участок'
  if(type==='road'){
    const a=state.anchor
    return a?g.checkRoad(a.x,a.z,p.x,p.z):g.map.blocked(p.x,p.z)?'Дорогу нужно начинать на суше':''
  }
  return g.checkBuild(type,p.x,p.z)
}
function message(error){
  if(error){state.hud.flash(error,true);sound.play('error');return true}
  return false
}
function townAction(action,key){
  const s=state,g=s.game,b=g.get(+key)
  const workers=g.units.filter(u=>!u.team&&u.type==='worker'&&u.hp>0)
  const pick=(x,z,selected)=>{
    const score=u=>(selected&&s.ids.includes(u.id)?-5000:u.task==='idle'?0:u.task==='gather'?400:800)+Math.hypot(u.x-x,u.z-z)
    return workers.sort((a,b)=>score(a)-score(b))[0]
  }
  if(action==='switch'||action==='suspend'){
    if(!b||b.team||b.progress!==1||!recipes[b.type])return 'Мастерская недоступна'
    if(action==='switch'){
      b.mode=((b.mode||0)+1)%recipes[b.type].length
      b.work=0;b.stopped=false
      if(!menu.screen)s.hud.flash('Выбрано · '+recipes[b.type][b.mode][0])
    }else b.stopped=!b.stopped
    return ''
  }
  if(action==='build'){
    const err=g.missing(DEFS[key].cost)
    if(err)return err
    const worker=pick(s.view.x,s.view.z,true)
    if(!worker)return 'Наймите крестьянина в ратуше'
    menu.hide();clearInput()
    const active=s.ids.filter(id=>workers.some(u=>u.id===id))
    select(active.length?active:[worker.id]);command('build',key)
    return ''
  }
  if(action==='dispatch'){
    const worker=b&&pick(b.x,b.z,false)
    if(!worker)return 'Нет свободных жителей'
    g.order([worker.id],b.x,b.z,b.id)
    s.hud.flash('Крестьянин отправлен на '+(b.fire?'тушение':'ремонт'))
  }
  menu.hide();clearInput()
  if(b&&(action==='dispatch'||action==='locate'))select([b.id],true)
  return ''
}
function fieldOrder(action,data={}){
  const s=state,cmd={action,ids:s.ids.slice(),...data}
  if(s.link){s.link.send(cmd);return true}
  return !message(s.game.command(sideOf(s.game),cmd))
}
function command(k,n,add=false){
  const s=state
  if(loading||menu.switching)return
  if(k==='back'){back();return}
  if(k==='silence'){speech.stop();return}
  if(k==='prologue'||(k==='begin'&&menu.m===0&&!read('save')&&!read('won',[]).length&&firstViewing())){
    speech.stop()
    clearInput()
    prologue(sound,prefs,failed=>{
      if(k==='begin')menu.handle(k,n)
      else if(failed)speech.advice(null,true)
    })
    return
  }
  if(s?.game.map.range&&['archive','advisor','city','hall','worker','wiki','build','train','upgrade'].includes(k))return
  if(k==='advisor'&&s){speech.advice(s.game);return}
  if(k==='wiki'){menu.fromPause=menu.screen==='pause';clearInput();speech.stop();openWiki(menu);return}
  if(k==='archive'){if(menu.screen!=='confirm')menu.fromPause=menu.screen==='pause';clearInput();speech.stop();archive(menu,!!s,save);return}
  if((!s&&k!=='audio')||k==='options')speech.stop()
  if(menu.handle(k,n))return
  if(k==='home'){end();menu.home();return}
  if(!s)return
  const {game:g,view:v,hud,ids}=s
  if(k!=='rangeSettings')s.rangeSettings=false
  if(s.review&&!['rangeReview','rangeReviewScale','rangeReviewDrill','rangeReviewRun',...TEXTURE_MODELS.map(m=>m.action),'rangeTeam','rangeTurn','rangeDetail','menu','options','exit','home'].includes(k))return
  const side=sideOf(g)
  const list=g.units.filter(u=>u.team===side)
  const workers=list.filter(u=>u.type==='worker')
  const soldiers=list.filter(u=>u.type!=='worker'&&!u.support&&!u.towedBy)
  const id=ids[0]
  if(g.map.control){
    if(s.link&&['pause','speed','rangeReset'].includes(k))return
    if(s.practice&&k.startsWith('practice')){
      if(['practiceTeam','practiceReset','practiceClear','practiceUndo'].includes(k)){
        speech.stop();s.calls=new FieldCalls()
      }
      s.cameraOpen=false
      if(menu.screen==='pause')menu.hide()
      if(practiceCommand(s,k,n,abort))return
    }
    if(s.practice&&s.mode==='placeSquad'&&(k==='pause'||k==='menu'))abort()
    if(k==='cameraPanel'){
      s.cameraOpen=!s.cameraOpen
      s.hud.update(performance.now(),true)
      return
    }
    s.cameraOpen=false
    if(k==='cameraPreset'){cameraPreset(s,n);return}
    if(k==='hospital'||k==='backSupport'||k==='wardPrev'||k==='wardNext'){
      if(k==='hospital'||k==='backSupport'){
        s.campPage=k==='hospital'?'hospital':'support'
        s.wardPage=0
        if(k==='hospital'){Object.assign(v,{x:g.hospitals[side].x,z:g.hospitals[side].z});v.update()}
      }else s.wardPage=Math.max(0,(s.wardPage??0)+(k==='wardNext'?1:-1))
      hud.update(performance.now(),true)
      return
    }
    if(k==='restore'){
      if(fieldOrder('restore',{squad:decodeURIComponent(n)}))sound.play('order')
      hud.update(performance.now(),true)
      return
    }
    if(k==='wagons'){select(list.filter(u=>u.support).map(u=>u.id));return}
    if(k==='horsemen'){select(soldiers.filter(u=>u.type==='rider').map(u=>u.id));return}
    if(k==='supportPage'||k==='cavalryPage'){
      const page=k==='supportPage'?'support':'cavalry'
      s.campPage=s.campPage===page?false:page
      hud.update(performance.now(),true)
      return
    }
    if(k==='escort'){
      const active=s.mode==='escort'
      abort()
      if(!active)s.mode='escort'
      hud.update(performance.now(),true)
      return
    }
    if(k==='unescort'){
      abort()
      const pikes=ids.filter(i=>g.companies.get(g.get(i)?.rangeSquad)?.escortFor)
      if(fieldOrder(k)){
        s.ids=pikes
        if(s.link)s.detaching=g.get(pikes[0])?.rangeSquad
      }
      hud.update(performance.now(),true)
      return
    }
    if(k==='assist'){abort();s.mode='assist';hud.update(performance.now(),true);return}
    if(k==='camp'){
      s.campPage=false
      if(s.practice)s.practice.folded=false
      if(g.camps[side].hp>0)select([g.camps[side].id],id===g.camps[side].id||!v.sees(g.camps[side].x,g.camps[side].z))
      return
    }
    if(k==='balloon'){
      const b=g.balloons[side]
      select([b.id],id===b.id||!v.sees(b.x,b.z,3))
      return
    }
    if(k==='fly'){abort();s.mode='flight';return}
    if(k==='company'){
      if(s.mode==='escort'){issue(null,g.get(+n));return}
      const group=g.squadSelection([+n])
      selectCompany(group,add,!add&&(ids.includes(+n)||!group.some(i=>{const u=g.get(i);return v.sees(u.x,u.z)})))
      return
    }
    const action=({muster:'recruit',undoMuster:'cancel',clearRally:'clearRally',rangeRetreat:'retreat',
      formation:'formation',rush:'rush',hover:'hover',recall:'recall',
      automatic:'automatic',release:'release',unload:'unload',
      rangeBayonet:'bayonet',rangeSilence:'silence',stop:'order'})[k]
    if(action){
      abort()
      if(fieldOrder(action,k==='formation'?{formation:n,append:add}:{role:n,x:0,z:0,mode:'stop'})){
        if(k==='rangeRetreat')sound.play('retreat')
        if(k==='stop'){sound.play('hold');reply(s,g.get(id),'hold')}
      }
      hud.update(performance.now(),true)
      return
    }
    if(k==='rangeOverview'){
      s.mapFull=!s.mapFull
      $('game').classList.toggle('controlMap',s.mapFull)
      s.hud.update(performance.now(),true)
      return
    }
    if(k==='alignFront'){
      if(s.mapDrag||s.drag)return
      const aligned=toggleFront(v,s.link?.team)
      s.lastHover=0;s.coverPreview=null
      s.hud.update(performance.now(),true)
      if(!s.mapFull)s.hud.flash(aligned?'Свой штаб внизу · противник вверху':'Карта без поворота')
      return
    }
    if(k==='army'){select(soldiers.map(u=>u.id));return}
    if(k==='focus'&&!ids.length&&g.camps[side].hp>0){select([g.camps[side].id],true);return}
  }
  switch(k){
    case 'depot':{
      const b=g.get(id)
      if(b?.type!=='warehouse'||b.progress<1||b.team)return
      clearInput();speech.stop();hud.tooltip(null)
      depotPanel(menu,g,b)
      return
    }
    case 'collect':{
      if(menu.screen!=='depot')return
      const b=g.get(id),error=recruitGatherer(g,b,n)
      if(error){depotPanel(menu,g,b,error);return}
      menu.hide();clearInput()
      hud.flash('Сборщик вышел на промысел · '+labels[n])
      speech.say(n==='wood'?'wood':'gather')
      break
    }
    case 'connect':{
      if(menu.screen!=='depot')return
      const b=g.get(id),to=g.get(+n)
      const error=connect(g,b,to)
      if(error){depotPanel(menu,g,b,error);return}
      menu.hide();clearInput()
      hud.flash('Бригада прокладывает дорогу к зданию «'+DEFS[to.type].name+'»')
      speech.say('pave')
      break
    }
    case 'city':clearInput();speech.stop();hud.tooltip(null);council(menu,s,n,townAction);return
    case 'locate':case 'dispatch':case 'suspend':case 'switch':message(townAction(k,n));break
    case 'menu':back();break
    case 'keepTown':
      if(g.keepTown()){speech.stop();menu.hide();s.paused=false;clearInput();save();hud.flash('Свободное строительство · город сохранён')}
      break
    case 'rangeSettings':s.rangeSettings=!s.rangeSettings;break
    case 'rangeGrenade':if(g.map.range){
      const status=grenadeStatus(g,ids,undefined,side)
      if(s.mode==='grenade'){abort();break}
      if(!status||status.remaining)break
      abort();s.mode='grenade';s.hover=s.coverPreview=null
      hud.tooltip(null)
    }break
    case 'rangeMove':if(g.map.range&&ids.length){abort();s.mode='move'}break
    case 'rangeBayonet':if(g.map.range){abort();g.toggleBayonets(ids)}break
    case 'rangeSilence':if(g.map.range){
      const units=g.selected(ids).filter(u=>u.type==='fieldgun'||u.type==='musketeer')
      const silent=units.some(u=>!u.silent)
      if(silent&&units.some(u=>u.rangeAttack))g.orderSquads(units.map(u=>u.id),0,0,null,'stop')
      for(const u of units){
        u.silent=silent;u.focusId=u.strikeId=null;u.windup=u.scan=0
      }
    }break
    case 'rangeRetreat':if(g.map.range){
      abort()
      if(ids.length&&!g.rangeResult)sound.play('retreat')
      for(const group of squads(g.selected(ids))){
        const p=centre(group.map(u=>u.start))
        g.orderSquads(group.map(u=>u.id),p.x,p.z,null,'move',null,Math.PI/2)
      }
    }break
    case 'rangeReset':if(g.map.range)start(0,1,null,g.map.scenario);break
    case 'rangeEnemy':if(g.map.range)g.setAdvance();break
    case 'rangeEnemyRetreat':if(g.map.range)g.retreatEnemy();break
    case 'rangeReview':if(g.map.range){
      abort();clearInput();s.coverPreview=s.hover=null
      if(s.review){
        const {camera,paused}=s.review
        Object.assign(v,camera);s.paused=paused;s.review=null
      }else{
        s.review={time:0,mode:'idle',wide:false,paused:s.paused,camera:{x:v.x,z:v.z,span:v.span,yaw:v.yaw}}
        s.paused=true;Object.assign(v,{x:REVIEW_X,z:REVIEW_Z,span:Math.max(8.6,6.9/v.aspect),yaw:REVIEW_YAW})
      }
      $('game').classList.toggle('rangeCompare',!!s.review)
      v.update();hud.update(performance.now(),true)
    }break
    case 'rangeHussar':
    case 'rangeReiter':
    case 'rangeCuirassier':
    case 'rangeVeteran':
    case 'rangeJaeger':
    case 'rangeGrenadier':
    case 'rangeTextures':if(s.review){
      const {variant}=TEXTURE_MODELS.find(m=>m.action===k)
      const textures=!s.review.textures||s.review.variant!==variant
      if(textures&&s.review.textures){
        s.review.variant=variant
        hud.update(performance.now(),true)
        break
      }
      Object.assign(s.review,{textures,variant:textures?variant:undefined,mode:'idle',time:0,wide:false,detail:false,team:0,turn:0})
      Object.assign(v,{x:REVIEW_X,z:REVIEW_Z,yaw:REVIEW_YAW,span:Math.max(8.6,6.9/v.aspect)})
      v.update();hud.update(performance.now(),true)
    }break
    case 'rangeTeam':if(s.review?.textures){
      s.review.team=1-s.review.team;hud.update(performance.now(),true)
    }break
    case 'rangeDetail':if(s.review?.textures){
      s.review.detail=!s.review.detail;s.review.wide=false;hud.update(performance.now(),true)
    }break
    case 'rangeTurn':if(s.review?.textures){
      s.review.turn=(s.review.turn+1)%4
    }break
    case 'rangeReviewScale':if(s.review){
      if(s.review.mode==='run'){s.review.mode='idle';s.review.time=0}
      s.review.detail=false;s.review.wide=!s.review.wide;v.x=REVIEW_X;v.z=REVIEW_Z;v.yaw=REVIEW_YAW;v.span=s.review.wide?g.map.region.span:Math.max(8.6,6.9/v.aspect);v.update()
      hud.update(performance.now(),true)
    }break
    case 'rangeReviewRun':
    case 'rangeReviewDrill':if(s.review){
      const mode=k==='rangeReviewRun'?'run':'drill'
      s.review.mode=s.review.mode===mode?'idle':mode
      s.review.time=0;hud.update(performance.now(),true)
    }break
    case 'rangeInspect':if(g.map.range){
      const u=ids.map(id=>g.get(id)).find(e=>e?.kind==='unit'&&!e.rangeRoom)??soldiers.find(e=>!e.rangeRoom)
      if(u){select([u.id],true);v.span=u.type==='fieldgun'?10.5:14;v.yaw=u.angle+.94;v.update()}
    }break
    case 'rangeHillView':if(g.map.hill){
      abort();v.x=ASSAULT_HILL.x+.7;v.z=ASSAULT_HILL.z;v.yaw=1.92;v.span=12.4;v.update()
      // Move the view centre toward the elevated surface so the skyline
      // remains away from the journal on a close tactical camera.
      v.pan(0,-4.42/v.sy);v.update()
    }break
    case 'rangeOverview':if(g.map.range){
      v.x=g.map.home.x;v.z=g.map.home.z;v.yaw=g.map.region.yaw;v.span=overviewSpan(v);v.update()
    }break
    case 'retry':start(g.mission,g.difficulty);break
    case 'next':start(g.mission+1,g.difficulty);break
    case 'exit':if(g.map.range){end();menu.home();return}if(!save()){menu.show('unsaved','<p>Браузер не смог сохранить игру. Выйти без сохранения?</p><button class="btn" data-do="home">Выйти</button>');break}
      end();menu.home();return
    case 'pause':s.paused=!s.paused;sound.play(g.map.range&&!s.paused?'resume':'pause');break
    case 'speed':s.speed=({1:1.5,1.5:2,2:.5,.5:1})[s.speed];break
    case 'freight':{
      const loads=g.supply.loads.filter(f=>f.travel>0)
      const r=g.map.route,f=loads.find(e=>e.depot&&e.depot===id)||loads.find(e=>e.depot)||loads.find(e=>e.remote)||loads.find(e=>e.cart)||loads[0]
      if(f||r){
        abort()
        s.follow=f?.id
        v.x=f?.x??r.cx;v.z=f?.z??r.cz;v.update()
      }else hud.flash('Сборщики ещё готовят первую партию')
      break
    }
    case 'route':{
      const r=g.map.route
      if(!r)break
      const road=routeRoad(g)
      if(!g.supply.open&&road&&g.units.some(u=>u.targetId===road.id)){
        s.follow=null
        v.x=r.x+(r.x2-r.x)*road.progress;v.z=r.z+(r.z2-r.z)*road.progress;v.update()
      }else if(!message(sendCrew(g))){
        abort()
        hud.flash(g.supply.open?'Сборщики отправились на промысел':'Бригада мостит тракт. После стройки начнёт добычу.')
        speech.say(g.supply.open?'gather':'pave')
      }
      break
    }
    case 'fold':hud.fold=!hud.fold;break
    case 'focus':focusOn(ids);break
    case 'hall':select([g.halls[0].id],true);break
    case 'worker':{
      if(!workers.length){hud.flash('Наймите крестьянина в ратуше');select([g.halls[0].id],true);break}
      const idle=workers.filter(u=>u.task==='idle'),set=idle.length?idle:workers
      const u=set[(set.findIndex(u=>u.id===id)+1)%set.length]
      select([u.id],!v.sees(u.x,u.z,-2));break
    }
    case 'army':if(g.peace){command('city','news');break}if(soldiers.length)select(soldiers.map(u=>u.id));else hud.flash('Наймите бойцов в казарме');break
    case 'rangeSelect':if(g.map.range){
      const members=list.filter(u=>u.rangeSquad==='0:'+n&&!u.parentId)
      const center=members.every(u=>ids.includes(u.id))||!members.some(u=>v.sees(u.x,u.z,0))
      selectCompany(members.map(u=>u.id),add,center)
    }break
    case 'group':select(ids.filter(i=>g.get(i)?.type===n));break
    case 'build':if(!message(g.missing(DEFS[n].cost))){abort();s.placing=n;s.reason='Выберите свободное место для постройки';s.hud.tooltip(null)}break
    case 'stop':
      abort()
      if(g.map.range){
        if(ids.length&&!g.rangeResult)sound.play('hold')
        g.orderSquads(ids,0,0,null,'stop')
      }else{speech.say('wait');g.order(ids,0,0,null,'stop')}
      break
    case 'abort':abort();break
    case 'attack':case 'rally':abort();s.mode=k;break
    case 'cancel':g.cancel(id,+n);break
    case 'upgrade':if(!message(g.upgrade(id)))hud.flash('Улучшение добавлено в очередь');break
    case 'train':if(!message(g.train(id,n)))sound.play('order');break
  }
  if(playable())hud.update(performance.now(),true)
}
function issue(p,target=null,facing=null,append=false){
  const s=state,g=s.game,side=sideOf(g)
  if(s.mode==='escort'){
    if(!target||target.team!==side||!isShooter(target)){message('Укажите свой стрелковый отряд');return}
    if(fieldOrder('escort',{target:target.id})){
      abort()
      s.ids=g.squadSelection(s.ids,side)
      s.hud.update(performance.now(),true)
    }
    return
  }
  if(!s.ids.some(id=>g.get(id)?.team===side)&&!(g.map.control&&s.mode==='rally'))return
  if(g.map.control&&target?.kind==='hospital')target=g.camps[target.team]
  if(g.map.control&&target?.wounded&&!s.ids.some(id=>g.get(id)?.support==='evac'))target=null
  const flag=g.map.control&&!s.mode?.startsWith('grenade')&&s.mode!=='assist'&&
    (target?.resource?target:!target&&!s.mode&&facing==null&&g.points.find(q=>Math.hypot(q.x-p.x,q.z-p.z)<=CAPTURE_RADIUS))
  if(flag){p={x:flag.x,z:flag.z};target=null}
  if(g.map.control&&target?.rangeRoom&&target.team===side&&!s.mode&&!g.get(s.ids[0])?.support)
    target={kind:'range-cover',x:target.x,z:target.z,coverId:target.rangeRoom}
  if(g.map.control&&s.view.lens&&target&&['unit','building','range-cover'].includes(target.kind))
    p={x:target.x,z:target.z}
  if(p.sky){s.hud.flash('Укажите место на земле');return}
  if(p.x<0||p.z<0||p.x>g.map.width||p.z>g.map.height){message('Цель за пределами карты');return}
  if(g.map.control&&s.ids[0]===g.balloons[side].id){
    if(fieldOrder('flight',{x:p.x,z:p.z})){abort();sound.play('order')}
    return
  }
  if(target?.kind==='balloon')target=null
  if(g.map.control&&(s.mode==='rally'||s.ids[0]===g.camps[side].id)){
    if(fieldOrder('rally',p)){s.hud.flash('Точка сбора установлена');abort()}
    return
  }
  if(s.mode==='grenade'){
    if(g.map.control?!fieldOrder('grenade',p):message(throwGrenade(g,s.ids,p)))return
    sound.play('attack');abort();s.hud.update(performance.now(),true)
    return
  }
  if(g.map.control&&target===g.camps[side]&&!s.mode){
    command('rangeRetreat')
    return
  }
  if(s.mode==='move'&&target?.team===1-side)target=null
  const attack=s.mode==='attack'||target?.team===1-side
  if(target?.remote&&!g.supply.open){
    message('Для добычи нужен тракт. Нажмите «Проложить тракт» в журнале.')
    return
  }
  if(g.map.relief&&target?.team===1-side){
    const gun=s.ids.map(id=>g.get(id)).find(u=>u?.type==='fieldgun')
    if(gun&&g.lane(gun,target).blocked)s.hud.flash('Цель закрыта от пушки. Смените позицию.')
  }
  if(g.map.range){
    if(g.rangeResult)return
    if(g.map.control){
      if(!fieldOrder(flag?'capture':'order',{x:p.x,z:p.z,point:flag?.id,target:target?.id,
        cover:target?.coverId,mode:s.mode??'auto',angle:facing,append}))return
    }else g.orderSquads(s.ids,p.x,p.z,target?.id,s.mode==='attack'?'attack':'auto',target?.coverId,facing)
  }
  else g.order(s.ids,p.x,p.z,target?.id,s.mode==='attack'?'attack':'auto',target?.coverId)
  const actor=g.get(s.ids[0])
  if(g.map.control){
    if(!attack)reply(s,actor,s.mode==='assist'?'assist':'order')
  }
  else if(actor?.kind==='unit'&&!g.map.range){
    const line=attack?'fight':actor.type==='worker'&&target?.kind==='node'?target.type==='wood'?'wood':'gather':actor.task==='road'?'pave':actor.task==='build'?'raise':'go'
    speech.say(line,0,sound.location(actor,s.view)[0])
  }
  sound.play(g.map.range&&attack?'attack':'order');s.view.effect({...p,type:attack?'attack':'move'})
  abort()
}
function minimap(e){
  const b=$('map').getBoundingClientRect(),g=state.game
  const u=clamp((e.clientX-b.left)/b.width,0,1),v=clamp((e.clientY-b.top)/b.height,0,1)
  const p=g.map.control?mapTarget(g.map,state.hud.transform,u,v):{x:u*g.map.width,z:v*g.map.height}
  if(!p)return false
  const {x,z}=p
  if(state.mode==='placeSquad'){
    if(e.button===0)placePractice(p,e.shiftKey)
    else abort()
    return false
  }
  if(state.mode==='grenade'&&e.button!==0){abort();return}
  if(e.button===2||state.mode){
    const r=CAPTURE_RADIUS*(state.hud.markerScale??1)
    const target=g.map.control?miniOrderTarget(g,state.hud.marks,p,r,sideOf(g)):null
    issue(p,target,null,e.shiftKey)
  }
  else {state.follow=state.track=null;Object.assign(state.view,{x,z});state.view.update()}
  return true
}
function pointer(e){
  mouse={x:e.clientX,y:e.clientY,field:e.target.id==='world',
    edge:e.pointerType==='mouse'&&e.type==='pointermove'&&!e.buttons}
  if(!playable())return
  const s=state,v=s.view,d=s.drag
  if(s.mapDrag){if(s.mapDrag.id===e.pointerId)minimap(e);return}
  if(!d||d.id!==e.pointerId)return
  const dx=mouse.x-d.x,dy=mouse.y-d.y
  if(d.orbit){
    v.yaw-=dx*.006
    setTilt(v,tiltDegrees(v)+dy*.24)
    d.x=mouse.x;d.y=mouse.y
    return
  }
  if(d.practice){
    if(Math.hypot(dx,dy)>6)d.angle=bearing(d.anchor,v.ground(mouse.x,mouse.y))
    return
  }
  if(d.button===0){
    if(Math.hypot(dx,dy)>6||d.box){d.box=true;d.dx=dx;d.dy=dy}
    return
  }
  if(d.deploy){
    if(Math.hypot(dx,dy)>6||d.angle!=null){
      d.angle=bearing(d.anchor,v.ground(mouse.x,mouse.y))
      d.plan=s.game.previewOrder(s.ids,d.anchor.x,d.anchor.z,null,d.angle)
    }
    return
  }
  // Keep the full displacement when the pointer leaves the click tolerance.
  if(!d.panning&&Math.hypot(dx,dy)<=5)return
  d.panning=true
  $('world').style.cursor='grabbing'
  s.follow=s.track=null
  v.pan(-dx/v.scale,-dy/v.scale/Math.max(.3,v.sy));v.update()
  d.x=mouse.x;d.y=mouse.y
}
const swordCursor='url("data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32"><path fill="#fff1cc" stroke="#241810" stroke-width="2" stroke-linejoin="round" d="M26 3l-1 8-12 12-4-4L21 5z"/><path fill="#8a5236" stroke="#241810" stroke-width="2" stroke-linejoin="round" d="M7 16l9 9-2 2-3-3-5 5-3-3 5-5-3-3z"/></svg>')+'") 26 3, crosshair'
const squadTarget=(s,t)=>s.game.map.range&&t?.team===1-sideOf(s.game)&&(t.kind==='unit'||s.game.map.control&&t.kind==='building')&&t.hp>0&&s.ids.some(id=>{
  const u=s.game.get(id);return u?.team===sideOf(s.game)&&u.kind==='unit'&&u.hp>0
})
function placePractice(point,repeat,angle){
  const s=state,{units,error}=s.game.place(practiceSpec(s,point,angle))
  if(message(error))return
  if(!repeat)select(units.map(u=>u.id))
  else s.hud.update(performance.now(),true)
}
function hover(){
  const s=state,v=s.view
  if(s.review)return
  s.grenadeAim=null
  if(s.mode==='placeSquad'){
    s.hover=s.coverPreview=null
    const p=s.drag?.anchor??(mouse.field?v.ground(mouse.x,mouse.y):null)
    s.practice.plan=p?s.game.plan(practiceSpec(s,p,s.drag?.angle)):null
    $('world').style.cursor=s.practice.plan?.error?'not-allowed':'crosshair'
    return
  }
  if(s.mode==='grenade'&&!grenadeStatus(s.game,s.ids,undefined,sideOf(s.game)))abort()
  if(s.drag?.deploy){
    s.coverPreview=null;s.hover=null;s.lastHover=0
    $('world').style.cursor='crosshair'
    return
  }
  if(!mouse.field||s.drag?.box||s.drag?.panning||s.mapDrag||(!s.placing&&!s.mode&&now<s.panUntil)){
    s.hover=null;s.coverPreview=null;s.lastHover=0;s.valid=false;v.preview(null)
    if(!s.drag?.panning)$('world').style.cursor='default'
    return
  }
  s.cursor=v.ground(mouse.x,mouse.y)
  if(s.mode==='grenade'){
    s.hover=s.coverPreview=null
    s.grenadeAim=grenadeStatus(s.game,s.ids,s.cursor,sideOf(s.game))
    s.valid=s.grenadeAim.valid
    $('world').style.cursor=s.valid?'crosshair':'not-allowed'
    return
  }
  const place=s.placing
  if(place){
    s.reason=placeError(place,s.cursor);s.valid=!s.reason
    v.preview(place,s.cursor.x,s.cursor.z,s.valid)
    s.hover=null
  }else if(!s.lastHover||now-s.lastHover>72||Math.hypot(mouse.x-s.mx,mouse.y-s.my)>3){
    s.hover=v.hitTest(mouse.x,mouse.y);s.mx=mouse.x;s.my=mouse.y;s.lastHover=now
  }
  s.coverPreview=null
  if(s.mode==='escort'){
    $('world').style.cursor=s.hover?.team===sideOf(s.game)&&isShooter(s.hover)?'crosshair':'not-allowed'
    return
  }
  if(s.game.map.range&&!s.placing&&s.mode!=='attack'&&s.hover?.team!==1-sideOf(s.game)){
    const cover=s.hover?.coverId??(s.hover?.type==='house'?'house':null)
    if(cover||!s.hover?.rangeRoom&&s.game.map.cover.some(c=>inBox(s.cursor.x,s.cursor.z,c,3)))
      s.coverPreview=s.game.previewOrder(s.ids,s.cursor.x,s.cursor.z,cover).layout
  }
  const cursor=squadTarget(s,s.hover)?swordCursor:s.coverPreview?.points.length?'crosshair':place||s.mode?place&&!s.valid?'not-allowed':'crosshair':s.hover?'pointer':'default'
  if($('world').style.cursor!==cursor)$('world').style.cursor=cursor
}
document.addEventListener('pointerdown',e=>{
  gesture();if(!playable())return
  const s=state,el=e.target
  if(s.review||s.drag||s.mapDrag||e.button>2)return
  if(el.id==='map'){
    e.preventDefault()
    const pan=e.button===0&&!s.mode
    if(minimap(e)&&pan){s.mapDrag={id:e.pointerId};el.setPointerCapture(e.pointerId)}
    return
  }
  if(el.id!=='world')return
  s.rangeSettings=s.cameraOpen=false
  if(e.button!==0)e.preventDefault()
  el.setPointerCapture(e.pointerId)
  pointer(e);const {x,y}=mouse
  if(s.game.map.control&&e.altKey&&e.button===0){
    e.preventDefault()
    s.drag={id:e.pointerId,x,y,button:e.button,panning:true,orbit:true}
    el.style.cursor='grabbing'
    return
  }
  if(s.mode==='placeSquad'&&e.button!==1){
    if(e.button===2)abort()
    else s.drag={id:e.pointerId,x,y,button:0,practice:true,anchor:s.view.ground(x,y)}
    return
  }
  if(e.button!==0){
    s.drag={id:e.pointerId,x,y,button:e.button,panning:e.button===1,append:e.shiftKey}
    if(e.button===2&&s.game.map.range&&s.ids.length&&!s.mode&&!s.game.rangeResult&&s.game.get(s.ids[0])?.kind!=='balloon'){
      const target=s.view.hitTest(x,y,true),p=s.view.ground(x,y)
      if(!p.sky&&!squadTarget(s,target)){
        const cover=target?.coverId??(target?.type==='house'?'house':null)
        Object.assign(s.drag,{deploy:true,anchor:p,plan:s.game.previewOrder(s.ids,p.x,p.z,cover)})
      }
    }
    if(s.drag.panning)el.style.cursor='grabbing'
    return
  }
  const p=s.view.ground(x,y),target=s.view.hitTest(x,y,!!s.mode)
  if(s.placing){
    const type=s.placing
    if(type==='road'){
      if(message(placeError(type,p)))return
      if(!s.anchor){s.anchor=p;sound.play('place');return}
      if(!message(s.game.buildRoad(s.ids,s.anchor.x,s.anchor.z,p.x,p.z))){
        sound.play('place');speech.say('pave');abort();s.hud.flash('Началось мощение дороги')
      }
      return
    }
    const err=placeError(type,p)||s.game.build(s.ids,type,p.x,p.z)
    if(!message(err)){
      sound.play('place');speech.say('raise');abort()
      const b=s.game.buildings.at(-1)
      select([b.id]);s.hud.flash('Заложено здание «'+DEFS[type].name+'»')
    }
  }else if(s.mode)issue(p,target,null,e.shiftKey)
  else s.drag={id:e.pointerId,x,y,button:0,box:false}
})
document.addEventListener('pointermove',pointer)
document.documentElement.addEventListener('pointerleave',()=>{mouse.field=false})
document.addEventListener('pointercancel',clearInput)
document.addEventListener('lostpointercapture',e=>{
  if(state?.drag?.id===e.pointerId||state?.mapDrag?.id===e.pointerId)clearInput()
})
document.addEventListener('pointerup',e=>{
  if(!playable())return
  const s=state,d=s.drag
  if(s.mapDrag?.id===e.pointerId){s.mapDrag=false;if(s.mapFull)command('rangeOverview');return}
  if(!d||d.id!==e.pointerId)return
  pointer(e)
  s.drag=null
  if(d.panning){
    s.lastHover=0;s.panUntil=now+125
    $('world').style.cursor='default'
    return
  }
  if(d.button!==e.button)return
  if(d.practice){placePractice(d.anchor,e.shiftKey,d.angle);return}
  if(d.button===2){
    if(d.deploy&&d.angle!=null){issue(d.anchor,null,d.angle,d.append||e.shiftKey);return}
    const target=s.view.hitTest(d.x,d.y,true)
    if(s.placing||s.mode==='grenade'||s.mode&&!squadTarget(s,target))abort()
    else issue(s.view.ground(d.x,d.y),target,null,d.append||e.shiftKey)
    return
  }
  const v=s.view,g=s.game
  let prev=s.ids.filter(i=>g.get(i)?.team===sideOf(g)&&g.get(i).kind==='unit')
  let selected=[]
  if(d.box){
    for(const u of g.units)if(u.team===sideOf(g)){
      const p=v.project(u.x,u.z,g.map.groundY(u.x,u.z)+.75)
      if((p.x-d.x)*(p.x-d.x-d.dx)<=0&&(p.y-d.y)*(p.y-d.y-d.dy)<=0)selected.push(u.id)
    }
    if(e.shiftKey)selected.push(...prev)
  }else{
    const hit=v.hitTest(e.clientX,e.clientY)
    if(g.map.range){
      if(s.practice&&hit?.team===1-sideOf(g)&&!hit.abandoned&&['unit','hospital','building','balloon'].includes(hit.kind)){
        practiceSide(s,hit.team)
        prev=[]
      }
      if(g.map.control&&hit?.team===sideOf(g)&&hit.kind==='hospital'){s.campPage='hospital';s.wardPage=0;selected=[g.camps[sideOf(g)].id]}
      else if(g.map.control&&hit?.team===sideOf(g)&&(hit.type==='hall'||hit.kind==='balloon')){s.campPage=false;selected=[hit.id]}
      else if(g.map.control&&hit?.resource){
        const p=hit
        s.hud.flash('Точка №'+p.id+' · '+(p.contested?'Бой за точку':p.owner==null?'Нейтральная':p.owner?'У противника':'Под нашим контролем'))
        selected=s.ids
      }else if(hit?.team===sideOf(g)&&hit.kind==='unit'){
        const group=g.squadSelection([hit.id])
        selected=e.shiftKey?(prev.includes(hit.id)?prev.filter(id=>!group.includes(id)):prev.concat(group)):group
      }else if(e.shiftKey)selected=prev
    }else if(hit){
      selected=[hit.id]
      if(hit.kind==='unit'&&!hit.team){
        if(now-s.lastClick<320&&s.clicked===hit.type)selected=g.units.filter(u=>u.type===hit.type&&!u.team&&v.sees(u.x,u.z)).map(u=>u.id)
        else if(e.shiftKey)selected=prev.includes(hit.id)?prev.filter(id=>id!==hit.id):prev.concat(hit.id)
        s.clicked=hit.type;s.lastClick=now
      }
    }
  }select(selected)
})
document.addEventListener('contextmenu',e=>e.preventDefault())
document.addEventListener('wheel',e=>{
  if(playable()&&state.game.map.control&&e.altKey&&e.target.id==='world'){
    e.preventDefault()
    if(state.drag||state.mapDrag)return
    const v=state.view
    setTilt(v,tiltDegrees(v)-clamp((e.deltaY||e.deltaX)*(e.deltaMode?30:1),-150,150)*.06)
    state.lastHover=0;state.hud.update(performance.now(),true)
    return
  }
  if(playable()&&state.game.map.control&&e.shiftKey&&['world','map'].includes(e.target.id)){
    e.preventDefault()
    if(state.drag||state.mapDrag)return
    const v=state.view
    v.yaw+=clamp((e.deltaY||e.deltaX)*(e.deltaMode?30:1),-144,144)*Math.PI/1800
    v.update();state.lastHover=0;state.hud.update(performance.now(),true)
    return
  }
  if(playable()&&!state.review?.textures&&e.target.id==='world'){
    e.preventDefault();state.view.zoom(Math.exp(clamp(e.deltaY,-170,170)*.00146),e.clientX,e.clientY)
  }
},{passive:false})
document.addEventListener('input',e=>{
  if(e.target.id==='cameraTilt'&&playable()&&state.game.map.control){
    setTilt(state.view,+e.target.value)
    state.hud.update(performance.now(),true)
  }
})
function activateButton(b,shift){
  if(!b||b.disabled||loading)return
  if(b.getAttribute('aria-disabled')==='true'){if(b.dataset.hint)state?.hud.tooltip(b);return}
  gesture()
  if(b.tagName==='BUTTON')b.blur()
  const [action,value]=b.dataset.do.split(':')
  if(!state?.game.map.range||!['stop','pause','rangeRetreat','rangeBayonet','rangeInspect'].includes(action))sound.play('click')
  command(action,value,shift)
}
document.addEventListener('click',e=>activateButton(e.target.closest('[data-do]'),e.shiftKey))
document.addEventListener('pointerover',e=>{if(playable())state.hud.tooltip(e.target.closest('[data-info],[data-hint]'))})
document.addEventListener('keydown',e=>{
  const k=e.code
  if(!sound.ctx)gesture()
  if(e.altKey&&(k==='Enter'||k==='NumpadEnter')){
    e.preventDefault();if(!e.repeat)command('screen');return
  }
  if(k==='KeyC'&&menu.screen==='council'&&!e.repeat){back();return}
  if(k==='F2'&&playable()&&state.game.map.control){
    e.preventDefault()
    if(!e.repeat)command('balloon')
    return
  }
  if(k==='F1'&&playable()&&state.game.map.control){
    e.preventDefault()
    if(e.repeat)return
    if(state.mapFull)command('rangeOverview')
    state.rangeSettings=state.cameraOpen=state.campPage=false
    const camp=state.game.camps[sideOf(state.game)]
    if(camp.hp>0)select([camp.id])
    else state.hud.flash('Штаб уничтожен',true)
    return
  }
  if(k==='F1'&&!loading&&(!menu.screen||menu.screen==='pause'||menu.screen==='wiki')){
    e.preventDefault();if(menu.screen==='wiki')back();else command('wiki');return
  }
  if(k==='F9'&&!menu.screen&&!loading){e.preventDefault();command('archive');return}
  if(k==='F5'&&playable()&&!state.game.map.range){e.preventDefault();state.hud.flash(save('slot-1')?'Быстрое сохранение · Ячейка 1':'Не удалось сохранить');return}
  if(k==='Escape'){e.preventDefault();if(!e.repeat)back();return}
  if(!playable()||e.altKey||e.metaKey)return
  if(k==='F3'){e.preventDefault();stats=!stats;$('stats').hidden=!stats;return}
  if(k.startsWith('Digit')){
    e.preventDefault()
    const i=k.slice(-1),s=state
    if(e.ctrlKey)s.groups[i]=s.ids.slice()
    else if(s.groups[i]){
      const center=now-s.groupTime<370&&s.lastGroup===i
      if(s.game.map.range)selectCompany(s.groups[i],e.shiftKey,center)
      else select(s.groups[i],center)
      s.lastGroup=i;s.groupTime=now
    }
    return
  }
  if(e.ctrlKey)return
  if(k.startsWith('Arrow')){
    if(e.target.isContentEditable||e.target.matches?.('input,textarea,select'))return
    // Consume repeats too. Otherwise WebKit also sends the camera key to
    // the macOS responder chain, which can sound the system alert.
    e.preventDefault()
    keys.add(k)
    return
  }
  if(state.game.map.control){
    if(k==='Home'){e.preventDefault();if(!e.repeat)command('cameraPreset','default');return}
    if(k==='PageUp'||k==='PageDown'){
      e.preventDefault()
      if(!e.repeat)setTilt(state.view,tiltDegrees(state.view)+(k==='PageUp'?2:-2))
      keys.add(k);return
    }
    if(k==='Tab'){e.preventDefault();if(!e.repeat)command('rangeOverview');return}
    if(k==='KeyT'){e.preventDefault();if(!e.repeat)command('alignFront');return}
    if(k==='KeyH'){e.preventDefault();if(!e.repeat)command('camp');return}
    if(k.startsWith('Key')&&(GRID+'KL').includes(k.slice(3))){
      e.preventDefault()
      if(!e.repeat)activateButton($('panel').querySelector('[data-grid="'+k.slice(3)+'"]'),e.shiftKey)
      return
    }
  }
  keys.add(k)
  const rangeKey=state.game.map.range&&({KeyM:'rangeMove',KeyG:'rangeGrenade',KeyB:'rangeBayonet',KeyV:'rangeSilence',KeyZ:'rangeRetreat',KeyH:'focus'}[k])
  const act=rangeKey||{KeyC:'city',Space:'pause',KeyH:'hall',KeyB:'worker',KeyF:'army',KeyR:'attack',KeyX:'stop',KeyP:'pause',KeyV:'advisor'}[k]
  if(act){e.preventDefault();if(!e.repeat)command(act)}
})
document.addEventListener('keyup',e=>keys.delete(e.code))
window.addEventListener('cloudfailure',e=>state?.hud.flash(e.detail,true))
window.addEventListener('savefailure',e=>state?.hud.flash(e.detail?'Сделана резервная копия. Проверьте свободное место.':'Не удалось сохранить игру. Проверьте свободное место.',true))
window.addEventListener('blur',clearInput)
document.addEventListener('fullscreenchange',refreshScreenButtons)
document.addEventListener('webkitfullscreenchange',refreshScreenButtons)
window.addEventListener('resize',()=>{if(state&&!loading){state.view.size();state.view.draw(0,state);state.hud.update(performance.now(),true)}})
window.addEventListener('pagehide',()=>{state?.link?.close();save()})
window.addEventListener('beforeunload',()=>save())
document.addEventListener('visibilitychange',()=>{
  clearInput()
  if(document.hidden&&playable()&&!state.link){save();state.paused=true}
  else now=performance.now()
})
function advance(s,dt){
  const g=s.game,v=s.view
  if(s.review){
    if(s.review.mode!=='idle')s.review.time+=dt
    v.draw(dt,s);return
  }
  const key=(a,b)=>+(keys.has(a)||keys.has(b))
  let x=key('KeyD','ArrowRight')-key('KeyA','ArrowLeft'),z=key('KeyS','ArrowDown')-key('KeyW','ArrowUp')
  if(prefs.edge&&mouse.field&&mouse.edge&&!s.drag&&!s.mapDrag&&!s.mapFull){
    const edge=(p,size)=>clamp((p-size+12)/10,0,1)-clamp((12-p)/10,0,1)
    const ex=edge(mouse.x,innerWidth),ez=edge(mouse.y,innerHeight)
    const speed=Math.max(1,Math.hypot(ex,ez))
    x+=ex/speed;z+=ez/speed
  }
  const step=v.span*dt*.79
  const tilt=Number(keys.has('PageUp'))-Number(keys.has('PageDown'))
  if(tilt&&g.map.control)setTilt(v,tiltDegrees(v)+tilt*dt*47)
  const turn=key('KeyE','BracketRight')-key('KeyQ','BracketLeft')
  if(!g.map.control||!s.drag&&!s.mapDrag)v.yaw+=turn*dt*1.35
  if(x||z||turn)s.panUntil=now+110
  if(x||z)s.follow=s.track=null
  if(s.follow){
    const load=g.supply.loads.find(f=>f.id===s.follow)
    if(load){v.x=load.x;v.z=load.z;s.panUntil=now+100}
    else s.follow=null
  }
  v.pan(x*step,z*step/Math.max(.3,v.sy));v.update()
  const simTime=s.paused?0:dt*s.speed
  if(s.link)s.link.apply(s)
  else{
    const tick=g.map.control?1/30:1/60
    s.acc+=simTime
    while(s.acc>=tick){g.tick(tick);s.acc-=tick}
  }
  for(const e of g.events.splice(0)){
    if(g.map.control&&!s.link&&!s.practice&&!g.canSeeEvent(0,e))continue
    if(e.type==='fieldCall'){s.calls.add(e,sideOf(g),now);continue}
    if(e.type==='dispatch'){if(e.team===sideOf(g))s.hud.flash(e.text,e.alarm);continue}
    if(e.text)s.hud.flash(e.text,true)
    if(e.type==='fire')speech.say(g.get(e.targetId)?.fire?'burn':'storm',2)
    if(e.type==='news'&&e.text?.includes('Совет ждёт'))speech.say('petition',2)
    if(e.type==='feast')speech.say(e.text.startsWith('Ярмарка')?'fair':'feast',2)
    if(e.type==='wave')speech.say('herald',1)
    if(e.type==='delivery'&&e.remote&&g.supply.delivered===e.amount)s.hud.flash('Первая повозка прибыла с промысла!')
    if(e.type==='build'&&e.entityType==='warehouse'&&!e.team)s.hud.flash('Склад готов. Выберите его и нажмите «Снабжение».')
    if(e.type==='pave'&&e.completed&&!g.get(e.targetId)?.nextSection)s.hud.flash('Дорога готова · Скорость +30%')
    if(!e.team&&e.type==='build'&&e.entityType==='barracks'&&!g.mission)speech.say('barracks',2)
    else if(!e.team&&['train','build','upgrade'].includes(e.type))speech.say(({train:'reinforce',build:'report',upgrade:'upgrade'})[e.type],1)
    if(!e.team&&['train','build','upgrade'].includes(e.type)){
      s.hud.flash(({train:'В строю',build:'Построено',upgrade:'Улучшено'})[e.type]+' · '+DEFS[e.entityType].name)
    }
    if(!g.map.range&&e.type==='hit'&&e.team&&g.time-(s.lastAlarm??-50)>18){
      s.hud.flash('Противник атакует!',true);s.lastAlarm=g.time
    }
    v.effect(e);sound.event(e,v,s.speed)
  }
  s.ids=s.ids.filter(id=>{const e=g.get(id);return e&&(g.map.control?e.team===sideOf(g)&&!e.abandoned:e.team!==1||v.visible(e))})
  if(g.map.control){
    const call=s.calls.next(g,sideOf(g),speech.speaking,now)
    if(call&&prefs.voice&&prefs.sound&&!document.hidden){
      speech.stop()
      speech.say(call.line,0,sound.location(call.unit,v)[0],call.report?seconds=>{
        const reports=s.reports??=new Map()
        reports.set(call.unit.rangeSquad,performance.now()+Math.max(3000,seconds*1000+650))
      }:null)
    }
    if(s.track){
      const group=g.units.filter(u=>u.rangeSquad===s.track&&!u.parentId&&u.hp>0&&!u.abandoned)
      if(!group.length)s.track=null
      else{Object.assign(v,centre(group));v.update()}
    }
    if(g.rangeResult&&s.mapFull)command('rangeOverview')
    if(s.detaching&&!g.companies.get(s.detaching)?.escortFor)s.detaching=null
    if(g.get(s.ids[0])?.kind==='unit')s.ids=g.squadSelection(s.ids,sideOf(g),!s.detaching)
    for(const key in s.groups)s.groups[key]=g.squadSelection(s.groups[key],sideOf(g),false)
    s.numbered??=new Set()
    for(const c of g.hospitals[sideOf(g)].lost)s.numbered.delete(c.key)
    for(const group of g.army(sideOf(g))){
      const u=group[0]
      if(s.numbered.has(u.rangeSquad))continue
      const free=Array.from({length:9},(_,i)=>i+1).find(k=>!s.groups[k]?.length)
      if(free)s.groups[free]=group.map(m=>m.id)
      s.numbered.add(u.rangeSquad)
    }
  }
  if(s.placing&&!s.ids.some(i=>g.get(i)?.type==='worker'))abort()
  hover()
  v.draw(simTime,s)
  s.hud.update(now)
  if(g.status!=='playing'){abort();menu.result(g);sound.play(g.status);speech.say(g.status==='lost'?'lost':'win'+g.mission,2);return}
  if(!g.map.range&&g.time-s.lastSave>20&&!save())s.hud.flash('Не удалось сохранить игру. Проверьте свободное место.',true)
  frames++
  if(now-sample>1000&&frames>1){
    const {triangles,drawCalls}=v.renderer.info.render
    $('stats').textContent=(v.renderer.backend.isWebGPUBackend?'WebGPU':'WebGL 2')+' · '+Math.round(frames*1000/(now-sample))+' FPS · '+Math.round(triangles/1000)+'k тр. · '+drawCalls+' выз.'
    frames=0;sample=now
  }
}
function frame(ms){
  const dt=clamp((ms-now)/1000,0,.15)
  now=ms
  if(playable())advance(state,dt)
  sound.frame(state?.game??null,state?.view??null,!!menu.screen||!!state?.paused,state?.speed)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
