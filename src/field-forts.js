import {coverPoint,coverSide,coverAlong,inBox,crosses} from './cover-geometry.js'
import {bearing,distance,offset,isMelee} from './range-tactics.js'
import {RESOURCES,spend,LIGHT_ROUNDS,COMPANY_SIZE} from './control-rules.js'
import {setFiles} from './control-tactics.js'
import {lastResort} from './control-medical.js'
import {MUSKET_RELOAD,rifleAim} from './range-reload.js'

// Local X runs across the front, +Z points out over the gun platforms.
// A gate is a permanent opening. Each of the ten parapets is also a
// potential opening with its own collision, artillery target and crew.
export const BUILD_TIME=24,INSTALL_TIME=5,TURN_TIME=12
export const FORT_PROTECTION=.65
// Garrison soldiers operate these weapons. They do not hire a field crew.
const batteryCost={men:180,guns:100}
export const LIGHT={
  grape:{name:'Картечницы',count:2,fraction:.25,range:11,damage:29,accuracy:1.05,reload:8.4,arc:.42,ammo:3},
  hook:{name:'Гаковницы',count:4,fraction:.5,range:32,damage:54,accuracy:1.08,reload:7.2,arc:.5,ammo:2}
}
const mouth=1.75
const front=0,back=Math.PI
const panel=(side,z,length,turn,kind=null)=>({side,z,length,turn,kind})
function sections(f){
  const half=f.w/2,depth=f.d/2
  return [
    ...[-3,-1,1,3].map(i=>panel(i*f.w/8,depth,f.w/4,front,'hook')),
    ...[-1,1].flatMap(s=>[-depth/2,depth/2].map(z=>panel(s*half,z,depth,s*Math.PI/2))),
    ...[-1,1].map(s=>panel(s*(half+mouth)/2,-depth,half-mouth,back,'grape'))
  ]
}
export const outline=(x,z,angle,w=14,d=10)=>({x,z,angle,nx:Math.cos(angle),nz:-Math.sin(angle),w,d})
export function wallLine(f){
  const h=f.w/2,d=f.d/2
  return [[-mouth,-d],[-h,-d],[-h,d],[h,d],[h,-d],[mouth,-d]]
}
export const gate=f=>({...coverPoint(f,0,-f.d/2),angle:f.angle+back,index:-1})
export const post=(opening,side,forward)=>({...offset(opening,opening.angle,side,forward),angle:opening.angle})
// The canister guns flank the gate at a fixed distance from its jambs.
export const mount=p=>p.weapon==='grape'?post(p,Math.sign(p.side)*(p.length/2-1.105),-.64):post(p,0,-.55)
export const gunHeight=kind=>kind==='hook'?1.43:1.27
export const gunLength=kind=>kind==='hook'?1.73:1.08
export const built=f=>f.progress>=1
export const canCrewFort=role=>role==='musketeer'||role==='grenadier'
export const canEnterFort=role=>canCrewFort(role)||role==='jaeger'
export const fortOf=(g,u)=>u?.fortId?g.fleches.find(f=>f.id===u.fortId):null
export const atFort=(g,x,z,id)=>g.fleches.find(f=>id?f.id===id:inBox(x,z,f,.5))
export function visibleFort(g,f,team=g.playerTeam??0){
  return !!(g.map.practice||f.team===team||f.progress>0&&g.canSee(team,f))
}
export function fortPlan(g,team,x,z,angle,key){
  angle??=bearing(g.camps[team],g.camps[1-team])
  if(!Number.isFinite(x)||!Number.isFinite(z)||!Number.isFinite(angle)||x<0||z<0||x>g.map.width||z>g.map.height)
    return {error:'Укажите место на земле'}
  const f=outline(x,z,angle)
  if(g.fleches.some(b=>Math.abs(b.x-x)<20&&Math.abs(b.z-z)<20&&
    [f,b].every(r=>[r.angle,r.angle+Math.PI/2].every(a=>{
      const dx=Math.cos(a),dz=-Math.sin(a)
      const size=q=>q.w/2*Math.abs(Math.cos(q.angle-a))+q.d/2*Math.abs(Math.sin(q.angle-a))
      return Math.abs(dx*(b.x-x)+dz*(b.z-z))<size(b)+size(f)+1.5
    }))))return {f,error:'Слишком близко к другому редуту'}
  if(g.points.some(p=>inBox(p.x,p.z,f,1.3)))return {f,error:'Оставьте флаг за пределами вала'}
  if(g.units.some(u=>u.hp>0&&u.rangeSquad!==key&&inBox(u.x,u.z,f,u.radius+.3)&&
    (u.team===team||g.map.practice||g.canSee(team,u))))return {f,error:'На месте строительства стоят войска'}
  // Test the whole rotated footprint against the same lattice used for
  // movement. Relief is deliberately unrestricted, including steep slopes.
  for(let i=Math.floor(x-10);i<=x+10;i+=.5)for(let j=Math.floor(z-10);j<=z+10;j+=.5){
    if(inBox(i+.25,j+.25,f,.8)&&!g.nav.free(i+.25,j+.25))return {f,error:'Нужно свободное место для валов и прохода'}
  }
  return {f}
}
function sectionPose(f,s){
  const angle=f.angle+s.turn
  return {...coverPoint(f,s.side,s.z),angle,nx:Math.cos(angle),nz:-Math.sin(angle),
    length:s.length,w:s.length,side:s.side}
}
function makeFort(g,team,f){
  const n=++g.fortSerial
  Object.assign(f,{team,id:'fleche-'+n,progress:0,parts:[],revision:0})
  for(const [index,s] of sections(f).entries()){
    f.parts.push({...sectionPose(f,s),index,weapon:s.kind,armed:false,d:.9,
      type:'parapet',kind:'building',rangeSquad:f.id,fortId:f.id,team,
      id:-10000-n*16-index,radius:.65,hp:160,maxHp:160})
  }
  g.fleches.push(f)
  return f
}
export function markForts(g){
  // Rasterize after the static overlay and before the flood fill.
  for(const f of g.fleches)if(built(f))for(const p of f.parts)if(p.hp){
    const r=p.length/2+1.5
    for(let i=Math.floor(p.x-r);i<=p.x+r;i+=.5)for(let j=Math.floor(p.z-r);j<=p.z+r;j+=.5){
      const x=i+.25,z=j+.25
      if(inBox(x,z,p,.37))g.nav.occupied[g.nav.cell(x,z)]=1
    }
  }
}
// Retreating units use the same roads and terrain, with the whole fort
// closed to transit. Starting inside an enclosure still permits exiting.
const withdrawal=new WeakMap()
export function retreatGrid(g,base,u){
  if(!g.fleches.some(built))return base
  let layers=withdrawal.get(base)
  if(layers?.revision!==base.rev){
    layers={revision:base.rev}
    withdrawal.set(base,layers)
  }
  for(const margin of [1.65,.15]){
    let nav=layers[margin]
    if(!nav){
      nav=base.overlay()
      for(const f of g.fleches)if(built(f)){
        for(let x=Math.floor(f.x-12)+.25;x<=f.x+12;x+=.5)
          for(let z=Math.floor(f.z-12)+.25;z<=f.z+12;z+=.5)
            if(inBox(x,z,f,margin))nav.occupied[nav.cell(x,z)]=1
      }
      nav.labelRegions()
      layers[margin]=nav
    }
    if(nav.free(u.x,u.z))return nav
  }
  return base
}
function rebuild(g){
  g.rebuildNavigation()
  // A new parapet can close the old gate while a bearer is passing.
  function clearWall(u){
    if(g.nav.free(u.x,u.z))return
    const p=g.nav.project(u.x,u.z)
    if(p){u.x=p.x;u.z=p.z;u.path=null}
  }
  for(const u of g.units)if(!u.rangeRoom&&!u.parentId){
    clearWall(u)
    if(u.orderly)clearWall(u.orderly)
  }
  for(const w of g.wounded)clearWall(w)
}
export function fortCover(g,a,b,lane){
  if(lane.blocked||!b.fortId||b.type==='parapet')return lane
  const f=fortOf(g,b)
  if(!f||!built(f)||!inBox(b.x,b.z,f)||inBox(a.x,a.z,f))return lane
  if(f.parts.some(p=>p.hp&&crosses(a,b,p))){
    lane.surface='earth'
    // A depleted line has room to take shelter between shots.
    const cover=FORT_PROTECTION*Math.max(.22,Math.min(1,((f.roster??21)-3)/8))
    lane.multiplier*=a.variant==='jaeger'?cover+.26*(1-cover):cover
  }
  return lane
}
export function blockedMelee(g,a,b){
  return g.fleches.some(f=>built(f)&&Math.abs(f.x-b.x)<12&&Math.abs(f.z-b.z)<12&&
    f.parts.some(p=>p.hp&&crosses(a,b,p)))
}
// Plain move orders must not let a whole formation walk through the
// bayonets. The front pair engage just outside, at the threshold.
export function heldThreshold(g,u,x,z){
  for(const f of g.fleches){
    if(!f.company||!built(f)||f.team===u.team||!inBox(x,z,f)||inBox(u.x,u.z,f))continue
    for(const m of g.units)if(m.fortId===f.id&&m.bayonet&&m.hp>0&&m.task!=='move'&&
      Math.hypot(m.x-x,m.z-z)<2.05)return true
  }
  return false
}
function erase(g,f){
  for(const p of f.parts)g.byId.delete(p.id)
  g.fleches.splice(g.fleches.indexOf(f),1)
}
function clearDuty(u){
  u.fortId=u.duty=u.opening=u.station=null
  u.fortReady=false;u.fortScan=0
  u.bayonet=false
  u.bayonetWindup=u.rangeDaggerTarget=u.rangePost=null
  u.windup=0;u.focusId=u.strikeId=null
}
export function abandonFort(g,c){
  const f=fortOf(g,c)
  if(!f)return
  c.fortId=null
  for(const u of g.units)if(u.fortId===f.id){
    clearDuty(u);g.clearOrder(u)
  }
  f.company=null;f.focus=null;f.work=null
  if(!built(f))erase(g,f)
}
export function enterFort(g,group,f){
  const a=group?.[0],c=g.companies.get(a?.rangeSquad)
  if(!canEnterFort(c?.role))return 'Редут занимают мушкетёры, гренадеры или егеря'
  if(f.company===c.key)return ''
  if(f.company)return 'Редут уже занят'
  if(g.units.some(u=>u.hp&&u.team!==a.team&&!u.abandoned&&inBox(u.x,u.z,f)))return 'Сначала отбейте редут'
  abandonFort(g,c)
  c.claimGun=null;c.fortId=f.id;c.rushUntil=0
  f.company=c.key;f.team=a.team;f.focus=null;f.dirty=true
  for(const p of f.parts){
    if(p.team!==f.team&&p.ordered)resetMount(p)
    p.team=f.team
  }
  if(c.formation)setFiles(g,c,group,null,f.angle)
  for(const u of group){
    g.clearOrder(u)
    u.fortId=f.id;u.bayonet=false;u.guard=false;u.rangeDaggerTarget=null
  }
  staffFort(g,f,group,[])
  return ''
}
export function startFort(g,group,order){
  const c=g.companies.get(group[0].rangeSquad)
  if(c.role!=='musketeer')return 'Редут строят только мушкетёры'
  const {x,z,angle}=order
  const plan=fortPlan(g,c.team,x,z,angle,c.key)
  if(plan.error)return plan.error
  const f=makeFort(g,c.team,plan.f)
  const error=enterFort(g,group,f)
  if(error)erase(g,f)
  return error
}

// Pick the wall that the ray from the centre actually hits. A quarter
// turn exchanges the local axes, keeping all four world corners fixed.
export function turnedOutline(f,angle){
  const x=Math.sin(angle-f.angle),z=Math.cos(angle-f.angle)
  const flank=Math.abs(x)*f.d>Math.abs(z)*f.w
  const turn=flank?Math.sign(x)*Math.PI/2:z<0?Math.PI:0
  const a=f.angle+turn
  return outline(f.x,f.z,Math.atan2(Math.sin(a),Math.cos(a)),flank?f.d:f.w,flank?f.w:f.d)
}
export function turnPlan(g,f,angle){
  if(!f||!Number.isFinite(angle))return {error:'Укажите направление фронта'}
  const target=turnedOutline(f,angle)
  return {f:target,error:Math.cos(target.angle-f.angle)>0.99?'Здесь уже фронт · выберите другую сторону':''}
}
export function beginWorks(g,group,cmd){
  const u=group[0],f=fortOf(g,u)
  if(!f||f.company!==u.rangeSquad||!canCrewFort(g.companies.get(f.company)?.role))
    return 'Для работ нужны мушкетёры или гренадеры'
  if(!built(f)||f.work)return 'Дождитесь окончания работ или отмените их'
  if(!group.some(m=>inBox(m.x,m.z,f)))return 'Дождитесь входа отряда в редут'
  if(cmd.action==='turnFort'){
    const plan=turnPlan(g,f,cmd.angle)
    if(plan.error)return plan.error
    f.work={kind:'turn',angle:plan.f.angle,duration:TURN_TIME,progress:0}
  }else{
    const damaged=f.parts.filter(p=>p.hp<p.maxHp)
    if(!damaged.length)return 'Все валы целы'
    const lost=damaged.reduce((n,p)=>n+1-p.hp/p.maxHp,0)
    f.work={kind:'repair',indices:damaged.map(p=>p.index),duration:4+2*lost,progress:0}
  }
  f.focus=null;f.dirty=true
  g.notice(f.team,f.work.kind==='turn'?'Гарнизон меняет фронт редута':'Гарнизон восстанавливает валы')
  return ''
}
function finishWorks(g,f){
  const w=f.work
  if(w.kind==='turn'){
    Object.assign(f,turnedOutline(f,w.angle))
    // Keep station IDs, damage and ammunition, including cargo in transit.
    const walls=sections(f)
    for(const p of f.parts)Object.assign(p,sectionPose(f,walls[p.index]))
  }else{
    for(const index of w.indices){
      const p=f.parts[index]
      p.hp=p.maxHp
      g.byId.set(p.id,p)
    }
  }
  f.work=null;f.dirty=true;f.revision++;g.fortScan=0
  for(const [id,a] of g.assaults)if(a.f===f)g.assaults.delete(id)
  rebuild(g)
  g.notice(f.team,w.kind==='turn'?'Фронт редута изменён':'Валы восстановлены')
}

export function upgradeInfo(g,f,kind){
  const spec=LIGHT[kind]
  const parts=f.parts.filter(p=>p.weapon===kind&&p.hp&&!p.armed&&!p.ordered)
  const factor=spec.fraction*parts.length/spec.count
  const cost=Object.fromEntries(Object.entries(batteryCost).map(([k,n])=>[k,Math.ceil(n*factor)]))
  const manned=g.units.filter(u=>u.hp>0&&u.fortId===f.id&&inBox(u.x,u.z,f))
  const need=4+f.parts.filter(p=>p.armed||p.ordered).length+parts.length
  const stock=g.stock[f.team]
  const short=Object.keys(cost).filter(k=>stock[k]+1e-7<cost[k])
  const error=!built(f)||f.work?'Сначала закончите работы':
    !canCrewFort(g.companies.get(f.company)?.role)?'Орудия обслуживают мушкетёры и гренадеры':
    !parts.length?(f.parts.some(p=>p.weapon===kind&&!p.hp)?'Сначала восстановите вал':'Нет свободных целых площадок'):!g.camps[f.team].hp?'Штаб уничтожен':
    manned.length<need?'Бойцов в редуте '+manned.length+' из '+need+' необходимых':
    short.length?'Не хватает ресурсов · '+short.map(k=>RESOURCES[k].short+' '+Math.floor(stock[k]+1e-7)+'/'+cost[k]).join(' · '):''
  return {cost,parts,error,short}
}

// A wagon bound for this fort may be carrying only the other battery.
// Track the actual platforms packed at HQ, including on the guest client.
export function deliveryInfo(g,f,kind){
  const pending=f.parts.filter(p=>p.weapon===kind&&p.ordered)
  const mounting=pending.filter(p=>p.delivered)
  if(mounting.length){
    const progress=Math.floor(mounting.reduce((n,p)=>n+p.install,0)*100/mounting.length)
    return {label:'Монтаж '+progress+'%',note:'Гарнизон устанавливает орудия'}
  }
  const carts=g.units.filter(u=>u.team===f.team&&u.hp&&u.support==='supply')
  if(!carts.length)return {label:'Нет повозки',note:'Наймите снабжение в штабе · H → X → Z',blocked:true}
  const available=carts.filter(u=>u.mode==='auto'||u.mode==='supply'&&u.request===f.company)
  if(!available.length)return {label:'Авто выкл.',note:'Выберите повозку снабжения и нажмите A или укажите ей редут',blocked:true}
  const enRoute=available.find(u=>u.kit===f.id&&pending.some(p=>u.packed?.includes(p.id)))
  if(enRoute){
    if(enRoute.evading||enRoute.stage==='unsafe')return {label:'Под огнём',note:'Повозка ждёт безопасного пути к редуту',blocked:true}
    return enRoute.stage==='unload'?{label:'Разгрузка',note:'Повозка выгружает орудия'}:
      {label:'В пути',note:'Повозка везёт орудия к редуту'}
  }
  if(!g.camps[f.team].hp)return {label:'Нет штаба',note:'Штаб разрушен, забрать орудия нельзя',blocked:true}
  if(available.some(u=>u.stage==='depot'&&u.recipient===f.company))
    return {label:'За грузом',note:'Повозка едет за орудиями в штаб'}
  if(available.every(u=>u.evading||u.stage==='unsafe'))
    return {label:'Под огнём',note:'Снабжение ждёт безопасного пути',blocked:true}
  if(available.every(u=>u.kit||u.recipient&&u.recipient!==f.company))
    return {label:'В очереди',note:'Повозка занята, орудия поедут следующим рейсом'}
  return {label:'Ждём обоз',note:'Снабжение заберёт орудия в штабе'}
}
export function upgradeFort(g,group,kind){
  const a=group[0],f=fortOf(g,a)
  if(!f||!Object.hasOwn(LIGHT,kind)||f.company!==a.rangeSquad)return 'Выберите гарнизон редута'
  const {parts,cost,error}=upgradeInfo(g,f,kind)
  if(error)return error
  if(!spend(g.stock[a.team],cost))return 'Недостаточно ресурсов для установки'
  for(const p of parts)Object.assign(p,{ordered:true,delivered:false,install:0})
  f.revision++;f.dirty=true
  g.notice(a.team,LIGHT[kind].name+' заказаны. '+deliveryInfo(g,f,kind).note)
  return ''
}

function resetMount(p){
  if(p.armed||p.delivered)p.lost=true
  Object.assign(p,{ordered:false,delivered:false,install:0,armed:false,rounds:0})
}

export function damageFort(g,shot){
  if(shot.type!=='fieldgun')return
  const x=shot.targetX,z=shot.targetZ
  for(const f of [...g.fleches]){
    if(!built(f)||!inBox(x,z,f,3.3))continue
    let changed=false
    for(const p of f.parts)if(p.hp){
      const d=Math.hypot(Math.max(0,Math.abs(coverSide(p,x,z))-p.w/2),Math.max(0,Math.abs(coverAlong(p,x,z))-.45))
      if(p.armed&&distance(mount(p),{x,z})<2.05){
        resetMount(p);f.revision++;f.dirty=true
        g.notice(f.team,LIGHT[p.weapon].name+' · орудие выбито',true)
      }
      if(d>=2.8)continue
      f.lastImpact=g.time
      p.hp=Math.max(0,p.hp-Math.round(100*(1-d/3.4)))
      if(!p.hp){
        resetMount(p);changed=true;f.dirty=true;f.revision++
        g.byId.delete(p.id)
      }
    }
    if(changed){
      if(f.parts.every(p=>!p.hp)){
        abandonFort(g,g.companies.get(f.company))
        erase(g,f)
        g.notice(f.team,'Полевой редут уничтожен',true)
      }else g.notice(f.team,'В валу редута пробоина!',true)
      rebuild(g)
    }
  }
}

function posts(f,group,breaches,armed){
  const list=[]
  const add=(p,duty='fire',opening=null,station=null)=>{
    if(list.some(s=>distance(s,p)<.99))return
    list.push({...p,duty,opening,station})
  }
  if(f.work?.kind==='turn'){
    // All workers fit inside the common footprint for every orientation.
    for(const z of [0,1.14,-1.14,2.28,-2.28])for(const x of [0,-1.14,1.14,-2.28,2.28])
      add(post(f,x,z),'dig')
    return list.slice(0,group.length)
  }
  if(f.work?.kind==='repair')for(const index of f.work.indices){
    for(const side of [-.58,.58])add(post(f.parts[index],side,-1.34),'dig')
  }
  if(armed){
    const reserve=f.underAssault?Math.min(4,Math.max(1,group.length-2*breaches.length)):Math.min(4,Math.max(0,group.length-4))
    for(const x of [-.52,.52,-1.56,1.56].slice(0,reserve))add(post(gate(f),x,Math.abs(x)<1?-.79:-1.24),'guard',-1)
    for(const p of breaches)for(const x of [-.54,.54])add(post(p,x,-.72),'guard',p.index)
    const weapons=f.parts.filter(p=>p.armed||p.delivered)
    if(group.length-reserve<weapons.length){
      // When short-handed, prefer the centre pair, which can cover both
      // ends of the front. Keep the canister crew at the gate in a rush.
      const priority=p=>(p.weapon===(f.underAssault?'grape':'hook')?0:10)+Math.abs(p.side)
      weapons.sort((a,b)=>priority(a)-priority(b))
    }
    for(const p of weapons){
      const m=mount(p)
      add(post(m,0,-.88),p.armed?p.weapon:'install',null,p.index)
    }
  }
  // Spread the remaining shooters over the parapet and two flanks. Keep
  // gun stations clear so a hook gun never shares a slot with a musket.
  const half=f.w/2,depth=f.d/2,spacing=f.w<f.d?1.25:1.28
  add(post(f,0,depth-1.46))
  for(let i=1;i*spacing<=half-1.25;i++)for(const sign of [-1,1])
    add(post(f,sign*i*spacing,depth-1.46))
  for(let z=depth-2.76;z>=-depth+1.9;z-=1.32)for(const sign of [-1,1])
    add({...post(f,sign*(half-1.44),z),angle:f.angle+sign*Math.PI/2})
  for(const z of [2,.64,-.72,-2.08])for(const x of [0,-1.34,1.34,-2.68,2.68,-4.02,4.02])
    if(Math.abs(x)<half-1.25)add(post(f,x,z))
  return list.slice(0,group.length)
}
function staffFort(g,f,group,breaches){
  const vacancies=new Set(group)
  const roster=posts(f,group,breaches,built(f)&&canCrewFort(g.companies.get(f.company)?.role))
  const matches=new Map()
  // Keep the soldiers who already man the requested station. Choose the
  // closest remaining shooter for a new gap or a dead guard's place.
  for(const p of roster){
    const old=group.find(u=>u.duty===p.duty&&u.rangePost&&distance(u.rangePost,p)<.1)
    if(old){matches.set(p,old);vacancies.delete(old)}
  }
  for(const p of roster){
    let u=matches.get(p)
    if(!u){
      u=[...vacancies].sort((a,b)=>distance(a,p)-distance(b,p))[0]
      vacancies.delete(u)
    }
    if(!u)continue
    if(u.duty!==p.duty||u.station!==p.station||u.opening!==p.opening){
      u.bayonetWindup=u.rangeDaggerTarget=u.focusId=u.strikeId=null
      u.windup=0
    }
    u.fortId=f.id;u.fortReady=built(f)
    u.duty=p.duty;u.opening=p.opening;u.station=p.station;u.bayonet=p.duty==='guard'
    u.rangePost=p;u.rangeFacing=p.angle
    if(distance(u,p)>.28&&(u.task!=='move'||Math.hypot(u.goalX-p.x,u.goalZ-p.z)>.1))g.assign(u,'move',null,p.x,p.z)
  }
  f.roster=group.length;f.gaps=breaches.map(p=>p.index).join(',')
  f.dirty=false
}

const assaultTarget=(g,u,f)=>{
  if(u.team===f.team||u.retreating||!u.hp||u.guard||!isMelee(u)||u.fortId||u.task==='move')return false
  if(u.type==='rider'&&(g.bots[u.team]||u.screenForts))return false
  const aim=g.get(u.targetId??u.focusId)
  if(aim?.fortId===f.id)return true
  if(u.rangeAttack?.members.some(id=>g.get(id)?.fortId===f.id))return true
  return u.task==='idle'&&!u.rangeHold&&inBox(u.x,u.z,f,3.2)&&g.canSee(u.team,f)
}
export function updateForts(g,dt){
  if(!g.fleches.length){g.assaults?.clear();return}
  const scan=g.time>=(g.fortScan??0)
  if(scan){
    g.fortScan=g.time+.16
    g.assaults.clear()
  }
  for(const f of [...g.fleches]){
    if(!f.company)continue
    const men=g.units.filter(u=>u.hp>0&&u.fortId===f.id)
    if(!men.length){
      const c=g.companies.get(f.company)
      if(c)c.fortId=null
      f.company=null;f.work=null
      if(!built(f))erase(g,f)
      continue
    }
    if(!built(f)){
      const working=men.filter(u=>u.rangePost&&distance(u,u.rangePost)<.85).length
      f.paused=g.units.some(u=>u.team!==f.team&&u.hp&&!u.abandoned&&inBox(u.x,u.z,f,.66))
      if(working&&!f.paused){
        f.progress=Math.min(1,f.progress+dt*working/COMPANY_SIZE/BUILD_TIME)
        if(built(f)){
          for(const p of f.parts)g.byId.set(p.id,p)
          rebuild(g);f.dirty=true
          g.notice(f.team,'Редут готов · вход прикрыт штыками')
        }
      }
      if(!built(f)){
        if(f.roster!==men.length)staffFort(g,f,men,[])
        continue
      }
    }
    if(f.work){
      const w=f.work
      if(scan||f.dirty)w.blocked=g.units.some(u=>u.hp&&!u.abandoned&&u.fortId!==f.id&&
        (u.team!==f.team&&inBox(u.x,u.z,f,.65)||w.indices?.some(i=>inBox(u.x,u.z,f.parts[i],u.radius+.4))))
      w.paused=!!w.blocked||g.time<(f.lastImpact??-Infinity)+5
      if(!w.paused){
        const workers=men.filter(u=>u.duty==='dig')
        const digging=workers.filter(u=>!u.grenadeThrow&&u.rangePost&&distance(u,u.rangePost)<.46).length
        if(digging)w.progress=Math.min(1,w.progress+dt*digging/workers.length/w.duration)
        if(w.progress>=1)finishWorks(g,f)
      }
    }
    if(!scan&&!f.dirty)continue
    const attackers=men.some(u=>inBox(u.x,u.z,f))?g.units.filter(u=>assaultTarget(g,u,f)):[]
    const danger=attackers.some(u=>distance(u,f)<22)
    if(danger!==f.underAssault){f.underAssault=danger;f.dirty=true}
    const breaches=f.parts.filter(p=>!p.hp&&attackers.some(u=>distance(u,p)<15))
    if(f.dirty||f.roster!==men.length||f.gaps!==breaches.map(p=>p.index).join(','))staffFort(g,f,men,breaches)
    if(!attackers.length)continue
    const doors=[gate(f),...f.parts.filter(p=>!p.hp)]
    const lines=doors.map(()=>[])
    for(const u of attackers){
      if(inBox(u.x,u.z,f,-1.15))continue
      let best=0
      const cost=p=>distance(u,p)+(u.lastDoor===p.index?-1.5:0)
      for(let i=1;i<doors.length;i++)if(cost(doors[i])<cost(doors[best]))best=i
      u.lastDoor=doors[best].index
      lines[best].push(u)
    }
    for(const [i,door] of doors.entries()){
      const guards=men.filter(u=>u.opening===door.index)
      // Only the first pair can get their weapons past the jambs. The
      // queue is shared by all attacking companies at this opening.
      const progress=u=>distance(u,door)-(inBox(u.x,u.z,f)?4:0)
      const line=lines[i].sort((a,b)=>progress(a)-progress(b)||a.id-b.id)
      let left=0,right=0
      for(const u of line){
        const sign=(left===right?Math.cos(door.angle)*(u.x-door.x)-Math.sin(door.angle)*(u.z-door.z):left-right)<0?-1:1
        const index=sign<0?left++:right++
        const side=index?(.57+((index-1)%3)*1.04)*sign:.5*sign
        const defended=guards.some(m=>distance(m,door)<2.35)
        const ahead=index?1.73+Math.floor((index-1)/3)*1.15:defended?.61:-2
        let p=post(door,side,ahead)
        if(!g.nav.free(p.x,p.z))p=g.nav.project(p.x,p.z,u,4)??door
        g.assaults.set(u.id,{p,door,guards,first:index===0,f})
      }
    }
  }
}
export function assaultStep(g,u,dt){
  const a=g.assaults.get(u.id)
  if(!a||u.retreating||u.task==='move'||!isMelee(u)||!a.f.company)return false
  const guards=a.guards.filter(m=>m.hp>0&&m.fortId===a.f.id)
  u.cd=Math.max(0,u.cd-dt)
  u.anim='idle'
  const t=guards.sort((b,c)=>distance(u,b)-distance(u,c))[0]
  if(t&&a.first&&distance(u,a.door)<1.56&&distance(u,t)<=g.combatReach(u,t)+t.radius&&!blockedMelee(g,u,t)){
    if(u.task==='attack')u.targetId=t.id
    g.turn(u,t.x-u.x,t.z-u.z,dt)
    u.anim='attack';u.lastCombat=g.time;u.path=null
    if(u.cd<=0){
      if(u.strikeId!==t.id||!u.windup){u.windup=u.bayonet?.27:.40;u.strikeId=t.id}
      u.windup-=dt
      if(u.windup<=0){
        u.windup=0;u.strikeId=null
        if(u.bayonet)u.bayonetAt=g.time
        g.strike(u,t)
        u.cd=u.bayonet?1.05:u.type==='rider'?1.3:1.15
      }
    }
  }else{
    u.strikeId=null;u.windup=0
    if(distance(u,a.p)>.23){
      u.squeezeUntil=g.time+.25
      g.approach(u,a.p.x,a.p.z,0,dt)
    }else g.turn(u,a.door.x-u.x,a.door.z-u.z,dt)
  }
  return true
}

export function fortRange(u){
  return u.duty==='guard'?2.12:LIGHT[u.duty]?.range
}
export function inArc(g,u,t){
  const spec=LIGHT[u.duty]
  if(!spec)return true
  const f=fortOf(g,u),p=f?.parts[u.station]
  if(!p?.armed||Math.cos(bearing(u,t)-p.angle)<spec.arc)return false
  return u.duty!=='grape'||isMelee(t)&&distance(u,t)<=spec.range
}
function pickDefence(g,f,u){
  let best=Infinity,aim=null
  const explicit=g.wounded.find(w=>w.hp>0&&w.rangeSquad===f.focus&&w.team!==u.team)
  if(explicit&&!u.bayonet&&g.canHit(u,explicit))return explicit
  for(const t of g.units){
    if(t.team===u.team||t.hp<=0||t.abandoned||t.crew||!g.canHit(u,t))continue
    if(u.bayonet){
      const a=g.assaults.get(t.id)
      if((!a?.first||a.door.index!==u.opening)&&!inBox(t.x,t.z,f,-.3))continue
    }
    const cost=distance(u,t)+(t.retreating?18:0)+(t.rangeSquad===f.focus?-60:0)
      +(u.bayonet?0:(g.fortAims.get(t.id)??0)*3)
    if(cost<best){aim=t;best=cost}
  }
  if(aim)g.fortAims.set(aim.id,(g.fortAims.get(aim.id)??0)+1)
  return aim??(!u.bayonet?lastResort(g,u):null)
}
function shootLight(g,u,t){
  const spec=LIGHT[u.duty]
  const falloff=u.duty==='hook'?Math.min(.24,Math.max(0,distance(u,t)-23)*.05):0
  const gun={...u,damage:spec.damage,accuracy:spec.accuracy+.015*u.rank-falloff}
  const mark=g.events.length
  g.strike(gun,t)
  if(gun.rangeLastShot!==g.time)return
  const pivot=mount(fortOf(g,u).parts[u.station])
  const tip=offset(pivot,bearing(u,t),0,gunLength(u.duty))
  tip.y=g.map.groundY(pivot.x,pivot.z)+gunHeight(u.duty)
  for(let i=mark;i<g.events.length;i++)if(g.events[i].sourceId===u.id)g.events[i].lightMuzzle=tip
  u.rangeLastShot=gun.rangeLastShot
  if(u.duty!=='grape')return
  // Two additional projectiles in a fan. Each stops at a different
  // opponent. The barrel discharges only once and consumes one load.
  const others=g.units.filter(m=>m!==t&&m.team!==u.team&&m.hp&&isMelee(m)&&
    distance(t,m)<3.65&&g.canHit(u,m)&&Math.cos(bearing(u,m)-bearing(u,t))>.91)
  for(const m of others.sort((a,b)=>distance(t,a)-distance(t,b)).slice(0,2)){
    g.inFlight.push({id:m.id,type:'musketeer',team:u.team,attackerId:u.id,squad:u.rangeSquad,rank:u.rank,
      origin:{x:u.x,z:u.z,type:'musketeer'},targetX:m.x,targetZ:m.z,baseDamage:spec.damage,time:g.time+distance(u,m)/95})
  }
}
export function defendFort(g,u,dt){
  const f=fortOf(g,u),p=u.rangePost
  if(!f||!p)return false
  u.anim='idle'
  u.cd=Math.max(0,u.cd-dt)
  if(distance(u,p)>.36){
    u.squeezeUntil=g.time+.3
    if(u.task!=='move')g.assign(u,'move',null,p.x,p.z)
    g.approach(u,p.x,p.z,0,dt)
    return true
  }
  if(u.task==='move')g.assign(u,'idle')
  if(!built(f)||u.duty==='dig'){
    u.angle=p.angle;u.anim=(f.work?.paused??f.paused)?'idle':'dig'
    return true
  }
  if(u.duty==='install'){
    const mount=f.parts[u.station]
    if(!mount?.delivered||!mount.hp)return true
    u.angle=p.angle;u.anim='install'
    mount.install=Math.min(1,mount.install+dt/INSTALL_TIME)
    if(mount.install>=1){
      Object.assign(mount,{ordered:false,delivered:false,lost:false,armed:true,rounds:LIGHT_ROUNDS})
      f.dirty=true;f.revision++
      if(!f.parts.some(q=>q.weapon===mount.weapon&&q.ordered))g.notice(u.team,LIGHT[mount.weapon].name+' установлены')
    }
    return true
  }
  const spec=LIGHT[u.duty]
  let t=g.get(u.strikeId)
  if(t?.wounded&&t.rangeSquad!==f.focus){
    const active=pickDefence(g,f,u)
    if(active&&!active.wounded)t=null
  }
  if(!t?.hp||!g.canHit(u,t)||!g.canEngage(u)){
    u.windup=0;u.strikeId=u.focusId=null;u.bayonetWindup=null
    t=null
  }
  if(!t&&u.cd<=0&&g.time>=(u.fortScan??0)&&
     g.canEngage(u)){
    u.fortScan=g.time+.17
    t=pickDefence(g,f,u)
    if(t){
      u.strikeId=u.focusId=t.id;u.windup=u.bayonet?.27:u.variant==='jaeger'?rifleAim(u):.3
      if(u.bayonet)u.bayonetWindup={at:g.time+u.windup,id:t.id}
    }
  }
  if(t){
    u.anim='attack';u.lastCombat=g.time
    g.turn(u,t.x-u.x,t.z-u.z,dt)
    u.windup-=dt
    if(u.windup<=0){
      u.windup=0
      if(u.bayonet){u.bayonetAt=g.time;u.bayonetWindup=null}
      if(spec)shootLight(g,u,t)
      else g.strike(u,t)
      u.cd=u.bayonet?1.22:spec?.reload??u.attackRecovery??MUSKET_RELOAD
      u.strikeId=u.focusId=null
    }
  }else if(!u.cd||u.bayonet)g.turn(u,Math.sin(p.angle),Math.cos(p.angle),dt)
  return true
}
