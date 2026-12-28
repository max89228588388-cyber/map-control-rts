import * as T from 'three/webgpu'
import {attribute} from 'three/tsl'
import {clamp} from './map.js'
import {createGroundParticles,windX,windZ} from './field-particles.js'

// Small procedural maps shared by every barrel. Generate once at load time,
// never sample the simulation RNG and never allocate a light per shooter.
const hash=n=>{const x=Math.sin(n*12.9898+78.233)*43758.5453;return x-Math.floor(x)}
const mix=(a,b,t)=>a+(b-a)*t
const ease=t=>t*t*(3-2*t)
function noise(x,y){
  const i=Math.floor(x),j=Math.floor(y),n=i+j*97,u=ease(x-i),v=ease(y-j)
  return mix(mix(hash(n),hash(n+1),u),mix(hash(n+97),hash(n+98),u),v)
}
function makeMap(kind){
  const size=kind==='glow'?64:128,data=new Uint8Array(size*size*4)
  for(let i=0;i<size*size;i++){
    const u=(i%size+.5)/size,v=(Math.floor(i/size)+.5)/size
    const x=u*2-1,y=v*2-1,r=Math.hypot(x,y)
    let red=255,green=166,blue=56,alpha
    if(kind==='lead'){
      // A dull lead sphere. Only the upper rim catches the sky.
      const light=clamp(.66*y-.34*x+.22*Math.sqrt(Math.max(0,1-r*r)),0,1)
      const glint=Math.exp(-8*((x+.31)**2+(y-.48)**2))
      const shade=23+132*light**2+141*glint+22*r**3
      red=shade;green=shade+1;blue=shade+3
      alpha=clamp((.97-r)*6,0,1)
    }else if(kind==='blur'){
      // Motion during a short exposure, with no luminous core.
      red=50;green=47;blue=43
      alpha=u**1.2*Math.exp(-y*y*(3+4*u))*clamp((1-u)*14,0,1)
    }else if(kind==='glow'){
      alpha=Math.max(0,1-r)**3
    }else{
      const n=.51*noise(u*6,v*6)+.28*noise(u*13,v*13)+.14*noise(u*28,v*28)+.07*noise(u*54,v*54)
      if(kind==='smoke'||kind==='dust'){
        const edge=r+(n-.5)*.85
        alpha=clamp((1-r)*5,0,1)*clamp((.89-edge)*2.25,0,1)*(.65+.36*n)
        const shade=clamp(.56+.27*y+(n-.5)*.96,0,1)
        red=156+96*shade;green=155+95*shade;blue=151+92*shade
      }else{
        // A narrow root and a torn, tapering edge around the white core.
        const flare=Math.sin(u*Math.PI)**.66
        const width=(.085+.6*flare)*(1-.68*u)
        const d=Math.abs(y+(n-.5)*.55*flare)/width
        const heat=clamp(1.42-u*1.35-d*.76+(n-.5)*1.15,0,1)
        green=68+183*heat;blue=14+201*heat**3
        alpha=clamp(3.6*(1.24-d-u*.46+(n-.5)*1.8),0,1)*clamp((1-u)*6,0,1)
      }
    }
    const k=i*4
    data[k]=red;data[k+1]=green;data[k+2]=blue;data[k+3]=255*clamp(alpha,0,1)
  }
  const map=new T.DataTexture(data,size,size)
  map.colorSpace=T.SRGBColorSpace
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true;map.needsUpdate=true
  return map
}

function batch(kind,capacity,layer){
  const geo=new T.PlaneGeometry(1,1)
  const opacity=new T.InstancedBufferAttribute(new Float32Array(capacity),1)
  geo.setAttribute('burstOpacity',opacity.setUsage(T.DynamicDrawUsage))
  const mat=new T.MeshBasicNodeMaterial({map:makeMap(kind),transparent:true,depthWrite:false,
    toneMapped:false,fog:false,blending:kind==='glow'?T.AdditiveBlending:T.NormalBlending})
  mat.opacityNode=attribute('burstOpacity','float')
  const mesh=new T.InstancedMesh(geo,mat,capacity)
  if(kind==='dust')mesh.setColorAt(0,new T.Color(0xffffff))
  mesh.name='Volley '+kind
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.frustumCulled=false;mesh.count=0;mesh.visible=false;mesh.renderOrder=layer
  return {
    mesh,
    add(matrix,alpha,tint){
      if(mesh.count>=capacity||alpha<.003)return
      if(tint)mesh.setColorAt(mesh.count,tint)
      opacity.setX(mesh.count,alpha)
      mesh.setMatrixAt(mesh.count++,matrix)
    },
    finish(){
      mesh.visible=mesh.count>0
      if(!mesh.visible)return
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true
      mesh.instanceMatrix.needsUpdate=true;opacity.needsUpdate=true
    },
    dispose(){mesh.removeFromParent();mesh.dispose();geo.dispose();mat.map.dispose();mat.dispose()}
  }
}

const m=new T.Matrix4(),pos=new T.Vector3(),along=new T.Vector3(),side=new T.Vector3(),normal=new T.Vector3()
const eye=new T.Vector3(),size=new T.Vector3(),turn=new T.Quaternion(),zAxis=new T.Vector3(0,0,1)
function billboard(camera,w,h=w,spin=0){
  m.compose(pos,camera.quaternion,size.set(w,h,1))
  if(spin)m.multiply(rotation.makeRotationFromQuaternion(turn.setFromAxisAngle(zAxis,spin)))
  return m
}
const rotation=new T.Matrix4()

// Flight and shutter use simulation time. A slow frame or a distant target
// must never stretch the blur into a tracer across the battlefield.
function drawBullet(f,age,camera,view,lead,blur){
  const o=f.origin,u=age/f.duration,arc=4.905*f.duration*f.duration
  along.set(f.targetX-o.x,f.targetY-o.y,f.targetZ-o.z)
  pos.copy(o).addScaledVector(along,u)
  pos.y+=arc*u*(1-u)
  along.y+=arc*(1-2*u)
  let scale=view?.scale??24
  if(view?.lens){
    normal.subVectors(camera.position,pos)
    const depth=normal.dot(eye)
    if(depth<camera.near)return
    scale*=view.lens.dist/depth
    normal.normalize()
  }else normal.copy(eye)
  const diameter=clamp(3.1/scale,.032,.13)
  lead.add(billboard(camera,diameter),.98)
  const distance=along.length()
  if(distance<.001)return
  along.divideScalar(distance)
  side.crossVectors(normal,along)
  const length=Math.min(.34,18/scale,Math.min(age,.0037)*distance/f.duration)
  if(length*side.length()<diameter*.6)return
  side.normalize()
  normal.crossVectors(along,side)
  pos.addScaledVector(along,-length*.5)
  blur.add(m.makeBasis(along,side,normal).scale(size.set(length,diameter*1.25,1)).setPosition(pos),.73)
}

const dust=new T.Color(0xd1b283),soil=new T.Color(0x503621)
function strikeDirt(f,age,time,cloud,puff){
  const seed=f.x*29.1+f.z*7.74,u=age/f.duration
  const dx=f.directionX??0,dz=f.directionZ??0,y=f.groundY
  const wx=(windX(time)-windX(f.at))*.42,wz=(windZ(time)-windZ(f.at))*.42
  // A low puff kicked forward, followed by a lighter, rising wisp.
  for(let j=0;j<2;j++){
    const n=hash(seed+j),push=(.11+.24*j+.12*n)*(1-Math.exp(-age*11))
    const d=.18+(.56+.28*n)*Math.sqrt(age)
    puff(cloud,f.x+dx*push+wx,y+.045+(.28+.22*j)*Math.sqrt(age),f.z+dz*push+wz,
      d*1.22,d,.8*n+age,(.82-.23*j)*(1-u)**1.55,dust)
  }
  for(let i=0;i<4;i++){
    const a=seed+i*2.4,lift=1.04+hash(a)*1.26
    const h=age*(lift-4.905*age)
    if(h<=0)continue
    const r=.055+.042*hash(a+3)
    puff(cloud,f.x+age*(dx*1.23+.81*Math.sin(a)),y+h,f.z+age*(dz*1.23+.81*Math.cos(a)),
      r,r*.76,a+age*9,1-u,soil)
  }
}

// Each event fixes its origin once. Only the flash tracks the recoiling
// barrel. After discharge, smoke expands in world space and drifts downwind.
export function createVolleyFX(traces=null){
  // At >1000 matrices Three uses instance attributes, avoiding a uniform
  // block that exceeds the 16 KB WebGL limit on some Macs.
  const mist=batch('smoke',1280,3),fire=batch('fire',192,4),light=batch('glow',1024,5)
  const lead=batch('lead',1024,2),blur=batch('blur',1024,1),cloud=batch('dust',1024,2)
  const batches=[mist,fire,light,blur,lead,cloud]
  const ground=traces?createGroundParticles(traces,cloud):null
  function puff(pool,x,y,z,w,h,spin,alpha,tint){
    pos.set(x,y,z)
    pool.add(billboard(cameraForPuffs,w,h,spin),alpha,tint)
  }
  function glow(x,y,z,d,alpha){puff(light,x,y,z,d,d,0,alpha)}
  let cameraForPuffs
  return {
    prime(scene){
      ground?.prime(scene)
      for(const b of batches){
        scene.add(b.mesh)
        b.add(m.makeTranslation(0,-1000,0),1)
        b.finish()
      }
    },
    draw(scene,camera,bursts,time,view){
      for(const b of batches){
        if(b.mesh.parent!==scene)scene.add(b.mesh)
        b.mesh.count=0
      }
      cameraForPuffs=camera
      ground?.draw(scene,bursts,time,puff,glow)
      const wx=windX(time),wz=windZ(time)
      eye.set(0,0,1).applyQuaternion(camera.quaternion)
      for(const f of bursts){
        const age=time-f.at
        if(age<0||age>=f.duration)continue
        if(f.type==='roundMiss'){
          strikeDirt(f,age,time,cloud,puff)
          continue
        }
        if(!f.origin)continue
        if(f.type==='shot'&&f.entityType==='musketeer'){
          drawBullet(f,age,camera,view,lead,blur)
          continue
        }
        if(f.type!=='muzzle')continue
        const big=f.entityType==='fieldgun',power=big?1.72:1
        const o=f.origin,seed=f.sourceId*137,dx=f.directionX,dz=f.directionZ
        const flashTime=big?.225:.155
        if(age<flashTime){
          const t=age/flashTime,k=1-t*t
          const p=f.tip??o
          if(f.barrel)along.copy(f.barrel)
          else along.set(dx,.055,dz).normalize()
          side.crossVectors(eye,along)
          if(side.lengthSq()<.0001)side.set(0,1,0).applyQuaternion(camera.quaternion)
          side.normalize()
          normal.crossVectors(along,side)
          const length=power*(.78+.33*hash(seed))*(1-.75*t*t)
          const width=power*(.48+.105*Math.sin(t*11+seed))*(1-.3*t)
          pos.copy(p).addScaledVector(along,length*.48)
          fire.add(m.makeBasis(along,side,normal).scale(size.set(length,width,1)).setPosition(pos),k)
          pos.copy(p).addScaledVector(along,.18*power)
          light.add(billboard(camera,1.07*power),.79*k)
          pos.addScaledVector(along,length*.16)
          light.add(billboard(camera,.63*power),1.16*k)
          // Pinpricks of incandescent powder escape the cone.
          for(let i=0;i<3;i++){
            pos.copy(p).addScaledVector(along,(.53+hash(seed+i)*.9)*power*(.42+t))
              .addScaledVector(side,(hash(seed+i+9)-.5)*(.27+t)*power)
            pos.y+=age*.48
            light.add(billboard(camera,.15*power),2.2*k)
          }
        }
        // Short dense jet, slower rolling cloud, then a translucent veil.
        for(let j=0;j<7;j++){
          const a=age-j*.034
          if(a<0)break
          const r=hash(seed+j*11),s=hash(seed+j*23+7)-.5
          const life=a/(f.duration-.22)
          if(life>=1)continue
          const push=(1-Math.exp(-a*4.2))*(.30+1.62*r)*power
          const curl=s*(.26+1.14*Math.sqrt(a))*power
          const drift=traces?Math.min(1,a*1.8)*(.81+r*.31):0
          const windU=traces?(wx-windX(time-a))*drift:.36*a
          const windV=traces?(wz-windZ(time-a))*drift:.15*a
          pos.set(o.x+dx*push-dz*curl+windU,
            o.y+(.11+.66*r)*Math.sqrt(a)+(.21+.085*j)*a,
            o.z+dz*push+dx*curl+windV)
          const d=power*(.21+Math.sqrt(a)*(1.16+.83*r)+.17*a)
          const opacity=(.135+.10*r)*(1-life)**(traces?1.71:2.05)*Math.min(1,(a+.022)*11)
          mist.add(billboard(camera,d,d*(.78+.24*r),s*5+a*(r-.5)*.69),opacity)
        }
      }
      for(const b of batches)b.finish()
    },
    dispose(){ground?.dispose();for(const b of batches)b.dispose()}
  }
}
