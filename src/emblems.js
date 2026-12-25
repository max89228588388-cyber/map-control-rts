const symbols={
  freight:'M2 5h2l2 10h13l2-8H5M10 15l-1-8m6 8 1-8M6 19a2 2 0 1 0 4 0 2 2 0 1 0-4 0M15 19a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  road:'M2 21 9 3h6l7 18ZM12 5v2m0 3v3m0 3v4',
  crown:'M3 17 2 6l6 5 4-8 4 8 6-5-1 11ZM4 21H20M12 12v2',
  play:'M6 3l14 9-14 9Z',
  book:'M12 6Q6 2 2 4v15q5-2 10 1 5-3 10-1V4Q18 2 12 6V20M5 8l4 1M5 12l4 1M19 8l-4 1M19 12l-4 1',
  sound:'M3 9h4l5-5v16l-5-5H3ZM16 8q4 4 0 8M19 5q7 7 0 14',
  muted:'M3 9h4l5-5v16l-5-5H3ZM16 9l6 6M16 15l6-6',
  fullscreen:'M9 3H3v6M15 3h6v6M9 21H3v-6M15 21h6v-6',
  windowed:'M3 9H9V3M21 9H15V3M3 15H9V21M21 15H15V21',
  map:'M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3ZM9 2v17M15 5v17',
  compass:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 5l3 7-3 7-3-7ZM9 12h6',
  camera:'M2 6h5l2-3h6l2 3h5v14H2ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  settings:'M3 6h12m4 0h2M3 12h3m4 0h11M3 18h10m4 0h4M15 4h4v4h-4zM6 10h4v4H6zM13 16h4v4h-4z',
  swords:'M4 20 17 4l4-1-1 4L6 21Zm-1-6 7 7M14 15l5 6 2-1-5-7m-6-4L7 4 3 3l1 4 4 5m6 9 7-7',
  home:'M2 21H22M4 21V10L12 3 20 10V21M9 21v-6a3 3 0 0 1 6 0v6M2 11l10-9 10 9M12 7v3',
  people:'M16 21v-3Q16 14 9 14T2 18v3ZM9 3a4 4 0 1 1 0 8 4 4 0 1 1 0-8ZM16 4q6 3 0 7m2 3q5 1 4 7h-3',
  pause:'M6 4h4v16H6zM14 4h4v16h-4z',
  menu:'M3 5H21M3 12H21M3 19H21',
  dismiss:'M5 5 19 19M5 19 19 5',
  down:'M4 9l8 7 8-7',
  up:'M4 15l8-7 8 7',
  next:'m6 4 8 8-8 8M15 4l8 8-8 8',
  clock:'M12 2a10 10 0 1 0 .1 0M12 6V12l4 2',
  upgrade:'M4 19l8-7 8 7M4 12l8-7 8 7',
  stop:'M3 3h18v18H3zM7 7h10v10H7z',
  attack:'M12 1v6m0 10v6M1 12h6m10 0h6M12 4a8 8 0 1 0 .1 0ZM11 12h2',
  flag:'M5 23V2Q10 1 13 3T21 3V14Q16 16 13 14T5 13',
  save:'M4 3H17l4 4v14H3V3ZM8 3v6h8V3M7 21v-8h10v8',
  check:'M3 12l6 6L21 5',
  shield:'M12 2 21 5 20 14Q18 19 12 22 6 19 4 14L3 5ZM12 6v11',
  worker:'M2 10Q12 6 22 10 12 14 2 10ZM6 8Q6 3 12 3T18 8M6 12q0 7 6 9 6-2 6-9',
  info:'M12 2a10 10 0 1 0 .1 0ZM12 11v6M12 7v.5',
  plus:'M12 3V21M3 12H21'
}
export function icon(name,size=20){
  return '<svg aria-hidden="true" viewBox="0 0 24 24" width="'+size+'" height="'+size+'" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+symbols[name]+'"/></svg>'
}
export const star='<svg class="star" aria-hidden="true" viewBox="-50 -50 100 100">'+[0,45,90,135,180,225,270,315].map((a,i)=>'<g transform="rotate('+a+') scale('+(i%2?.67:1)+')"><path d="M0-48 9-8 0 0Z" fill="#ad773d"/><path d="M0-48-9-8 0 0Z" fill="#ffe3a3"/></g>').join('')+'<circle r="5" fill="#ffefc2"/></svg>'
export const rule='<div class="rule">'+star+'</div>'
export const types=['worker','guard','archer','rider','hall','house','farm','barracks','range','stable','smithy','tower','food','wood','gold','stone']
export const raw={food:'Еда',wood:'Дерево',gold:'Золото',stone:'Камень'}
export const estateIcons=["field","pasture","dairy","tannery","tailor","joiner","bakery","brewery","tavern","church","market"]
export function art(type){
  const i=estateIcons.indexOf(type)
  if(i>=0)return '<span class="art estateIcon" style="--gx:'+i%4+';--gy:'+Math.floor(i/4)+'"></span>'
  if(type==='warehouse')return '<span class="art depotIcon"></span>'
  if(type==='sawmill')return '<span class="art sawIcon"></span>'
  if(type==='road')return '<span class="art pathicon"></span>'
  const n=types.indexOf(type)
  return '<span class="art" style="--ix:'+n%4+';--iy:'+Math.floor(n/4)+'"></span>'
}
export const roman=['','I','II','III','IV','V','VI']
export const timecode=seconds=>String(Math.floor(seconds/60)).padStart(2,'0')+ '∶'+String(Math.floor(seconds%60)).padStart(2,'0')
export const campaign=[
  {
    title:'Первый рубеж',where:'Долина Вейры',
    story:'После смерти короля наместник Ральд занял столицу. Под знаменем Полярной звезды осталась лишь долина Вейры. Соберите ополчение, пока враг не добрался до мельницы.',
    goal:'Постройте казарму, соберите шесть воинов и отразите два набега.',
    end:'Ополчение удержало долину. На рассвете старый паромщик принёс весть от верных короне городов. За рекой нас ждут союзники.'
  },{
    title:'Два моста',where:'Река Тарна',
    story:'На обоих мостах Ральд поставил стражу. За Тарной голодают города, а наши обозы стоят на берегу. Укрепите поселение и откройте путь через реку.',
    goal:'Улучшите ратушу до II уровня и снесите две сторожевые башни за рекой.',
    end:'К вечеру через мосты пошли первые телеги с зерном. В благодарность горожане показали нам тайный брод у стен столицы.'
  },{
    title:'Венец Севера',where:'Холмы Ардена',
    story:'Дружина Ральда заперлась в Ардене. Каменный путь к городу простреливают башни. На юге есть брод, откуда конница может обойти стражу. Выбор пути за вами.',
    goal:'Разрушьте ратушу Ральда на северо-востоке. Защитите свою.',
    end:'Над Арденом вновь подняли Полярную звезду. Совет трёх городов решил оставить корону в ратуше. Отныне ни один наместник не сможет править Севером в одиночку.'
  },{
    title:'Молочный берег',where:'Луга Вейры',
    story:'Семьи с гор спускаются на зимовку. Староста отдаёт вам поле и мельницу. У реки есть место для стада, а в горах ждут первый обоз сыра.',
    goal:'Заселите 16 жителей, добудьте 220 дерева и изготовьте 8 головок сыра.',
    end:'Из-за перевала пришли пустые повозки. Каждый возница привёз письмо с просьбой оставить его семье дом у реки.'
  },{
    title:'Дело мастеров',where:'Торговый путь Тарны',
    story:'На другом берегу снова открылись лавки. Купцы закажут добротные куртки и дубовую мебель. На торги понадобится золото из северной жилы. Пригласите их на ярмарку.',
    goal:'Доставьте с жилы 10 золота, сшейте 6 курток, сделайте 5 предметов мебели и проведите ярмарку.',
    end:'К вечеру сукно навесов пахло мёдом. Купцы оставили мастерам заказы на целый год.'
  },{
    title:'День колоколов',where:'Предместья Ардена',
    story:'Ветер унёс крышу старой часовни. К весне жители хотят услышать звон новых колоколов. Поднимите церковь, сварите эль и соберите горожан на праздник.',
    goal:'Заселите 30 жителей, поднимите веру до 60, устройте праздник и удержите довольство от 80 в течение 40 секунд.',
    end:'Когда над Арденом зазвонили колокола, из соседних долин уже шли семьи. Они привезли с собой саженцы для будущих садов.'
  }
]
