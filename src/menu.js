import {altKeyLabel,screenButton,screenShortcut,toggleScreen} from './fullscreen.js'
import {mac} from './mac.js'
import {atlas} from './atlas.js'
import {regions} from './regions.js'
import {campaign,icon,star,rule,timecode,roman} from './emblems.js'
export const $=id=>document.getElementById(id)
import {online,account,login,logout,syncMessage} from './cloud.js'
import {read,store,players,player,activate,namePlayer,openProfiles} from './profiles.js'
export {read,store,player}
await openProfiles()
const defaults={sound:true,volume:.64,music:.42,voice:.90,difficulty:1,edge:true,light:false,interiors:true}
export const prefs={...defaults,...read('options',{})}
const button=(key,title,i='',cls='')=>'<button class="btn '+cls+'" data-do="'+key+'">'+(i?icon(i):'')+'<span>'+title+'</span></button>'
export const small=(key,title,i)=>'<button data-do="'+key+'" title="'+title+'" aria-label="'+title+'">'+icon(i)+'</button>'
const close=small('back','Назад','dismiss')
export class Menus{
  constructor(api){
    this.api=api
    $('dust').innerHTML=Array.from({length:42},()=>'<i style="left:'+Math.random()*100+'%;animation-delay:-'+Math.random()*18+'s;animation-duration:'+(7+Math.random()*11)+'s"></i>').join('')
    this.home()
    $('modal').oninput=e=>{
      const k=e.target.name
      if(!Object.hasOwn(defaults,k))return
      prefs[k]=e.target.type==='checkbox'?e.target.checked:+e.target.value
      store('options',prefs);api.options()
    }
  }
  home(){
    this.hide();$('game').hidden=true;$('menu').hidden=false
    $('front').innerHTML='<div class="toplinks">'+small('audio',prefs.sound?'Выключить звук':'Включить звук',prefs.sound?'sound':'muted')+screenButton()+'</div>'+
      '<div class="mast"><div class="seal">'+star+'</div><h1>Контроль<br><span>карты</span></h1>'+rule+
      '<div class="tagline">Стратегия в реальном времени</div><nav>'+
      button('rangeStart:control','Бой с ботом','swords','primary')+
      button('help','Как играть','book')+button('options','Настройки','settings')+'</nav>'+
      '<p class="pc">Для игры нужны мышь и клавиатура</p></div>'
  }
  accounts(create=false){
    const submit=async action=>{
      if(this.switching)return
      this.switching=true
      const btn=$('profileSubmit'),before=btn.textContent
      btn.disabled=true;btn.textContent='Подождите…'
      try{
        await action()
        Object.assign(prefs,defaults,read('options',{}));this.api.options()
        this.home()
      }catch(err){
        if($('nameError'))$('nameError').textContent=err.message
      }finally{this.switching=false;btn.disabled=false;btn.textContent=before}
    }
    if(account){
      this.show('players',this.heading('Профиль правителя',account.name)+
        '<p data-sync></p><p class="note">На другом компьютере откройте эту же ссылку и войдите под тем же именем. У каждого игрока отдельные сохранения и настройки.</p>'+
        '<div id="nameError" role="alert"></div><button id="profileSubmit" class="btn">Выйти из профиля</button>'+button('back','Вернуться','check','primary'))
      document.querySelector('[data-sync]').textContent=syncMessage()
      $('profileSubmit').onclick=()=>submit(logout)
      return
    }
    this.show('players',this.heading('Сохранения на сервере',create?'Новый профиль':'Вход в игру')+
      '<form id="cloudForm"><label for="loginName">Игровое имя</label>'+
      '<input id="loginName" autocomplete="username" minlength="2" maxlength="22" required placeholder="Например, Ярослав">'+
      '<label for="secret">Пароль</label><input id="secret" type="password" minlength="8" maxlength="128" required autocomplete="'+(create?'new':'current')+'-password" placeholder="Не менее 8 знаков">'+
      '<div id="nameError" role="alert"></div><button id="profileSubmit" class="btn primary">'+(create?'Создать профиль':'Войти')+'</button></form>'+
      '<button class="btn" type="button" id="toggleAccount">'+(create?'Уже есть профиль? Войти':'Создать профиль')+'</button>'+
      '<p class="note">'+(create?'Выберите псевдоним и отдельный пароль. Запишите их, автоматического восстановления пока нет. Новый профиль начнётся с пустых ячеек.':'Войдите под тем же именем на другом компьютере, чтобы продолжить кампанию. Без входа прогресс остаётся на этом устройстве.')+'</p>'+
      '<button id="localAccount" class="localAccount">Профили этого устройства</button>')
    $('toggleAccount').onclick=()=>{if(!this.switching)this.accounts(!create)}
    $('localAccount').onclick=()=>{if(!this.switching)this.profiles()}
    $('cloudForm').onsubmit=e=>{
      e.preventDefault()
      const name=$('loginName').value.trim(),pwd=$('secret').value
      submit(()=>login(name,pwd,create))
    }
    $('loginName').focus()
  }
  profiles(){
    const here=player(),guest=here.name==='Гость'
    this.show('players',this.heading('Летопись трёх городов','Профили игроков')+
      '<div id="families"></div><form id="names"><label for="ruler">Имя правителя</label><input id="ruler" placeholder="Например, Мирослав" autocomplete="off" maxlength="22" required>'+
      '<div role="alert" id="nameError"></div><button class="btn primary" value="rename">'+(guest?'Дать имя текущему профилю':'Сохранить имя')+'</button>'+
      '<button class="btn" value="new">'+icon('plus')+'Создать отдельный профиль</button></form>'+
      '<p class="note">У каждого игрока своя кампания и четыре ячейки. Профили доступны всем, кто пользуется этим браузером. Для переноса на другой компьютер выгрузите запись в меню сохранений.</p>')
    const form=$('names'),field=$('ruler'),list=$('families')
    if(!guest)field.value=here.name
    const apply=async fn=>{
      if(this.switching)return
      this.switching=true
      try{
        await fn()
        Object.assign(prefs,defaults,read('options',{}));this.api.options()
        this.home()
      }catch(err){if($('nameError'))$('nameError').textContent=err.message}
      finally{this.switching=false}
    }
    for(const p of players()){
      const b=document.createElement('button')
      b.className='family';b.textContent=p.name
      const note=document.createElement('small')
      note.textContent=p.id===here.id?'Выбран':'Войти'
      b.disabled=p.id===here.id;b.append(note);list.append(b)
      b.onclick=()=>apply(()=>activate(p.id))
    }
    form.onsubmit=e=>{e.preventDefault();apply(()=>namePlayer(field.value,e.submitter?.value==='new'))}
    field.select();field.focus()
  }
  hide(){this.screen='';$('veil').hidden=true;$('modal').className='metal'}
  show(screen,body,closable=true){
    this.screen=screen;$('veil').hidden=false;$('modal').className='metal '+screen
    $('modal').innerHTML=(closable?close:'')+body
    $('modal').scrollTop=0
  }
  heading(sub,name){return '<div class="eyebrow">'+sub+'</div><h2>'+name+'</h2>'+rule}
  chapters(m=read('save')?.mission??[0,1,2,3,4,5].find(i=>!read('won',[]).includes(i))??0){
    this.m=m
    const ch=campaign[m],wins=read('won',[])
    const base=m>=3?3:0
    this.show('chapters','<div class="eyebrow">Летопись трёх городов</div>'+
      '<div class="tabs storyModes">'+['Военные главы','Экономические главы'].map((title,i)=>'<button data-do="branch:'+(3*i)+'" class="'+(base===3*i?'active':'')+'">'+icon(i?'home':'swords')+title+'</button>').join('')+'</div>'+
      '<div class="tabs">'+campaign.map((item,i)=>i<base||i>=base+3?'':'<button class="'+(i===m?'active':'')+'" data-do="chapter:'+i+'">'+(wins.includes(i)?icon('check',16):roman[i+1])+' &nbsp;'+item.title+'</button>').join('')+'</div>'+
      '<div class="mapstory">'+atlas(m)+'<div class="eyebrow">Глава '+roman[m+1]+' &nbsp; / &nbsp; '+ch.where+'</div><p>'+ch.story+'</p><strong>'+ch.goal+'</strong><div class="landHint"><b>'+regions[m].name+'</b> · '+regions[m].hint+'</div></div>'+
      (base?'<div class="peaceHint">Без войск и набегов · Хозяйство и указы открываются клавишей C</div>':'')+
      (m===0&&prefs.interiors?'<div style="margin-top:12px;color:#ffe1a3">Задержите мышь над ратушей, чтобы увидеть писцов за работой.</div>':'')+
      '<div class="difficulties">'+['История','Обычная','Ветеран'].map((t,i)=>'<button class="'+(i===prefs.difficulty?'active':'')+'" data-do="diff:'+i+'">'+t+'</button>').join('')+'</div>'+
      (online&&!account?'<div class="note guestNote">Сейчас играете локально. <button data-do="players">Войти для сохранения на сервере</button></div>':'')+
      (read('save')?'<div class="note">Начало главы заменит текущее автосохранение.</div>':'')+button('begin','Начать главу','flag','primary'))
  }
  help(){
    const rows=[
      ['Цель','Захватывай точки снабжения. Для победы уничтожь штаб, все редуты, отряды и повозки противника.'],
      ['Начало боя','Штаб уже выбран. Нажми Q для найма мушкетёров и A для пикенёров. Пробел запускает бой и ставит его на паузу.'],
      ['Приказы','Выбери отряд левой кнопкой мыши. Правой укажи место, противника или точку снабжения. Удерживай Shift, чтобы добавить приказ в очередь.'],
      ['Атака на марше','Нажми W и щёлкни по земле. По пути отряд будет атаковать встреченных врагов.'],
      ['Охрана','Выбери пикенёров, нажми A и укажи своих стрелков. Оба отряда будут двигаться вместе. Нажми A ещё раз, чтобы снять охрану.'],
      ['Пополнение','Нажми Z, чтобы отвести отряд в лагерь. Вблизи штаба бойцы лечатся и получают подкрепления. H выбирает штаб.'],
      ['Камера','Стрелки перемещают камеру, колесо меняет масштаб. Alt и колесо меняют наклон. Alt и Enter включают полный экран.']
    ]
    this.show('help',this.heading('Полевой устав','Как играть')+'<dl>'+rows.map(([t,d])=>'<dt>'+t+'</dt><dd>'+d+'</dd>').join('')+'</dl>'+button('back','Вернуться'))
  }
  options(){
    const check=(name,title)=>'<label>'+title+'<input type="checkbox" name="'+name+'" '+(prefs[name]?'checked':'')+'></label>'
    const slider=(name,title)=>'<label>'+title+'<input type="range" min="0" max="1" step=".01" name="'+name+'" value="'+prefs[name]+'"></label>'
    this.show('options',this.heading('Контроль карты','Настройки')+
      check('sound','Звук')+slider('volume','Общая громкость')+slider('voice','Речь')+
      check('edge','Прокрутка у края экрана')+check('light','Сниженная нагрузка на графику')+
      '<p class="note">Чтобы перетащить карту, зажмите колёсико. Графика изменится при следующем запуске боя.</p>'+
      screenButton(true)+button('back','Готово','check','primary'))
  }
  controlLobby(){
    const network=mac||location.protocol!=='file:'&&document.querySelector('meta[name="venets-duel"]')
    this.show('controlLobby',this.heading('Сражение 1 на 1','Контроль карты')+
      '<p>Нанимайте отряды в штабе. Удерживайте точки снабжения и уничтожьте вражеский лагерь вместе с его армией.</p>'+
      button('rangeStart:control','Против бота','swords','primary')+
      (network?button('hostDuel','Создать сетевой бой','flag')+
        (mac?'<p class="note">Для подключения укажите адрес компьютера, создавшего бой, и код.</p><input id="duelHost" aria-label="Адрес сервера" placeholder="IP-адрес · 192.168.1.10" autocomplete="off" maxlength="32">':'')+
        '<form id="joinDuel"><input id="duelCode" aria-label="Код боя" placeholder="Код боя" maxlength="6" autocomplete="off">'+
        '<button type="submit" class="btn">Вступить</button></form><p id="duelError" role="alert"></p>':
        '<p class="note">Для игры вдвоём запустите «Сетевая игра» из папки сборки или <code>npm run duel</code> из проекта. На обоих компьютерах откройте адрес сервера.</p>')+
      '<p class="note">H (Р) или F1 открывает штаб. В штабе X открывает поддержку. Z отправляет отряд на пополнение. T поворачивает карту своим штабом вниз. '+altKeyLabel+' + колесо меняет наклон камеры. '+screenShortcut+' переключает полноэкранный режим.</p>')
    if(network)$('joinDuel').onsubmit=e=>{e.preventDefault();this.api.duel($('duelCode').value.trim(),$('duelHost')?.value.trim())}
  }
  pause(game){
    if(game.map.practice){
      this.show('pause',this.heading('Тренировка','Свободный полигон')+
        button('back','Продолжить','play','primary')+button('practiceReset','Вернуть расстановку')+
        screenButton(true)+button('options','Настройки','settings')+button('home','В главное меню','home'))
      return
    }
    if(game.map.control){
      this.show('pause',this.heading(game.network?'Сетевой бой · время идёт':'Сражение с ботом','Контроль карты')+
        button('back','Продолжить','play','primary')+(game.network?'':button('rangeReset','Начать заново'))+
        screenButton(true)+button('options','Настройки','settings')+button('home','В главное меню','home'))
      return
    }
    if(game.map.range){this.show('pause',this.heading('Тестовый режим','Боевой полигон')+button('back','Продолжить','play','primary')+button('rangeReset','Повторить сценарий')+screenButton(true)+button('options','Настройки','settings')+button('home','В главное меню','home'));return}
    const c=campaign[game.mission]
    this.show('pause',this.heading(player().name+' · Глава '+roman[game.mission+1]+' · '+timecode(game.time),c.title)+
      '<p>'+(game.city.free?'Свободное строительство. Город остаётся под вашим управлением.':c.goal)+'</p>'+(account?'<p class="note" data-sync>'+syncMessage()+'</p>':'')+button('back','Продолжить','play','primary')+
      button('archive','Сохранения','save')+button('wiki','Энциклопедия','book')+button('options','Настройки','settings')+
      button('restart','Начать главу заново')+button('exit','Сохранить и выйти'))
  }
  result(game){
    const m=game.mission,won=game.status==='won'
    if(won){store('won',[...new Set(read('won',[]).concat(m))]);store('save',null)}
    this.show('result',this.heading(player().name+' · Глава '+roman[m+1]+' · '+campaign[m].where,won?m===2?'Север свободен':m>=3?'Город процветает':'Победа':'Ратуша пала')+
      '<p>'+(won?campaign[m].end:'Войско Ральда вошло в город. Укрепите подступы к ратуше башнями и поставьте за мечниками лучников.')+
      '</p><div class="summary"><span>'+timecode(game.time)+'<small>Время</small></span>'+(game.peace?'<span>'+game.pop+'<small>Жители</small></span><span>'+game.city.mood+'<small>Довольство</small></span>':'<span>'+game.kills+'<small>Побеждено</small></span><span>'+game.losses+'<small>Потери</small></span>')+'</div>'+
      (won&&game.peace?button('keepTown','Продолжить строительство','home','primary'):'')+
      (won&&m%3<2?button('next','Следующая глава','next','primary'):won?'':button('retry','Попробовать снова','swords','primary'))+
      button('home','В главное меню','home'),false)
  }
  loading(title){
    const hint=title==='Свободный полигон'?'Выберите сторону и отряд. Нажмите на поле, чтобы поставить его. Пробел начинает бой.':title==='Контроль карты'?'Штаб уже выбран. Нажми Q для найма мушкетёров и A для пикенёров. Пробел запустит бой.':title==='Боевой полигон'?'Удерживайте ПКМ на земле и потяните в сторону фронта. Колёсико перемещает камеру.':prefs.interiors?'Задержите мышь над своей ратушей на полсекунды, чтобы заглянуть внутрь. Приблизьте камеру колёсиком.':'Перетаскивайте карту зажатым колёсиком. Колёсико меняет масштаб.'
    this.show('loading',star+'<h2>'+title+'</h2><p>'+hint+'</p><div class="load"></div>',false)
  }
  handle(action,idx){
    switch(action){
      case 'players':online?this.accounts():this.profiles();break
      case 'controlLobby':this.controlLobby();break
      case 'hostDuel':this.api.duel();break
      case 'rangeStart':this.api.startRange(idx);break
      case 'chapters':this.chapters();break
      case 'branch':case 'chapter':this.chapters(+idx);break
      case 'diff':prefs.difficulty=+idx;store('options',prefs);this.chapters(this.m);break
      case 'begin':this.api.start(this.m,prefs.difficulty);break
      case 'resumeSave':{const s=read('save');this.api.start(s.mission,s.difficulty,s);break}
      case 'help':this.help();break
      case 'options':this.options();break
      case 'restart':this.show('restart',this.heading('Начать заново','Сбросить главу?')+'<p>Прогресс в этой главе будет потерян.</p>'+button('retry','Начать заново','flag','primary')+button('back','Отмена'));break
      case 'screen':toggleScreen();break
      case 'quitApp':mac?.('quit');break
      case 'audio':prefs.sound=!prefs.sound;store('options',prefs);this.api.options();if(!$('menu').hidden)this.home();break
      default:return false
    }return true
  }
}
