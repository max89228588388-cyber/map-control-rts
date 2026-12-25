import * as T from 'three/webgpu'

const {sin,cos,sqrt,PI}=Math
const jitter=n=>{const x=sin(n*72.43+37.83)*18341.532;return x-Math.floor(x)}

// Integrate a fixed wind in world coordinates. Taking the difference between
// two times makes the same gust affect old smoke, a fresh volley and dust.
export const windX=t=>1.32*t+.58*sin(t*.97)+.21*sin(t*1.54)
export const windZ=t=>.44*t+.49*sin(t*.73)+.32*cos(t*1.15)

const tmp=new T.Object3D(),dirt=new T.Color(0x73513a)
const roadDust=new T.Color(0xf4d2a7)
const smoke=[0x65584d,0x938473,0xc1a389,0x544e4a,0xa7896e].map(c=>new T.Color(c))

export function createGroundParticles(traces,cloud){
  const geo=new T.DodecahedronGeometry(1,0)
  const mat=new T.MeshStandardMaterial({roughness:.91,flatShading:true})
  const chips=new T.InstancedMesh(geo,mat,1001)
  chips.name='Ejected soil'
  chips.instanceMatrix.setUsage(T.DynamicDrawUsage)
  chips.setColorAt(0,dirt)
  chips.frustumCulled=false
  chips.visible=false;chips.count=0
  const temp=new T.Color()
  function fragment(x,y,z,r,t,seed){
    if(chips.count===chips.instanceMatrix.count)return
    tmp.position.set(x,y,z)
    tmp.rotation.set(t*13+seed,t*7,t*9.2-seed)
    tmp.scale.set(1.43*r,.73*r,.82*r)
    tmp.updateMatrix()
    chips.setMatrixAt(chips.count,tmp.matrix)
    chips.setColorAt(chips.count++,temp.copy(dirt).multiplyScalar(.45+jitter(seed)*.97))
  }
  function eject(f,age){
    const shell=f.gun,power=shell?1:.72,seed=f.x*87.31+f.z*51.17
    for(let i=0;i<(shell?31:18);i++){
      const n=seed+i*61.72,t=age-jitter(n+7)*.066
      if(t<0)continue
      const a=i*2.39996+seed+1.34*jitter(n+5)
      const lift=(2.41+4.58*jitter(n))*power
      const landing=lift/4.905
      const size=(.019+.082*jitter(n+3)**2)*power
      const flight=Math.min(t,landing)
      const r=power*(.31+jitter(n+4)*.35+flight*(.76+1.65*jitter(n+2)))
      const x=f.x+cos(a)*r,z=f.z+sin(a)*r
      // Follow the local grade, then settle partly into the turf.
      const h=traces.footY(x,z)+size*.32+flight*(lift-4.905*flight)
      fragment(x,h,z,size,flight,n)
    }
  }
  let lastHit,settled=false
  return {
    prime(scene){
      scene.add(chips)
      fragment(0,-1000,0,.01,0,0)
      chips.visible=true
    },
    draw(scene,bursts,time,puff,glow){
      if(chips.parent!==scene)scene.add(chips)
      const newest=traces.hits.at(-1)
      if(newest!==lastHit||!settled){
        chips.count=0
        for(const hit of traces.hits)eject(hit,time-hit.at)
        lastHit=newest;settled=!newest||time-newest.at>1.6
        chips.visible=chips.count>0
        if(chips.visible){chips.instanceMatrix.needsUpdate=true;chips.instanceColor.needsUpdate=true}
      }
      const wx=windX(time),wz=windZ(time)
      // Low rolling skirt of dust, then a rising column with darker clumps.
      for(const f of bursts){
        if(f.type!=='gunImpact'&&f.type!=='grenadeImpact')continue
        const age=time-f.at
        if(age<0||age>=f.duration)continue
        const shell=f.type==='gunImpact',power=shell?1:.73
        const h=traces.footY(f.x,f.z),seed=f.x*87.31+f.z*51.17
        if(age<.21){
          const k=1-age/.21
          glow(f.x,h+.49,f.z,power*(2.1+age*7),2.8*k)
          glow(f.x,h+.37,f.z,power*(4.2+age*6),.85*k)
        }
        for(let j=0;j<26;j++){
          const low=j<10,n=seed+j*17.2413,a=n*1.97,rand=jitter(n)
          const delay=low?0:(j-10)*.014,t=age-delay
          if(t<0)continue
          const life=t/(low?1.1:f.duration-delay)
          if(life>=1)continue
          const radius=power*(low?(1-Math.exp(-t*5))*(1.66+rand*.94):(.26+rand*1.32)*sqrt(t))
          const wind=(low?.31:.89)*Math.min(1,t*1.64)
          const x=f.x+radius*cos(a)+(wx-windX(time-t))*wind
          const z=f.z+radius*sin(a)+(wz-windZ(time-t))*wind
          const y=low?traces.footY(x,z)+.19+.32*t:h+.32+power*sqrt(t)*(.87+jitter(n+1)*1.68)+t*.72
          const d=power*(low?.45+1.61*sqrt(t):.52+sqrt(t)*(1.55+jitter(n+4)*1.54))
          const alpha=(low?.5:.64)*Math.min(1,t*10+.27)*(1-life)**1.77
          puff(cloud,x,y,z,d,d*(low?.54:.96),a+t*(rand-.5),alpha,low?roadDust:smoke[j%smoke.length])
        }
      }
      for(const p of traces.dust){
        const t=time-p.at,life=t/p.duration
        if(life>=1||t<0)continue
        const k=jitter(p.seed+3)
        const x=p.x+(wx-windX(p.at))*(.32+.32*k)
        const z=p.z+(wz-windZ(p.at))*(.56-.12*k)
        const y=p.y+.14+sqrt(t)*(.24+.41*k)*p.strength
        const d=(.43+1.43*sqrt(t)+.26*k)*(.69+.39*p.strength)
        const opacity=.56*p.strength*(1-life)**1.45*Math.min(1,(t+.022)*9)
        puff(cloud,x,y,z,d,d*.76,(k-.5)*PI+t*.22,opacity,roadDust)
      }
    },
    dispose(){chips.removeFromParent();chips.dispose();geo.dispose();mat.dispose()}
  }
}
