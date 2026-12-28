const degree=Math.PI/180
export const GUN=Object.freeze({
  pieces:3,men:3,interval:4.6,hitch:12,deploy:15,prepare:30,turnStep:2*degree,turnTime:.2,
  aim:1.05,recoil:1.7,load:9,arc:10*degree,depth:.20,marks:3,shrink:.70,steps:3,
  speed:2.25,range:64,damage:92,blast:2.15
})
export const CHARGES=Object.freeze({
  ball:{label:'Ядро',range:GUN.range,description:'Полный заряд. Пробивает строй и разрушает укрепления.'},
  skip:{label:'Рикошет',range:48,description:'Малый заряд. Серия низких отскоков вдоль строя.'},
  grape:{label:'Картечь',range:17,description:'Поражает людей в широком секторе. Бесполезна против стен.'}
})
