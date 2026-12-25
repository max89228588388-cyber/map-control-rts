// The old nameless campaign keeps its original keys. Named campaigns use
// IndexedDB so several players don't share the small localStorage allowance.
import {account,connect,readRemote,writeRemote} from './cloud.js'
const legacy='crown-1-', current=legacy+'current'
const get=(k,f=null)=>{try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}}
const put=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}}
const journal=(id,k)=>legacy+'pending-'+id+'-'+k
let db,active='home',records=new Map()
const validName=name=>typeof name==='string'&&/^[\p{L}\p{M}\p{N} ._–-]{1,22}$/u.test(name)&&/[\p{L}\p{N}]/u.test(name)
export const players=()=>[{id:'home',name:validName(get(legacy+'name'))?get(legacy+'name'):'Гость'},...get(legacy+'profiles',[]).filter(p=>validName(p.name)&&/^[a-f0-9-]+$/.test(p.id))]
export const player=()=>account??players().find(p=>p.id===active)??players()[0]
const dbKey=(id,k)=>id+'/'+k
function writeDB(id,k,v){
  const key=dbKey(id,k),j=journal(id,k),pending={v,nonce:crypto.randomUUID()}
  // Keep the last in-flight write until its transaction commits, even if a
  // window closes during the write. Never clear a newer transaction's journal.
  const backup=put(j,pending)
  const failed=()=>window.dispatchEvent(new CustomEvent('savefailure',{detail:backup}))
  try{
    const tx=db.transaction('records','readwrite')
    tx.objectStore('records').put({key,id,k,v})
    tx.oncomplete=()=>{if(backup&&get(j)?.nonce===pending.nonce)localStorage.removeItem(j)}
    tx.onabort=failed
    return true
  }catch{if(!backup)failed();return backup}
}
export function read(k,d=null){return account?readRemote(k,d):active==='home'?get(legacy+k,d):records.get(k)??d}
export function store(k,v){
  if(account)return writeRemote(k,v)
  if(active==='home')return put(legacy+k,v)
  const copy=structuredClone(v)
  if(!writeDB(active,k,copy))return false
  records.set(k,copy)
  return true
}
export async function activate(id){
  if(!players().some(p=>p.id===id))throw Error('Профиль не найден.')
  const cache=new Map()
  if(id!=='home'){
    if(!db)throw Error('Браузер заблокировал локальную базу. Откройте игру в обычном окне.')
    await new Promise((ok,fail)=>{
      const req=db.transaction('records').objectStore('records').index('player').getAll(id)
      req.onsuccess=()=>{for(const r of req.result)cache.set(r.k,r.v);ok()}
      req.onerror=()=>fail(Error('Не удалось прочитать профиль.'))
    })
    for(const k of ['save','slot-1','slot-2','slot-3','slot-4','won','options']){
      const pending=get(journal(id,k))
      if(pending){cache.set(k,pending.v);writeDB(id,k,pending.v)}
    }
  }
  if(!put(current,id)&&id!=='home')throw Error('Браузер запретил запись. Освободите место для сохранений.')
  records=cache;active=id
}
export async function namePlayer(text,create){
  const name=text.normalize('NFC').trim().replace(/\s+/gu,' ')
  if(!validName(name))throw Error('Введите имя до 22 знаков. Подойдут буквы, цифры, пробел, точка, дефис и подчёркивание.')
  if(players().some(p=>(create||p.id!==active)&&p.name.toLocaleLowerCase()===name.toLocaleLowerCase()))throw Error('Такое имя уже есть. Выберите профиль в списке.')
  if(create&&!db)throw Error('Для нового профиля нужен доступ к локальной базе браузера.')
  const id=create?crypto.randomUUID():active
  if(id==='home'){
    if(!put(legacy+'name',name))throw Error('Не удалось сохранить имя.')
  }else{
    const list=players().slice(1).filter(p=>p.id!==id)
    list.push({name,id})
    if(!put(legacy+'profiles',list))throw Error('Не удалось записать профиль.')
    if(create)await activate(id)
  }
}
export async function openProfiles(){
  await connect()
  try{
    db=await new Promise((ok,fail)=>{
      const req=indexedDB.open('venets-severa',1)
      req.onupgradeneeded=()=>req.result.createObjectStore('records',{keyPath:'key'}).createIndex('player','id')
      req.onerror=req.onblocked=()=>fail(Error('Недоступна локальная база.'))
      req.onsuccess=()=>ok(req.result)
    })
    db.onversionchange=()=>db.close()
    const id=get(current)
    if(id&&players().some(p=>p.id===id))await activate(id)
  }catch{/* The original guest slot is still usable in restricted browsers. */}
}
