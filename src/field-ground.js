import {rng} from './map.js'
import {coverAlong,coverPoint,coverSide} from './cover-geometry.js'

const {sin,cos,PI}=Math
const tau=2*PI

// Paint each plot only inside its own bounding square. Keep the track and
// forest masks intact where a lane or an oak interrupts a crop.
export function cropland(map,image,mask,kx,kz,noise){
  const {width,data}=image
  for(const p of map.fields){
    const r=Math.hypot(p.w,p.d)/2+1
    const rye=p.crop==='rye',soil=p.crop==='plough'
    const tint=rye?[204,157,61]:soil?[119,80,50]:[184,144,83]
    for(let j=Math.floor((p.z-r+50)*kz);j<(p.z+r+50)*kz;j++)
      for(let i=Math.floor((p.x-r+40)*kx);i<(p.x+r+40)*kx;i++){
        const x=i/kx-40,z=j/kz-50,index=i+j*width
        if(mask[2*index]>95)continue
        const u=coverSide(p,x,z),v=coverAlong(p,x,z)
        const edge=Math.min(p.w/2-Math.abs(u),p.d/2-Math.abs(v+u*.046))
        if(edge<-.65)continue
        const ragged=noise(x*.61,z*.61),wear=1-mask[2*index]/99
        const blend=Math.max(0,Math.min(1,(edge+ragged*1.42)*.89+.39))*wear
        if(!blend)continue
        const row=sin((u+.17*sin(.22*v)+ragged*.17)*(soil?6.2:4.7))
        const straw=noise(x*3,z*3)*25+ragged*22+noise(x*.14,z*.14)*35
        const pigment=(row+(rye?.6:.3)*sin(u*1.1))*13+straw
        for(let c=0;c<3;c++){
          const l=index*4+c
          data[l]+=(tint[c]+pigment+.37*(data[l]-110)-data[l])*blend*.86
        }
        if(soil)mask[2*index+1]=Math.max(mask[2*index+1],blend*215)
      }
  }
}

// The white channel marks bare ground. Green is the forest floor. All the
// large marks are baked once, in the same world coordinates as the scenery.
export function wearMask(ctx,map,sites,spot){
  const random=rng(46362)
  function patch(p,r){
    spot(ctx,p.x,p.z,r,'#fffc','#fff0')
    for(let i=0;i<40;i++){
      const a=random()*tau,d=random()*r*.84
      spot(ctx,p.x+cos(a)*d,p.z+sin(a)*d,.55+random()*r*.34,'#fff8','#fff0')
    }
  }
  for(const q of map.points)patch(q,4.25)
  for(const b of map.buildings)patch(b,10.4)
  for(const b of map.houses){
    patch(b,b.d*.61)
    for(const side of [-1,1])patch(coverPoint(b,side*(b.w/2+1)),3.72)
  }
  for(const p of sites)patch(p,Math.max(p.rx,p.rz)+1.15)
  for(const c of map.cover)for(let i=0;i<38;i++){
    const p=coverPoint(c,(random()-.5)*(c.w+.83),c.d*(random()-.5))
    spot(ctx,p.x,p.z,.64+random()*1.74,'#fff7','#fff0')
  }
  for(const q of map.nodes)spot(ctx,q.x,q.z,4.8,'#00ff00ba','#00ff0000')
}

// Use the same wandering axle for both wheels. Vary depth and breaks by
// distance travelled so the ruts peter out instead of repeating a dash pattern.
export function wheelRuts(ctx,roads,noise){
  const random=rng(1109)
  ctx.save()
  ctx.lineCap='round'
  for(const road of roads){
    const phase=random()*tau
    let distance=0
    const track=road.map(([x,z],i)=>{
      const a=road[Math.max(i-1,0)],b=road[Math.min(i+1,road.length-1)]
      const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz)||1
      distance+=Math.hypot(x-a[0],z-a[1])
      const bend=.19*sin(distance*.26+phase)+noise(x*.3,z*.3)*.13
      const wear=.54+noise(x*.25+phase,z*.3)*1.5+noise(x*.84,z*.72)*.51
      return {x,z,dx:dx/len,dz:dz/len,bend,wear}
    })
    for(const side of [-1,1]){
      let last
      for(const {x,z,dx,dz,bend,wear} of track){
        const shift=side*.53+bend+(random()-.5)*.05
        const u=x+dz*shift,v=z-dx*shift
        if(last&&wear>.035){
          ctx.globalAlpha=Math.min(1,wear*(.8+random()*.48))
          for(const [w,color,off] of [[.46,'#5236244d',0],[.165,'#fbd39394',.18],[.185,'#402713ae',0]]){
            ctx.beginPath();ctx.moveTo(last.x,last.z+off);ctx.lineTo(u,v+off)
            ctx.lineWidth=w;ctx.strokeStyle=color;ctx.stroke()
          }
        }
        last={x:u,z:v}
      }
    }
  }
  ctx.restore()
}

export function groundShadows(ctx,map,sites,spot){
  const random=rng(9032)
  function scatter(p,r,count){
    for(let i=0;i<count;i++){
      const a=random()*tau,d=random()*r
      spot(ctx,p.x+cos(a)*d,p.z+sin(a)*d,.44+random()*.72,'#3422175e','#664e3500')
    }
  }
  for(const o of map.nodes){
    spot(ctx,o.x,o.z,4.1,'#18201c75','#101e1b00')
    for(let i=0;i<3;i++)spot(ctx,o.x+(random()-.5)*4,o.z+(random()-.5)*4,1+2.3*random(),'#3c261e54','#251e1000')
  }
  for(const p of map.points){
    scatter(p,3.2,30)
    spot(ctx,p.x,p.z,1.8,'#513a22b0','#68452800')
  }
  for(const b of map.buildings){
    spot(ctx,b.x,b.z,9.6,'#29180cc9','#150e0700')
    scatter(b,7,38)
  }
  for(const p of sites){
    ctx.save()
    ctx.translate(p.x,p.z)
    ctx.rotate(-p.yaw)
    ctx.scale(p.rx+.6,p.rz+.6)
    spot(ctx,0,0,1.35,'#180f08c0','#3d251300')
    ctx.restore()
  }
  for(const b of map.houses){
    ctx.save()
    ctx.translate(b.x,b.z)
    ctx.rotate(Math.atan2(b.nz,b.nx))
    ctx.scale(b.w*.65,b.d*.65)
    spot(ctx,0,0,1.5,'#201407eb','#28190600')
    ctx.restore()
  }
  for(const c of map.cover)for(let j=-8;j<=8;j++){
    const p=coverPoint(c,0,j*c.d/17)
    spot(ctx,p.x,p.z,1.56,'#271b1488','#1f1e0900')
    spot(ctx,p.x,p.z,c.id.startsWith('fence')?.62:c.w*.68,'#33210d5b','#38271b00')
  }
}
