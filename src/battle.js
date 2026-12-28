import {supportView} from './support-view.js'
import {fieldFortView,drawFortOverlay} from './field-fort-view.js'
import {atFort,visibleFort} from './field-forts.js'
import {stakeAt} from './field-stakes.js'
import {COMPANY_SIZE,MAX_COMPANIES} from './control-rules.js'
import {observationBalloons} from './observation-balloon.js'
import {createStandards,controlOverlay} from './control-view.js'
import {grenadePoint} from './range-grenade.js'
import {tacticalOverlay,grenadeOverlay} from './range-overlay.js'
import {fieldWorks} from './nature.js'
import {loadFieldMaps} from './field-materials.js'
import {coverAlong,coverSide,inBox} from './cover-geometry.js'
import {occupant} from './control-shelters.js'
import {farmsteads} from './farmsteads.js'
import {RangeGunView} from './range-gun-view.js'
import {createVolleyFX} from './volley-fx.js'
import {createTextureReview} from './texture-review.js'
import {infantryCapacities,infantryModel,makeReviewActors} from './range-review.js'
import {RANGE_COVER,occupiedStance,gunRoundPoint} from './combat-range.js'
import {radius as depotRadius} from './depots.js'
import {caravans} from './caravan.js'
import {renderRoads,pickRoad,roadOverlay} from './roads.js'
import * as T from 'three/webgpu'
import {uniform,positionWorld} from 'three/tsl'
import {clamp,rng} from './map.js'
import {View} from './view.js'
import {loadCharacters} from './characters.js'
import {loadSoldierNext} from './soldier-next.js'
import {loadArchitecture} from './architecture.js'
import {canvas} from './terrain.js'
import {createFieldDressing} from './field-dressing.js'
import {DEFS} from './sim.js'
import {$,prefs} from './menu.js'
import {Workshops} from './interiors.js'
const heights={wagon:2.6,warehouse:5.48,field:2.55,pasture:4.6,dairy:5.25,tannery:4.62,tailor:6.7,joiner:4.7,bakery:5.2,brewery:5.54,tavern:7.18,church:10.4,market:4.62,sawmill:5,house:4.7,hall:9.5,tower:7.8,range:4.8,smithy:5.7,farm:5,barracks:5,stable:4.8,worker:1.75,rider:2.65,guard:1.86,archer:1.87,musketeer:1.87,pikeman:1.93,gunner:1.82,fieldgun:1.63,wood:5,stone:1.2,gold:1.25,food:1.33}
// Room for both armies plus recently fallen soldiers and extra gun crews.
const fieldCapacity=2*(MAX_COMPANIES+2)*COMPANY_SIZE+8*9
const tau=2*Math.PI
const h=e=>heights[e.type]+(e.kind==='building'?(e.level-1)*1.12:0)
const seg=(c,p,q)=>{c.beginPath();c.moveTo(p.x,p.y);c.lineTo(q.x,q.y);c.stroke()}
function tintSpot(capacity,opacity=.58){
  const c=canvas(128),g=c.createRadialGradient(64,64,0,64,64,64)
  for(const [a,b] of [[0,1],[.48,.67],[.8,.21],[1,0]])g.addColorStop(a,'rgba(24,16,6,'+b+')')
  c.fillStyle=g;c.fillRect(0,0,128,128)
  const mat=new T.MeshBasicMaterial({map:new T.CanvasTexture(c.canvas),transparent:true,opacity,depthWrite:false,fog:false})
  const geo=new T.PlaneGeometry(2,2);geo.rotateX(-Math.PI/2)
  const shadow=new T.InstancedMesh(geo,mat,capacity)
  shadow.frustumCulled=false
  return shadow
}
function scaffolding(r){
  const g=new T.Group(),wood=new T.MeshStandardMaterial({color:0x855634}),beam=new T.BoxGeometry(1,1,1)
  function bar(x,y,z,w,h,d,angle=0){const m=new T.Mesh(beam,wood);m.position.set(x,y,z);m.rotation.z=angle;m.scale.set(w,h,d);m.castShadow=true;g.add(m)}
  for(const a of [-1,1]){
    for(const b of [-1,0,1])bar(b*r,1.8,a*r,.13,4.2,.13)
    for(const y of [.5,2.1,3.55]){
      bar(0,y,r*a,2*r+.45,.15,.13);bar(a*r,y,0,.15,.15,2*r+.42)
    }
    bar(a*r/2,1.38,r+.04,Math.hypot(r,1.7),.12,.1,a*Math.atan2(1.7,r))
  }
  g.userData.dispose=()=>{wood.dispose();beam.dispose()}
  return g
}
export class Battle extends View{
  constructor(game,renderer){
    super(game.map);this.renderer=renderer;this.game=game;this.ctx=$('fx').getContext('2d')
    this.caravans=caravans(this.scene)
    this.rigs={}
    // The infantry and their shadows exceed 256 matrices (16 KiB). Use
    // Three's attribute path above 1000 instances on the WebGL fallback.
    this.fieldCapacity=renderer.backend.isWebGLBackend?Math.max(1001,fieldCapacity):fieldCapacity
    this.built=new Map();this.fx=[];this.ids=[];this.hits=new Map();this.shade=this.map.control?tintSpot(this.fieldCapacity,.76):tintSpot(this.map.range?128:1001);this.scene.add(this.shade)
    this.caster=new T.Raycaster();this.mote=[];const rand=rng(1825)
    this.snow=game.map.region&&game.mission===5
    for(let i=0;i<(this.snow?350:92);i++)this.mote.push([rand(),rand(),rand(),rand()])
    if(renderer.getPixelRatio()<=.8)this.sun.shadow.mapSize.set(1536,1536)
    this.workshops=new Workshops(this)
    this.size()
  }
  size(){
    this.renderer.resize();this.update()
    const c=this.ctx, k=Math.min(devicePixelRatio,2)
    c.canvas.width=innerWidth*k;c.canvas.height=innerHeight*k;c.setTransform(k,0,0,k,0,0)
  }
  async prepare(seat=0){
    this.fieldMaps=this.map.control?await loadFieldMaps():null
    ;[this.make,this.actors]=await Promise.all([loadArchitecture(this.snow,this.fieldMaps),loadCharacters(this.scene,this.map.range)])
    this.setup(this.game.nodes)
    this.footY=this.land.traces?.footY??this.map.groundY
    if(this.land.field)this.scenery=createFieldDressing(this.scene,this.map,this.land.field,this.fieldMaps,seat)
    this.sync(this.game)
    this.updateTown()
    if(this.map.range){
      this.volley=createVolleyFX(this.land.traces)
      this.rangeGuns=new RangeGunView(T,this.scene,this.fieldMaps)
      this.createRangeProps()
      const capacities=infantryCapacities(this.map.control?this.fieldCapacity:0)
      this.rigs=Object.fromEntries(await Promise.all(Object.entries(capacities).map(async ([kind,n])=>
        [kind,await loadSoldierNext(this.scene,kind,n,this.map.control)])))
      if(this.map.control&&this.renderer.backend.isWebGPUBackend){
        // Let the terrain and shadow passes initialise before compiling the
        // troop materials. Combining the two leaves a second compilation on
        // the first frame of combat in WebKit. No gameplay entities are added.
        this.renderer.render(this.scene,this.camera)
        await this.renderer.waitForGPU()
        for(const rig of Object.values(this.rigs))rig.prime()
        this.volley.prime(this.scene)
        this.renderer.render(this.scene,this.camera)
      }
    }
  }
  createRangeProps(){
    this.rangeProps=new T.Group()
    if(this.map.control){
      this.supportModels=supportView(this.scene)
      this.fortView=fieldFortView(this.scene,this.map.groundY,this.fieldMaps)
      this.aerostats=observationBalloons(this.scene)
      this.standards=createStandards(this.scene,this.map,this.fieldMaps,this.land.clock)
      this.village=farmsteads(this.rangeProps,this.map,this.fieldMaps)
      for(const spot of this.map.cover)if(spot.id.startsWith('bank')||spot.id.startsWith('fence'))
        this.rangeProps.add(fieldWorks(spot,this.map.groundY,this.land.tex,this.fieldMaps))
      this.scene.add(this.rangeProps)
      return
    }
    const brown=new T.MeshStandardMaterial({color:0x6d4c30,roughness:.93})
    const cut=new T.MeshStandardMaterial({color:0xc6a26c,roughness:.85})
    const add=(geo,mat,x,y,z,rot=0)=>{
      const m=new T.Mesh(geo,mat);m.position.set(x,this.map.groundY(x,z)+y,z);m.rotation.x=rot
      m.castShadow=m.receiveShadow=true;this.rangeProps.add(m);return m
    }
    const [log]=RANGE_COVER
    const fallen=add(new T.CylinderGeometry(.33,.43,log.d,13),[brown,cut,cut],log.x,.315,log.z,Math.PI/2)
    fallen.userData.rangeCover=log
    const bark=new T.MeshStandardMaterial({color:0x493b28,roughness:1})
    const lightBark=new T.MeshStandardMaterial({color:0x8f6441,roughness:.99})
    for(let i=0;i<23;i++){
      const a=i*2.399,z=log.z-4.45+(i%6)*1.61+.18*Math.sin(i)
      const w=.34+i*.001,x=log.x+Math.sin(a)*w, y=.315+Math.cos(a)*w
      if(y<.10)continue
      const ridge=add(new T.CylinderGeometry(.018,.032,.52+(i%4)*.24,5),i%3===1?lightBark:bark,x,y,z,Math.PI/2)
      ridge.userData.rangeCover=log
    }
    for(let i=0;i<5;i++){
      const limb=add(new T.CylinderGeometry(.04,.105,.50+i*.025,7),brown,log.x+(i%2?.22:-.22),.38,log.z-4.5+i*2.10)
      limb.rotation.z=i%2?1.12:-1.07;limb.userData.rangeCover=log
    }
    for(const spot of this.map.cover)if(spot.id==='bank'||spot.id.startsWith('fence'))
      this.rangeProps.add(fieldWorks(spot,this.map.groundY,this.land.tex))
    this.scene.add(this.rangeProps)
  }
  updateTown(){
    const game=this.game
    for(const [id,m] of this.built){
      const b=game.get(id)
      if(!b||m.level!==b.level||this.map.control&&m.team!==b.team||(m.scaffold&&b.progress===1)){
        this.scene.remove(m);this.built.delete(id)
        if(m.scaffold){m.scaffold.userData.dispose();m.cutMat.dispose()}
      }
    }
    for(const b of game.buildings){
      let m=this.built.get(b.id)
      if(!m){
        m=this.make(b.type,b.team,b.level);m.level=b.level
        if(this.map.control){m.team=b.team;m.children[0].rotation.y=b.gateAngle}
        m.position.set(b.x,this.map.groundY(b.x,b.z),b.z)
        if(b.progress<1){
          m.roof=uniform(0)
          m.cutMat=m.children[0].material.clone()
          m.cutMat.opacityNode=positionWorld.y.lessThan(m.roof).select(1,0)
          m.cutMat.alphaTest=.5
          m.traverse(o=>{if(o.isMesh)o.material=m.cutMat})
          m.scaffold=scaffolding(b.radius*.86);m.add(m.scaffold)
        }
        this.scene.add(m);this.built.set(b.id,m)
      }
      if(m.roof)m.roof.value=m.position.y+.38+b.progress*(h(b)+1.55)
      m.visible=this.sees(b.x,b.z,22)&&(this.visible(b)||b.known)
      if(this.visible(b))b.known=true
      m.userData.update?.(game.time)
    }
  }
  preview(type,x,z,ok){
    if(type==='road')type=null
    if(this.ghost?.typeId!==type){
      if(this.ghost){this.scene.remove(this.ghost);this.ghost.mat.dispose();this.ghost=null}
      if(!type)return
      const ghost=this.make(type,0,1);ghost.typeId=type
      ghost.mat=new T.MeshStandardMaterial({color:0x93fbc0,transparent:true,opacity:.52,depthWrite:true,roughness:.82})
      ghost.traverse(m=>{if(m.isMesh){m.material=ghost.mat;m.castShadow=false}})
      this.scene.add(ghost);this.ghost=ghost
    }
    if(this.ghost){
      this.ghost.mat.color.setHex(ok?0x81edcd:0xff6444)
      this.ghost.position.set(x,this.map.groundY(x,z),z)
    }
  }
  hitTest(px,py,ordering=false){
    const game=this.game
    const patient=this.patientPins?.find(q=>Math.hypot(px-q.x,py-q.y)<8&&q.target.hp&&this.visible(q.target))
    if(patient&&(ordering||patient.target.team!==(game.playerTeam??0)))return patient.target
    const badge=this.rangeBadges?.find(b=>Math.abs(px-b.x)<b.width/2&&Math.abs(py-b.y)<13)
    const marked=badge&&game.get(badge.id)
    if(marked&&this.visible(marked))return marked
    const pin=this.controlPins?.find(b=>b.radius?Math.hypot(px-b.x,py-b.y)<=b.radius:Math.abs(px-b.x)<b.width/2&&Math.abs(py-b.y)<14)
    if(ordering&&pin?.target?.resource)return pin.target
    let best=null,score=Infinity
    for(const u of game.units)if(!u.rangeRoom&&this.visible(u)){
      const p=this.project(u.x,u.z)
      if(p.behind||p.scale<2)continue
      const dx=(p.x-px),dy=p.y-py
      const scale=p.scale??this.scale
      const d=Math.hypot(dx,Math.max(0,dy-h(u)*this.cy*scale,-dy))
      const weight=d+Math.abs(dy)*(this.lens ? .016 : .1)
      if(d<Math.max(this.lens?5:9,(u.radius+.16)*scale)&&weight<score){score=weight;best=u.parentId?game.get(u.parentId):u}
    }
    if(this.map.control){
      for(const u of game.units)if(u.support&&this.visible(u)){
        const p=this.project(u.x+2.42*Math.sin(u.angle),u.z+2.42*Math.cos(u.angle))
        if(!p.behind&&Math.hypot(px-p.x,py-p.y+p.scale*.8*this.cy)<Math.max(6,p.scale*1.12)&&score>1)return u
      }
      if(this.ids.some(id=>game.get(id)?.support==='evac')){
        const wounded=this.patientPins?.find(q=>q.target.team===(game.playerTeam??0)&&Math.hypot(px-q.x,py-q.y)<11)
        if(wounded)return wounded.target
      }
    }
    if(best)return best
    if(pin)return pin.target
    if(patient)return patient.target
    if(this.map.control&&ordering)for(const w of game.wounded){
      if(!w.hp||!this.visible(w))continue
      const q=this.project(w.x,w.z,this.map.groundY(w.x,w.z)+.32)
      if(!q.behind&&Math.hypot(px-q.x,py-q.y)<Math.max(6,q.scale*.68))return w
    }
    const air=this.aerostats?.pick(this,px,py)
    if(air)return air
    const a=this.ground(px,py)
    if(ordering&&game.stakes?.length&&this.ids.some(id=>game.get(id)?.crew)){
      const team=game.playerTeam??0,p=stakeAt(game,a,team)
      if(p?.team===1-team)return p
    }
    if(game.fleches?.length){
      const f=atFort(game,a.x,a.z)
      if(f&&visibleFort(game,f)){
        const u=game.units.find(u=>u.fortId===f.id&&u.hp>0&&this.visible(u))
        if(u&&(!ordering||u.team!==(game.playerTeam??0)))return u
        return {kind:'range-cover',x:a.x,z:a.z,team:null,coverId:f.id}
      }
    }
    for(const fort of game.redoubts??[])if(fort.hp>0&&Math.hypot(a.x-fort.x,a.z-fort.z)<=fort.radius+.5&&game.canSee(0,fort))return fort
    if(this.map.control&&game.camps[game.playerTeam??0].hp){
      const h=game.hospitals[game.playerTeam??0]
      if(Math.hypot(a.x-h.x,a.z-h.z)<h.radius)return h
    }
    this.caster.setFromCamera({x:px/innerWidth*2-1,y:1-py/innerHeight*2},this.camera)
    for(const b of game.buildings){
      const m=this.built.get(b.id)
      if(!m?.visible||!this.lens&&(Math.abs(a.x-b.x)>19||Math.abs(a.z-b.z)>21))continue
      if(this.workshops.active===b&&this.caster.intersectObject(this.workshops.root,true).length)return b
      if(Math.hypot(a.x-b.x,a.z-b.z)<b.radius*.85)return b
      const hit=this.caster.intersectObject(m,true)[0]
      if(hit&&hit.distance<score){best=b;score=hit.distance}
    }
    if(best)return best
    if(this.rangeProps){
      const hit=this.caster.intersectObject(this.rangeProps,true)[0]?.object.userData.rangeCover??
        (this.map.shelters??this.map.cover).find(c=>c.id!=='house'&&inBox(a.x,a.z,c,.35))
      if(hit?.indoor){
        const guard=occupant(game,hit,game.playerTeam??0)
        if(guard)return guard
      }
      if(hit)return {kind:'range-cover',x:hit.x,z:hit.z,team:null,coverId:hit.id}
    }
    for(const e of game.nodes){
      if(Math.abs(e.x-a.x)>9||Math.abs(e.z-a.z)>10)continue
      const p=this.project(e.x,e.z)
      const d=Math.hypot(p.x-px,Math.max(0,p.y-py-h(e)*this.cy*this.scale,py-p.y))
      const q=d+Math.abs(p.y-py)*.17
      if(d<(e.type==='wood'?1.5:e.radius+.24)*this.scale&&q<score){score=q;best=e}
    }return best
  }
  effect(e){
    // The formation overlay already shows the destination and its facing.
    if(this.map.range&&e.type==='move')return
    if(e.type==='gather'&&this.game.map.version===2)return
    if(e.type==='delivery')e={...e,type:'gather'}
    if(!['shot','muzzle','roundMiss','gunImpact','grenadeImpact','hit','death','build','upgrade','move','attack','gather'].includes(e.type))return
    if(e.type==='gather'&&e.team)return
    if(e.type==='hit')this.hits.set(e.targetId,this.game.time)
    // Keep impacts on the landscape even when the camera is elsewhere.
    if(e.type==='gunImpact'||e.type==='grenadeImpact')this.land.traces?.impact(e,this.game.time)
    const bullet=e.type==='shot'&&e.entityType==='musketeer'
    if(!this.sees(e.x,e.z,16)&&!(e.type==='shot'&&e.entityType==='fieldgun')&&
      !(bullet&&this.sees(e.targetX,e.targetZ,16)))return
    if(e.team===1&&!this.visible(e))return
    const duration=e.duration||({move:.68,attack:.72,hit:.36,gather:.84,death:1.25,build:1.8,upgrade:1.8}[e.type])
    let origin
    const isGun=e.entityType==='fieldgun'
    if((e.type==='shot'||e.type==='muzzle')&&(e.entityType==='musketeer'||isGun)){
      let x=e.x,z=e.z
      if(e.lightMuzzle)origin=e.lightMuzzle
      else if(e.room){
        const room=this.map.houses?.find(b=>b.id===e.room)??RANGE_COVER[2]
        const dx=e.directionX*(room.nx??1)+e.directionZ*(room.nz??0)
        const dz=e.directionZ*(room.nx??1)-e.directionX*(room.nz??0)
        const boundary=(coord,span,d)=>Math.abs(d)<1e-5?Infinity:(Math.sign(d)*(span/2+.25)-coord)/d
        const step=Math.max(0,Math.min(boundary(coverSide(room,x,z),room.w,dx),boundary(coverAlong(room,x,z),room.d,dz)))
        x+=step*e.directionX;z+=step*e.directionZ
        origin={x,y:this.map.groundY(x,z)+1.60,z}
      }else{
        const rig=isGun?this.rangeGuns:e.variant==='reiter'?this.actors:this.rigs[infantryModel(e)]
        const muzzle=rig?.muzzleFor(e.sourceId)
        const reach=muzzle?e.directionX*(muzzle.x-x)+e.directionZ*(muzzle.z-z):0
        if(muzzle&&reach>=.52&&Math.hypot(muzzle.x-x,muzzle.z-z)<2.3)origin={x:muzzle.x,y:muzzle.y,z:muzzle.z}
        else origin={x:x+e.directionX*1.03,y:this.map.groundY(x,z)+(isGun?1.04:e.variant==='reiter'?2.25:1.41),z:z+e.directionZ*1.03}
      }
    }
    // Show the flash on the first rendered frame, even on an accelerated
    // clock or when several combat ticks arrived in one network packet.
    const fx={...e,duration,origin,at:e.type==='muzzle'?this.game.time:e.launchedAt??this.game.time}
    if(bullet){
      const target=this.game.get(e.targetId)
      let height=1.25
      if(e.targetId==null)height=.025
      else if(target?.wounded)height=.29
      else if(target?.type==='rider')height=1.97
      else if(target&&occupiedStance(target)==='kneel')height=.86
      fx.targetY=this.footY(e.targetX,e.targetZ)+height
    }
    if(e.type==='roundMiss')fx.groundY=this.footY(e.x,e.z)
    this.fx.push(fx)
  }
  drawVolleys(scene,camera,units,review){
    const time=review?.time??this.game.time
    let bursts=this.fx
    if(review){
      // The drill is independent of the paused battle and never spends ammo.
      const shooter=u=>u.type==='musketeer'||u.variant==='reiter'
      const gunner=units.find(shooter)
      const shot=gunner?.rangeLastShot
      const key=shot==null?null:[shot,gunner.id,review.variant,review.turn,review.wide].join(':')
      if(this.reviewVolley!==key){
        this.reviewVolley=key
        this.reviewBursts=key?units.filter(shooter).map(u=>({
          type:'muzzle',entityType:u.type,variant:u.variant,sourceId:u.id,at:shot,duration:3.7,
          directionX:Math.sin(u.angle),directionZ:Math.cos(u.angle)
        })):[]
      }
      bursts=this.reviewBursts
    }
    for(const burst of bursts){
      const bullet=burst.type==='shot'&&burst.entityType==='musketeer'
      if(!bullet&&burst.type!=='muzzle')continue
      if(burst.room||burst.lightMuzzle||burst.entityType==='fieldgun')continue
      if(bullet&&burst.fixed||!bullet&&time-burst.at>.18&&burst.origin)continue
      const rig=burst.variant==='reiter'?this.actors:this.rigs[infantryModel(burst,review)]
      if(!rig)continue
      const tip=rig.muzzleFor(burst.sourceId),dir=rig.barrelFor(burst.sourceId)
      if(tip&&dir&&dir.x*burst.directionX+dir.z*burst.directionZ>.55){
        if(!burst.fixed){burst.origin=tip.clone();burst.fixed=true}
        if(!bullet){burst.tip=tip;burst.barrel=dir}
      }
      // A round that already left the muzzle cannot follow a later recoil.
      if(bullet)burst.fixed=true
    }
    this.volley.draw(scene,camera,bursts,time,this)
  }
  draw(dt,state){
    const {game,scene,renderer,shade}=this
    if(state.review?.textures&&!state.review.wide){
      this.studio??=createTextureReview()
      this.studio.draw(this,state.review,dt)
      return
    }
    this.actors.attach(scene)
    for(const rig of Object.values(this.rigs))rig.attach(scene)
    this.land.traces?.update(game,this.land.onPath)
    this.update();this.sync(game)
    this.updateTown();this.standards?.update(game);this.aerostats?.update(this,game);renderRoads(this)
    this.openRoom=state.hover?.rangeRoom??state.hover?.coverId??state.coverPreview?.cover.id
    this.village?.update(this,this.openRoom,game.time)
    this.fortView?.update(this,game)
    const units=state.review?makeReviewActors(state.review,innerWidth<900,this.span*this.aspect):game.units.filter(e=>(!e.rangeRoom||this.map.control)&&this.sees(e.x,e.z,7)&&this.visible(e))
    this.scenery?.update(this,units,game.camps,dt)
    const staff=this.map.range?[]:this.workshops.update(state,prefs.interiors)
    const bodies=(state.review?[]:(game.rangeBodies??[])).filter(e=>!e.rangeRoom&&this.sees(e.x,e.z,7)&&this.visible(e))
    const wounded=(game.wounded??[]).filter(w=>w.hp>0&&this.sees(w.x,w.z,4)&&this.visible(w))
    const guards=this.village?.garrisons(this,game.redoubts??[])??[]
    const parts=units.filter(u=>!u.support).concat(staff,wounded,bodies,guards)
    const guns=parts.filter(u=>u.type==='fieldgun')
    // A marching file may be in frame after its parent carriage has left.
    for(const m of parts)if(m.parentId&&m.hp>0){
      const gun=game.get(m.parentId)
      if(gun?.towedBy&&!guns.includes(gun)&&this.visible(gun))guns.push(gun)
    }
    const crew=this.rangeGuns?.sync(guns,game.time,dt,this.footY)??[]
    const actors=parts.filter(u=>u.type!=='fieldgun'&&(!u.parentId||u.hp<=0)).concat(crew)
    const actorTime=state.review?.time??game.time
    const groups={}
    if(this.map.range)for(const u of actors){
      if(u.look==='next')(groups[infantryModel(u,state.review)]??=[]).push(u)
    }
    this.caravans(this,actors)
    this.supportModels?.update(this,units,actors)
    this.scenery?.remounts(actors,this)
    this.actors.sync(this.map.range?actors.filter(u=>u.look!=='next'):actors,actorTime,dt,this.footY,this.scale)
    // Clear unused instances on leaving the studio. Pose the shared armour
    // last, once both riders and heavy musketeers have supplied their poses.
    for(const [kind,rig] of Object.entries(this.rigs)){
      if(kind==='veteran')continue
      rig.sync(groups[kind]??[],actorTime,dt,this.footY,this.hits)
      if(rig.armourPoses.length)this.actors.armour.push(...rig.armourPoses)
    }
    this.rigs.veteran?.sync(groups.veteran??[],actorTime,dt,this.footY,this.hits,this.actors.armour)
    let count=0
    const tmp=new T.Object3D()
    for(const e of [...units,...guards,...game.buildings]){
      if(count===shade.instanceMatrix.count)break
      if(e.kind==='building'&&!this.built.get(e.id)?.visible)continue
      const r=e.radius*(e.kind==='building'?1.32:1.48)
      tmp.position.set(e.x,this.footY(e.x,e.z)+.068,e.z)
      tmp.scale.set(r,1,r)
      tmp.rotation.z=(this.footY(e.x+.25,e.z)-this.footY(e.x-.25,e.z))*2
      tmp.rotation.x=(this.footY(e.x,e.z-.25)-this.footY(e.x,e.z+.25))*2
      tmp.updateMatrix();shade.setMatrixAt(count++,tmp.matrix)
    }
    shade.count=count;shade.instanceMatrix.needsUpdate=true
    this.syncCannonballs(state.review)
    if(this.volley)this.drawVolleys(scene,this.camera,guards.length?units.concat(guards):units,state.review)
    renderer.render(scene,this.camera)
    this.overlay(state,units)
  }
  syncCannonballs(review){
    const t=this.game.time
    const flights=review?[]:this.fx.filter(f=>f.type==='shot'&&f.entityType==='fieldgun'&&f.origin&&t-f.at<f.duration)
    if(!review&&this.map.range)for(const shot of this.game.inFlight){
      // G11 carries the grenade in the hand until the simulation releases it.
      if(shot.type==='grenade'&&t>=shot.release&&(!this.map.control||this.map.practice||this.game.showGrenade(0,shot)))flights.push(shot)
    }
    if(!this.cannonballs&&!flights.length)return
    if(!this.cannonballs){
      const geo=new T.SphereGeometry(1,14,10)
      const material=new T.MeshStandardMaterial({color:0x353a43,roughness:.37,metalness:.48,emissive:0x212127,emissiveIntensity:.56})
      this.cannonballs=new T.InstancedMesh(geo,material,72)
      this.cannonballs.frustumCulled=false
      this.cannonballMatrix=new T.Object3D()
      this.scene.add(this.cannonballs)
    }
    const m=this.cannonballMatrix
    let count=0
    for(const f of flights){
      const grenade=f.type==='grenade',grape=f.charge==='grape'
      const progress=clamp((t-f.at)/f.duration,0,1)
      const p=grenade?grenadePoint(f,this.map.groundY,t):gunRoundPoint(f,this.map.groundY,progress)
      m.scale.setScalar(grenade?clamp(4/this.scale,.11,.34):grape?.069:clamp(3.3/this.scale,.17,.44))
      for(let i=0;i<(grape?11:1)&&count<72;i++){
        if(grape){
          const angle=Math.atan2(f.directionX,f.directionZ)+(i-5)*.06
          const d=progress*(15+1.65*Math.cos(i*4.7))
          const x=f.origin.x+Math.sin(angle)*d,z=f.origin.z+Math.cos(angle)*d
          m.position.set(x,this.map.groundY(x,z)+.97+progress*(Math.sin(i*2.3)*.45-.51),z)
        }else m.position.set(p.x,p.y,p.z)
        m.updateMatrix()
        this.cannonballs.setMatrixAt(count++,m.matrix)
      }
    }
    this.cannonballs.count=count
    this.cannonballs.instanceMatrix.needsUpdate=true
  }
  ellipse(x,z,r,stroke,fill,dash=false){
    const p=this.project(x,z),c=this.ctx
    if(p.behind)return
    c.save();c.beginPath()
    if(dash)c.setLineDash([6,5])
    const scale=p.scale??this.scale
    c.ellipse(p.x,p.y,r*scale,r*scale*this.sy,0,0,tau)
    if(fill){c.fillStyle=fill;c.fill()}
    c.strokeStyle='#07161e68';c.lineWidth=3.1;c.stroke()
    c.strokeStyle=stroke;c.lineWidth=1.6;c.stroke();c.restore()
  }
  haze(x,y,r,alpha,shade){
    const c=this.ctx,g=c.createRadialGradient(x,y,0,x,y,r)
    g.addColorStop(0,shade);g.addColorStop(1,'transparent')
    c.fillStyle=g;c.globalAlpha=alpha;c.fillRect(x-r,y-r,2*r,2*r);c.globalAlpha=1
  }
  overlay(state,units){
    const {ids,hover,drag,placing,mode,cursor,valid}=state
    const {ctx:c,game,scale:k}=this,t=game.time
    c.clearRect(0,0,innerWidth,innerHeight)
    if(state.review){
      for(const u of units){
        const p=this.project(u.x,u.z,this.map.groundY(u.x,u.z))
        c.font=(u.highlight?'700 ':'500 ')+(innerWidth<900?'11':'13')+'px system-ui';c.textAlign='center'
        c.lineWidth=4;c.strokeStyle='#132322';c.fillStyle=u.highlight?'#ffe7b0':'#efeadd'
        c.strokeText(u.label,p.x,p.y+22);c.fillText(u.label,p.x,p.y+22)
      }
      return
    }
    for(const b of game.buildings){
      const root=this.built.get(b.id)
      if(!root?.visible||b.progress<1||this.workshops.active===b)continue
      const fire=b.fire||b.hp/b.maxHp<.46
      const chimneys=fire?[{x:0,y:h(b)*.61,z:0}]:root.userData.chimneys
      for(const v of chimneys||[]){
        const p=this.project(b.x+v.x,b.z+v.z,root.position.y+v.y)
        if(p.behind)continue
        const k=p.scale??this.scale
        for(let i=0;i<10;i++){
          const f=(t*.35+i*.1+b.id*.105)%1
          const x=p.x+(f*f*2+Math.sin(4*f+t*1.1)*f*.66)*k,y=p.y-f*k*3.59
          this.haze(x,y,(.32+f*1.29)*k,(1-f)*(fire?.68:.27),fire?'#302820':'#e7e1d3')
          if(fire)this.haze(x,y+20,.58*k,(1-f)**4,'#ff912a')
        }
      }
    }
    if(game.city.timers.storm>t){
      c.save();c.fillStyle='#213a5180';c.fillRect(0,0,innerWidth,innerHeight)
      c.strokeStyle='#c1e1ea83';c.lineWidth=1.3;c.beginPath()
      for(let j=0;j<320;j++){
        const x=(j*337+t*980)%(innerWidth+130)-90,y=(j*547+t*660)%(innerHeight+80)-50
        c.moveTo(x,y);c.lineTo(x+31,y+16)
      }
      c.stroke();c.restore()
    }
    for(const b of game.buildings){
      if(!this.built.get(b.id)?.visible||b.team||b.progress!==1)continue
      const festival=game.city.timers.fair>t&&b.type==='market'||game.city.timers.feast>t&&b.type==='church'
      if(!b.fire&&!festival)continue
      const pt=this.project(b.x,b.z,this.map.groundY(b.x,b.z)+h(b)*.6)
      c.save()
      if(b.fire){
        c.globalCompositeOperation='lighter'
        for(let i=0;i<17;i++){
          const a=i*7.77,f=(t*1.12+i*.491)%1
          const x=pt.x+k*Math.sin(a)*b.radius*.42,y=pt.y+k*(.43+.32*Math.cos(a))
          const w=(.19+.106*Math.sin(6*t+a))*k,h=(1.03+.49*Math.cos(8*t+a)+.43*Math.sin(a))*k
          const bend=.34*k*Math.sin(a+t*4)
          this.haze(x,y-h*.28,k*.79,.42,'#ed4105')
          c.globalAlpha=.72
          const grad=c.createLinearGradient(x,y,x,y-h)
          grad.addColorStop(0,'#ffb421');grad.addColorStop(.4,'#e74a0b');grad.addColorStop(1,'#81210216')
          c.fillStyle=grad;c.beginPath();c.moveTo(x-w,y)
          c.bezierCurveTo(x-w*2,y-h*.6,x+bend,y-h*.4,x+bend*.7,y-h)
          c.quadraticCurveTo(x+w*2,y-h*.33,x+w,y)
          c.quadraticCurveTo(x,y+w,x-w,y);c.fill()
          c.fillStyle='#ffcb59';c.globalAlpha=1-f
          c.fillRect(x+f*k*.42,y-f*k*3.13,.052*k,.109*k)
        }
        c.globalAlpha=1;c.globalCompositeOperation='source-over';c.fillStyle='#efc773'
        c.fillRect(pt.x-24,pt.y+18,48*b.fire/8,3)
      }else{
        for(let i=0;i<60;i++){
          const f=(t*.54+i*.771)%1
          c.fillStyle=['#ffd574','#fff0b4','#83cbf6','#ef7153'][i%4]
          c.fillRect(pt.x+k*(Math.sin(i*24.4)*3+Math.sin(i+t*2)*f),pt.y+k*(f*6-3.5),.102*k,.153*k)
        }
      }
      c.restore()
    }
    for(const [x,y,a,v] of this.mote){
      if(this.snow){
        c.fillStyle='rgba(248,251,255,'+(.24+.54*v)+')'
        c.beginPath();c.arc(((x+t*.019*a)%1)*innerWidth+Math.sin(y*17+t)*10,((y+t*(v+.7)*.07)%1)*innerHeight,.55+1.4*a,0,tau);c.fill()
        continue
      }
      const z=(y-t*.018*v+1000)%1
      c.fillStyle='rgba(255,244,181,'+(.34*Math.pow(Math.sin(z*12+v*5),4))+')'
      c.beginPath();c.arc(((x+t*.014*a)%1)*innerWidth,z*innerHeight+Math.sin(t+v*22)*10,.52+a,0,tau);c.fill()
    }
    if(this.map.control)controlOverlay(this,state)
    if(this.map.control)drawFortOverlay(this,state)
    if(this.map.range)tacticalOverlay(this,state,units)
    for(const e of [...game.buildings,...units]){
      if(e.kind==='building'&&!this.built.get(e.id)?.visible)continue
      const selected=ids.includes(e.parentId??e.id),over=hover===e
      if(this.map.control&&(e.crew||e.type==='hall'))continue
      if(e.rangeRoom&&e.rangeRoom!==this.openRoom)continue
      const fieldUnit=this.map.range&&e.kind==='unit'
      const unitScale=this.lens?this.project(e.x,e.z).scale:k
      if(this.lens&&(unitScale<3||unitScale>innerHeight))continue
      const compact=fieldUnit&&unitScale<36
      if(compact&&!selected)continue
      const construction=e.progress<1,training=e.queue?.length>0
      if(e===this.workshops.active)continue
      if(!fieldUnit&&(selected||over)){
        const color=e.team?'#ff8b67':selected?'#9ae6ff':'#ffe6a9'
        this.ellipse(e.x,e.z,e.radius+(e.kind==='unit'?.21:0),color,selected?'#65caff18':null)
        if(selected&&e.rally)this.ellipse(e.rally.x,e.rally.z,.7,'#f8cb78','#f8cb7825',true)
        if(selected&&e.range>4&&e.kind==='building')this.ellipse(e.x,e.z,e.range,'#ffeeb379',null,true)
      }
      if(!selected&&!over&&!construction&&!training&&e.hp>=e.maxHp&&e.team===0)continue
      const p=this.project(e.x,e.z,this.map.groundY(e.x,e.z)+(e.type==='musketeer'&&occupiedStance(e)==='kneel'?1.29:h(e))*(construction?Math.max(.63,e.progress):1))
      const w=fieldUnit?Math.round(clamp(unitScale*.65,7,e.parentId?28:38)):
        e.kind==='unit'?clamp(k*1.44,21,52):clamp(k*4.4,49,116)
      const left=Math.round(p.x-w/2),top=Math.round(p.y-(compact?5:10)),height=compact?2:3
      c.fillStyle=compact?'#142019b8':'#061322de';c.fillRect(left-1,top-1,w+2,construction||training?10:height+2)
      c.fillStyle=e.team?'#ec684b':t-(this.hits.get(e.id)??-1)<.18?'#fff':e.hp<e.maxHp*.28?'#ffc05c':compact?'#b0d591':'#82da8d'
      c.fillRect(left,top,w*e.hp/e.maxHp,height)
      if(construction||training){c.fillStyle='#fbc15f';c.fillRect(left,top+5,w*(construction?e.progress:e.queue[0].progress),3)}
    }
    if(hover?.kind==='node'||game.get(ids[0])?.kind==='node'){
      const e=hover?.kind==='node'?hover:game.get(ids[0]);this.ellipse(e.x,e.z,e.radius,'#e4d695')
    }
    const selectedDepot=game.get(ids[0])
    if(placing==='warehouse')this.ellipse(cursor.x,cursor.z,18,valid?'#a4f5c2':'#ebb18f','#a6ecbc0c',true)
    else if(selectedDepot?.type==='warehouse'&&!selectedDepot.team)this.ellipse(selectedDepot.x,selectedDepot.z,depotRadius(selectedDepot),'#ffdf9a','#f7bc450e',true)
    roadOverlay(this,state)
    if(placing)this.ellipse(cursor.x,cursor.z,DEFS[placing].radius,valid?'#99ffb2':'#ff7165',valid?'#99ffb21f':'#ff716522',true)
    if(mode==='attack')this.ellipse(cursor.x,cursor.z,1,'#ffaf86',null,true)
    if(drag?.box&&!drag.rescue){c.fillStyle='#7ed6fe24';c.strokeStyle='#e2f6ff';c.lineWidth=1;c.fillRect(drag.x,drag.y,drag.dx,drag.dy);c.strokeRect(drag.x,drag.y,drag.dx,drag.dy)}
    this.fx=this.fx.filter(f=>t-f.at<f.duration)
    for(const f of this.fx){
      if(f.type==='muzzle'||f.type==='roundMiss'||f.type==='shot'&&f.origin)continue
      const u=(t-f.at)/f.duration
      const anchor=this.lens&&this.project(f.origin?.x??f.x,f.origin?.z??f.z,f.origin?.y)
      if(anchor?.behind)continue
      const k=anchor?.scale??this.scale
      if(f.type==='move'||f.type==='attack'){
        c.globalAlpha=1-u;this.ellipse(f.x,f.z,.4+u*1.1,f.type==='move'?'#adfaff':'#ff7552');c.globalAlpha=1;continue
      }
      const h0=this.map.groundY(f.x,f.z)
      if(f.type==='gunImpact'||f.type==='grenadeImpact'){
        const age=t-f.at,p=this.project(f.x,f.z,h0+.18)
        if(!this.land.traces&&age<.20){
          const flare=1-age/.20
          this.haze(p.x,p.y,k*(.72+age*5),.98*flare,'#ff962e')
          this.haze(p.x,p.y,k*(.34+age*2),flare,'#fff0b9')
        }
        if(age<.48){
          const q=age/.48
          c.globalAlpha=.34*(1-q)
          this.ellipse(f.x,f.z,.3+f.radius*q,'#e6c190',null)
          c.globalAlpha=1
        }
        if(this.land.traces)continue
        for(let j=0;j<12;j++){
          const a=j*2.399+f.x,lag=j*.024,b=age-lag
          if(b<0)continue
          const spread=(.38+(j%5)*.13)*Math.sqrt(b)
          const spot=this.project(f.x+Math.cos(a)*spread+.27*b,f.z+Math.sin(a)*spread+.12*b,
            h0+.22+(j%4+.9)*.38*Math.sqrt(b)+.33*b)
          const radius=k*(.25+.59*Math.sqrt(b)+j*.016)
          const opacity=.36*(1-u)**1.35*Math.min(1,b*11+.14)
          this.haze(spot.x,spot.y,radius,opacity,j%3===0?'#514d47':j%3===1?'#88827a':'#b1a495')
        }
        if(age<.69)for(let j=0;j<14;j++){
          const a=j*2.399, v=.8+j%5*.33,b=age/.69
          const spot=this.project(f.x+Math.cos(a)*v*b,f.z+Math.sin(a)*v*b,h0+.24+(j%4+2)*2.4*b*(1-b))
          c.globalAlpha=.85*(1-b)
          c.fillStyle=j%3===0?'#ffbd71':'#695443'
          c.fillRect(spot.x,spot.y,clamp(k*.085,1,3),clamp(k*.07,1,2.5))
        }
        c.globalAlpha=1
        continue
      }
      if(f.type==='shot'){
        const target=game.get(f.targetId)
        const x=target?.x??f.targetX,z=target?.z??f.targetZ
        const src=h0+(f.entityType==='archer'?1.46:6),dest=this.map.groundY(x,z)+1.2
        const pt=a=>this.project(f.x+(x-f.x)*a,f.z+(z-f.z)*a,src*(1-a)+dest*a+6.6*a*(1-a))
        c.lineWidth=2;c.strokeStyle='#482b1b';seg(c,pt(u),pt(u-.09))
        c.lineWidth=1.2;c.strokeStyle='#ffecc2';seg(c,pt(u-.06),pt(u-.15));continue
      }
      const p=this.project(f.x,f.z,h0+1)
      if(f.type==='gather'){
        c.font='bold 12px Segoe UI';c.fillStyle='#ffe5a7';c.globalAlpha=.74*(1-u*u)
        c.shadowBlur=3;c.shadowColor='#080604';c.fillText('+'+f.amount,p.x+7,p.y-k*u-8);c.shadowBlur=0;c.globalAlpha=1;continue
      }
      const big=f.type==='death'||f.type==='build'||f.type==='upgrade', radius=big?(DEFS[f.entityType]?.radius||1):.57
      if(big)this.haze(p.x,p.y-k*u,radius*k*(1+u),.65*(1-u),'#cfb998')
      c.globalAlpha=1-u
      for(let j=0;j<12;j++){
        const a=j*2.4,q=radius*(.37+(j*7%11)/9)*u
        const pt=this.project(f.x+q*Math.cos(a),f.z+q*Math.sin(a),h0+1+3*u*(1-u)-u*u)
        c.fillStyle=j%3===0?'#ffe9a3':big?'#a89773':'#a43d18'
        c.fillRect(pt.x,pt.y,big?4:2,2)
      }
      c.globalAlpha=1
    }
    if(this.map.range)grenadeOverlay(this,state)
  }
  dispose(){
    this.fortView?.dispose()
    this.village?.dispose()
    this.volley?.dispose()
    this.studio?.dispose()
    this.workshops?.dispose()
    this.caravans.dispose()
    this.supportModels?.dispose()
    this.actors?.dispose();this.rangeGuns?.dispose()
    for(const rig of Object.values(this.rigs))rig.dispose()
    const meshes=new Set(),mats=new Set()
    this.scene.traverse(o=>{if(o.geometry)meshes.add(o.geometry);if(Array.isArray(o.material))o.material.forEach(m=>mats.add(m));else if(o.material)mats.add(o.material);if(o.isInstancedMesh)o.dispose()})
    for(const m of meshes)m.dispose()
    const textures=new Set(Object.values(this.fieldMaps??{}))
    for(const m of mats){if(m.map)textures.add(m.map);m.dispose()}
    for(const t of textures)t.dispose()
    this.land.traces?.dispose()
    this.land.trackMask?.dispose()
    this.land.tex.dispose();this.land.noise.dispose();this.land.soil.dispose();this.land.t.dispose();this.scene.fogNode=null
    this.sun.shadow.dispose();this.renderer.dispose()
    this.ctx.clearRect(0,0,innerWidth,innerHeight)
  }
}
