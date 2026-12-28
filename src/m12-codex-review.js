// Standalone review of the exported unit. Same geometry, instancing, pose
// solver, volley effects and regiment materials as the combat range.
import * as T from 'three/webgpu'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {loadSoldierNext} from './soldier-next.js'
import {makeReviewActors,REVIEW_SHOT} from './range-review.js'
import {createVolleyFX} from './volley-fx.js'

const find=q=>document.querySelector(q)
const stage=find('#stage'),main=find('main'),canvas=find('canvas'),status=find('#status')
const flat=()=>0
const query=new URLSearchParams(location.search)
if(document.body.dataset.start&&!query.has('scene'))query.set('scene',document.body.dataset.start)
const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.05,70)
const renderer=new T.WebGPURenderer({canvas,alpha:true,antialias:true,forceWebGL:query.has('gl')})
const controls=new OrbitControls(camera,canvas)
controls.enableDamping=true
controls.dampingFactor=.15
controls.enablePan=false
controls.maxPolarAngle=Math.PI*.54
controls.minPolarAngle=.025
controls.minZoom=.52
controls.maxZoom=4
const key=new T.DirectionalLight(0xffe4c1,2.51)
key.position.set(-3.6,5.4,5)
key.castShadow=true
key.shadow.mapSize.set(1024,1024)
key.shadow.normalBias=.005
key.shadow.bias=-.0001
key.shadow.radius=2.2
const rim=new T.DirectionalLight(0xd1e4ff,2.25)
rim.position.set(2,3,-4)
const fill=new T.DirectionalLight(0xfff4e1,.82)
fill.position.set(2,.8,4)
const floor=new T.Mesh(new T.PlaneGeometry(100,100),new T.ShadowMaterial({opacity:.28,color:0x11161c}))
floor.rotation.x=-Math.PI/2
floor.receiveShadow=true
scene.add(key,rim,fill,new T.HemisphereLight(0xe6f3ff,0xedc097,1.34),floor)
const volley=createVolleyFX()
let view='solo',mode='idle',team=0,shot='full',paused=false,slow=false,time=0
let actors=[],bursts=[],changed=true
const units={
  m12:{title:'Мушкетёр М12',name:'М12 · Codex',previous:'Мушкетёр · колет',count:'21 мушкетёр',
    reference:new URL('../tools/materials/m12-codex-reference.png',import.meta.url)},
  g11:{title:'Гренадер Г11',name:'Г11 · Гренадер',previous:'Прежний гренадер',count:'21 гренадер',
    reference:new URL('../tools/materials/g11-reference.png',import.meta.url)},
  e23:{title:'Егерь Е23',name:'Е23 · Егерь',previous:'Прежний егерь',count:'21 егерь',
    reference:new URL('../tools/materials/e23-reference.png',import.meta.url)}
}
const rigs={},lineup=Object.keys(units),line=()=>view==='line'
let current='m12'
const special={bayonet:['m12','g11'],dig:['m12'],grenade:['g11'],chop:['e23'],stakes:['e23']}
const skins=()=>view==='skins',pair=()=>view==='pair'||skins(),squad=()=>view==='squad'
function size(){
  const w=Math.max(stage.clientWidth,1),h=Math.max(stage.clientHeight,1)
  renderer.setSize(w,h,false)
  const aspect=w/h
  const shooting=mode==='drill'||mode==='kneel'||mode==='bayonet'
  const height=squad()?6.8:shot==='bust'?1.04:2.34
  const width=squad()?10.2:line()?(shot==='bust'?3.08:shooting?8.32:4.42):shot==='bust'?(pair()?2.32:1.08):pair()?(shooting?6.2:3.85):shooting?3.95:1.98
  const y=Math.max(height,width/aspect)/2
  Object.assign(camera,{top:y,bottom:-y,left:-y*aspect,right:y*aspect})
  camera.updateProjectionMatrix()
  const reach=squad()?7:line()?5:pair()?4:2.6
  Object.assign(key.shadow.camera,{left:-reach,right:reach,top:reach,bottom:-reach})
  key.shadow.camera.updateProjectionMatrix()
  changed=true
}
function frame(newShot){
  shot=newShot
  const focus=squad()?.85:shot==='bust'?1.397:.95
  controls.target.set(0,focus,0)
  const yaw=shot==='back'?Math.PI-.34:shot==='top'?.15:squad()?.32:mode==='grenade'?1.1:mode==='chop'||mode==='stakes'?.85:mode==='drill'||mode==='kneel'?.92:.056
  const pitch=shot==='top'?1.35:squad()?.56:shot==='bust'?.022:.095
  camera.position.setFromSphericalCoords(15,Math.PI*.5-pitch,yaw).add(controls.target)
  camera.zoom=1
  controls.update()
  size()
}
function reset(){
  time=0
  bursts=[]
  for(const rig of Object.values(rigs))rig.sync([],0,0,flat)
  // Settle the hands and the kneel before the first frame of a new pose.
  for(let j=0;j<12;j++)pose(1/30)
  changed=true
}
function pose(dt){
  const fire=mode==='drill'||mode==='kneel'
  const previous=time
  time+=dt
  const phase=fire?time+.9:time
  const sample=makeReviewActors({textures:true,variant:current,team,time:phase,
    mode:fire?'drill':mode==='run'?'run':'idle'})
  const yaw=controls.getAzimuthalAngle()
  const separation=shot==='bust'?(line()?.93:1.07):fire||mode==='bayonet'?2.66:line()?1.42:1.72
  const total=squad()?21:line()?3:pair()?2:1
  if(line())stage.style.setProperty('--columns',Math.round(300*separation*camera.zoom/(camera.right-camera.left))+'%')
  actors=Array.from({length:total},(_,i)=>{
    const shift=(i-(total-1)/2)*separation
    const u={...sample[pair()?i:0],id:-2700-i,poseId:squad()?-2700-i:-2700,angle:0,
      x:squad()?(i%7-3)*1.06:shift*Math.cos(yaw),
      z:squad()?(1-Math.floor(i/7))*1.29:-shift*Math.sin(yaw)}
    if(line())u.variant=lineup[i]
    if(skins())Object.assign(u,{variant:'m12',painted:i===1})
    if(mode==='grenade'){
      const t=time%3.8
      if(t>1&&t<2.10)u.grenadeThrow={release:time-t+1.46}
    }
    if(mode==='chop'||mode==='stakes'){u.anim=mode;u.hp=1;u.planting=mode==='stakes'&&time%3.3<1.7}
    if(mode==='walk')Object.assign(u,{anim:'walk',speed:1.27})
    if(mode==='dig')u.anim='dig'
    if(mode==='kneel'){
      u.rangeCover={slot:{row:0},group:{cover:{stance:'kneel'}}}
      if(u.anim==='walk')Object.assign(u,{anim:'idle',speed:0})
    }
    if(mode==='bayonet'){
      const beat=time%1.7
      Object.assign(u,{anim:'attack',bayonet:true,bayonetAt:time-beat,
        bayonetWindup:beat>1.46?{at:time-beat+1.7}:null})
    }
    return u
  })
  for(const kind of new Set(actors.map(u=>u.variant))){
    rigs[kind].sync(actors.filter(u=>u.variant===kind),phase,dt,flat)
  }
  const fireAt=phase-phase%12+REVIEW_SHOT
  if(fire&&phase>=fireAt&&previous+.9<fireAt){
    bursts=actors.map(u=>{
      const rig=rigs[u.variant]
      const tip=rig.muzzleFor(u.id)
      return {type:'muzzle',entityType:'musketeer',sourceId:u.id,at:fireAt-.9,duration:3.7,
        origin:tip.clone(),tip,barrel:rig.barrelFor(u.id),directionX:0,directionZ:1}
    })
  }
}
function mark(data,value){
  for(const button of document.querySelectorAll('[data-'+data+']'))button.setAttribute('aria-pressed',String(button.dataset[data]===value))
}
function pause(toggle){
  paused=toggle
  find('#pause').textContent=paused?'Продолжить':'Пауза'
  find('#pause').setAttribute('aria-pressed',String(paused))
}
function matchUI(){
  const info=units[current]
  if(skins()&&current!=='m12')view='pair'
  main.dataset.view=view
  mark('unit',line()?'':current)
  mark('scene',view)
  find('[data-shot="bust"]').disabled=squad()
  find('[data-scene="skins"]').hidden=current!=='m12'
  find('[data-scene="pair"]').textContent=current==='m12'?'Две модели':'С прежним'
  find('figure img').src=info.reference.href
  find('figure img').alt=info.title
  find('figcaption span').textContent=info.title+' · референс'
  find('canvas').setAttribute('aria-label',(line()?'Пехота':info.title)+'. Вращайте мышью, приближайте колёсиком')
  find('.count').textContent=info.count
  find('.name').textContent=skins()?'До · исходные материалы':info.name
  find('.other').textContent=skins()?'После · новые текстуры':info.previous
  for(const [pose,allowed] of Object.entries(special)){
    const button=find('[data-mode="'+pose+'"]')
    button.hidden=line()||view==='pair'&&pose==='grenade'||!allowed.includes(current)
    if(button.hidden&&mode===pose){mode='idle';mark('mode',mode)}
  }
  frame(squad()?'full':shot)
  reset()
}
function start(){
  status.hidden=true
  document.addEventListener('click',e=>{
    const b=e.target.closest('button')
    if(!b)return
    const d=b.dataset
    if(d.scene||d.unit){
      if(d.unit){
        current=d.unit
        if(line())view='solo'
      }else view=d.scene
      matchUI()
    }else if(d.mode){
      mode=d.mode
      mark('mode',mode)
      pause(false)
      if(shot==='full')frame('full')
      else size()
      reset()
    }else if(d.team){
      team=Number(d.team)
      mark('team',d.team)
      changed=true
    }else if(d.shot)frame(d.shot)
    else if(b.id==='pause')pause(!paused)
    else if(b.id==='slow'){slow=!slow;b.setAttribute('aria-pressed',String(slow))}
  })
  document.addEventListener('keydown',e=>{
    if(e.code==='Space'&&!e.repeat&&e.target.tagName!=='BUTTON'){e.preventDefault();pause(!paused)}
  })
  controls.addEventListener('change',()=>{changed=true})
  new ResizeObserver(size).observe(stage)
  frame('full')
  reset()
  for(const key of ['unit','scene','mode','team','shot']){
    const value=query.get(key)
    if(value)Array.from(document.querySelectorAll('[data-'+key+']')).find(b=>b.dataset[key]===value&&!b.hidden)?.click()
  }
  let last=performance.now()
  renderer.setAnimationLoop(now=>{
    controls.update()
    const dt=paused?0:Math.max(0,Math.min(.08,(now-last)*.001))*(slow?.35:1)
    last=now
    if(!changed&&!dt)return
    pose(dt)
    volley.draw(scene,camera,bursts,time)
    renderer.render(scene,camera)
    changed=false
    if(canvas.dataset.actors!==String(actors.length))canvas.dataset.actors=String(actors.length)
  })
}
async function load(){
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.1
  renderer.setPixelRatio(Math.min(2,devicePixelRatio))
  await renderer.init()
  await Promise.all([...lineup,'jerkin','grenadier','jaeger'].map(async kind=>{
    rigs[kind]=await loadSoldierNext(scene,kind,units[kind]?21:1,false,()=>{changed=true})
  }))
  start()
}
load().catch(error=>{
  console.error(error)
  status.textContent='Не удалось открыть 3D-модель. '+error.message
})
