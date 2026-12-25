import {MUSKET_RELOAD} from './range-reload.js'
// Pure presentation data: these samples never enter Game or Navigation.
export const REVIEW_SHOT=2.42
export const REVIEW_X=51, REVIEW_Z=105, REVIEW_YAW=.34;
export const TEXTURE_MODELS=Object.freeze([
  {action:'rangeTextures',label:'Мушкетёр',title:'Мушкетёр · 1640-е',button:'Текстуры мушкетёра',type:'musketeer'},
  {action:'rangeJaeger',label:'Егерь',button:'Текстуры егеря',type:'musketeer',variant:'jaeger'},
  {action:'rangeGrenadier',label:'Гренадер',button:'Текстуры гренадера',type:'musketeer',variant:'grenadier'},
  {action:'rangeVeteran',label:'Пикинёр',title:'Пикинёр · Ветеран',button:'Текстуры пикинёра',type:'pikeman',variant:'veteran'},
  {action:'rangeHussar',label:'Гусар',button:'Текстуры гусара',type:'rider',variant:'hussar'},
  {action:'rangeReiter',label:'Рейтар',button:'Текстуры рейтара',type:'rider',variant:'reiter'},
  {action:'rangeCuirassier',label:'Кирасир',button:'Текстуры кирасира',type:'rider',variant:'cuirassier'}
].map(Object.freeze))
export const REVIEW_SAMPLES=Object.freeze([
  {label:'Крестьянин',type:'worker'},
  {label:'Мечник',type:'guard'},
  {label:'Лучник',type:'archer'},
  ...TEXTURE_MODELS.filter(m=>m.type!=='rider').map(({label,type,variant})=>({label,type,variant,look:'next',painted:true}))
].map(Object.freeze));

const TEXTURE_PAIR=[
  {look:'next',label:'Исходная текстура',poseId:-2700,painted:false},
  {look:'next',label:'Новая текстура',poseId:-2700,painted:true}
];

// Leave space beyond both muzzles for the flash in the full-length side view.
export function firingProfile({turn,mode,variant,textures,wide,detail}){
  if(!textures||wide||detail||mode!=='drill'||variant==='veteran'||!(turn%2))return 0
  return turn%4===1?1:-1
}

export function makeReviewActors(review,compact=false,width=Infinity){
  const {time=0,mode='idle',wide=false,textures=false,variant,detail=false,team=0,turn=0}=review
  const selected=textures&&TEXTURE_MODELS.find(model=>model.variant===variant)
  const samples=textures?TEXTURE_PAIR:REVIEW_SAMPLES;
  const running=textures&&!wide&&mode==='run'
  const mounted=selected?.type==='rider'
  const mountedSpacing=turn%2?(detail?2.53:3.63):detail?1.77:2.23
  const pairSpacing=wide?8:mounted?mountedSpacing:detail?1.04:firingProfile(review)?3.12:running&&variant==='veteran'?2.33:1.72
  if(textures)compact=false;
  return samples.map((o,i)=>{
    const secondRow=compact&&i>=4;
    const columns=compact?(secondRow?REVIEW_SAMPLES.length-4:4):samples.length;
    const column=i-(secondRow?4:0)-(columns-1)/2;
    const row=compact?(i<4?-2.87:1.56)*(wide?3.1:1):0;
    const spacing=wide?(compact?5.35:4.80):compact?1.65:1.58;
    // Reserve room at the left edge for the diagonal march.
    const right=column*(textures?pairSpacing:Math.min(spacing,(width-2.6)/(columns-1)));
    const phase=time%12;
    const action=mode==='drill';
    const marching=action&&phase<1.65;
    const offset=marching?phase*.83:action?.83*1.65:0;
    // Offset the horse's head so the ears leave the rider's face in view.
    const angle=mounted&&!(turn%2)?.48:.16
    const heading=REVIEW_YAW+(textures?turn*Math.PI/2-angle:-.63);
    // The pikener strikes every 1.95 s: a .40 s windup before each hit, the recovery
    // after. The first blow lands with the musketeers' volley at 2.42.
    const type=textures?selected.type:o.type
    const pike=type==='pikeman', cycle=pike?(phase-2.02)%1.95:0;
    const windup=!action?0:pike?(phase>=2.02&&cycle<.40?.40-cycle:0):Math.max(0,REVIEW_SHOT-phase);
    const cd=!action?0:pike?(phase>=2.02&&cycle>=.40?cycle-.40:0):phase>=REVIEW_SHOT?Math.max(0,MUSKET_RELOAD-(phase-REVIEW_SHOT)):0;
    const pistol=mounted&&variant==='reiter'
    return {...o,type,look:mounted?undefined:o.look,variant:textures?variant:o.variant,id:(textures?-2700:-2600)-i,kind:'unit',team:textures?team:0,angle:heading,
      x:REVIEW_X+right*Math.cos(REVIEW_YAW)+row*Math.sin(REVIEW_YAW)+offset*Math.sin(heading),
      z:REVIEW_Z-right*Math.sin(REVIEW_YAW)+row*Math.cos(REVIEW_YAW)+offset*Math.cos(heading),
      radius:.46,review:true,highlight:textures?i===1:i===3,running,speed:running?4.2:marching?.83:0,
      anim:marching||running?'walk':action&&phase>(pike?2.02:2.15)&&phase<11.7&&type!=='worker'?'attack':'idle',
      rangeLastShot:action&&(type==='musketeer'||pistol)&&phase>=REVIEW_SHOT?time-phase+REVIEW_SHOT:undefined,
      windup:mounted&&!pistol?undefined:windup,cd
    };
  });
}
