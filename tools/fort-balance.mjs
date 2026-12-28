// Reproduce the flat-ground skirmishes independently of the renderer.
// node tools/fort-balance.mjs [trials per scenario]
import {fileURLToPath} from 'node:url'
import {PracticeGame} from '../src/practice.js'
import {controlMap} from '../src/control-map.js'
import {BUILD_TIME} from '../src/field-forts.js'
import {rng} from '../src/map.js'

export function fortRange(seed=777){
  const map=controlMap()
  Object.assign(map,{practice:true,width:166,height:160,ground:()=>0,groundY:()=>0,
    travelFactor:()=>1,blocked:()=>false,points:[],nodes:[],houses:[],cover:[],
    shelters:[],inForest:()=>false,roads:[]})
  map.buildings.forEach((p,i)=>Object.assign(p,i?{x:152,z:147}:{x:15,z:15}))
  return new PracticeGame(map,rng(seed))
}
export function advance(g,seconds){
  for(let i=0;i<seconds*30;i++)g.tick(1/30)
}
export function deploy(g,role,team,x,z,angle=0){
  const {error,units}=g.place({team,role,x,z,angle})
  if(error)throw Error(error)
  return units
}
export function command(g,a,cmd){
  const error=g.command(a[0].team,{...cmd,ids:[a[0].id]})
  if(error)throw Error(error)
}
export function garrison(g,weapon){
  const men=deploy(g,'musketeer',0,80,80)
  command(g,men,{action:'fortify',x:80,z:80,angle:0})
  advance(g,BUILD_TIME+12)
  const fort=g.fleches[0]
  if(weapon==='breach'){
    const {x,z}=fort.parts[2]
    for(let i=0;i<2;i++)g.explodeRound({targetX:x,targetZ:z,type:'fieldgun',damage:1,team:1})
  }else if(weapon)command(g,men,{action:'armFort',weapon})
  const armed=weapon==='grape'||weapon==='hook'
  const cart=armed?deploy(g,'supply',0,23,18)[0]:null
  advance(g,armed?40:8)
  if(armed&&!fort.parts.some(p=>p.armed))throw Error('Орудия не установлены')
  return {men,fort,cart}
}
// A unit that has fled the fight can no longer win this engagement.
const count=a=>a.filter(m=>m.hp>0&&!m.retreating).length
export function skirmish(role,weapon,rear=false,seed=777,lastStand=false){
  const g=fortRange(seed)
  const {men}=garrison(g,weapon)
  const enemy=role==='pair'?[-12.6,12.6].flatMap(dx=>deploy(g,'musketeer',1,80+dx,113,Math.PI)):
    deploy(g,role,1,80,rear?47:113,rear?0:Math.PI)
  // With no headquarters these drills measure weapon lethality to the
  // last man. Normal trials include tactical withdrawals.
  if(lastStand)for(const camp of g.camps)camp.hp=0
  let leading=0,extraGuards=0
  for(let i=0;i<205&&count(men)&&count(enemy);i++){
    advance(g,1)
    leading=Math.max(leading,[...g.assaults.values()].filter(a=>a.first).length)
    extraGuards=Math.max(extraGuards,men.filter(u=>u.hp&&u.bayonet&&u.opening>=0).length)
  }
  return {defenders:count(men),attackers:count(enemy),leading,extraGuards}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const n=Number(process.argv[2]??5)
  if(!Number.isInteger(n)||n<1)throw Error('Укажите число боёв')
  for(const args of [['pikeman'],['pikeman',null,true],['pikeman','grape'],['pikeman','grape',true],
    ['pikeman','breach'],['pair','hook'],['jaeger','hook']]){
    const [role,weapon,rear]=args
    const trials=Array.from({length:n},(_,i)=>skirmish(role,weapon,rear,777+13*i))
    const mean=k=>(trials.reduce((s,v)=>s+v[k],0)/n).toFixed(2)
    console.log(role,weapon??'none',rear?'rear':'front','wins',trials.filter(t=>!t.attackers&&t.defenders).length+'/'+n,
      'survivors',mean('defenders'),'vs',mean('attackers'),'per trial',trials.map(v=>v.defenders+'-'+v.attackers).join(' '))
  }
}
