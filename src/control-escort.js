import {cancelWood} from './field-stakes.js'
import {bearing,centre,distance,isMelee,isShooter,offset,squads} from './range-tactics.js'
import {rush,setFiles} from './control-tactics.js'

// The shooters own the player's queue. Their escort keeps its original
// company, losses and veteran rank, and receives only local defensive orders.
const DETECT=16,LEASH=8
const living=(g,key)=>g.units.filter(u=>u.rangeSquad===key&&u.hp>0&&!u.parentId)

function release(g,c){
  const ward=g.companies.get(c.escortFor)
  if(ward?.escortBy===c.key)ward.escortBy=null
  c.escortFor=null;c.intercepting=false;c.wingOrder=null
  for(const u of living(g,c.key))if(!u.retreating)g.clearOrder(u,true)
}

export function escortOrder(g,team,units,cmd){
  const guards=squads(units.filter(u=>u.type==='pikeman'))
  if(cmd.action==='unescort'){
    const assigned=guards.map(a=>g.companies.get(a[0].rangeSquad)).filter(c=>c?.escortFor)
    if(!assigned.length)return 'У этого отряда нет задачи охраны'
    for(const c of assigned)release(g,c)
    return ''
  }
  if(guards.length!==1)return 'Выберите один отряд пикенёров'
  const a=guards[0],c=g.companies.get(a[0].rangeSquad),t=g.get(cmd.target)
  if(!t||t.team!==team||t.hp<=0||t.wounded||t.parentId||!isShooter(t))return 'Укажите свой стрелковый отряд'
  const ward=g.companies.get(t.rangeSquad)
  if(!ward||!c||t.retreating||a[0].retreating)return 'Отряд отступает'
  if(ward.escortBy)return 'У стрелков уже есть охрана'
  if(c.escortFor)return 'Сначала снимите охрану'
  cancelWood(g,c,a)
  c.orders=c.claimGun=c.wingOrder=null
  c.escortFor=ward.key;ward.escortBy=c.key
  for(const u of a)g.clearOrder(u)
  c.nextEscort=0
  directEscort(g,c,ward,a,living(g,ward.key))
  return ''
}

// Assignment stays stable while turning or moving. A head count change
// closes gaps. Reversing the front swaps the wings without crossing ranks.
function flankPosts(g,c,a,ward,mid,angle,column){
  const side=u=>(u.x-mid.x)*Math.cos(angle)-(u.z-mid.z)*Math.sin(angle)
  const hall=ward.find(u=>u.rangeRoom)?.rangeCover?.group.cover??(ward[0].fortId&&g.fleches.find(f=>f.id===ward[0].fortId))
  const half=hall?Math.hypot(hall.w,hall.d)/2:Math.min(12,Math.max(1,...ward.map(u=>Math.abs(side(u)))))
  const files=column?2:3
  if(!c.wingOrder||c.wingOrder.length!==a.length||Math.cos(angle-c.wingAngle)<-.2||
      !a.every(u=>c.wingOrder.includes(u.id))){
    c.wingAngle=angle
    c.wingOrder=a.slice().sort((p,q)=>side(p)-side(q)||p.id-q.id).map(u=>u.id)
  }
  const split=Math.ceil(a.length/2)
  const moving=ward.some(u=>u.task==='move'||u.rangeSlot&&distance(u,u.rangeSlot)>1)
  const posts=[]
  for(const [i,id] of c.wingOrder.entries()){
    const u=g.get(id),sign=i<split?-1:1
    const j=i<split?split-1-i:i-split,n=i<split?split:a.length-split
    const depth=(Math.ceil(n/files)-1)/2-Math.floor(j/files)
    const q=offset(mid,angle,sign*(half+1.55+(j%files)*1.18),depth*1.18+(moving?1.25:.45))
    let post=g.nav.project(q.x,q.z,u)
    if(post&&posts.some(m=>distance(m.post,post)<1)){
      // At walls and trees several projected positions can coincide.
      search:for(let radius=1.1;radius<4;radius+=1.1)for(let j=0;j<12;j++){
        const p=offset(post,angle+j*Math.PI/6,radius)
        if(g.nav.free(p.x,p.z)&&!posts.some(m=>distance(m.post,p)<1)){post=p;break search}
      }
    }
    posts.push({u,post:post??u})
  }
  return posts
}

function threats(g,c,ward,mid){
  const result=[]
  for(const t of g.units){
    if(t.team===c.team||t.hp<=0||t.retreating||t.rangeRoom||!isMelee(t)||distance(t,mid)>DETECT+14||!g.canSee(c.team,t))continue
    let closest,d=Infinity
    for(const u of ward){
      const r=distance(t,u)
      if(r<d){d=r;closest=u}
    }
    if(d>DETECT)continue
    const victim=g.get(t.targetId??t.focusId)
    const aimed=victim?.rangeSquad===c.key||victim?.rangeSquad===c.escortFor
    const advancing=t.task==='move'&&(t.goalX-t.x)*(closest.x-t.x)+(t.goalZ-t.z)*(closest.z-t.z)>0
    if(!aimed&&!advancing&&d>3.5)continue
    if(!aimed&&d>10)continue
    result.push({t,closest,d})
  }
  return result
}

function moveTo(g,u,p,angle){
  u.rangeFacing=angle
  if(distance(u,p)<.38){
    if(u.task!=='idle')g.assign(u,'idle')
  }else if(u.task==='move'){
    u.goalX=p.x;u.goalZ=p.z
  }else g.assign(u,'move',null,p.x,p.z)
}

function directEscort(g,c,leader,a,ward){
  const mid=centre(ward),first=ward[0]
  const fort=leader.fortId&&g.fleches.find(f=>f.id===leader.fortId)
  const angle=fort?.angle??first.squareFacing??first.rangeFacing??(first.rangeAttack?.aim?bearing(mid,first.rangeAttack.aim):first.angle)
  const column=leader.formation==='column'?'column':null
  if(c.formation!==column)setFiles(g,c,a,column,angle)
  const danger=threats(g,c,ward,mid),loads=new Map()
  c.intercepting=!!danger.length
  const posts=flankPosts(g,c,a,ward,mid,angle,column)
  let charge=false
  for(const {u,post} of posts){
    if(u.rangePost||u.rangeCover||u.rangeAttack||u.rangePatrol)g.clearOrder(u)
    let best,score=Infinity
    for(const foe of danger){
      const {t,d}=foe,r=distance(u,t)
      if(r>19||distance(u,foe.closest)>18)continue
      const cost=r+.35*d+(loads.get(t.id)??0)*2.4-(t.id===u.targetId?(u.windup?20:2):0)
      if(cost<score){best=foe;score=cost}
    }
    if(!best){moveTo(g,u,post,angle);continue}
    const {t,closest,d}=best
    loads.set(t.id,(loads.get(t.id)??0)+1)
    if(distance(u,t)>4&&d>3)charge=true
    if(d<=LEASH){
      if(u.task!=='attack'||u.targetId!==t.id)g.assign(u,'attack',t)
    }else{
      // Close the threatened approach, but do not chase beyond the screen.
      const dir=bearing(closest,t)
      const intercept=offset(closest,dir,((loads.get(t.id)-1)%3-1)*1.15,5)
      moveTo(g,u,g.nav.project(intercept.x,intercept.z,u)??post,dir)
    }
  }
  if(charge)rush(g,c)
}

export function updateEscorts(g){
  for(const c of g.companies.values()){
    if(!c.escortFor)continue
    const leader=g.companies.get(c.escortFor),a=living(g,c.key),ward=living(g,c.escortFor)
    if(!leader||!a.length||!ward.length){release(g,c);continue}
    if(ward[0].retreating||a[0].retreating)continue
    if(g.time>=c.nextEscort||(c.formation==='column')!==(leader.formation==='column')){
      c.nextEscort=g.time+.2
      directEscort(g,c,leader,a,ward)
    }
    // A fast column, downhill march or mounted leader must not lose its escort.
    const gap=distance(centre(a),centre(ward))
    const pace=a[0].marchSpeed*Math.max(1,a[0].rangeCohesion)*(gap>10?.52:gap>5?.82:1)
    for(const m of ward)m.rangeCohesion=Math.min(m.rangeCohesion,pace/m.marchSpeed)
  }
}
