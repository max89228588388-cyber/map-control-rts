import * as T from 'three/webgpu'
import {clamp} from './map.js'
import {land,vision} from './terrain.js'
import {grow} from './nature.js'
import {lowLens,lowGround,projectLow} from './control-lens.js'
import {CONTROL_MAX_SPAN} from './control-camera.js'

export class View {
  constructor(map){
    this.map=map;this.scene=new T.Scene();this.camera=new T.OrthographicCamera(-1,1,1,-1,.1,230)
    this.overhead=this.camera
    if(map.control)this.perspective=new T.PerspectiveCamera()
    this.x=map.home.x+.9;this.z=map.home.z+.1;this.span=map.region?.span??34;this.yaw=map.region?.yaw??.32
    this.scene.background=new T.Color(0xabbcc0)
    // Cooler skylight keeps uniforms readable under the woods. A low sun
    // makes slopes and the direction of an earthwork stand out from above.
    const field=map.control
    this.sun=new T.DirectionalLight(map.region?.sun??0xffe0ad,field?3.55:2.95)
    const sky=field?new T.HemisphereLight(0xbfdbff,0x978677,1.58):new T.HemisphereLight(0xe4f0ff,0xa99c7d,1.67)
    const rim=field?new T.DirectionalLight(0xc4e1ff,.74):new T.DirectionalLight(0xd0e7ff,.63)
    rim.position.set(1,1,-2)
    this.scene.add(sky,this.sun,this.sun.target,rim)
    this.sun.castShadow=true
    const sh=this.sun.shadow;sh.mapSize.set(3072,3072)
    sh.bias=-.00021;sh.normalBias=.045;sh.radius=field?2.4:1.45
    // Keep shadow texels fixed in light space as the camera slides across terrain.
    this.lightAxis=(field?new T.Vector3(-86,61,26):new T.Vector3(-64,77,36)).normalize()
    this.lightU=new T.Vector3(0,1,0).cross(this.lightAxis).normalize()
    this.lightV=new T.Vector3().crossVectors(this.lightAxis,this.lightU)
    this.update()
  }
  setup(nodes){
    this.land=land(this.scene,this.map,this.fieldMaps)
    this.vegetation=grow(this.scene,this.map,this.land,nodes)
  }
  update(){
    this.aspect=innerWidth/innerHeight
    this.x=clamp(this.x,3,this.map.width-3);this.z=clamp(this.z,3,this.map.height-3)
    this.pitch=this.tilt==null?clamp(.6+(this.span-14)*.0085-(this.map.hill?.145:0),this.map.hill?.53:.6,.98):this.tilt*Math.PI/180
    this.s=Math.sin(this.yaw); this.c=Math.cos(this.yaw)
    this.sy=Math.sin(this.pitch); this.cy=Math.cos(this.pitch)
    this.scale=innerHeight/this.span
    const w=this.span*this.aspect/2,h=this.span/2
    this.lens=this.map.control&&this.tilt!=null?lowLens(this):null
    this.focusY=this.lens?.focus??(this.tilt!=null?this.map.groundY(this.x,this.z):0)
    const camera=this.camera=this.lens?this.perspective:this.overhead
    if(this.lens){
      const {x,y,z,dist,halfTan}=this.lens
      Object.assign(camera,{fov:Math.atan(halfTan)*360/Math.PI,aspect:this.aspect,near:Math.max(.12,dist-540),far:dist+540})
      camera.position.set(x,y,z)
    }else{
      Object.assign(camera,{left:-w,right:w,top:h,bottom:-h})
      camera.position.set(this.x+this.s*this.cy*108,this.focusY+108*this.sy,this.z+this.c*this.cy*108)
    }
    if(this.map.control){
      // At 90 degrees the global Y axis is parallel to the viewing direction.
      camera.up.set(-this.s*this.sy,this.cy,-this.c*this.sy)
      if(this.land){
        this.land.eyeDepth.value=this.lens?.dist??108
        this.land.lowView.value=this.lens?this.lens.halfTan/.46:0
        this.land.sky.visible=!!this.lens&&this.pitch<.5
        this.land.sky.position.copy(camera.position)
      }
    }
    camera.lookAt(this.x,this.focusY,this.z);camera.updateProjectionMatrix();camera.updateMatrixWorld()
    const shadow=this.sun.shadow.camera,D=Math.max(20,Math.ceil(Math.hypot(w,h/Math.max(.19,this.sy))+6))
    Object.assign(shadow,{left:-D,right:D,top:D,bottom:-D,near:1,far:240});shadow.updateProjectionMatrix()
    const centre=this.sun.target.position.set(this.x,0,this.z)
    const texel=2*D/this.sun.shadow.mapSize.x
    for(const axis of [this.lightU,this.lightV]){
      const d=centre.dot(axis)
      centre.addScaledVector(axis,Math.round(d/texel)*texel-d)
    }
    this.sun.position.copy(centre).addScaledVector(this.lightAxis,120)
  }
  sees(x,z,r=0){
    const u=x-this.x,v=z-this.z
    if(this.lens){
      const {focus,dist,halfTan}=this.lens,toward=u*this.s+v*this.c,h=this.map.groundY(x,z)-focus
      const depth=dist-toward*this.cy-h*this.sy
      return depth+r>0&&depth<dist+156+r&&Math.abs(u*this.c-v*this.s)<depth*halfTan*this.aspect+r&&
        Math.abs(toward*this.sy-h*this.cy)<depth*halfTan+r
    }
    return Math.abs(u*this.c-v*this.s)<this.span*this.aspect*.5+r&&Math.abs(u*this.s+v*this.c)<this.span*.5/this.sy+r
  }
  project(x,z,y=this.map.groundY(x,z)){
    if(this.lens)return projectLow(this,x,z,y)
    const u=x-this.x,v=z-this.z
    return {x:innerWidth/2+(u*this.c-v*this.s)*this.scale, y:innerHeight/2+((u*this.s+v*this.c)*this.sy-(y-this.focusY)*this.cy)*this.scale}
  }
  ground(px,py){
    if(this.lens)return lowGround(this,px,py)
    const u=(px-innerWidth/2)/this.scale,v=(py-innerHeight/2)/this.scale
    let x,z,h=this.focusY
    for(let i=0;i<(this.tilt==null?4:9);i++){
      const dz=(v+(h-this.focusY)*this.cy)/this.sy
      x=this.x+u*this.c+dz*this.s;z=this.z-u*this.s+dz*this.c
      h=this.map.groundY(x,z)
    }return {x,z}
  }
  pan(u,v){
    this.x+=u*this.c+v*this.s;this.z+=v*this.c-u*this.s
  }
  zoom(amount,x,y){
    const a=this.ground(x,y)
    this.span=clamp(this.span*amount,this.map.control?3.5:6.6,this.map.control?CONTROL_MAX_SPAN:72)
    this.update()
    if(this.lens)return
    const b=this.ground(x,y)
    this.x+=a.x-b.x;this.z+=a.z-b.z;this.update()
  }
  visible(e){
    if(this.map.control)return this.map.practice?!e.ambush||e.team===this.game.playerTeam:this.game.canSee(0,e)
    return this.map.range||e.team!==1||this.sources.some(q=>((q.x-e.x)**2+(q.z-e.z)**2)<(vision(q)+(e.kind==='building'?e.radius:0))**2)
  }
  sync(game){
    this.sources=game.units.concat(game.buildings).filter(q=>q.team===0)
    if(this.map.range&&!this.map.control)this.sources.push(...[40,65,90,115].flatMap(z=>[57,80,103].map(x=>({type:'hall',team:0,x,z}))))
    this.land.clock.value=game.time
    if(this.lastReveal==null||this.lastReveal>game.time||this.lastReveal+.16<=game.time||this.localCamp!==game.camps?.[0]?.id){
      this.lastReveal=game.time;this.localCamp=game.camps?.[0]?.id
      this.land.reveal(this.map.control?game:this.sources.concat(game.supply.loads.filter(f=>f.travel>0).map(f=>({team:0,x:f.x,z:f.z}))))
    }
    this.vegetation(this,game.nodes)
  }
}
export async function makeRenderer(canvas,low=false){
  const renderer=new T.WebGPURenderer({canvas,antialias:!low,alpha:false,powerPreference:'high-performance',
    forceWebGL:new URLSearchParams(location.search).has('gl')})
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.03
  await renderer.init()
  renderer.resize=()=>{renderer.setPixelRatio(Math.min(1.5,devicePixelRatio)* (low?.76:1));renderer.setSize(innerWidth,innerHeight,false)}
  renderer.resize()
  return renderer
}
