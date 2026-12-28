// Legacy snapshots remain readable by the data validation tests.
import {goods,recipes,petitions} from './economy.js'
import {Game,DEFS} from './sim.js'
import {makeMap} from './map.js'
import {capacity,total} from './depots.js'
export function validate(state){
  if(state)delete state.savedAt
  if(!state||![0,1,2,3,4,5].includes(state.mission)||![0,1,2].includes(state.difficulty)||state.status!=='playing'||typeof state.time!=='number'||state.time<0)throw Error()
  const inspect=(x,depth=0)=>{
    if(depth>13)throw Error()
    if(typeof x==='string'&&(/[<>&"'`\\]/.test(x)||x.length>180))throw Error()
    if(typeof x==='number'&&(!Number.isFinite(x)||Math.abs(x)>1e8))throw Error()
    if(x&&typeof x==='object'){
      if(Object.keys(x).length>4096)throw Error()
      for(const [k,v] of Object.entries(x)){
        if(!/^[a-zA-Z0-9_]+$/.test(k)||['__proto__','constructor','prototype'].includes(k))throw Error()
        inspect(v,depth+1)
      }
    }
  }
  inspect(state)
  if(![1,2].includes(state.mapVersion??1))throw Error()
  const material=k=>['wood','stone','food','gold'].includes(k)||Object.hasOwn(goods,k)
  const quantity=n=>Number.isSafeInteger(n)&&n>=0
  const inventory=bin=>bin&&typeof bin==='object'&&!Array.isArray(bin)&&Object.entries(bin).every(([k,n])=>material(k)&&quantity(n))
  if(state.supply){
    const s=state.supply
    if(!Array.isArray(s.loads)||s.loads.length>3000||!Number.isInteger(s.next)||typeof s.open!=='boolean'||!Number.isInteger(s.delivered))throw Error()
    const point=p=>Number.isFinite(p.x)&&Number.isFinite(p.z)&&p.x>=0&&p.x<=160&&p.z>=0&&p.z<=140
    for(const f of s.loads)if(!point(f)||!material(f.goods)||[f.target,f.depot,f.ore].some(id=>id!=null&&!quantity(id))||!Number.isInteger(f.amount)||f.amount<1||
      ![0,1,2].includes(f.gate)||f.gate<2&&![1,4,5].includes(state.mission)||
      ![f.id,f.depart,f.travel,f.angle].every(Number.isFinite)||f.path!==null&&(!Array.isArray(f.path)||!f.path.every(point)))throw Error()
  }
  const ids=new Set()
  for(const [key,kind] of [['units','unit'],['buildings','building'],['nodes','node'],['roads','road']]){
    if(!Array.isArray(state[key])||state[key].length>(kind==='node'?1400:500))throw Error()
    for(const e of state[key]){
      if(!Number.isInteger(e.id)||ids.has(e.id)||e.kind!==kind||!Number.isFinite(e.x)||!Number.isFinite(e.z)||e.x<0||e.z<0||e.x>160||e.z>140)throw Error()
      if(kind==='node'?!['wood','stone','gold','food'].includes(e.type):DEFS[e.type]?.kind!==kind)throw Error()
      if(kind==='building'&&(![1,2,3].includes(e.level)||!Array.isArray(e.queue)))throw Error()
      if(e.type==='warehouse'&&(!inventory(e.bin)||total(e.bin)>capacity(e)||!quantity(e.received)||!quantity(e.shipped)||!Number.isFinite(e.nextTrip)))throw Error()
      if(e.input&&!inventory(e.input))throw Error()
      ids.add(e.id)
    }
  }
  if(!state.camera||!['x','z','yaw','span'].every(k=>Number.isFinite(state.camera[k]))||state.camera.span<6||state.camera.span>73)throw Error()
  if(!Array.isArray(state.ids)||!state.groups||Object.values(state.groups).some(g=>!Array.isArray(g)))throw Error()
  state.camera=Object.fromEntries(['x','z','yaw','span'].map(k=>[k,state.camera[k]]))
  if(state.city){
    const c=state.city
    if(!Number.isInteger(c.mood)||c.mood<0||c.mood>100||!Number.isFinite(c.faith)||c.faith<0||c.faith>100||
        !Number.isFinite(c.elapsed)||Math.abs(c.elapsed)>1||![0,1,2,3].includes(c.tax)||![0,1,2].includes(c.meal)||
        !Array.isArray(c.log)||!Array.isArray(c.table)||!c.timers||!c.stock||!c.made)throw Error()
    for(const k of Object.keys(goods))if(!Number.isInteger(c.stock[k])||c.stock[k]<0||!Number.isInteger(c.made[k])||c.made[k]<0)throw Error()
    if(c.petition&&!Object.hasOwn(petitions,c.petition.key))throw Error()
    for(const b of state.buildings){
      if(b.type==='pasture'&&![2,3,4,5].includes(b.herd))throw Error()
      if(b.mode!=null&&(!Number.isInteger(b.mode)||!recipes[b.type]?.[b.mode]))throw Error()
    }
  }else if(state.mission>=3)throw Error()
  const copy=new Game(makeMap(state.mission),state.difficulty,state)
  if(!copy.halls[0]||(!copy.peace&&!copy.halls[1]))throw Error()
  for(let i=0;i<30;i++)copy.tick(1/60)
  return state
}
