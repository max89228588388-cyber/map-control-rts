import {duty,livingCrew} from './range-crew.js'
const lerp=(a,b,f)=>a+(b-a)*f
const unit=x=>Math.max(0,Math.min(1,x))
const clampCycle=unit
const smooth=x=>{x=unit(x);return x*x*(3-2*x)}
import {reloadStage} from './range-reload.js'
const window=(t,a,b,c,d)=>smooth((t-a)/(b-a))*(1-smooth((t-c)/(d-c)))

export class RangeGunView {
  constructor(T,scene){
    this.T=T;this.scene=scene;this.cache=new Map()
    this.geometry=new Set();this.material=new Set()
    const mat=(color,roughness=.83,metalness=0)=>{
      const m=new T.MeshStandardMaterial({color,roughness,metalness}); this.material.add(m);return m
    }
    this.oak=mat(0x815333);this.end=mat(0x403028);this.paint=mat(0x576449)
    this.light=mat(0x9a885a);this.iron=mat(0x313a40,.55,.39)
    this.aged=mat(0x74756c,.65,.40);this.brass=mat(0x946e38,.55,.47)
    this.dark=mat(0x22272b,.82,.21);this.linen=mat(0xc7b48c)
    this.v=new T.Vector3()
  }
  mesh(parent,geometry,material,x=0,y=0,z=0){
    this.geometry.add(geometry)
    const m=new this.T.Mesh(geometry,material)
    m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m
  }
  bar(parent,material,a,b,w,h){
    const {T}=this
    const p=new T.Vector3(...a),q=new T.Vector3(...b),axis=q.clone().sub(p)
    const m=this.mesh(parent,new T.BoxGeometry(w,axis.length(),h),material)
    m.position.copy(p).addScaledVector(axis,.5)
    m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize())
    return m
  }
  build(){
    const {T}=this
    const root=new T.Group(),pivot=new T.Group()
    this.scene.add(root);root.add(pivot)
    // Geometric carriage with painted side cheeks, timber rails and contrast
    // rivets so its silhouette survives the distant strategy camera.
    for(const sign of [-1,1]){
      const x=.32*sign
      this.bar(root,this.oak,[x,.18,-1.52],[x,.74,.40],.22,.27)
      this.bar(root,this.paint,[x,.50,-.65],[x,.82,.62],.26,.29)
      this.bar(root,this.light,[x+.14*sign,.78,.58],[x+.14*sign,.50,-.56],.028,.07)
      this.bar(root,this.iron,[x,.22,-1.45],[x,.26,-1.24],.23,.28)
      for(const [y,z] of [[.81,.42],[.70,-.04],[.60,-.45]]){
        const stud=this.mesh(root,new T.CylinderGeometry(.044,.044,.023,7),this.brass,x+.14*sign,y,z)
        stud.rotation.z=Math.PI/2
      }
    }
    this.mesh(root,new T.BoxGeometry(.86,.16,.38),this.end,0,.31,-1.23)
    this.mesh(root,new T.BoxGeometry(.91,.18,.42),this.paint,0,.52,-.30)
    const axle=this.mesh(root,new T.CylinderGeometry(.105,.105,1.83,8),this.iron,0,.64,.13)
    axle.rotation.z=Math.PI/2
    const wheels=[]
    for(const x of [-.83,.83]){
      const wheel=new T.Group()
      wheel.position.set(x,.64,.13);root.add(wheel);wheels.push(wheel)
      const wood=this.mesh(wheel,new T.TorusGeometry(.55,.068,6,20),this.oak)
      wood.rotation.y=Math.PI/2
      const iron=this.mesh(wheel,new T.TorusGeometry(.613,.025,6,20),this.iron)
      iron.rotation.y=Math.PI/2
      for(let i=0;i<10;i++){
        const a=i*Math.PI/5,y=Math.cos(a),z=Math.sin(a)
        this.bar(wheel,this.oak,[0,y*.13,z*.13],[0,y*.54,z*.54],.087,.090)
        this.bar(wheel,this.light,[x>0?.050:-.050,y*.19,z*.19],[x>0?.050:-.050,y*.49,z*.49],.012,.031)
      }
      const centre=this.mesh(wheel,new T.CylinderGeometry(.17,.17,.235,10),this.end)
      centre.rotation.z=Math.PI/2
      const hub=this.mesh(wheel,new T.CylinderGeometry(.178,.178,.046,12),this.aged,Math.sign(x)*.101)
      hub.rotation.z=Math.PI/2
      const plate=this.mesh(wheel,new T.CylinderGeometry(.11,.11,.055,10),this.brass,Math.sign(x)*.124)
      plate.rotation.z=Math.PI/2
    }
    pivot.position.set(0,.99,.03)
    const profile=[[0,-.82],[.18,-.82],[.22,-.71],[.235,-.54],[.21,-.30],
      [.168,.53],[.18,.69],[.20,.74],[.19,.85],[.125,.85],[.114,.834],[.114,.72],[0,.72]]
    const tube=this.mesh(pivot,new T.LatheGeometry(profile.map(([p,y])=>new T.Vector2(p,y)),20),this.iron)
    tube.rotation.x=Math.PI/2
    for(const [r,y] of [[.244,-.55],[.221,-.18],[.189,.44],[.216,.77]]){
      const band=this.mesh(pivot,new T.TorusGeometry(r-.018,.026,7,20),this.aged,0,0,y)
      band.castShadow=false
    }
    this.mesh(pivot,new T.CircleGeometry(.115,20),this.dark,0,0,.723)
    for(const [r,z] of [[.223,-.63],[.212,-.126],[.182,.49]]){
      this.mesh(pivot,new T.TorusGeometry(r,.009,6,24),this.brass,0,0,z)
    }
    this.mesh(pivot,new T.SphereGeometry(.097,14,9),this.aged,0,0,-.86)
    this.mesh(pivot,new T.BoxGeometry(.17,.025,.11),this.brass,0,.194,-.44)
    const rod=new T.Group();root.add(rod)
    this.bar(rod,this.light,[0,0,-.84],[0,0,.73],.041,.041)
    this.mesh(rod,new T.CylinderGeometry(.068,.062,.18,9),this.linen,0,0,-.80).rotation.x=Math.PI/2
    this.mesh(rod,new T.CylinderGeometry(.038,.038,.16,8),this.brass,0,0,.48).rotation.x=Math.PI/2
    const pouch=new T.Group();root.add(pouch)
    this.mesh(pouch,new T.SphereGeometry(.15,9,7),this.linen).scale.set(1,.78,1.24)
    this.mesh(pouch,new T.TorusGeometry(.048,.019,6,9),this.brass,0,.08,0).rotation.x=Math.PI/2
    const ball=this.mesh(root,new T.SphereGeometry(.115,12,9),this.iron)
    const chest=this.mesh(root,new T.BoxGeometry(.46,.33,.34),this.oak,.60,.22,-.91)
    for(const x of [-.155,.155])this.mesh(chest,new T.BoxGeometry(.036,.345,.354),this.iron,x,0,0)
    this.mesh(chest,new T.BoxGeometry(.22,.095,.09),this.brass,0,.02,.18)
    return {root,pivot,wheels,rod,pouch,ball,last:null,roll:0,muzzle:new T.Vector3()}
  }
  sync(units,time,dt,groundY){
    const seen=new Set(),crew=[]
    for(const u of units){
      if(u.type!=='fieldgun'||!(u.hp>0||Number.isFinite(u.rangeDeadAt)))continue
      let g=this.cache.get(u.id)
      if(!g){g=this.build();this.cache.set(u.id,g)}
      seen.add(u.id);g.root.visible=true
      const wreck=u.hp<=0
      const phase=reloadStage(u,time),f=phase.p
      const since=time-(u.rangeLastShot??-Infinity)
      const recoil=since>=0&&since<.74?Math.sin(Math.PI*(since/.74)**.57)**2:0
      const a=u.angle||0,s=Math.sin(a),c=Math.cos(a)
      if(g.last){
        const dx=u.x-g.last.x,dz=u.z-g.last.z
        if(Math.hypot(dx,dz)<3)g.roll+=(dx*s+dz*c)/.64
      }
      g.last={x:u.x,z:u.z}
      const tile=groundY(u.x,u.z)
      const fore=groundY(u.x+s*.72,u.z+c*.72),aft=groundY(u.x-s*.72,u.z-c*.72)
      const l=groundY(u.x-c*.82,u.z+s*.82),r=groundY(u.x+c*.82,u.z-s*.82)
      g.root.position.set(u.x-s*recoil*.16,tile,u.z-c*recoil*.16)
      g.root.rotation.set(-Math.atan2(fore-aft,1.45),a,Math.atan2(r-l,1.64)+(wreck?.24:0),'YXZ')
      g.pivot.position.z=.03-.26*recoil
      g.pivot.rotation.x=-.061-.10*recoil+(wreck?.22:0)
      for(const wheel of g.wheels)wheel.rotation.x=g.roll
      const {T}=this
      const taskRole=duty[phase.id]??-1
      const members=livingCrew(u)
      const working=members.some(m=>m.crewRole===taskRole)
      const activity=window(f,0,.27,.73,1)
      const strokes=phase.id==='clean'?Math.sin(Math.PI*clampCycle((f-.19)/.34))**2*.82+
        Math.sin(Math.PI*clampCycle((f-.48)/.34))**2*.75:Math.sin(Math.PI*clampCycle((f-.22)/.53))**2*.89
      g.rod.visible=!wreck&&working&&taskRole===0&&f>.04&&f<.96
      g.pouch.visible=!wreck&&working&&taskRole===1&&f>.04&&f<.80
      g.ball.visible=!wreck&&working&&taskRole===2&&f>.04&&f<.76
      // Match prop positions to the painted tip on sloping terrain.
      g.pivot.updateMatrix()
      const muzzle=this.v.set(0,0,.86).applyMatrix4(g.pivot.matrix)
      const muzzleY=muzzle.y
      const line=window(f,.04,.23,.80,.95)
      g.rod.position.set(lerp(-.69,muzzle.x,line),lerp(1.08,muzzleY+.05,line),
        lerp(1.69,muzzle.z+.88-.67*strokes,line))
      g.rod.rotation.set(lerp(-.43,g.pivot.rotation.x,line),.88*(1-line),.12*(1-line))
      const transfer=smooth((f-.08)/.56)
      g.pouch.position.set(lerp(.77,.05,transfer),lerp(.95,muzzleY+.14,transfer)+.13*Math.sin(Math.PI*transfer),
        lerp(1.07,muzzle.z+.22,transfer))
      g.pouch.rotation.set(.14+transfer*1.32,.14,-.36*transfer)
      g.ball.position.set(lerp(.51,.03,transfer),lerp(.90,muzzleY+.04,transfer)+.15*Math.sin(Math.PI*transfer),
        lerp(1.35,muzzle.z+.15,transfer))
      g.root.updateMatrixWorld(true)
      g.muzzle.set(0,0,.86).applyMatrix4(g.pivot.matrixWorld)
      if(wreck)continue
      for(const member of members){
        const i=member.crewRole
        const prop=i!==taskRole?null:g.rod.visible?g.rod:g.pouch.visible?g.pouch:g.ball.visible?g.ball:null
        const grips=prop===g.rod?[[0,0,.47],[0,0,.09]]:prop?[[.101,-.023,.029],[-.085,-.045,.04]]:null
        const angle=prop?a+Math.atan2(prop.position.x-member.localX,prop.position.z-member.localZ):member.angle
        crew.push({...member,angle,anim:prop?'idle':member.anim,speed:phase.id==='push'?u.speed:0,
          crewRole:i,crewPhase:phase.id==='recoil'||phase.id==='aim'?'brace':phase.id,
          crewGrip:grips?.map(p=>new T.Vector3(...p).applyMatrix4(prop.matrixWorld)),
          crewAction:phase.id==='idle' ? 0 : i===taskRole ? .68+.32*activity : .26+.42*activity,
          crewRecoil:recoil,crewElapsed:phase.elapsed})
      }
    }
    for(const [id,g] of this.cache)if(!seen.has(id))g.root.visible=false
    return crew
  }
  muzzleFor(id){
    const g=this.cache.get(id);return g?.root.visible?g.muzzle:null
  }
  dispose(){
    for(const g of this.cache.values())g.root.removeFromParent()
    for(const a of this.geometry)a.dispose()
    for(const a of this.material)a.dispose()
    this.cache.clear();this.geometry.clear();this.material.clear()
  }
}
