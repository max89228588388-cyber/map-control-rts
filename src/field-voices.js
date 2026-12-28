import {roleOf} from './range-hud.js'
import {adjutantCue,adjutantText} from './adjutant.js'

export const fieldLines={
  'adjutant-camp':[{text:adjutantText.camp,url:new URL('../art/sfx/voices/adjutant-camp.wav',import.meta.url)}],
  'adjutant-lost-supply':[{text:adjutantText['lost-supply'],url:new URL('../art/sfx/voices/adjutant-lost-supply.wav',import.meta.url)}],
  'adjutant-lost-medic':[{text:adjutantText['lost-medic'],url:new URL('../art/sfx/voices/adjutant-lost-medic.wav',import.meta.url)}],
  'adjutant-lost-evac':[{text:adjutantText['lost-evac'],url:new URL('../art/sfx/voices/adjutant-lost-evac.wav',import.meta.url)}],
  'adjutant-last-supply':[{text:adjutantText['last-supply'],url:new URL('../art/sfx/voices/adjutant-last-supply.wav',import.meta.url)}],
  'adjutant-last-medic':[{text:adjutantText['last-medic'],url:new URL('../art/sfx/voices/adjutant-last-medic.wav',import.meta.url)}],
  'adjutant-last-evac':[{text:adjutantText['last-evac'],url:new URL('../art/sfx/voices/adjutant-last-evac.wav',import.meta.url)}],
  'select-pikeman':[
    {text:'Слушаю приказ!',url:new URL('../art/sfx/voices/pikeman-select.wav',import.meta.url)},
    {text:'Пикенёры!',url:new URL('../art/sfx/voices/pikeman-roll-call.wav',import.meta.url)},
    {text:'К бою готовы!',url:new URL('../art/sfx/voices/pikeman-ready.wav',import.meta.url)},
    {text:'Слушаем!',url:new URL('../art/sfx/voices/pikeman-acknowledge.wav',import.meta.url)},
    {text:'Строй держим!',url:new URL('../art/sfx/voices/pikeman-formation.wav',import.meta.url)},
    {text:'Пики наготове!',url:new URL('../art/sfx/voices/pikeman-pikes-ready.wav',import.meta.url)}
  ],
  'move-pikeman':[
    {text:'Шагом марш!',url:new URL('../art/sfx/voices/pikeman-march.wav',import.meta.url)},
    {text:'Выступаем!',url:new URL('../art/sfx/voices/pikeman-set-out.wav',import.meta.url)},
    {text:'Есть, командир!',url:new URL('../art/sfx/voices/pikeman-yes-commander.wav',import.meta.url)},
    {text:'Уже в пути!',url:new URL('../art/sfx/voices/pikeman-on-our-way.wav',import.meta.url)},
    {text:'Будет сделано!',url:new URL('../art/sfx/voices/pikeman-will-do.wav',import.meta.url)},
    {text:'Меняем позицию!',url:new URL('../art/sfx/voices/pikeman-relocate.wav',import.meta.url)},
    {text:'В ногу, братцы!',url:new URL('../art/sfx/voices/pikeman-in-step.wav',import.meta.url)},
    {text:'Шире шаг, пикенёры!',url:new URL('../art/sfx/voices/pikeman-stride.wav',import.meta.url)}
  ],
  'attack-pikeman':[
    {text:'Насадим их на пики!',url:new URL('../art/sfx/voices/pikeman-impale.wav',import.meta.url)},
    {text:'Пики вперёд!',url:new URL('../art/sfx/voices/pikeman-advance.wav',import.meta.url)},
    {text:'Пикенёры! В атаку!',url:new URL('../art/sfx/voices/pikeman-attack.wav',import.meta.url)}
  ],
  'rush-pikeman':[{text:'Бегом марш!',url:new URL('../art/sfx/voices/pikeman-rush.wav',import.meta.url)}],
  'shooters-pikeman':[{text:'Стрелки бьют по пикенёрам!',url:new URL('../art/sfx/voices/pikeman-shooters.wav',import.meta.url)}],
  'pikes-pikeman':[{text:'Пикенёры! На нас идут с пиками!',url:new URL('../art/sfx/voices/pikeman-pikes.wav',import.meta.url)}],
  'hussars-pikeman':[{text:'Гусары! Пикенёры, держать строй!',url:new URL('../art/sfx/voices/pikeman-hussars.wav',import.meta.url)}],
  'cuirassiers-pikeman':[{text:'На пикенёров идут кирасиры!',url:new URL('../art/sfx/voices/pikeman-cuirassiers.wav',import.meta.url)}],
  'reiters-pikeman':[{text:'Рейтары бьют по пикенёрам!',url:new URL('../art/sfx/voices/pikeman-reiters.wav',import.meta.url)}],
  'guns-pikeman':[{text:'По пикенёрам бьют из пушек!',url:new URL('../art/sfx/voices/pikeman-guns.wav',import.meta.url)}],
  'grenade-pikeman':[{text:'Пикенёры, граната! Ложись!',url:new URL('../art/sfx/voices/pikeman-grenade.wav',import.meta.url)}],
  'bayonets-pikeman':[{text:'На пикенёров идут в штыки!',url:new URL('../art/sfx/voices/pikeman-bayonets.wav',import.meta.url)}],
  'unknown-pikeman':[{text:'Пикенёры под огнём!',url:new URL('../art/sfx/voices/pikeman-unknown.wav',import.meta.url)}],
  'loss-pikeman':[
    {text:'Пикенёры несут потери!',url:new URL('../art/sfx/voices/pikeman-loss.wav',import.meta.url)},
    {text:'Крепко потрепали пикенёров!',url:new URL('../art/sfx/voices/pikeman-battered.wav',import.meta.url)},
    {text:'Много пикенёров выбыло из строя!',url:new URL('../art/sfx/voices/pikeman-out-of-action.wav',import.meta.url)},
    {text:'Ряды пикенёров редеют!',url:new URL('../art/sfx/voices/pikeman-ranks.wav',import.meta.url)}
  ],
  'retreat-pikeman':[{text:'Отступаем!',url:new URL('../art/sfx/voices/pikeman-retreat.wav',import.meta.url)}],
  'select-jaeger':[
    {text:'Слушаю приказ!',url:new URL('../art/sfx/voices/jaeger-select.wav',import.meta.url)},
    {text:'Мы здесь!',url:new URL('../art/sfx/voices/jaeger-here.wav',import.meta.url)},
    {text:'Егеря!',url:new URL('../art/sfx/voices/jaeger-roll-call.wav',import.meta.url)},
    {text:'Слушаем!',url:new URL('../art/sfx/voices/jaeger-acknowledge.wav',import.meta.url)},
    {text:'Готовы!',url:new URL('../art/sfx/voices/jaeger-prepared.wav',import.meta.url)},
    {text:'Ружья наготове!',url:new URL('../art/sfx/voices/jaeger-rifles-ready.wav',import.meta.url)}
  ],
  'move-jaeger':[
    {text:'Идём!',url:new URL('../art/sfx/voices/jaeger-go.wav',import.meta.url)},
    {text:'За мной, егеря!',url:new URL('../art/sfx/voices/jaeger-follow.wav',import.meta.url)},
    {text:'Меняем позицию!',url:new URL('../art/sfx/voices/jaeger-relocate.wav',import.meta.url)}
  ],
  'attack-jaeger':[
    {text:'Это будет славная охота!',url:new URL('../art/sfx/voices/jaeger-hunt.wav',import.meta.url)},
    {text:'Берём на мушку!',url:new URL('../art/sfx/voices/jaeger-aim.wav',import.meta.url)},
    {text:'Бей без промаха!',url:new URL('../art/sfx/voices/jaeger-strike.wav',import.meta.url)}
  ],
  'shooters-jaeger':[{text:'Егеря под огнём вражеских стрелков!',url:new URL('../art/sfx/voices/jaeger-shooters.wav',import.meta.url)}],
  'pikes-jaeger':[{text:'На егерей идут пикинёры! Надо отходить!',url:new URL('../art/sfx/voices/jaeger-pikes.wav',import.meta.url)}],
  'hussars-jaeger':[{text:'Егеря в опасности! На нас несутся гусары!',url:new URL('../art/sfx/voices/jaeger-hussars.wav',import.meta.url)}],
  'cuirassiers-jaeger':[{text:'На егерей идут кирасиры!',url:new URL('../art/sfx/voices/jaeger-cuirassiers.wav',import.meta.url)}],
  'reiters-jaeger':[{text:'Рейтары бьют по егерям!',url:new URL('../art/sfx/voices/jaeger-reiters.wav',import.meta.url)}],
  'guns-jaeger':[{text:'По егерям бьют из пушек!',url:new URL('../art/sfx/voices/jaeger-guns.wav',import.meta.url)}],
  'grenade-jaeger':[{text:'Егеря, граната! Ложись!',url:new URL('../art/sfx/voices/jaeger-grenade.wav',import.meta.url)}],
  'bayonets-jaeger':[{text:'На егерей идут в штыки!',url:new URL('../art/sfx/voices/jaeger-bayonets.wav',import.meta.url)}],
  'unknown-jaeger':[{text:'Егеря под огнём!',url:new URL('../art/sfx/voices/jaeger-unknown.wav',import.meta.url)}],
  'loss-jaeger':[
    {text:'Егеря несут потери!',url:new URL('../art/sfx/voices/jaeger-loss.wav',import.meta.url)},
    {text:'Крепко потрепали егерей!',url:new URL('../art/sfx/voices/jaeger-battered.wav',import.meta.url)},
    {text:'Много егерей выбыло из строя!',url:new URL('../art/sfx/voices/jaeger-out-of-action.wav',import.meta.url)},
    {text:'Ряды егерей редеют!',url:new URL('../art/sfx/voices/jaeger-ranks.wav',import.meta.url)}
  ],
  'retreat-jaeger':[{text:'Отступаем!',url:new URL('../art/sfx/voices/jaeger-retreat.wav',import.meta.url)}],
  'select-musketeer':[
    {text:'Командир!',url:new URL('../art/sfx/voices/musketeer-select.wav',import.meta.url)},
    {text:'Куда дальше?',url:new URL('../art/sfx/voices/musketeer-next.wav',import.meta.url)},
    {text:'Ждём приказа!',url:new URL('../art/sfx/voices/musketeer-awaiting.wav',import.meta.url)},
    {text:'Мушкеты готовы!',url:new URL('../art/sfx/voices/musketeer-ready.wav',import.meta.url)},
    {text:'Ну что, пора?',url:new URL('../art/sfx/voices/musketeer-time.wav',import.meta.url)},
    {text:'Всегда готовы!',url:new URL('../art/sfx/voices/musketeer-always.wav',import.meta.url)}
  ],
  'move-musketeer':[
    {text:'Вперёд, ребята!',url:new URL('../art/sfx/voices/musketeer-forward.wav',import.meta.url)},
    {text:'Выступаем!',url:new URL('../art/sfx/voices/musketeer-set-out.wav',import.meta.url)},
    {text:'Меняем позицию!',url:new URL('../art/sfx/voices/musketeer-relocate.wav',import.meta.url)},
    {text:'За мной, ребята!',url:new URL('../art/sfx/voices/musketeer-follow.wav',import.meta.url)},
    {text:'Шире шаг, мушкетёры!',url:new URL('../art/sfx/voices/musketeer-stride.wav',import.meta.url)},
    {text:'Ружья на плечо!',url:new URL('../art/sfx/voices/musketeer-shoulder.wav',import.meta.url)},
    {text:'В ногу, братцы!',url:new URL('../art/sfx/voices/musketeer-in-step.wav',import.meta.url)}
  ],
  'attack-musketeer':[{text:'Бей залпом, ребята!',url:new URL('../art/sfx/voices/musketeer-volley.wav',import.meta.url)}],
  'rush-musketeer':[{text:'Бегом марш!',url:new URL('../art/sfx/voices/musketeer-rush.wav',import.meta.url)}],
  'stop-musketeer':[{text:'Отряд, стой!',url:new URL('../art/sfx/voices/musketeer-stop.wav',import.meta.url)}],
  'square-musketeer':[{text:'Мушкетёры! В каре!',url:new URL('../art/sfx/voices/musketeer-square.wav',import.meta.url)}],
  'ranks-musketeer':[{text:'В три шеренги стройся!',url:new URL('../art/sfx/voices/musketeer-ranks.wav',import.meta.url)}],
  'pikes-musketeer':[{text:'Мушкетёры! На нас идут с пиками!',url:new URL('../art/sfx/voices/musketeer-pikes.wav',import.meta.url)}],
  'hussars-musketeer':[{text:'Гусары! Мушкетёры, в каре!',url:new URL('../art/sfx/voices/musketeer-hussars.wav',import.meta.url)}],
  'cuirassiers-musketeer':[{text:'На мушкетёров идут кирасиры!',url:new URL('../art/sfx/voices/musketeer-cuirassiers.wav',import.meta.url)}],
  'reiters-musketeer':[{text:'Рейтары бьют по мушкетёрам!',url:new URL('../art/sfx/voices/musketeer-reiters.wav',import.meta.url)}],
  'guns-musketeer':[{text:'По мушкетёрам бьют из пушек!',url:new URL('../art/sfx/voices/musketeer-guns.wav',import.meta.url)}],
  'grenade-musketeer':[{text:'Мушкетёры, граната! Ложись!',url:new URL('../art/sfx/voices/musketeer-grenade.wav',import.meta.url)}],
  'bayonets-musketeer':[{text:'На мушкетёров идут в штыки!',url:new URL('../art/sfx/voices/musketeer-bayonets.wav',import.meta.url)}],
  'unknown-musketeer':[{text:'Мушкетёры под огнём!',url:new URL('../art/sfx/voices/musketeer-unknown.wav',import.meta.url)}],
  'loss-musketeer':[
    {text:'Мушкетёры несут потери!',url:new URL('../art/sfx/voices/musketeer-loss.wav',import.meta.url)},
    {text:'Ряды мушкетёров редеют!',url:new URL('../art/sfx/voices/musketeer-thinning.wav',import.meta.url)},
    {text:'Крепко потрепали мушкетёров!',url:new URL('../art/sfx/voices/musketeer-battered.wav',import.meta.url)},
    {text:'Много мушкетёров выбыло из строя!',url:new URL('../art/sfx/voices/musketeer-out-of-action.wav',import.meta.url)}
  ],
  'retreat-musketeer':[
    {text:'Отступаем!',url:new URL('../art/sfx/voices/musketeer-retreat.wav',import.meta.url)},
    {text:'Назад, мушкетёры!',url:new URL('../art/sfx/voices/musketeer-back.wav',import.meta.url)}
  ],
  'charge-musketeer':[
    {text:'За мной, братцы! В штыки!',url:new URL('../art/sfx/voices/musketeer-charge.wav',import.meta.url)},
    {text:'Мушкетёры! Врукопашную!',url:new URL('../art/sfx/voices/musketeer-melee.wav',import.meta.url)}
  ],
  'line-musketeer':[
    {text:'В одну шеренгу!',url:new URL('../art/sfx/voices/musketeer-line.wav',import.meta.url)},
    {text:'Мушкетёры, развернись в линию!',url:new URL('../art/sfx/voices/musketeer-deploy.wav',import.meta.url)}
  ],
  'fix-musketeer':[
    {text:'Штыки на ружья!',url:new URL('../art/sfx/voices/musketeer-fix.wav',import.meta.url)},
    {text:'Примыкай штыки, братцы!',url:new URL('../art/sfx/voices/musketeer-bayonet-ready.wav',import.meta.url)},
    {text:'Мушкетёры, штыки к бою!',url:new URL('../art/sfx/voices/musketeer-bayonet-order.wav',import.meta.url)}
  ],
  'shooters-musketeer':[
    {text:'Мушкетёры! По нам бьют стрелки!',url:new URL('../art/sfx/voices/musketeer-shooters.wav',import.meta.url)},
    {text:'По мушкетёрам палят стрелки!',url:new URL('../art/sfx/voices/musketeer-rifle-fire.wav',import.meta.url)}
  ],
  'select-grenadier':[
    {text:'Командир, мы готовы!',url:new URL('../art/sfx/voices/grenadier-select.wav',import.meta.url)},
    {text:'Гренадеры!',url:new URL('../art/sfx/voices/grenadier-g01k.wav',import.meta.url)},
    {text:'Слушаю, командир!',url:new URL('../art/sfx/voices/grenadier-g02c.wav',import.meta.url)},
    {text:'Мы здесь!',url:new URL('../art/sfx/voices/grenadier-g03c.wav',import.meta.url)},
    {text:'Рота готова!',url:new URL('../art/sfx/voices/grenadier-g06c.wav',import.meta.url)},
    {text:'Куда бить?',url:new URL('../art/sfx/voices/grenadier-g05r3.wav',import.meta.url)}
  ],
  'move-grenadier':[
    {text:'Выступаем!',url:new URL('../art/sfx/voices/grenadier-g08c.wav',import.meta.url)},
    {text:'Шире шаг, гренадеры!',url:new URL('../art/sfx/voices/grenadier-g09e.wav',import.meta.url)},
    {text:'За мной, братцы!',url:new URL('../art/sfx/voices/grenadier-g11k.wav',import.meta.url)},
    {text:'Понял! Вперёд!',url:new URL('../art/sfx/voices/grenadier-g12e.wav',import.meta.url)},
    {text:'Ружья на плечо!',url:new URL('../art/sfx/voices/grenadier-g10r2.wav',import.meta.url)},
    {text:'Пошли, орлы!',url:new URL('../art/sfx/voices/grenadier-g13r1.wav',import.meta.url)},
    {text:'Меняем позицию!',url:new URL('../art/sfx/voices/grenadier-g14r2.wav',import.meta.url)},
    {text:'Рота, шагом марш!',url:new URL('../art/sfx/voices/grenadier-g15r2.wav',import.meta.url)}
  ],
  'attack-grenadier':[
    {text:'Гренадеры, в бой!',url:new URL('../art/sfx/voices/grenadier-g16k.wav',import.meta.url)},
    {text:'Дадим им жару!',url:new URL('../art/sfx/voices/grenadier-g17k.wav',import.meta.url)},
    {text:'Бей, ребята!',url:new URL('../art/sfx/voices/grenadier-g18k.wav',import.meta.url)},
    {text:'Сметём их, братцы!',url:new URL('../art/sfx/voices/grenadier-g19k.wav',import.meta.url)}
  ],
  'charge-grenadier':[
    {text:'На штыки их!',url:new URL('../art/sfx/voices/grenadier-g20k.wav',import.meta.url)},
    {text:'Коли, гренадеры!',url:new URL('../art/sfx/voices/grenadier-g21k.wav',import.meta.url)}
  ],
  'throw-grenadier':[
    {text:'Гранаты к бою!',url:new URL('../art/sfx/voices/grenadier-g22k.wav',import.meta.url)},
    {text:'Фитили зажечь!',url:new URL('../art/sfx/voices/grenadier-g23r1.wav',import.meta.url)}
  ],
  'stop-grenadier':[
    {text:'Рота, стой!',url:new URL('../art/sfx/voices/grenadier-g25k.wav',import.meta.url)}
  ],
  'hold-grenadier':[
    {text:'Держать строй!',url:new URL('../art/sfx/voices/grenadier-hold.wav',import.meta.url)},
    {text:'Стоим насмерть!',url:new URL('../art/sfx/voices/grenadier-g26c.wav',import.meta.url)}
  ],
  'column-grenadier':[
    {text:'В колонну по три!',url:new URL('../art/sfx/voices/grenadier-g27c.wav',import.meta.url)}
  ],
  'line-grenadier':[
    {text:'В линию, гренадеры!',url:new URL('../art/sfx/voices/grenadier-g28c.wav',import.meta.url)}
  ],
  'fix-grenadier':[
    {text:'Примкнуть штыки!',url:new URL('../art/sfx/voices/grenadier-g29k.wav',import.meta.url)}
  ],
  'unfix-grenadier':[
    {text:'Отмыкай штыки!',url:new URL('../art/sfx/voices/grenadier-g30k.wav',import.meta.url)}
  ],
  'silence-grenadier':[
    {text:'Огонь прекратить!',url:new URL('../art/sfx/voices/grenadier-g31r3.wav',import.meta.url)},
    {text:'Не стрелять!',url:new URL('../art/sfx/voices/grenadier-g56r2.wav',import.meta.url)}
  ],
  'fire-grenadier':[
    {text:'Огонь по готовности!',url:new URL('../art/sfx/voices/grenadier-g32r4.wav',import.meta.url)},
    {text:'Гренадеры, огонь!',url:new URL('../art/sfx/voices/grenadier-g57r1.wav',import.meta.url)}
  ],
  'capture-grenadier':[
    {text:'За знаменем, братцы!',url:new URL('../art/sfx/voices/grenadier-g33e.wav',import.meta.url)},
    {text:'Знамя будет нашим!',url:new URL('../art/sfx/voices/grenadier-g34r1.wav',import.meta.url)}
  ],
  'fort-grenadier':[
    {text:'Занять редут!',url:new URL('../art/sfx/voices/grenadier-g36e.wav',import.meta.url)},
    {text:'В редут, гренадеры!',url:new URL('../art/sfx/voices/grenadier-g35r2.wav',import.meta.url)}
  ],
  'cover-grenadier':[
    {text:'За укрытие!',url:new URL('../art/sfx/voices/grenadier-g37c.wav',import.meta.url)},
    {text:'Укрыться, братцы!',url:new URL('../art/sfx/voices/grenadier-g38r1.wav',import.meta.url)}
  ],
  'shooters-grenadier':[
    {text:'Гренадеры под огнём стрелков!',url:new URL('../art/sfx/voices/grenadier-g39c.wav',import.meta.url)}
  ],
  'guns-grenadier':[
    {text:'По гренадерам бьют из пушек!',url:new URL('../art/sfx/voices/grenadier-g40c.wav',import.meta.url)}
  ],
  'reiters-grenadier':[
    {text:'Рейтары бьют по гренадерам!',url:new URL('../art/sfx/voices/grenadier-g41c.wav',import.meta.url)}
  ],
  'unknown-grenadier':[
    {text:'Гренадеры под обстрелом!',url:new URL('../art/sfx/voices/grenadier-g42k.wav',import.meta.url)}
  ],
  'grenade-grenadier':[
    {text:'Гренадеры, граната! Ложись!',url:new URL('../art/sfx/voices/grenadier-g43c.wav',import.meta.url)},
    {text:'Ложись! Граната!',url:new URL('../art/sfx/voices/grenadier-g44r1.wav',import.meta.url)}
  ],
  'pikes-grenadier':[
    {text:'На гренадеров идут пикенёры!',url:new URL('../art/sfx/voices/grenadier-g45k.wav',import.meta.url)}
  ],
  'hussars-grenadier':[
    {text:'На гренадеров мчатся гусары!',url:new URL('../art/sfx/voices/grenadier-g46c.wav',import.meta.url)}
  ],
  'cuirassiers-grenadier':[
    {text:'Кирасиры атакуют гренадеров!',url:new URL('../art/sfx/voices/grenadier-g47r2.wav',import.meta.url)},
    {text:'На гренадеров мчатся кирасиры!',url:new URL('../art/sfx/voices/grenadier-g58r2.wav',import.meta.url)}
  ],
  'bayonets-grenadier':[
    {text:'На гренадеров идут в штыки!',url:new URL('../art/sfx/voices/grenadier-g48r1.wav',import.meta.url)},
    {text:'Гренадеры! На нас идут в штыки!',url:new URL('../art/sfx/voices/grenadier-g59r2.wav',import.meta.url)}
  ],
  'loss-grenadier':[
    {text:'Гренадеры несут потери!',url:new URL('../art/sfx/voices/grenadier-g49k.wav',import.meta.url)},
    {text:'Гренадеры! Нас всё меньше!',url:new URL('../art/sfx/voices/grenadier-g50k.wav',import.meta.url)},
    {text:'Много гренадеров полегло!',url:new URL('../art/sfx/voices/grenadier-g51c.wav',import.meta.url)},
    {text:'Редеют ряды гренадеров!',url:new URL('../art/sfx/voices/grenadier-g52r3.wav',import.meta.url)}
  ],
  'retreat-grenadier':[
    {text:'Отступаем!',url:new URL('../art/sfx/voices/grenadier-g53e.wav',import.meta.url)},
    {text:'Гренадеры, назад!',url:new URL('../art/sfx/voices/grenadier-g54k.wav',import.meta.url)},
    {text:'Отходим, братцы!',url:new URL('../art/sfx/voices/grenadier-g55c.wav',import.meta.url)}
  ],
  'select-hussar':[
    {text:'Гусары!',url:new URL('../art/sfx/voices/hussar-h01c.wav',import.meta.url)},
    {text:'Сабли наготове!',url:new URL('../art/sfx/voices/hussar-h04e.wav',import.meta.url)},
    {text:'Ждём приказа!',url:new URL('../art/sfx/voices/hussar-h05e.wav',import.meta.url)},
    {text:'Гусары на месте!',url:new URL('../art/sfx/voices/hussar-h06c.wav',import.meta.url)},
    {text:'Кони рвутся в бой!',url:new URL('../art/sfx/voices/hussar-h07c.wav',import.meta.url)},
    {text:'В седле, командир!',url:new URL('../art/sfx/voices/hussar-h02r6.wav',import.meta.url)},
    {text:'Куда прикажете?',url:new URL('../art/sfx/voices/hussar-h03r4.wav',import.meta.url)}
  ],
  'move-hussar':[
    {text:'Трогай!',url:new URL('../art/sfx/voices/hussar-h08e.wav',import.meta.url)},
    {text:'Рысью, марш!',url:new URL('../art/sfx/voices/hussar-h09c.wav',import.meta.url)},
    {text:'За мной, гусары!',url:new URL('../art/sfx/voices/hussar-h11k.wav',import.meta.url)},
    {text:'Поехали, братцы!',url:new URL('../art/sfx/voices/hussar-h12c.wav',import.meta.url)},
    {text:'Мы уже в пути!',url:new URL('../art/sfx/voices/hussar-h13k.wav',import.meta.url)},
    {text:'Мигом домчим!',url:new URL('../art/sfx/voices/hussar-h15c.wav',import.meta.url)},
    {text:'Есть, командир!',url:new URL('../art/sfx/voices/hussar-h10r6.wav',import.meta.url)},
    {text:'Держись за мной!',url:new URL('../art/sfx/voices/hussar-h14r2.wav',import.meta.url)}
  ],
  'attack-hussar':[
    {text:'Вперёд, гусары!',url:new URL('../art/sfx/voices/hussar-h17k.wav',import.meta.url)},
    {text:'Руби, братцы!',url:new URL('../art/sfx/voices/hussar-h18k.wav',import.meta.url)},
    {text:'В атаку! Ура!',url:new URL('../art/sfx/voices/hussar-h19k.wav',import.meta.url)},
    {text:'Сабли наголо!',url:new URL('../art/sfx/voices/hussar-h16r2.wav',import.meta.url)}
  ],
  'pursuit-hussar':[
    {text:'В погоню!',url:new URL('../art/sfx/voices/hussar-h20k.wav',import.meta.url)},
    {text:'Уходят! За ними!',url:new URL('../art/sfx/voices/hussar-h21k.wav',import.meta.url)},
    {text:'От нас не уйдут!',url:new URL('../art/sfx/voices/hussar-h22r5.wav',import.meta.url)}
  ],
  'rush-hussar':[
    {text:'Галопом, марш!',url:new URL('../art/sfx/voices/hussar-h24k.wav',import.meta.url)},
    {text:'Пришпорьте коней!',url:new URL('../art/sfx/voices/hussar-h25e.wav',import.meta.url)},
    {text:'Во весь опор!',url:new URL('../art/sfx/voices/hussar-h23r3.wav',import.meta.url)}
  ],
  'stop-hussar':[
    {text:'Гусары, стой!',url:new URL('../art/sfx/voices/hussar-h26e.wav',import.meta.url)},
    {text:'Осади коня!',url:new URL('../art/sfx/voices/hussar-h27c.wav',import.meta.url)}
  ],
  'column-hussar':[
    {text:'В колонну по три!',url:new URL('../art/sfx/voices/hussar-h28c.wav',import.meta.url)}
  ],
  'line-hussar':[
    {text:'В две шеренги стройся!',url:new URL('../art/sfx/voices/hussar-h29e.wav',import.meta.url)}
  ],
  'shooters-hussar':[
    {text:'По гусарам бьют стрелки!',url:new URL('../art/sfx/voices/hussar-h30e.wav',import.meta.url)}
  ],
  'pikes-hussar':[
    {text:'Гусары, берегись пик!',url:new URL('../art/sfx/voices/hussar-h31c.wav',import.meta.url)}
  ],
  'hussars-hussar':[
    {text:'Гусары! На нас идёт конница!',url:new URL('../art/sfx/voices/hussar-h32c.wav',import.meta.url)}
  ],
  'cuirassiers-hussar':[
    {text:'На гусар идут кирасиры!',url:new URL('../art/sfx/voices/hussar-h33e.wav',import.meta.url)}
  ],
  'reiters-hussar':[
    {text:'Рейтары бьют по гусарам!',url:new URL('../art/sfx/voices/hussar-h34e.wav',import.meta.url)}
  ],
  'guns-hussar':[
    {text:'По гусарам бьют из пушек!',url:new URL('../art/sfx/voices/hussar-h35k.wav',import.meta.url)}
  ],
  'grenade-hussar':[
    {text:'Гусары! Граната!',url:new URL('../art/sfx/voices/hussar-h36e.wav',import.meta.url)}
  ],
  'bayonets-hussar':[
    {text:'На гусар идут в штыки!',url:new URL('../art/sfx/voices/hussar-h37c.wav',import.meta.url)}
  ],
  'unknown-hussar':[
    {text:'Гусары под огнём!',url:new URL('../art/sfx/voices/hussar-h38e.wav',import.meta.url)}
  ],
  'loss-hussar':[
    {text:'Гусары несут потери!',url:new URL('../art/sfx/voices/hussar-h40e.wav',import.meta.url)},
    {text:'Всё меньше гусар, командир!',url:new URL('../art/sfx/voices/hussar-h41e.wav',import.meta.url)},
    {text:'Гусары! Теряем людей!',url:new URL('../art/sfx/voices/hussar-h42e.wav',import.meta.url)}
  ],
  'retreat-hussar':[
    {text:'Отступаем!',url:new URL('../art/sfx/voices/hussar-h43e.wav',import.meta.url)},
    {text:'Назад, гусары!',url:new URL('../art/sfx/voices/hussar-h44e.wav',import.meta.url)},
    {text:'Отходим! Берегите коней!',url:new URL('../art/sfx/voices/hussar-h45c.wav',import.meta.url)}
  ],
  'enemySquare-hussar':[
    {text:'Гусары! Впереди каре!',url:new URL('../art/sfx/voices/hussar-h39r5.wav',import.meta.url)}
  ],
  'select-reiter':[
    {text:'Рейтары!',url:new URL('../art/sfx/voices/reiter-r01e.wav',import.meta.url)},
    {text:'Слушаю, командир!',url:new URL('../art/sfx/voices/reiter-r02k.wav',import.meta.url)},
    {text:'В седле!',url:new URL('../art/sfx/voices/reiter-r03c.wav',import.meta.url)},
    {text:'Пистолеты заряжены!',url:new URL('../art/sfx/voices/reiter-r04c.wav',import.meta.url)},
    {text:'Отряд готов!',url:new URL('../art/sfx/voices/reiter-r05c.wav',import.meta.url)}
  ],
  'move-reiter':[
    {text:'По коням!',url:new URL('../art/sfx/voices/reiter-r08c.wav',import.meta.url)},
    {text:'Выступаем!',url:new URL('../art/sfx/voices/reiter-r09c.wav',import.meta.url)},
    {text:'Рысью, марш!',url:new URL('../art/sfx/voices/reiter-r10k.wav',import.meta.url)},
    {text:'Меняем позицию!',url:new URL('../art/sfx/voices/reiter-r11e.wav',import.meta.url)},
    {text:'Движемся!',url:new URL('../art/sfx/voices/reiter-r13c.wav',import.meta.url)},
    {text:'За мной, рейтары!',url:new URL('../art/sfx/voices/reiter-r14e.wav',import.meta.url)}
  ],
  'attack-reiter':[
    {text:'Пистолеты к бою!',url:new URL('../art/sfx/voices/reiter-r16e.wav',import.meta.url)},
    {text:'Бей в упор!',url:new URL('../art/sfx/voices/reiter-r18c.wav',import.meta.url)},
    {text:'Дадим им свинца!',url:new URL('../art/sfx/voices/reiter-r19k.wav',import.meta.url)}
  ],
  'pursuit-reiter':[
    {text:'За ними!',url:new URL('../art/sfx/voices/reiter-r21k.wav',import.meta.url)},
    {text:'Не дай им уйти!',url:new URL('../art/sfx/voices/reiter-r22k.wav',import.meta.url)},
    {text:'Догоним и подстрелим!',url:new URL('../art/sfx/voices/reiter-r23k.wav',import.meta.url)}
  ],
  'stop-reiter':[
    {text:'Рейтары, стой!',url:new URL('../art/sfx/voices/reiter-r24k.wav',import.meta.url)},
    {text:'Держать позицию!',url:new URL('../art/sfx/voices/reiter-r25c.wav',import.meta.url)}
  ],
  'column-reiter':[
    {text:'В колонну по три!',url:new URL('../art/sfx/voices/reiter-r26c.wav',import.meta.url)}
  ],
  'line-reiter':[
    {text:'В две шеренги, стройся!',url:new URL('../art/sfx/voices/reiter-r27c.wav',import.meta.url)}
  ],
  'capture-reiter':[
    {text:'Занимаем точку!',url:new URL('../art/sfx/voices/reiter-r28c.wav',import.meta.url)}
  ],
  'shooters-reiter':[
    {text:'По рейтарам бьют стрелки!',url:new URL('../art/sfx/voices/reiter-r30e.wav',import.meta.url)}
  ],
  'pikes-reiter':[
    {text:'Рейтары! Берегись пик!',url:new URL('../art/sfx/voices/reiter-r31e.wav',import.meta.url)}
  ],
  'hussars-reiter':[
    {text:'На рейтар несутся гусары!',url:new URL('../art/sfx/voices/reiter-r32k.wav',import.meta.url)}
  ],
  'cuirassiers-reiter':[
    {text:'Рейтары! Кирасиры на нас!',url:new URL('../art/sfx/voices/reiter-r33k.wav',import.meta.url)}
  ],
  'reiters-reiter':[
    {text:'Рейтары! По нам бьёт вражеская конница!',url:new URL('../art/sfx/voices/reiter-r34k.wav',import.meta.url)}
  ],
  'guns-reiter':[
    {text:'По рейтарам бьют из пушек!',url:new URL('../art/sfx/voices/reiter-r35e.wav',import.meta.url)}
  ],
  'grenade-reiter':[
    {text:'Рейтары! Граната!',url:new URL('../art/sfx/voices/reiter-r36k.wav',import.meta.url)}
  ],
  'bayonets-reiter':[
    {text:'На рейтар идут в штыки!',url:new URL('../art/sfx/voices/reiter-r37c.wav',import.meta.url)}
  ],
  'unknown-reiter':[
    {text:'Рейтары под огнём!',url:new URL('../art/sfx/voices/reiter-r38e.wav',import.meta.url)}
  ],
  'enemySquare-reiter':[
    {text:'Рейтары! Впереди каре!',url:new URL('../art/sfx/voices/reiter-r39e.wav',import.meta.url)}
  ],
  'loss-reiter':[
    {text:'Рейтары несут потери!',url:new URL('../art/sfx/voices/reiter-r40e.wav',import.meta.url)},
    {text:'Рейтары! Теряем людей!',url:new URL('../art/sfx/voices/reiter-r41c.wav',import.meta.url)},
    {text:'Мало нас осталось, командир!',url:new URL('../art/sfx/voices/reiter-r42e.wav',import.meta.url)}
  ],
  'retreat-reiter':[
    {text:'Отходим!',url:new URL('../art/sfx/voices/reiter-r43c.wav',import.meta.url)},
    {text:'Назад, рейтары!',url:new URL('../art/sfx/voices/reiter-r44c.wav',import.meta.url)},
    {text:'Отступаем! Берегите коней!',url:new URL('../art/sfx/voices/reiter-r45e.wav',import.meta.url)}
  ],
  'select-cuirassier':[{text:'Командир, мы готовы!',url:new URL('../art/sfx/voices/cuirassier-select.wav',import.meta.url)}]
}

// Each frequent response has its own shuffled round. Keep the last line
// out of the first draw of the next round, even when there are two lines.
export function replyCycle(lines,random=Math.random){
  let last,remaining=[]
  return ()=>{
    if(!remaining.length)remaining=lines.slice()
    const choices=remaining.length>1?remaining.filter(line=>line!==last):remaining
    last=choices[Math.floor(random()*choices.length)]
    remaining.splice(remaining.indexOf(last),1)
    return last
  }
}

export function fieldVoice(unit,team,event){
  if(!unit?.rangeSquad||unit.team!==team||unit.kind!=='unit'||unit.hp<=0)return null
  if(event!=='select'&&(unit.retreating&&event!=='retreat'||unit.towedBy))return null
  const role=roleOf(unit),key=event+'-'+role
  if(fieldLines[key])return key
  return null
}

// Keep the speaker attached to the company even if the soldier who was
// targeted dies in the volley. Timeouts are real seconds at any game speed.
const urgency={
  retreat:5,grenade:4,enemySquare:3,hussars:3,cuirassiers:3,pikes:3,bayonets:3,throw:2,
  attack:1,charge:1,pursuit:1,rush:1,stop:1,hold:1,capture:1,fort:1,cover:1,
  square:1,ranks:1,line:1,column:1,fix:1,unfix:1,silence:1,fire:1,move:0
}
const lifetime={
  throw:1200,grenade:1600,stop:1800,hold:1800,silence:1800,fire:1800,
  attack:2200,charge:2200,pursuit:2200,rush:2200,fort:2200,cover:2200,
  square:2200,ranks:2200,line:2200,column:2200,fix:2200,unfix:2200,capture:2600,move:2600
}
const commands=new Set(['select','order','move','attack','charge','pursuit','rush','retreat','stop','hold','assist',
  'line','column','square','ranks','fix','unfix','silence','fire','capture','throw','fort','cover'])
export const isReport=cue=>!commands.has(cue)
export class FieldCalls{
  constructor(){this.pending=[];this.nextMarch=0}
  add(e,team,now){
    if(e.team!==team)return
    // A newer destination supersedes the previous one. Combat takes precedence.
    this.pending=this.pending.filter(p=>p.cue!=='move'&&p.cue!=='capture')
    if(e.adjutant){
      // Several wagons may be destroyed in one salvo. Announce the final state.
      this.pending=this.pending.filter(p=>p.adjutant!==e.adjutant)
      this.pending.push({...e,priority:e.adjutant==='camp'?6:3,expires:now+12000})
      this.pending.sort((a,b)=>b.priority-a.priority)
      return
    }
    if(e.cue==='stop'||e.cue==='hold')this.pending=this.pending.filter(p=>p.squad!==e.squad||!['attack','charge','pursuit','stop','hold','fort','cover'].includes(p.cue))
    if(e.cue==='move'&&(now<this.nextMarch||this.pending.some(p=>p.expires>now)))return
    const priority=urgency[e.cue]??2
    if(e.cue==='retreat')this.pending=this.pending.filter(p=>p.squad!==e.squad)
    if(this.pending.some(p=>p.cue===e.cue&&p.squad===e.squad&&p.expires>now))return
    this.pending.push({...e,priority,expires:now+(lifetime[e.cue]??5000)})
    this.pending.sort((a,b)=>b.priority-a.priority)
  }
  next(game,team,speaking,now){
    while(this.pending.length){
      const e=this.pending[0]
      if(e.expires<=now||e.team!==team){this.pending.shift();continue}
      if(e.adjutant){
        const cue=adjutantCue(game,team,e.adjutant),line='adjutant-'+cue
        if(!cue||line===speaking){this.pending.shift();continue}
        if(speaking&&!speaking.startsWith('select-')&&!speaking.startsWith('move-'))return null
        this.pending.shift()
        return {line,report:false}
      }
      if(speaking?.startsWith('adjutant-'))return null
      const unit=game.units.find(u=>u.rangeSquad===e.squad&&u.hp>0&&!u.parentId&&
        ((e.cue!=='square'&&e.cue!=='ranks')||u.formation===e.cue)&&
        (e.cue!=='line'||!u.formation)&&
        (e.cue!=='column'||u.formation==='column')&&
        (e.cue!=='fix'||u.bayonet&&!u.guard)&&
        (e.cue!=='unfix'||!u.bayonet)&&
        (e.cue!=='hold'||u.holdPosition)&&
        (e.cue!=='silence'||u.silent)&&
        (e.cue!=='fire'||!u.silent)&&
        (e.cue!=='fort'||u.fortId)&&
        (e.cue!=='cover'||u.rangeCover||u.rangeRoom||u.cover)&&
        (e.cue!=='stop'||u.task==='idle')&&
        (e.cue!=='capture'||game.companies.get(e.squad)?.orders?.[0]?.point)&&
        (e.cue!=='move'||u.task==='move'&&!u.rangeAttack&&!u.rangePatrol))
      const line=fieldVoice(unit,team,e.cue)
      if(!line||line===speaking){this.pending.shift();continue}
      if(e.cue==='move'||e.cue==='capture'){
        if(speaking==='select-'+roleOf(unit))return null
        if(speaking&&(e.cue==='move'||!speaking.startsWith('move-'))){this.pending.shift();continue}
        this.nextMarch=now+2800
      }else if(speaking&&!speaking.startsWith('select-')&&!speaking.startsWith('move-')&&e.priority<4)return null
      this.pending.shift()
      return {line,unit,report:e.automatic===true||isReport(e.cue)}
    }
    return null
  }
}
