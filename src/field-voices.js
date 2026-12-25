import {roleOf} from './range-hud.js'

export const fieldLines={
  'select-pikeman':[
    {text:'Слушаю приказ!',url:new URL('../art/sfx/voices/pikeman-select.mp3',import.meta.url)},
    {text:'Пикенёры!',url:new URL('../art/sfx/voices/pikeman-roll-call.mp3',import.meta.url)},
    {text:'К бою готовы!',url:new URL('../art/sfx/voices/pikeman-ready.mp3',import.meta.url)},
    {text:'Слушаем!',url:new URL('../art/sfx/voices/pikeman-acknowledge.mp3',import.meta.url)},
    {text:'Строй держим!',url:new URL('../art/sfx/voices/pikeman-formation.mp3',import.meta.url)},
    {text:'Пики наготове!',url:new URL('../art/sfx/voices/pikeman-pikes-ready.mp3',import.meta.url)}
  ],
  'move-pikeman':[
    {text:'Шагом марш!',url:new URL('../art/sfx/voices/pikeman-march.mp3',import.meta.url)},
    {text:'Выступаем!',url:new URL('../art/sfx/voices/pikeman-set-out.mp3',import.meta.url)},
    {text:'Есть, командир!',url:new URL('../art/sfx/voices/pikeman-yes-commander.mp3',import.meta.url)},
    {text:'Уже в пути!',url:new URL('../art/sfx/voices/pikeman-on-our-way.mp3',import.meta.url)},
    {text:'Будет сделано!',url:new URL('../art/sfx/voices/pikeman-will-do.mp3',import.meta.url)},
    {text:'Меняем позицию!',url:new URL('../art/sfx/voices/pikeman-relocate.mp3',import.meta.url)},
    {text:'В ногу, братцы!',url:new URL('../art/sfx/voices/pikeman-in-step.mp3',import.meta.url)},
    {text:'Шире шаг, пикенёры!',url:new URL('../art/sfx/voices/pikeman-stride.mp3',import.meta.url)}
  ],
  'attack-pikeman':[
    {text:'Насадим их на пики!',url:new URL('../art/sfx/voices/pikeman-impale.mp3',import.meta.url)},
    {text:'Пики вперёд!',url:new URL('../art/sfx/voices/pikeman-advance.mp3',import.meta.url)},
    {text:'Пикенёры! В атаку!',url:new URL('../art/sfx/voices/pikeman-attack.mp3',import.meta.url)}
  ],
  'rush-pikeman':[{text:'Бегом марш!',url:new URL('../art/sfx/voices/pikeman-rush.mp3',import.meta.url)}],
  'shooters-pikeman':[{text:'Стрелки бьют по пикенёрам!',url:new URL('../art/sfx/voices/pikeman-shooters.mp3',import.meta.url)}],
  'pikes-pikeman':[{text:'Пикенёры! На нас идут с пиками!',url:new URL('../art/sfx/voices/pikeman-pikes.mp3',import.meta.url)}],
  'hussars-pikeman':[{text:'Гусары! Пикенёры, держать строй!',url:new URL('../art/sfx/voices/pikeman-hussars.mp3',import.meta.url)}],
  'cuirassiers-pikeman':[{text:'На пикенёров идут кирасиры!',url:new URL('../art/sfx/voices/pikeman-cuirassiers.mp3',import.meta.url)}],
  'reiters-pikeman':[{text:'Рейтары бьют по пикенёрам!',url:new URL('../art/sfx/voices/pikeman-reiters.mp3',import.meta.url)}],
  'guns-pikeman':[{text:'По пикенёрам бьют из пушек!',url:new URL('../art/sfx/voices/pikeman-guns.mp3',import.meta.url)}],
  'grenade-pikeman':[{text:'Пикенёры, граната! Ложись!',url:new URL('../art/sfx/voices/pikeman-grenade.mp3',import.meta.url)}],
  'bayonets-pikeman':[{text:'На пикенёров идут в штыки!',url:new URL('../art/sfx/voices/pikeman-bayonets.mp3',import.meta.url)}],
  'unknown-pikeman':[{text:'Пикенёры под огнём!',url:new URL('../art/sfx/voices/pikeman-unknown.mp3',import.meta.url)}],
  'loss-pikeman':[
    {text:'Пикенёры несут потери!',url:new URL('../art/sfx/voices/pikeman-loss.mp3',import.meta.url)},
    {text:'Крепко потрепали пикенёров!',url:new URL('../art/sfx/voices/pikeman-battered.mp3',import.meta.url)},
    {text:'Много пикенёров выбыло из строя!',url:new URL('../art/sfx/voices/pikeman-out-of-action.mp3',import.meta.url)},
    {text:'Ряды пикенёров редеют!',url:new URL('../art/sfx/voices/pikeman-ranks.mp3',import.meta.url)}
  ],
  'retreat-pikeman':[{text:'Отступаем!',url:new URL('../art/sfx/voices/pikeman-retreat.mp3',import.meta.url)}],
  'select-jaeger':[
    {text:'Слушаю приказ!',url:new URL('../art/sfx/voices/jaeger-select.mp3',import.meta.url)},
    {text:'Мы здесь!',url:new URL('../art/sfx/voices/jaeger-here.mp3',import.meta.url)},
    {text:'Егеря!',url:new URL('../art/sfx/voices/jaeger-roll-call.mp3',import.meta.url)},
    {text:'Слушаем!',url:new URL('../art/sfx/voices/jaeger-acknowledge.mp3',import.meta.url)},
    {text:'Готовы!',url:new URL('../art/sfx/voices/jaeger-prepared.mp3',import.meta.url)},
    {text:'Ружья наготове!',url:new URL('../art/sfx/voices/jaeger-rifles-ready.mp3',import.meta.url)}
  ],
  'move-jaeger':[
    {text:'Идём!',url:new URL('../art/sfx/voices/jaeger-go.mp3',import.meta.url)},
    {text:'За мной, егеря!',url:new URL('../art/sfx/voices/jaeger-follow.mp3',import.meta.url)},
    {text:'Меняем позицию!',url:new URL('../art/sfx/voices/jaeger-relocate.mp3',import.meta.url)}
  ],
  'attack-jaeger':[
    {text:'Это будет славная охота!',url:new URL('../art/sfx/voices/jaeger-hunt.mp3',import.meta.url)},
    {text:'Берём на мушку!',url:new URL('../art/sfx/voices/jaeger-aim.mp3',import.meta.url)},
    {text:'Бей без промаха!',url:new URL('../art/sfx/voices/jaeger-strike.mp3',import.meta.url)}
  ],
  'shooters-jaeger':[{text:'Егеря под огнём вражеских стрелков!',url:new URL('../art/sfx/voices/jaeger-shooters.mp3',import.meta.url)}],
  'pikes-jaeger':[{text:'На егерей идут пикинёры! Надо отходить!',url:new URL('../art/sfx/voices/jaeger-pikes.mp3',import.meta.url)}],
  'hussars-jaeger':[{text:'Егеря в опасности! На нас несутся гусары!',url:new URL('../art/sfx/voices/jaeger-hussars.mp3',import.meta.url)}],
  'cuirassiers-jaeger':[{text:'На егерей идут кирасиры!',url:new URL('../art/sfx/voices/jaeger-cuirassiers.mp3',import.meta.url)}],
  'reiters-jaeger':[{text:'Рейтары бьют по егерям!',url:new URL('../art/sfx/voices/jaeger-reiters.mp3',import.meta.url)}],
  'guns-jaeger':[{text:'По егерям бьют из пушек!',url:new URL('../art/sfx/voices/jaeger-guns.mp3',import.meta.url)}],
  'grenade-jaeger':[{text:'Егеря, граната! Ложись!',url:new URL('../art/sfx/voices/jaeger-grenade.mp3',import.meta.url)}],
  'bayonets-jaeger':[{text:'На егерей идут в штыки!',url:new URL('../art/sfx/voices/jaeger-bayonets.mp3',import.meta.url)}],
  'unknown-jaeger':[{text:'Егеря под огнём!',url:new URL('../art/sfx/voices/jaeger-unknown.mp3',import.meta.url)}],
  'loss-jaeger':[
    {text:'Егеря несут потери!',url:new URL('../art/sfx/voices/jaeger-loss.mp3',import.meta.url)},
    {text:'Крепко потрепали егерей!',url:new URL('../art/sfx/voices/jaeger-battered.mp3',import.meta.url)},
    {text:'Много егерей выбыло из строя!',url:new URL('../art/sfx/voices/jaeger-out-of-action.mp3',import.meta.url)},
    {text:'Ряды егерей редеют!',url:new URL('../art/sfx/voices/jaeger-ranks.mp3',import.meta.url)}
  ],
  'retreat-jaeger':[{text:'Отступаем!',url:new URL('../art/sfx/voices/jaeger-retreat.mp3',import.meta.url)}],
  'select-musketeer':[
    {text:'Командир!',url:new URL('../art/sfx/voices/musketeer-select.mp3',import.meta.url)},
    {text:'Куда дальше?',url:new URL('../art/sfx/voices/musketeer-next.mp3',import.meta.url)},
    {text:'Ждём приказа!',url:new URL('../art/sfx/voices/musketeer-awaiting.mp3',import.meta.url)},
    {text:'Мушкеты готовы!',url:new URL('../art/sfx/voices/musketeer-ready.mp3',import.meta.url)},
    {text:'Ну что, пора?',url:new URL('../art/sfx/voices/musketeer-time.mp3',import.meta.url)},
    {text:'Всегда готовы!',url:new URL('../art/sfx/voices/musketeer-always.mp3',import.meta.url)}
  ],
  'move-musketeer':[
    {text:'Вперёд, ребята!',url:new URL('../art/sfx/voices/musketeer-forward.mp3',import.meta.url)},
    {text:'Выступаем!',url:new URL('../art/sfx/voices/musketeer-set-out.mp3',import.meta.url)},
    {text:'Меняем позицию!',url:new URL('../art/sfx/voices/musketeer-relocate.mp3',import.meta.url)},
    {text:'За мной, ребята!',url:new URL('../art/sfx/voices/musketeer-follow.mp3',import.meta.url)},
    {text:'Шире шаг, мушкетёры!',url:new URL('../art/sfx/voices/musketeer-stride.mp3',import.meta.url)},
    {text:'Ружья на плечо!',url:new URL('../art/sfx/voices/musketeer-shoulder.mp3',import.meta.url)},
    {text:'В ногу, братцы!',url:new URL('../art/sfx/voices/musketeer-in-step.mp3',import.meta.url)}
  ],
  'attack-musketeer':[{text:'Бей залпом, ребята!',url:new URL('../art/sfx/voices/musketeer-volley.mp3',import.meta.url)}],
  'rush-musketeer':[{text:'Бегом марш!',url:new URL('../art/sfx/voices/musketeer-rush.mp3',import.meta.url)}],
  'stop-musketeer':[{text:'Отряд, стой!',url:new URL('../art/sfx/voices/musketeer-stop.mp3',import.meta.url)}],
  'square-musketeer':[{text:'Мушкетёры! В каре!',url:new URL('../art/sfx/voices/musketeer-square.mp3',import.meta.url)}],
  'ranks-musketeer':[{text:'В три шеренги стройся!',url:new URL('../art/sfx/voices/musketeer-ranks.mp3',import.meta.url)}],
  'pikes-musketeer':[{text:'Мушкетёры! На нас идут с пиками!',url:new URL('../art/sfx/voices/musketeer-pikes.mp3',import.meta.url)}],
  'hussars-musketeer':[{text:'Гусары! Мушкетёры, в каре!',url:new URL('../art/sfx/voices/musketeer-hussars.mp3',import.meta.url)}],
  'cuirassiers-musketeer':[{text:'На мушкетёров идут кирасиры!',url:new URL('../art/sfx/voices/musketeer-cuirassiers.mp3',import.meta.url)}],
  'reiters-musketeer':[{text:'Рейтары бьют по мушкетёрам!',url:new URL('../art/sfx/voices/musketeer-reiters.mp3',import.meta.url)}],
  'guns-musketeer':[{text:'По мушкетёрам бьют из пушек!',url:new URL('../art/sfx/voices/musketeer-guns.mp3',import.meta.url)}],
  'grenade-musketeer':[{text:'Мушкетёры, граната! Ложись!',url:new URL('../art/sfx/voices/musketeer-grenade.mp3',import.meta.url)}],
  'bayonets-musketeer':[{text:'На мушкетёров идут в штыки!',url:new URL('../art/sfx/voices/musketeer-bayonets.mp3',import.meta.url)}],
  'unknown-musketeer':[{text:'Мушкетёры под огнём!',url:new URL('../art/sfx/voices/musketeer-unknown.mp3',import.meta.url)}],
  'loss-musketeer':[
    {text:'Мушкетёры несут потери!',url:new URL('../art/sfx/voices/musketeer-loss.mp3',import.meta.url)},
    {text:'Ряды мушкетёров редеют!',url:new URL('../art/sfx/voices/musketeer-thinning.mp3',import.meta.url)},
    {text:'Крепко потрепали мушкетёров!',url:new URL('../art/sfx/voices/musketeer-battered.mp3',import.meta.url)},
    {text:'Много мушкетёров выбыло из строя!',url:new URL('../art/sfx/voices/musketeer-out-of-action.mp3',import.meta.url)}
  ],
  'retreat-musketeer':[
    {text:'Отступаем!',url:new URL('../art/sfx/voices/musketeer-retreat.mp3',import.meta.url)},
    {text:'Назад, мушкетёры!',url:new URL('../art/sfx/voices/musketeer-back.mp3',import.meta.url)}
  ],
  'charge-musketeer':[
    {text:'За мной, братцы! В штыки!',url:new URL('../art/sfx/voices/musketeer-charge.mp3',import.meta.url)},
    {text:'Мушкетёры! Врукопашную!',url:new URL('../art/sfx/voices/musketeer-melee.mp3',import.meta.url)}
  ],
  'line-musketeer':[
    {text:'В одну шеренгу!',url:new URL('../art/sfx/voices/musketeer-line.mp3',import.meta.url)},
    {text:'Мушкетёры, развернись в линию!',url:new URL('../art/sfx/voices/musketeer-deploy.mp3',import.meta.url)}
  ],
  'fix-musketeer':[
    {text:'Штыки на ружья!',url:new URL('../art/sfx/voices/musketeer-fix.mp3',import.meta.url)},
    {text:'Примыкай штыки, братцы!',url:new URL('../art/sfx/voices/musketeer-bayonet-ready.mp3',import.meta.url)},
    {text:'Мушкетёры, штыки к бою!',url:new URL('../art/sfx/voices/musketeer-bayonet-order.mp3',import.meta.url)}
  ],
  'shooters-musketeer':[
    {text:'Мушкетёры! По нам бьют стрелки!',url:new URL('../art/sfx/voices/musketeer-shooters.mp3',import.meta.url)},
    {text:'По мушкетёрам палят стрелки!',url:new URL('../art/sfx/voices/musketeer-rifle-fire.mp3',import.meta.url)}
  ],
  'select-grenadier':[{text:'Командир, мы готовы!',url:new URL('../art/sfx/voices/grenadier-select.mp3',import.meta.url)}],
  'hold-grenadier':[{text:'Держать строй!',url:new URL('../art/sfx/voices/grenadier-hold.mp3',import.meta.url)}],
  'select-hussar':[
    {text:'Гусары!',url:new URL('../art/sfx/voices/hussar-h01c.mp3',import.meta.url)},
    {text:'Сабли наготове!',url:new URL('../art/sfx/voices/hussar-h04e.mp3',import.meta.url)},
    {text:'Ждём приказа!',url:new URL('../art/sfx/voices/hussar-h05e.mp3',import.meta.url)},
    {text:'Гусары на месте!',url:new URL('../art/sfx/voices/hussar-h06c.mp3',import.meta.url)},
    {text:'Кони рвутся в бой!',url:new URL('../art/sfx/voices/hussar-h07c.mp3',import.meta.url)},
    {text:'В седле, командир!',url:new URL('../art/sfx/voices/hussar-h02r6.mp3',import.meta.url)},
    {text:'Куда прикажете?',url:new URL('../art/sfx/voices/hussar-h03r4.mp3',import.meta.url)}
  ],
  'move-hussar':[
    {text:'Трогай!',url:new URL('../art/sfx/voices/hussar-h08e.mp3',import.meta.url)},
    {text:'Рысью, марш!',url:new URL('../art/sfx/voices/hussar-h09c.mp3',import.meta.url)},
    {text:'За мной, гусары!',url:new URL('../art/sfx/voices/hussar-h11k.mp3',import.meta.url)},
    {text:'Поехали, братцы!',url:new URL('../art/sfx/voices/hussar-h12c.mp3',import.meta.url)},
    {text:'Мы уже в пути!',url:new URL('../art/sfx/voices/hussar-h13k.mp3',import.meta.url)},
    {text:'Мигом домчим!',url:new URL('../art/sfx/voices/hussar-h15c.mp3',import.meta.url)},
    {text:'Есть, командир!',url:new URL('../art/sfx/voices/hussar-h10r6.mp3',import.meta.url)},
    {text:'Держись за мной!',url:new URL('../art/sfx/voices/hussar-h14r2.mp3',import.meta.url)}
  ],
  'attack-hussar':[
    {text:'Вперёд, гусары!',url:new URL('../art/sfx/voices/hussar-h17k.mp3',import.meta.url)},
    {text:'Руби, братцы!',url:new URL('../art/sfx/voices/hussar-h18k.mp3',import.meta.url)},
    {text:'В атаку! Ура!',url:new URL('../art/sfx/voices/hussar-h19k.mp3',import.meta.url)},
    {text:'Сабли наголо!',url:new URL('../art/sfx/voices/hussar-h16r2.mp3',import.meta.url)}
  ],
  'pursuit-hussar':[
    {text:'В погоню!',url:new URL('../art/sfx/voices/hussar-h20k.mp3',import.meta.url)},
    {text:'Уходят! За ними!',url:new URL('../art/sfx/voices/hussar-h21k.mp3',import.meta.url)},
    {text:'От нас не уйдут!',url:new URL('../art/sfx/voices/hussar-h22r5.mp3',import.meta.url)}
  ],
  'rush-hussar':[
    {text:'Галопом, марш!',url:new URL('../art/sfx/voices/hussar-h24k.mp3',import.meta.url)},
    {text:'Пришпорьте коней!',url:new URL('../art/sfx/voices/hussar-h25e.mp3',import.meta.url)},
    {text:'Во весь опор!',url:new URL('../art/sfx/voices/hussar-h23r3.mp3',import.meta.url)}
  ],
  'stop-hussar':[
    {text:'Гусары, стой!',url:new URL('../art/sfx/voices/hussar-h26e.mp3',import.meta.url)},
    {text:'Осади коня!',url:new URL('../art/sfx/voices/hussar-h27c.mp3',import.meta.url)}
  ],
  'column-hussar':[
    {text:'В колонну по три!',url:new URL('../art/sfx/voices/hussar-h28c.mp3',import.meta.url)}
  ],
  'line-hussar':[
    {text:'В две шеренги стройся!',url:new URL('../art/sfx/voices/hussar-h29e.mp3',import.meta.url)}
  ],
  'shooters-hussar':[
    {text:'По гусарам бьют стрелки!',url:new URL('../art/sfx/voices/hussar-h30e.mp3',import.meta.url)}
  ],
  'pikes-hussar':[
    {text:'Гусары, берегись пик!',url:new URL('../art/sfx/voices/hussar-h31c.mp3',import.meta.url)}
  ],
  'hussars-hussar':[
    {text:'Гусары! На нас идёт конница!',url:new URL('../art/sfx/voices/hussar-h32c.mp3',import.meta.url)}
  ],
  'cuirassiers-hussar':[
    {text:'На гусар идут кирасиры!',url:new URL('../art/sfx/voices/hussar-h33e.mp3',import.meta.url)}
  ],
  'reiters-hussar':[
    {text:'Рейтары бьют по гусарам!',url:new URL('../art/sfx/voices/hussar-h34e.mp3',import.meta.url)}
  ],
  'guns-hussar':[
    {text:'По гусарам бьют из пушек!',url:new URL('../art/sfx/voices/hussar-h35k.mp3',import.meta.url)}
  ],
  'grenade-hussar':[
    {text:'Гусары! Граната!',url:new URL('../art/sfx/voices/hussar-h36e.mp3',import.meta.url)}
  ],
  'bayonets-hussar':[
    {text:'На гусар идут в штыки!',url:new URL('../art/sfx/voices/hussar-h37c.mp3',import.meta.url)}
  ],
  'unknown-hussar':[
    {text:'Гусары под огнём!',url:new URL('../art/sfx/voices/hussar-h38e.mp3',import.meta.url)}
  ],
  'loss-hussar':[
    {text:'Гусары несут потери!',url:new URL('../art/sfx/voices/hussar-h40e.mp3',import.meta.url)},
    {text:'Всё меньше гусар, командир!',url:new URL('../art/sfx/voices/hussar-h41e.mp3',import.meta.url)},
    {text:'Гусары! Теряем людей!',url:new URL('../art/sfx/voices/hussar-h42e.mp3',import.meta.url)}
  ],
  'retreat-hussar':[
    {text:'Отступаем!',url:new URL('../art/sfx/voices/hussar-h43e.mp3',import.meta.url)},
    {text:'Назад, гусары!',url:new URL('../art/sfx/voices/hussar-h44e.mp3',import.meta.url)},
    {text:'Отходим! Берегите коней!',url:new URL('../art/sfx/voices/hussar-h45c.mp3',import.meta.url)}
  ],
  'enemySquare-hussar':[
    {text:'Гусары! Впереди каре!',url:new URL('../art/sfx/voices/hussar-h39r5.mp3',import.meta.url)}
  ],
  'select-reiter':[
    {text:'Рейтары!',url:new URL('../art/sfx/voices/reiter-r01e.mp3',import.meta.url)},
    {text:'Слушаю, командир!',url:new URL('../art/sfx/voices/reiter-r02k.mp3',import.meta.url)},
    {text:'В седле!',url:new URL('../art/sfx/voices/reiter-r03c.mp3',import.meta.url)},
    {text:'Пистолеты заряжены!',url:new URL('../art/sfx/voices/reiter-r04c.mp3',import.meta.url)},
    {text:'Отряд готов!',url:new URL('../art/sfx/voices/reiter-r05c.mp3',import.meta.url)}
  ],
  'move-reiter':[
    {text:'По коням!',url:new URL('../art/sfx/voices/reiter-r08c.mp3',import.meta.url)},
    {text:'Выступаем!',url:new URL('../art/sfx/voices/reiter-r09c.mp3',import.meta.url)},
    {text:'Рысью, марш!',url:new URL('../art/sfx/voices/reiter-r10k.mp3',import.meta.url)},
    {text:'Меняем позицию!',url:new URL('../art/sfx/voices/reiter-r11e.mp3',import.meta.url)},
    {text:'Движемся!',url:new URL('../art/sfx/voices/reiter-r13c.mp3',import.meta.url)},
    {text:'За мной, рейтары!',url:new URL('../art/sfx/voices/reiter-r14e.mp3',import.meta.url)}
  ],
  'attack-reiter':[
    {text:'Пистолеты к бою!',url:new URL('../art/sfx/voices/reiter-r16e.mp3',import.meta.url)},
    {text:'Бей в упор!',url:new URL('../art/sfx/voices/reiter-r18c.mp3',import.meta.url)},
    {text:'Дадим им свинца!',url:new URL('../art/sfx/voices/reiter-r19k.mp3',import.meta.url)}
  ],
  'pursuit-reiter':[
    {text:'За ними!',url:new URL('../art/sfx/voices/reiter-r21k.mp3',import.meta.url)},
    {text:'Не дай им уйти!',url:new URL('../art/sfx/voices/reiter-r22k.mp3',import.meta.url)},
    {text:'Догоним и подстрелим!',url:new URL('../art/sfx/voices/reiter-r23k.mp3',import.meta.url)}
  ],
  'stop-reiter':[
    {text:'Рейтары, стой!',url:new URL('../art/sfx/voices/reiter-r24k.mp3',import.meta.url)},
    {text:'Держать позицию!',url:new URL('../art/sfx/voices/reiter-r25c.mp3',import.meta.url)}
  ],
  'column-reiter':[
    {text:'В колонну по три!',url:new URL('../art/sfx/voices/reiter-r26c.mp3',import.meta.url)}
  ],
  'line-reiter':[
    {text:'В две шеренги, стройся!',url:new URL('../art/sfx/voices/reiter-r27c.mp3',import.meta.url)}
  ],
  'capture-reiter':[
    {text:'Занимаем точку!',url:new URL('../art/sfx/voices/reiter-r28c.mp3',import.meta.url)}
  ],
  'shooters-reiter':[
    {text:'По рейтарам бьют стрелки!',url:new URL('../art/sfx/voices/reiter-r30e.mp3',import.meta.url)}
  ],
  'pikes-reiter':[
    {text:'Рейтары! Берегись пик!',url:new URL('../art/sfx/voices/reiter-r31e.mp3',import.meta.url)}
  ],
  'hussars-reiter':[
    {text:'На рейтар несутся гусары!',url:new URL('../art/sfx/voices/reiter-r32k.mp3',import.meta.url)}
  ],
  'cuirassiers-reiter':[
    {text:'Рейтары! Кирасиры на нас!',url:new URL('../art/sfx/voices/reiter-r33k.mp3',import.meta.url)}
  ],
  'reiters-reiter':[
    {text:'Рейтары! По нам бьёт вражеская конница!',url:new URL('../art/sfx/voices/reiter-r34k.mp3',import.meta.url)}
  ],
  'guns-reiter':[
    {text:'По рейтарам бьют из пушек!',url:new URL('../art/sfx/voices/reiter-r35e.mp3',import.meta.url)}
  ],
  'grenade-reiter':[
    {text:'Рейтары! Граната!',url:new URL('../art/sfx/voices/reiter-r36k.mp3',import.meta.url)}
  ],
  'bayonets-reiter':[
    {text:'На рейтар идут в штыки!',url:new URL('../art/sfx/voices/reiter-r37c.mp3',import.meta.url)}
  ],
  'unknown-reiter':[
    {text:'Рейтары под огнём!',url:new URL('../art/sfx/voices/reiter-r38e.mp3',import.meta.url)}
  ],
  'enemySquare-reiter':[
    {text:'Рейтары! Впереди каре!',url:new URL('../art/sfx/voices/reiter-r39e.mp3',import.meta.url)}
  ],
  'loss-reiter':[
    {text:'Рейтары несут потери!',url:new URL('../art/sfx/voices/reiter-r40e.mp3',import.meta.url)},
    {text:'Рейтары! Теряем людей!',url:new URL('../art/sfx/voices/reiter-r41c.mp3',import.meta.url)},
    {text:'Мало нас осталось, командир!',url:new URL('../art/sfx/voices/reiter-r42e.mp3',import.meta.url)}
  ],
  'retreat-reiter':[
    {text:'Отходим!',url:new URL('../art/sfx/voices/reiter-r43c.mp3',import.meta.url)},
    {text:'Назад, рейтары!',url:new URL('../art/sfx/voices/reiter-r44c.mp3',import.meta.url)},
    {text:'Отступаем! Берегите коней!',url:new URL('../art/sfx/voices/reiter-r45e.mp3',import.meta.url)}
  ],
  'select-cuirassier':[{text:'Командир, мы готовы!',url:new URL('../art/sfx/voices/cuirassier-select.mp3',import.meta.url)}]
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
const urgency={capture:1,pursuit:1,column:1,enemySquare:3,retreat:5,grenade:4,hussars:3,cuirassiers:3,pikes:3,bayonets:3,attack:1,charge:1,rush:1,stop:1,square:1,ranks:1,line:1,fix:1,move:0}
const lifetime={capture:2600,pursuit:2200,column:2200,grenade:1600,attack:2200,charge:2200,rush:2200,stop:1800,square:2200,ranks:2200,line:2200,fix:2200,move:2600}
const commands=new Set(['select','order','move','attack','charge','pursuit','rush','retreat','stop','line','column','square','ranks','fix','hold','assist','capture'])
export const isReport=cue=>!commands.has(cue)
export class FieldCalls{
  constructor(){this.pending=[];this.nextMarch=0}
  add(e,team,now){
    if(e.team!==team)return
    // A newer destination supersedes the previous one. Combat takes precedence.
    this.pending=this.pending.filter(p=>p.cue!=='move'&&p.cue!=='capture')
    if(e.cue==='stop')this.pending=this.pending.filter(p=>p.squad!==e.squad||!['attack','charge','pursuit'].includes(p.cue))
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
      const unit=game.units.find(u=>u.rangeSquad===e.squad&&u.hp>0&&!u.parentId&&
        ((e.cue!=='square'&&e.cue!=='ranks')||u.formation===e.cue)&&
        (e.cue!=='line'||!u.formation)&&
        (e.cue!=='column'||u.formation==='column')&&
        (e.cue!=='fix'||u.bayonet&&!u.guard)&&
        (e.cue!=='stop'||u.task==='idle')&&
        (e.cue!=='capture'||game.companies.get(e.squad)?.orders?.[0]?.point)&&
        (e.cue!=='move'||u.task==='move'&&!u.rangeAttack&&!u.rangePatrol))
      const line=e.expires>now&&e.team===team&&fieldVoice(unit,team,e.cue)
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
