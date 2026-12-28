import {routeFor} from '../src/control-orders.js'
import {randomBytes,randomInt} from 'node:crypto'
import {spot} from '../src/control-vision.js'
import {ControlGame} from '../src/control.js'
import {visibleFort} from '../src/field-forts.js'

// The server simulates both armies. Send display data only, never the cyclic
// navigation plans, references to cover groups or the opponent's resources.
function actor(u,viewer){
  const {id,type,kind,team,rangeSquad,parentId,variant,look,rank,x,z,angle,radius,hp,maxHp,range,damage,anim,task,speed,
    goalX,goalZ,windup,cd,attackRecovery,rangeFacing,squareFacing,rangeHold,formation,fileRow,guard,marchSpeed,rushing,silent,bayonet,bayonetAt,bayonetWindup,rangeDaggerAt,
    rangeDaggerTarget,grenadeThrow,retreating,abandoned,rangeLastShot,localX,localZ,crewRole,rangeDeadAt}=u
  return {id,type,kind,team,rangeSquad,parentId,variant,look,rank,x,z,angle,radius,hp,maxHp,range,damage,anim,task,speed,
    goalX,goalZ,windup,cd,attackRecovery,rangeFacing,squareFacing,rangeHold,formation,fileRow,guard,marchSpeed,rushing,silent,bayonet,bayonetAt,bayonetWindup,rangeDaggerAt,
    rangeDaggerTarget,grenadeThrow,retreating,abandoned,rangeLastShot,localX,localZ,crewRole,rangeDeadAt,
    slot:u.slot,batteryId:u.batteryId,battery:u.battery&&(team===viewer?{...u.battery,marks:u.battery.marks.map(m=>({...m}))}:
      {phase:u.battery.phase,duration:u.battery.duration,left:u.battery.left,platform:u.battery.platform,marks:[]}),
    wounded:u.wounded,woundedAt:u.woundedAt,towedBy:u.towedBy,towing:u.towing,support:u.support,travel:u.travel,
    staff:u.staff?.map(({x,z,angle,anim,riding,treating})=>({x,z,angle,anim,riding,treating})),
    orderly:u.orderly&&u.team===viewer?{x:u.orderly.x,z:u.orderly.z,angle:u.orderly.angle,anim:u.orderly.anim,leading:u.orderly.leading}:undefined,
    heavy:u.heavy,onTrack:u.onTrack,rounds:u.team===viewer?u.rounds:undefined,
    ambush:u.ambush,ambushShot:u.ambushShot,revealedUntil:u.revealedUntil,
    ...u.support&&u.team===viewer?{mode:u.mode,autoCollect:u.autoCollect,cargo:u.cargo,passengers:u.passengers.slice(),loading:u.loading,evading:u.evading,delivery:u.delivery,site:u.site,jobId:u.jobId,
      load:u.load,stage:u.stage,kit:u.kit,packed:u.kit?u.packed:undefined,recipient:u.recipient,request:u.request}:
      u.support?{goalX:undefined,goalZ:undefined}:{},
    fortId:u.fortId,fortReady:u.fortReady,station:u.station,duty:u.duty,bundle:u.bundle,planting:u.planting,holdPosition:u.holdPosition,
    rangePatrol:team===viewer&&u.rangePatrol?{destination:u.rangePatrol.destination}:undefined,
    rangeRoom:u.rangeRoom,rangeEnter:u.rangeEnter?true:undefined,protectedSlot:u.rangeCover?.slot.protectedSlot,
    rangeAttack:!!u.rangeAttack,cover:u.rangeCover?.group.cover.id,row:u.rangeCover?.slot.row,crew:u.crew?.map(m=>m.id)}
}
export function frame(g,team){
  const visible=u=>g.canSee(team,u)
  const units=g.units.filter(visible)
  const known=new Set(units.map(u=>u.rangeSquad))
  return {time:g.time,points:g.points.map(p=>g.pointStatus(team,p)),scores:g.scores.slice(),victoryReason:g.victoryReason,
    gunPads:g.gunPads.filter(p=>p.team===team||visible(p)).map(p=>({...p})),
    stakes:g.stakes.filter(visible).map(p=>({...p})),
    fleches:g.fleches.filter(f=>visibleFort(g,f,team)||units.some(u=>u.fortId===f.id))
      .map(({id,team:side,x,z,angle,w,d,nx,nz,progress,company,parts,revision,work})=>
        ({id,team:side,x,z,angle,w,d,nx,nz,progress,work:side===team&&work?{...work}:null,company:side===team||known.has(company)?company:null,revision,
          parts:parts.map(p=>side===team?{...p}:{...p,rounds:undefined,ordered:undefined,delivered:undefined,install:undefined})})),
    balloons:g.balloons.filter(visible).map(b=>b.team===team?{...b,scoutAt:undefined}:{id:b.id,team:b.team,kind:b.kind,type:b.type,x:b.x,z:b.z}),
    camps:g.camps.map(b=>b.team===team?b:{...b,hp:b.hp&&!spot(g,team,b)?b.maxHp:b.hp,queue:[],rally:null}),
    redoubts:g.redoubts.filter(visible).map(({id,team:side,rangeSquad,x,z,angle,hp,maxHp,type,kind,radius,range,guards,repairAt})=>
      ({id,team:side,rangeSquad,x,z,angle,hp,maxHp,type,kind,radius,range,repairAt:side===team?repairAt:undefined,guards:guards.filter(u=>u.hp).map(u=>actor(u,team))})),
    stock:g.stock[team],companies:[...g.companies.values()].filter(c=>c.team===team||known.has(c.key))
      .map(c=>({key:c.key,role:c.role,rank:c.rank,xp:c.xp,team:c.team,formation:c.formation,heavy:c.heavy,
        ...c.team===team?{readyAt:c.readyAt,rushUntil:c.rushUntil,grenades:c.grenades,orders:routeFor(g,c),fortId:c.fortId,
          branches:c.branches,woodwork:c.woodwork?{action:c.woodwork.action,progress:c.woodwork.progress,
            blocked:c.woodwork.blocked,parts:c.woodwork.parts?.map(p=>({...p}))}:undefined,
          escortBy:c.escortBy,escortFor:c.escortFor,intercepting:c.intercepting}:{}})),
    cooldowns:[...g.grenadeReadyAt].filter(([key])=>known.has(key)),
    hospital:{beds:g.hospitals[team].beds.slice(),reserve:g.hospitals[team].reserve.slice(),
      lost:g.hospitals[team].lost.map(({key,role,rank,team})=>({key,role,rank,team}))},
    wounded:g.wounded.filter(w=>w.hp>0&&visible(w)).map(u=>actor(u,team)),
    units:units.map(u=>actor(u,team)),bodies:g.rangeBodies.filter(visible).map(u=>actor(u,team)),
    flights:g.inFlight.filter(s=>g.canSeeEvent(team,s)||s.type==='grenade'&&s.landed&&spot(g,team,{x:s.targetX,z:s.targetZ}))
      .map(s=>s.type==='grenade'&&s.team!==team&&s.landed?{type:s.type,team:s.team,landed:true,land:s.land,release:s.release,time:s.time,
        targetX:s.targetX,targetZ:s.targetZ,origin:{x:s.targetX,z:s.targetZ,y:0}}:s),
    winner:g.winner,ended:!!g.rangeResult}
}
const seat=()=>({token:randomBytes(24).toString('hex'),sequence:0,seen:0,events:[]})
function status(room,now){
  if(!room.players[1])return 'Код боя · '+room.code+' · ждём соперника'
  if(room.players.some(p=>!p.seen))return 'Оба игрока в комнате · загрузка карты'
  if(room.players.some(p=>now-p.seen>4500))return 'Пауза · ждём второго игрока'
  return ''
}
export function createRooms(){
  const rooms=new Map()
  let last=Date.now()
  function tick(){
    const now=Date.now(),dt=Math.min(.2,(now-last)/1000)
    last=now
    for(const room of rooms.values()){
      const g=room.game
      if(now>room.expires){rooms.delete(room.code);continue}
      if(g.rangeResult||room.closed||status(room,now))continue
      room.acc+=dt
      while(room.acc>=1/30){g.tick(1/30);room.acc-=1/30}
      for(const [team,p] of room.players.entries())p.events.push(...g.events.filter(e=>g.canSeeEvent(team,e)))
      g.events.length=0
    }
  }
  const timer=setInterval(tick,1000/30)
  timer.unref()
  function handle(action,data){
    const now=Date.now()
    if(action==='create'){
      if(rooms.size>=6)throw Error('Нет свободных комнат')
      let code
      do{code=String(randomInt(100000,1000000))}while(rooms.has(code))
      const p=seat()
      rooms.set(code,{code,players:[p],acc:0,expires:now+600000,game:new ControlGame({bots:[false,false]})})
      return {team:0,code,token:p.token}
    }
    const room=rooms.get(data.code)
    if(action==='join'){
      if(!room||room.closed||room.players.length!==1)throw Error('Проверьте код. Бой уже начался или комната закрыта.')
      const p=seat()
      room.players.push(p)
      room.expires=now+300000
      return {team:1,code:room.code,token:p.token}
    }
    const team=room?.players.findIndex(p=>p.token===data.token)??-1
    if(team<0)return {closed:'Комната закрыта'}
    const g=room.game,p=room.players[team]
    if(action==='leave'){
      room.closed='Соперник покинул игру'
      room.expires=now+15000
      if(!room.players[1])rooms.delete(room.code)
      return {}
    }
    if(room.closed&&!g.rangeResult)return {closed:room.closed}
    if(action!=='sync'||!Array.isArray(data.commands))throw Error('Неизвестный запрос')
    p.seen=now
    if(room.players.length===2&&room.players.every(q=>q.seen&&now-q.seen<4500))room.expires=now+180000
    const errors=[]
    if(data.sequence===p.sequence+1){
      p.sequence++
      for(const cmd of data.commands.slice(0,24)){
        if(!cmd||typeof cmd.action!=='string'||cmd.action==='recruit'&&typeof cmd.role!=='string')continue
        const err=g.command(team,cmd)
        if(err)errors.push(err)
      }
    }
    return {...frame(g,team),status:status(room,now),events:p.events.splice(0),errors}
  }
  async function middleware(req,res,next){
    if(!req.url.startsWith('/duel/'))return next()
    res.setHeader('Content-Type','application/json')
    res.setHeader('Cache-Control','no-store')
    if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json')||
      req.headers.origin&&req.headers.origin!=='http://'+req.headers.host&&req.headers.origin!=='https://'+req.headers.host){
      res.writeHead(403);res.end('{}');return
    }
    try{
      let body=''
      req.setEncoding('utf8')
      for await(const chunk of req){
        body+=chunk
        if(body.length>48000)throw Error('Слишком длинный запрос')
      }
      res.end(JSON.stringify(handle(req.url.slice(6),JSON.parse(body))))
    }catch(error){res.writeHead(400);res.end(JSON.stringify({error:error.message}))}
  }
  return {middleware,close(){clearInterval(timer);rooms.clear()}}
}
export const duelMeta='<meta name="venets-duel" content="lan">'
