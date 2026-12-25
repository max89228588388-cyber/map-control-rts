// Present only in the build served with the profile API. Local HTML, the
// desktop application and old static links do not contact an account server.
export const online=typeof document!=='undefined'&&!!document.querySelector('meta[name=venets-profiles]')
export let account=null
let cache={},versions={},failed='',busy=false,blocked=false
const outbox=new Map()
const pendingKey=()=> 'north-pending-'+account.id
const visibleName=s=>typeof s==='string'&&/^[\p{L}\p{M}\p{N} ._–-]{2,22}$/u.test(s)
async function request(path,data,method='POST'){
  const opt={method:data?method:'GET',cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(data?15000:5500)}
  if(data){
    opt.headers={'Content-Type':'application/json'}
    opt.body=JSON.stringify(data)
    opt.keepalive=new Blob([opt.body]).size<58000
  }
  let response
  try{response=await fetch('/api/'+path,opt)}catch{throw Error('Сервер временно недоступен. Проверьте соединение.')}
  const result=await response.json().catch(()=>null)
  if(!response.ok||!result){
    const err=Error(result?.error||'Сервер не ответил. Повторите позже.')
    err.status=response.status;throw err
  }
  return result
}
function remember(){
  try{
    if(outbox.size)localStorage.setItem(pendingKey(),JSON.stringify([...outbox]))
    else localStorage.removeItem(pendingKey())
  }catch{/* The server can still be reached when local storage is full. */}
}
export function syncMessage(){
  return !account?'Сохранения на этом устройстве':failed|| (outbox.size?'Запись на сервер…':'Профиль на сервере · Изменения сохранены')
}
function status(){
  for(const item of document.querySelectorAll('[data-sync]'))item.textContent=syncMessage()
}
function flush(){
  if(busy)return busy
  if(!account||blocked||!outbox.size)return
  // Logout must wait for the in-flight write as well as its queued successor.
  busy=drain().finally(()=>{busy=null;status()})
  return busy
}
async function drain(){
  try{
    while(outbox.size){
      const [slot,payload]=outbox.entries().next().value
      const result=await request('save/'+slot,payload,'PUT')
      versions[slot]=result.revision
      if(outbox.get(slot)===payload)outbox.delete(slot)
      else outbox.get(slot).revision=result.revision
      failed='';remember()
    }
  }catch(err){
    const old=failed;failed=err.message
    blocked=[400,401,403,409].includes(err.status)
    if(!blocked)setTimeout(flush,6500)
    if(old!==failed)window.dispatchEvent(new CustomEvent('cloudfailure',{detail:failed}))
  }
}
export function readRemote(k,d){return cache[k]??d}
export function writeRemote(slot,value){
  cache[slot]=structuredClone(value)
  if(blocked)return false
  outbox.set(slot,{player:account.id,value:cache[slot],revision:versions[slot]??0,nonce:crypto.randomUUID()})
  remember();status();flush()
  return true
}
function accept(data){
  if(!data.player||!visibleName(data.player.name))return
  account=data.player;cache=data.records??{};versions=data.revisions??{};blocked=false;failed=''
  outbox.clear()
  // Browser close or network loss: replay only writes based on the same
  // revision. Never let a stale tab overwrite a newer save from another PC.
  try{
    for(const [k,msg] of JSON.parse(localStorage.getItem(pendingKey())||'[]')){
      if(msg.player!==account.id||msg.revision!==(versions[k]??0))continue
      cache[k]=msg.value;outbox.set(k,msg)
    }
  }catch{}
  remember();flush()
}
export async function connect(){
  if(!online)return
  try{accept(await request('session'))}catch{/* Play locally until an explicit sign-in. */}
}
export async function login(name,password,create){
  accept(await request(create?'register':'login',{name,password}))
  if(!account)throw Error('Не удалось открыть профиль.')
}
export async function logout(){
  if(outbox.size&&!blocked){
    await flush()
    if(outbox.size)throw Error('Есть несохранённые данные. Проверьте подключение и повторите попытку.')
  }
  await request('logout',{})
  outbox.clear();remember()
  account=null;cache={};versions={};blocked=false;failed=''
}
