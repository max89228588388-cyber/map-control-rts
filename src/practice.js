import {GUN,initPiece,posts} from './battery.js'
import {ControlGame} from './control.js'
import {controlMap} from './control-map.js'
import {JOBS,MAX_COMPANIES,AMMO_CAP,MAX_RANK,RANKS,RANK_BONUS,companySize,isSupport,isCavalry,usesSlot,canColumn,canForm,setCompanyRank} from './control-rules.js'
import {centre,bearing,distance,deployment} from './range-tactics.js'
import {positionCrew} from './range-crew.js'
import {setFiles} from './control-tactics.js'

// The simulation keeps normal detection and firing lanes. Only the local
// observer sees both armies. This mode never goes through the duel server.
function practiceMap(){
  const map=controlMap()
  const home={x:map.width/2-60,z:map.height/2+63},foe={x:map.width-home.x,z:map.height-home.z}
  Object.assign(map,{practice:true,scenario:'practice',home,foe,points:[]})
  map.buildings.forEach((b,i)=>Object.assign(b,i?foe:home))
  return map
}
const ids=group=>group.map(u=>u.id)
const shapes=['line','ranks','square','column','skirmish','tercio']
const defaultTeams=[false,true]

export class PracticeGame extends ControlGame{
  constructor(map=practiceMap(),random=Math.random){
    super({map,random,bots:[false,false]})
    this.playerTeam=0
    this.layout=[]
    this.autoTeams=defaultTeams.slice()
    this.nextAttack=0
    this.supplyPractice()
  }
  selected(keys,team=this.playerTeam){return super.selected(keys,team)}
  squadSelection(keys,team=this.playerTeam,linked=true){return super.squadSelection(keys,team,linked)}
  previewOrder(keys,x,z,cover,angle,mode,team=this.playerTeam){
    return super.previewOrder(keys,x,z,cover,angle,mode,team)
  }
  supplyPractice(){
    for(const stock of this.stock){
      for(const k in stock)stock[k]=k==='ammo'?AMMO_CAP:10000
    }
  }
  // The cap applies to the saved lineup too, including fallen companies.
  deployed(team){
    return this.layout.filter(q=>q.team===team&&usesSlot(q.role)).length
  }
  // Plan a real company without modifying the world on mouse move.
  plan({role,team=this.playerTeam,x,z,angle,rank=0,formation='line'}){
    if((role!=='balloon'&&!Object.hasOwn(JOBS,role))||![0,1].includes(team)||!Number.isInteger(rank)||rank<0||rank>MAX_RANK||
       !shapes.includes(formation))return {error:'Проверьте параметры отряда'}
    if(!Number.isFinite(x)||!Number.isFinite(z)||x<1||z<1||x>this.map.width-1||z>this.map.height-1||
       angle!=null&&!Number.isFinite(angle))return {error:'Укажите место на поле'}
    if(role==='balloon')return {spec:{role,team,x,z},points:[{x,z,angle:0}]}
    const support=isSupport(role),gun=role==='fieldgun'
    if(usesSlot(role)&&this.deployed(team)>=MAX_COMPANIES)return {error:'В расстановке уже '+MAX_COMPANIES+' отрядов пехоты и конницы этой стороны'}
    angle??=bearing(this.camps[team],this.camps[1-team])
    if(!canForm(role,formation)||role==='jaeger'&&formation==='line')
      formation=role==='jaeger'?'skirmish':'line'
    const spec={role,team,x,z,angle,rank:support?0:rank,formation}
    const count=gun?GUN.pieces:support?1:companySize(role)
    const members=Array.from({length:count},(_,id)=>({
      id,x,z,type:gun?role:isCavalry(role)?'rider':support?'wagon':role==='pikeman'?role:'musketeer',
      rangeSquad:'preview',crew:gun,variant:role,formation:['line','skirmish'].includes(formation)?null:formation,
      fileRow:Math.floor(id/Math.ceil(count/3)),guard:formation==='ranks'&&id<Math.ceil(count/3)
    }))
    const nav=this.navigation(members[0])
    if(isCavalry(role)&&!nav.free(x,z)&&this.map.inForest(x,z))
      return {spec,points:[],error:'Коннице доступна только опушка леса.'}
    const points=gun?posts(spec,angle):deployment(this,members,x,z,angle)
    const radius=support?2.7:gun?2:isCavalry(role)?1.25:.7
    const blocked=points.length!==count||distance(centre(points),spec)>3||
      points.some(p=>!nav.free(p.x,p.z)||this.units.some(u=>u.hp>0&&distance(u,p)<radius+(u.support?2.4:u.crew?1.6:u.type==='rider'?1:.52)))
    return {spec,points,error:blocked?'Здесь тесно. Выберите свободное место.':''}
  }
  place(options){
    const plan=this.plan(options)
    if(plan.error)return plan
    return {units:this.spawn(plan)}
  }
  spawn({spec,points}){
    const {team,role,angle,formation,rank}=spec
    if(role==='balloon'){
      const b=this.balloons[team]
      const {x,z}=spec
      Object.assign(b,{x,z,goalX:x,goalZ:z})
      this.layout=this.layout.filter(q=>q.key!==b.id)
      this.layout.push({...spec,key:b.id,points})
      return [b]
    }
    const events=this.events.length
    const group=this.muster(team,role)
    const key=group[0].rangeSquad,c=this.companies.get(key)
    setCompanyRank(c,rank);c.xp=RANKS[rank]
    for(const p of points){
      const u=group[p.id]
      this.clearOrder(u)
      Object.assign(u,{x:p.x,z:p.z,homeX:p.x,homeZ:p.z,goalX:p.x,goalZ:p.z,start:{x:p.x,z:p.z},
        angle:p.angle,rangeFacing:p.angle,rangePost:{...p,id:u.id},rank,anim:'idle',speed:0})
      if(u.baseAccuracy)u.accuracy=u.baseAccuracy+RANK_BONUS[rank].accuracy/100
      if(u.crew){
        initPiece(u,key,p.id,1)
        for(const man of u.crew)man.rank=rank
        positionCrew(u,this.time,0)
      }
      if(u.support){
        u.rangePost=null
        u.mode=role==='tow'?'hold':'auto'
        for(const m of u.staff??[])Object.assign(m,{x:p.x,z:p.z,angle})
      }
    }
    // A drill uses the explicitly previewed shape, even when camp recruits march in threes.
    if(canColumn(role)){
      setFiles(this,c,group,['line','skirmish'].includes(formation)?null:formation,angle)
      for(const u of group)u.bayonetNext=this.time
    }
    this.events.length=events
    this.layout.push({...spec,key,points})
    this.nextAttack=0
    return group
  }
  // Rebuild from deployment orders, never from survivors. Keep the same map
  // and game object so the camera, terrain, sounds and HUD stay connected.
  restart(layout=this.layout){
    const {playerTeam,autoTeams,nextId}=this
    const fresh=new PracticeGame(this.map,this.random)
    // Do not recycle animated actor IDs while the renderer still holds them.
    fresh.nextId=nextId
    Object.assign(this,fresh,{playerTeam,autoTeams})
    this.rangeResult=this.rangeEndedAt=this.winner=null
    for(const spec of layout)this.spawn({spec,points:spec.points})
  }
  setAuto(team,on){
    this.autoTeams[team]=on
    this.nextAttack=0
    if(!on)for(const group of this.army(team)){
      const c=this.companies.get(group[0].rangeSquad)
      if(c?.practiceTarget!=null){
        this.orderSquads(ids(group),0,0,null,'stop',null,null,team)
        c.practiceTarget=null
      }
    }
  }
  command(team,cmd){
    if(cmd?.action==='recruit')return 'Выберите отряд в меню полигона'
    // A manual order takes priority over the demonstration attack.
    const target=this.get(cmd?.target)
    if(cmd?.action==='order'&&target?.team===1-team&&!target.ambush&&!this.canSee(team,target))
      cmd={...cmd,target:null,mode:'attack',x:target.x,z:target.z}
    const error=super.command(team,cmd)
    if(!error&&(['order','retreat','escort','unescort','fortify','hold','halt','ambush','chop','stakes','dismantle'].includes(cmd.action)||cmd.action==='formation'&&cmd.append)){
      for(const u of this.selected(cmd.ids??[],team)){
        const c=this.companies.get(u.rangeSquad)
        if(c)c.practiceTarget=null
      }
      if(this.autoTeams[team]&&this.selected(cmd.ids??[],team).some(u=>!u.support))this.setAuto(team,false)
    }
    return error
  }
  advance(team){
    const foes=this.army(1-team,true).filter(group=>!group[0].ambush).map(group=>({group,at:centre(group)}))
    for(const group of this.army(team)){
      const u=group[0],c=this.companies.get(u.rangeSquad)
      if(!c||c.recovering||c.escortFor||c.fortId||c.woodwork||u.retreating||u.towedBy||u.type==='gunner')continue
      if(!foes.length){c.practiceTarget=null;continue}
      const mid=centre(group)
      const score=q=>distance(mid,q.at)+(q.group[0].support?1000:0)
      const foe=foes.reduce((a,b)=>score(a)<=score(b)?a:b)
      const aim=foe.group.find(m=>this.canSee(team,m))
      const target=aim?.rangeSquad??'approach:'+foe.group[0].rangeSquad
      if(c.practiceTarget===target&&group.some(m=>m.rangeAttack||m.task==='move'||m.focusId))continue
      const {x,z}=aim??foe.at
      this.orderSquads(ids(group),x,z,aim?.id,'attack',null,null,team)
      c.practiceTarget=target
    }
  }
  tick(dt){
    if(dt<=0)return
    if(this.time>=this.nextAttack){
      for(const team of [0,1])if(this.autoTeams[team])this.advance(team)
      this.nextAttack=this.time+.8
    }
    super.tick(dt)
    this.supplyPractice()
  }
}
