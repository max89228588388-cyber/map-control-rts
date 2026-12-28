import {altKeyLabel,screenButton,screenShortcut,toggleScreen} from './fullscreen.js'
import {mac} from './mac.js'
import {icon,star,rule} from './emblems.js'
export const $=id=>document.getElementById(id)
import {online,account,login,logout,syncMessage} from './cloud.js'
import {read,store,players,player,activate,namePlayer,openProfiles} from './profiles.js'
export {read,store,player}
await openProfiles()
const defaults={sound:true,volume:.64,music:.42,voice:.90,edge:true,light:false}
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
    $('front').innerHTML='<div class="toplinks"><button class="playerName" data-do="players" title="Профили игроков">'+icon('crown')+'<span></span>'+icon('down',14)+'</button>'+small('audio',prefs.sound?'Выключить звук':'Включить звук',prefs.sound?'sound':'muted')+screenButton()+
    (mac?small('quitApp','Выйти из игры · ⌘Q','dismiss'):'')+'</div>'+
    '<div class="mast"><div class="seal">'+star+'</div><h1>Пики <em>и</em> <span>порох</span></h1><nav>'+
    button('controlLobby','Контроль карты · 1 на 1','flag','primary')+
    button('rangeStart:practice','Свободный полигон','flag')+
    button('rangeStart:battle','Боевой полигон · сценарии','swords')+
    button('help','Управление','book')+button('options','Настройки','settings')+'</nav></div>'
    $('front').querySelector('.playerName span').textContent=account?account.name:online?'Войти / Профиль':player().name==='Гость'?'Ввести имя':player().name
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
      this.show('players',this.heading('Профиль игрока',account.name)+
        '<p data-sync></p><p class="note">На другом компьютере откройте эту же ссылку и войдите под тем же именем. У каждого игрока свои настройки.</p>'+
        '<div id="nameError" role="alert"></div><button id="profileSubmit" class="btn">Выйти из профиля</button>'+button('back','Вернуться','check','primary'))
      document.querySelector('[data-sync]').textContent=syncMessage()
      $('profileSubmit').onclick=()=>submit(logout)
      return
    }
    this.show('players',this.heading('Профиль игрока',create?'Новый профиль':'Вход в игру')+
      '<form id="cloudForm"><label for="loginName">Игровое имя</label>'+
      '<input id="loginName" autocomplete="username" minlength="2" maxlength="22" required placeholder="Например, Ярослав">'+
      '<label for="secret">Пароль</label><input id="secret" type="password" minlength="8" maxlength="128" required autocomplete="'+(create?'new':'current')+'-password" placeholder="Не менее 8 знаков">'+
      '<div id="nameError" role="alert"></div><button id="profileSubmit" class="btn primary">'+(create?'Создать профиль':'Войти')+'</button></form>'+
      '<button class="btn" type="button" id="toggleAccount">'+(create?'Уже есть профиль? Войти':'Создать профиль')+'</button>'+
      '<p class="note">'+(create?'Выберите псевдоним и отдельный пароль. Запишите их, автоматического восстановления пока нет.':'Войдите под тем же именем на другом компьютере, чтобы использовать свои настройки. Без входа настройки остаются на этом устройстве.')+'</p>'+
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
    this.show('players',this.heading('Пики и порох','Профили игроков')+
      '<div id="families"></div><form id="names"><label for="ruler">Имя игрока</label><input id="ruler" placeholder="Например, Мирослав" autocomplete="off" maxlength="22" required>'+
      '<div role="alert" id="nameError"></div><button class="btn primary" value="rename">'+(guest?'Дать имя текущему профилю':'Сохранить имя')+'</button>'+
      '<button class="btn" value="new">'+icon('plus')+'Создать отдельный профиль</button></form>'+
      '<p class="note">У каждого игрока свои настройки. Локальные профили доступны на этом устройстве.</p>')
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
  help(){
    const rows=[
      ['Выбор отрядов','Щёлкните по отряду или обведите несколько рамкой. Двойной щелчок на поле выбирает все отряды этого типа в кадре. Двойной щелчок по карточке переносит камеру к отряду.'],
      ['Приказы','ПКМ задаёт место, цель или точку захвата. Потяните ПКМ, чтобы развернуть фронт. С Shift приказы и перестроения выполняются по очереди.'],
      ['Бой','A и щелчок по земле — движение с атакой. S — стоп, D — держать позицию, F — не стрелять. R — отступить к штабу. Z — особая способность.'],
      ['Строй','T — колонна, Y — линия или рассыпной строй. У мушкетёров U включает три шеренги, I — каре. У пикенёров O включает терцию.'],
      ['Батарея','E вызывает буксир. ПКМ перемещает сцепку. На буксире нажмите Z и протяните ЛКМ от центра площадки в сторону огня. Q задаёт направление, W управляет настилом. A — огонь по цели или по земле. Z — ядро, X — рикошет, C — картечь. R уводит только пушкарей.'],
      ['Штаб и группы','H или F1 — штаб, F2 — воздушный шар, J — войско. Ctrl и цифра назначают группу, цифра выбирает её.'],
      ['Камера','Стрелки или зажатое колёсико перемещают камеру. Колёсико меняет масштаб, '+altKeyLabel+' и колёсико — наклон. K разворачивает карту штабом вниз. Home возвращает исходный вид.'],
      ['Время и меню','Пробел снимает и ставит паузу в одиночном бою. Esc открывает меню. В сетевом бою время продолжает идти.']
    ]
    this.show('help',this.heading('Контроль карты','Управление')+'<dl>'+rows.map(([t,d])=>'<dt>'+t+'</dt><dd>'+d+'</dd>').join('')+'</dl>'+button('back','Вернуться','check','primary'))
  }
  options(){
    const check=(name,title)=>'<label>'+title+'<input type="checkbox" name="'+name+'" '+(prefs[name]?'checked':'')+'></label>'
    const slider=(name,title)=>'<label>'+title+'<input type="range" min="0" max="1" step=".01" name="'+name+'" value="'+prefs[name]+'"></label>'
    this.show('options',this.heading('Пики и порох','Настройки')+
      check('sound','Звук')+slider('volume','Общая громкость')+slider('music','Музыка')+slider('voice','Речь')+
      check('edge','Прокрутка у края экрана')+check('light','Сниженная нагрузка на графику')+
      '<p class="note">Чтобы перетащить карту, зажмите колёсико. Графика изменится в следующем бою.</p>'+
      screenButton(true)+button('back','Готово','check','primary'))
  }
  controlLobby(){
    const network=mac||location.protocol!=='file:'&&document.querySelector('meta[name="venets-duel"]')
    this.show('controlLobby',this.heading('Сражение 1 на 1','Контроль карты')+
      '<p>Захватите обе звезды и удерживайте их, чтобы обнулить счёт противника. Можно также победить, уничтожив вражеский штаб и все отряды.</p>'+
      button('rangeStart:control','Против бота','swords','primary')+
      (network?button('hostDuel','Создать сетевой бой','flag')+
        (mac?'<p class="note">Для подключения укажите адрес компьютера, создавшего бой, и код.</p><input id="duelHost" aria-label="Адрес сервера" placeholder="IP-адрес · 192.168.1.10" autocomplete="off" maxlength="32">':'')+
        '<form id="joinDuel"><input id="duelCode" aria-label="Код боя" placeholder="Код боя" maxlength="6" autocomplete="off">'+
        '<button type="submit" class="btn">Вступить</button></form><p id="duelError" role="alert"></p>':
        '<p class="note">Для игры вдвоём запустите «Сетевая игра» из папки сборки или <code>npm run duel</code> из проекта. На обоих компьютерах откройте адрес сервера.</p>')+
      '<p class="note">H (Р) или F1 открывает штаб. В штабе X открывает поддержку. R отправляет отряд на пополнение. Новые отряды выходят колонной. T — колонна, Y — линия, U — три шеренги, I — каре, O — терция. K поворачивает карту своим штабом вниз. '+altKeyLabel+' + колесо меняет наклон камеры. '+screenShortcut+' переключает полноэкранный режим.</p>')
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
    this.show('pause',this.heading('Тестовый режим','Боевой полигон')+button('back','Продолжить','play','primary')+button('rangeReset','Повторить сценарий')+screenButton(true)+button('options','Настройки','settings')+button('home','В главное меню','home'))
  }
  loading(title){
    const hint=title==='Свободный полигон'?'Выберите сторону и отряд. Нажмите на поле, чтобы поставить его. Пробел начинает бой.':title==='Контроль карты'?'Нанимайте отряды в штабе. Чтобы захватить точку, удерживайте её 12 секунд.':'Удерживайте ПКМ на земле и потяните в сторону фронта. Колёсико перемещает камеру.'
    this.show('loading',star+'<h2>'+title+'</h2><p>'+hint+'</p><div class="load"></div>',false)
  }
  handle(action,idx){
    switch(action){
      case 'players':online?this.accounts():this.profiles();break
      case 'controlLobby':this.controlLobby();break
      case 'hostDuel':this.api.duel();break
      case 'rangeStart':this.api.startRange(idx);break
      case 'help':this.help();break
      case 'options':this.options();break
      case 'screen':toggleScreen();break
      case 'quitApp':mac?.('quit');break
      case 'audio':prefs.sound=!prefs.sound;store('options',prefs);this.api.options();if(!$('menu').hidden)this.home();break
      default:return false
    }return true
  }
}
