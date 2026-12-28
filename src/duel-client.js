import {hospital} from './control-medical.js'
import {mac} from './mac.js'

async function requestServer(path,data,host){
  if(mac){
    const reply=await mac('duel',{path,host,body:JSON.stringify(data)})
    const result=JSON.parse(reply.body)
    if(result.error)throw Error(result.error)
    if(reply.address&&path==='create')result.address=reply.address
    return result
  }
  const response=await fetch('/duel/'+path,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(data),signal:AbortSignal.timeout(5000),keepalive:path==='leave'})
  const result=await response.json()
  if(!response.ok)throw Error(result.error||'Сервер боя недоступен')
  return result
}

// Coordinates and entity IDs are shared. Each browser renders its own units
// in blue and maps the other side to red, including shots and capture meters.
export function applyFrame(g,packet,seat){
  const team=t=>seat&&t!=null&&t>=0?1-t:t
  const swap=arr=>seat?[arr[1],arr[0]]:arr
  const remap=e=>{e.team=team(e.team);return e}
  g.time=packet.time
  g.gunPads=(packet.gunPads??[]).map(remap)
  g.points=packet.points.map(p=>({...p,owner:team(p.owner),claim:team(p.claim),
    ...p.homeTeam!=null?{homeTeam:team(p.homeTeam)}:{}}))
  if(packet.scores)g.scores=swap(packet.scores)
  g.victoryReason=packet.victoryReason
  g.stock[0]=packet.stock
  g.balloons=[null,null]
  for(const b of packet.balloons)g.balloons[team(b.team)]=remap(b)
  g.companies=new Map(packet.companies.map(c=>[c.key,remap(c)]))
  g.grenadeReadyAt=new Map(packet.cooldowns)
  g.camps=g.halls=swap(packet.camps.map(remap))
  g.hospitals=g.camps.map(hospital)
  Object.assign(g.hospitals[0],packet.hospital)
  g.hospitals[0].lost.forEach(remap)
  g.wounded=(packet.wounded??[]).map(remap)
  const intact=forts=>forts.filter(b=>b.hp>0).map(b=>b.id+'/'+b.angle).join(',')
  const forts=(packet.redoubts??[]).map(b=>({...remap(b),guards:b.guards.map(remap)}))
  const walls=arr=>arr.filter(f=>f.progress===1).flatMap(f=>f.parts.filter(p=>p.hp))
  const works=(packet.fleches??[]).map(f=>({...remap(f),parts:f.parts.map(remap)}))
  const stakes=(packet.stakes??[]).map(remap)
  const rebuild=g.buildings.length!==g.camps.filter(b=>b.hp>0).length||intact(g.redoubts)!==intact(forts)||
    intact(walls(g.fleches))!==intact(walls(works))||intact(g.stakes)!==intact(stakes)
  g.stakes=stakes
  g.fleches=works
  g.redoubts=forts
  g.buildings=g.camps.filter(b=>b.hp>0)
  if(rebuild)g.rebuildNavigation()
  g.coverGroups=[]
  const unpack=u=>{
    remap(u)
    // Orders and enemy target IDs stay on the server. Use its last
    // confirmed close contact for the local bayonet button.
    if(u.team===0&&u.type==='musketeer')u.meleeLocked=u.rangeDaggerTarget!=null
    if(u.cover){
      const cover=g.map.shelters.find(b=>b.id===u.cover)
      const slot={x:u.goalX,z:u.goalZ,row:u.row,id:u.id,protectedSlot:u.protectedSlot}
      const group={cover,slots:[slot]}
      u.rangeCover={slot,group}
      g.coverGroups.push(group)
    }
    return u
  }
  g.units=packet.units.map(unpack)
  g.byId=new Map([...g.nodes,...g.buildings,...forts.filter(b=>b.hp),...walls(works),...stakes,...g.units,...g.wounded,...g.balloons.filter(Boolean)].map(u=>[u.id,u]))
  g.guns=g.units.filter(u=>u.type==='fieldgun')
  for(const gun of g.guns)gun.crew=gun.crew.map(id=>g.get(id)??{hp:0,maxHp:70})
  g.rangeBodies=packet.bodies.map(remap)
  g.inFlight=packet.flights.map(remap)
  g.events.push(...packet.events.map(remap))
  if(packet.ended){
    g.winner=team(packet.winner)
    g.rangeEndedAt=packet.time
    g.rangeResult=g.winner===null?'Ничья':g.winner?'Поражение':'Победа'
  }
}
export async function openDuel(code,host=''){
  if(code!==undefined&&!/^[0-9]{6}$/.test(code))throw Error('Введите шестизначный код боя')
  if(mac&&code!==undefined&&!host)throw Error('Укажите IP-адрес сервера')
  const request=(path,data)=>requestServer(path,data,host)
  const seat=await request(code===undefined?'create':'join',{code})
  const address=seat.address
  delete seat.address
  const commands=[]
  let open=true,timer,packet,events=[],sequence=0,pending=null
  return {
    ...seat,status:'Подключение…',
    send(cmd){if(open&&commands.length<24)commands.push(cmd)},
    connect(state){
      const poll=async()=>{
        if(!open)return
        try{
          pending??={...seat,sequence:++sequence,commands:commands.splice(0)}
          const next=await request('sync',pending)
          pending=null
          if(!open)return
          if(next.closed){this.status=next.closed;open=false;return}
          this.status=address&&next.status?.includes('Код боя')?next.status+' · '+address:next.status
          events.push(...next.events)
          if(events.length>300)events=events.slice(-300)
          packet=next
          for(const error of next.errors)state.hud.flash(error,true)
          if(next.ended)return
        }catch(err){
          this.status='Связь потеряна · повтор подключения'
          if(open)timer=setTimeout(poll,900)
          return
        }
        timer=setTimeout(poll,68)
      }
      poll()
    },
    apply(s){
      if(!packet)return
      packet.events=events;events=[]
      applyFrame(s.game,packet,this.team)
      packet=null
      s.lastHover=0
    },
    close(){
      clearTimeout(timer)
      if(open||mac)request('leave',seat).catch(()=>{})
      open=false
    }
  }
}
