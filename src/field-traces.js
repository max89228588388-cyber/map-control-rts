import {DataTexture,LinearFilter,RedFormat,RGBAFormat} from 'three/webgpu'
import {clamp,smooth} from './map.js'

const {atan2,cos,floor,hypot,max,min,sin}=Math
const SCARS=6,PRINTS=4,MAX_DUST=288
export const RIM_HEIGHT=.085,PIT_DEPTH=.165
const fraction=n=>n-floor(n)
const hash=n=>fraction(sin(n*12.9898+78.233)*43758.5453)

function mask(map,scale,channels){
  const w=map.width*scale,h=map.height*scale
  const data=new Uint8Array(w*h*channels)
  const tex=new DataTexture(data,w,h,channels===4?RGBAFormat:RedFormat)
  tex.minFilter=tex.magFilter=LinearFilter
  tex.needsUpdate=true
  return tex
}

// Both textures use world X,Z directly (no vertical flip). Their size is
// independent of the number of impacts, men or elapsed minutes in a match.
export function createFieldTraces(map){
  const marks=mask(map,SCARS,4),paths=mask(map,PRINTS,1)
  const {width:w,height:h,data:soil}=marks.image
  const {width:pw,height:ph,data:tread}=paths.image
  for(let i=2;i<soil.length;i+=4)soil[i]=soil[i+1]=128
  const walkers=new Map(),dust=[],hits=[]
  let nextDust=0,damaged=false,dirty=false,upload=0,decay=0,peak=0,lastTime=-1,frame=0

  // Red is the scorched bowl, green is ejected soil. BA store the extra
  // tangent-space normal. One irregular stamp affects every viewing angle.
  function impact(e,time){
    const gun=e.type==='gunImpact'
    if(!gun&&e.type!=='grenadeImpact')return
    const x=e.x,z=e.z,seed=x*133.7+z*73.5
    // Only the most recent hits retain individual clods. Their imprint in
    // the terrain survives for the rest of the battle.
    hits.push({x,z,at:time,gun})
    if(hits.length>32)hits.shift()
    const r=(gun?1.83:1.02)*(.94+.14*hash(seed)),reach=r*1.78
    const x1=min(w-1,floor((x+reach)*SCARS)),z1=min(h-1,floor((z+reach)*SCARS))
    for(let j=max(0,floor((z-reach)*SCARS));j<=z1;j++)for(let i=max(0,floor((x-reach)*SCARS));i<=x1;i++){
      const dx=(i+.5)/SCARS-x,dz=(j+.5)/SCARS-z
      const a=atan2(dz,dx),d=hypot(dx,dz),grain=hash(i+1039*j+seed)
      const edge=1+.103*cos(5*a+seed)+.081*sin(8*a+seed*3)+.084*cos(13*a-seed)
      const t=d/(r*edge)+(grain-.5)*.113
      const soot=(1-smooth(.125,.94,t))*(.71+.29*grain)
      const ring=smooth(.37,.8,t)*(1-smooth(.8,1.17,t))*(.62+.38*grain)
      const spray=max(0,grain-.68)*1.83*(1-smooth(.95,1.63,t))
      const pit=max(soot,spray*.6),rim=max(ring,spray)
      const k=(j*w+i)*4
      // Repeated shells can deepen a mark but cannot stack the ground higher.
      if(max(pit,rim)*255<=max(soil[k],soil[k+1]))continue
      const slope=(sin(min(t/.82,1)*Math.PI)*.58-ring*.34)*.69+(grain-.5)*.45*rim
      soil[k]=Math.round(pit*255)
      soil[k+1]=Math.round(rim*255)
      soil[k+2]=128-Math.round(121*slope*dx/max(.05,d))
      soil[k+3]=128+Math.round(121*slope*dz/max(.05,d))
    }
    damaged=true
    marks.needsUpdate=true
  }

  function offset(k){
    return (RIM_HEIGHT*soil[k+1]-PIT_DEPTH*soil[k])/255
  }

  function footY(x,z){
    const y=map.groundY(x,z)
    if(!damaged||x<0||z<0||x>=map.width||z>=map.height)return y
    const a=clamp(x*SCARS-.5,0,w-1.001),b=clamp(z*SCARS-.5,0,h-1.001)
    const i=floor(a),j=floor(b),u=a-i,v=b-j,k=(j*w+i)*4
    const north=offset(k)*(1-u)+offset(k+4)*u
    const south=offset(k+w*4)*(1-u)+offset(k+w*4+4)*u
    return y+north*(1-v)+south*v
  }

  function press(x,z,r,strength){
    const u=x*PRINTS-.5,v=z*PRINTS-.5,size=r*PRINTS
    const x1=min(pw-1,floor(u+size)),z1=min(ph-1,floor(v+size))
    for(let j=max(0,Math.ceil(v-size));j<=z1;j++)for(let i=max(0,Math.ceil(u-size));i<=x1;i++){
      const d=((u-i)**2+(v-j)**2)/(size*size)
      if(d>=1)continue
      const k=j*pw+i
      tread[k]=min(255,tread[k]+Math.round(strength*(1-d)))
      peak=max(peak,tread[k])
    }
    dirty=true
  }

  function step(x,z,at,seed,speed,gun,onPath){
    const road=onPath(x,z)
    // No rising dust from a wet forest floor or an ordinary walk on turf.
    if((!gun&&!road&&speed<2.7)||map.inForest(x,z))return
    const r=hash(seed)
    if(!gun&&r>(road?.77:.22))return
    const p=dust[nextDust]??(dust[nextDust]={})
    p.x=x;p.z=z;p.at=at;p.y=footY(x,z);p.seed=seed
    p.strength=(gun?1.45:clamp(.69+speed*.23,.6,1.39))*(road?1:.4)
    p.duration=1.01+hash(seed+2)*.47+(gun?.45:0)
    nextDust=(nextDust+1)%MAX_DUST
  }

  function move(o,u,time,onPath){
    const dx=u.x-o.x,dz=u.z-o.z,d=hypot(dx,dz),elapsed=time-o.at
    if(d<.001)return
    // Prevent a trail across the map after spawning, teleporting, a network
    // gap or the reappearance of a previously hidden squad.
    if(d<=3&&elapsed<=.55&&elapsed>0){
      const wheels=u.type==='fieldgun'||u.support,stride=wheels?.19:.54
      const speed=min(6.5,d/elapsed)
      let offset=stride-o.travel
      while(offset<=d){
        const t=offset/d,x=o.x+dx*t,z=o.z+dz*t,at=o.at+elapsed*t
        const seed=u.id*157.31+o.count++*3.51
        if(wheels){
          const s=sin(u.angle),c=cos(u.angle),width=u.support?.79:.83,axle=u.support?0:.13
          for(const sign of [-1,1]){
            const a=x+sign*c*width+s*axle,b=z-sign*s*width+c*axle
            press(a,b,.283,147)
            if(o.count%3===0)step(a,b,at,seed+sign,speed,true,onPath)
          }
        }else{
          const side=o.count%2===0?.115:-.115
          const a=x+side*dz/d,b=z-side*dx/d
          press(a,b,.444,155)
          step(a,b,at,seed,speed,false,onPath)
        }
        offset+=stride
      }
      o.travel=stride+d-offset
    }else o.travel=0
    o.x=u.x;o.z=u.z;o.at=time
  }

  function update(game,onPath){
    const time=game.time
    if(time===lastTime)return
    if(time<lastTime)reset()
    lastTime=time
    if(time-decay>=1){
      const loss=3*floor(time-decay)
      decay+=floor(time-decay)
      if(peak){
        if(loss>=peak)tread.fill(0)
        else for(let i=0;i<tread.length;i++)if(tread[i])tread[i]=max(0,tread[i]-loss)
        peak=max(0,peak-loss)
        dirty=true
      }
    }
    frame++
    for(const u of game.units){
      if(u.hp<=0||u.parentId||u.abandoned||!game.canSee(0,u))continue
      let o=walkers.get(u.id)
      if(!o){
        o={x:u.x,z:u.z,travel:0,count:0,at:time}
        walkers.set(u.id,o)
      }else move(o,u,time,onPath)
      o.frame=frame
    }
    for(const [id,o] of walkers)if(o.frame!==frame)walkers.delete(id)
    if(dirty&&time>=upload){
      paths.needsUpdate=true
      dirty=false;upload=time+.12
    }
  }

  function reset(){
    walkers.clear();dust.length=hits.length=0;nextDust=peak=decay=upload=0
    for(let i=0;i<soil.length;i+=4){
      soil[i]=soil[i+1]=0
      soil[i+2]=soil[i+3]=128
    }
    tread.fill(0);damaged=dirty=false
    marks.needsUpdate=paths.needsUpdate=true;lastTime=-1
  }
  return {marks,paths,impact,update,dust,hits,footY,reset,dispose(){marks.dispose();paths.dispose();walkers.clear();dust.length=hits.length=0}}
}
