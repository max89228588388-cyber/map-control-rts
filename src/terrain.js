import * as T from 'three/webgpu'
import {float, vec2, vec3, vec4, color, texture, uniform, positionWorld, positionView, positionLocal, output, mix, smoothstep, sin, uv, normalView, normalize} from 'three/tsl'
import {fogMemory} from './control-vision.js'
import {rng, clamp, smooth} from './map.js'
import {blendSurfaces,finishSurface,surface} from './field-materials.js'
import {fieldLayout} from './field-layout.js'
import {createFieldTraces,RIM_HEIGHT,PIT_DEPTH} from './field-traces.js'
import {cropland,wearMask,groundShadows,wheelRuts} from './field-ground.js'
const {cos, sin:S, PI, floor, abs, sqrt}=Math, tau=2*PI
export function canvas(w,h=w){
  const c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d',{willReadFrequently:true})
}
function paint(ctx, repeat=false, srgb=true){
  const tex=new T.CanvasTexture(ctx.canvas)
  if(repeat)tex.wrapS=tex.wrapT=T.RepeatWrapping
  if(srgb)tex.colorSpace=T.SRGBColorSpace
  tex.anisotropy=4;return tex
}
function spot(ctx,x,y,r,color,outer='rgba(0,0,0,0)'){
  const grad=ctx.createRadialGradient(x,y,0,x,y,r)
  grad.addColorStop(0,color);grad.addColorStop(1,outer)
  ctx.fillStyle=grad;ctx.fillRect(x-r,y-r,2*r,2*r)
}
function noiseTable(rand){
  const v=Float32Array.from({length:65536},()=>rand()-.5)
  return function noise(x,z){
    let u=floor(x),k=floor(z),a=x-u,b=z-k
    a*=a*(3-2*a);b*=b*(3-2*b)
    const i=u&255,j=(u+1)&255,m=(k&255)<<8,n=((k+1)&255)<<8
    return (v[m+i]*(1-a)+v[m+j]*a)*(1-b)+(v[n+i]*(1-a)+v[n+j]*a)*b
  }
}
function noiseMap(rand){
  const N=256, ctx=canvas(N),im=ctx.createImageData(N,N),d=im.data,f=noiseTable(rand)
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    const u=i/N,v=j/N,k=(j*N+i)*4
    let s=0
    // periodic fractal texture
    for(let b=4;b<=256;b*=2){
      const x=u*b,y=v*b
      s+=((f(x,y)*(1-u)+f(x-b,y)*u)*(1-v)+(f(x,y-b)*(1-u)+f(x-b,y-b)*u)*v)*Math.pow(4/b,.61)
    }
    d[k]=128+181*s;d[k+1]=rand()*255;d[k+2]=128+f(256*u,256*v)*255;d[k+3]=255
  }
  ctx.putImageData(im,0,0);return paint(ctx,true,false)
}
function meadows(map,rand,maps,field,traces){
  const [red,green,blue,dr,dg,db]=map.region?.grass??(field?[86,105,69,33,17,6]:[83,108,59,48,21,5])
  const N=2048,ctx=canvas(N),K=N/(map.width+80),Z=N/(map.height+100), f=noiseTable(rand)
  ctx.scale(K,Z);ctx.translate(40,50)
  ctx.lineWidth=field?2.85:2.2;ctx.strokeStyle='#fff';ctx.lineCap=ctx.lineJoin='round'
  ctx.shadowColor='#fff';ctx.shadowBlur=field?14:9
  for(const path of map.roads){
    ctx.beginPath();ctx.moveTo(...path[0])
    for(let i=1;i<path.length-1;i++){
      const [x,z]=path[i],[u,w]=path[i+1]
      ctx.quadraticCurveTo(x,z,(x+u)/2,(z+w)/2)
    }
    ctx.lineTo(...path.at(-1));ctx.globalAlpha=.87;ctx.stroke()
  }
  ctx.shadowBlur=0;ctx.globalAlpha=1
  for(const b of map.buildings)spot(ctx,b.x,b.z,b.radius*1.65,'#fff','rgba(255,255,255,0)')
  for(const n of map.nodes)spot(ctx,n.x,n.z,n.type==='wood'?2.35:2,'rgba(0,255,0,0.88)','rgba(0,255,0,0)')
  if(field)wearMask(ctx,map,field.sites,spot)
  // R controls turf vs. road. G blends in leaf litter and exposed earth.
  const im=ctx.getImageData(0,0,N,N), d=im.data, stride=field?2:1, paths=new Uint8Array(N*N*stride)
  for(let j=0;j<N;j++){
    const z=j/Z-50, rx=map.river(z), rw=map.halfWidth(z)
    for(let i=0;i<N;i++){
      const x=i/K-40,k=(j*N+i)*4, a=d[k+3]/255
      const n=f(x*.16,z*.16),m=f(x*.67,z*.67),s=f(x*2.7,z*2.7)
      const details=rand()-.5,bank=abs(x-rx)-rw
      const forest=d[k+1]*a/255*(1-d[k]/255)
      const bare=d[k]*a/255
      const road=field?smooth(-.09,1.08,bare+(n*.48+m*.37+s*.23+details*.22)*Math.min(1,bare*4.25))
        :smooth(.04,1.04,bare+m*.37+s*.37+details*.21)
      const beach=1-smooth(.25,2.4,bank+n*.85+s*.45)
      const path=Math.max(road,beach),index=(j*N+i)*stride
      paths[index]=path*255
      const dark=1-.46*forest-.33*smooth(0,1.3,-bank)
      const edge=smooth(0,6,Math.max(-x,-z,x-map.width,z-map.height)+m*3)
      const rgb=(grass,sand,cliff)=>((grass*(1-path)+sand*path)*(1-edge)+cliff*edge)*dark
      let moss,light,age=0,yellow=0,dry=0
      const patch=f(x*.045,z*.045)
      if(field){
        // Large colour masses stay distinct at tactical zoom. Smaller scales
        // break up the edges of dry grass and the old plough furrows.
        const broad=f(x*.034+7.3,z*.029-1.2),fieldTone=f(x*.068+70,z*.052+10),drift=f(x*.11-7,z*.09-6)
        moss=smooth(-.23,.42,n*.52+m*.29+s*.13+patch*.65)
        light=n*12+m*16+s*19+details*19+broad*28+fieldTone*18
        yellow=smooth(.075,.395,broad*.53+fieldTone*.63+drift*.47+n*.26+m*.21)
        dry=smooth(.095,.39,-broad*.53+drift*.76-m*.28+s*.26)
        const furrow=S(x*3.79+z*2.33+S(z*.21)*.55+n*.77)
        age=yellow*9+smooth(.06,.325,fieldTone+broad*.31+drift*.18)*furrow*5.3-dry*4
        paths[index+1]=Math.min(1,forest*.89+edge+dry*.24+4*path*(1-path)*.41)*255
      }else{
        moss=smooth(-.23,.42,n+m*.56+s*.19+patch*.95)
        light=n*21+m*23+s*26+details*26
      }
      const gravel=light+19*details+19*m
      const dirt=1-abs(road-.78)*(field?.30:.45)
      d[k]=rgb(red+dr*moss+light+yellow*33+dry*20+age,(field?155:162)*dirt+gravel+17*beach,104+gravel)
      d[k+1]=rgb(green+dg*moss+light+yellow*14-dry*7+age,(field?128:122)*dirt+gravel+20*beach,103+gravel)
      d[k+2]=rgb(blue+db*moss+light*(field?.64:.69)+yellow*.8-dry*6+age,(field?98:87)*dirt+gravel+24*beach,87+gravel)
      d[k+3]=255
    }
  }
  if(field)cropland(map,im,paths,K,Z,f)
  ctx.putImageData(im,0,0)
  for(let i=0;i<47000;i++){
    const x=rand()*(map.width+4)-2,z=rand()*(map.height+4)-2
    if(paths[(floor((z+50)*Z)*N+floor((x+40)*K))*stride]<80)continue
    ctx.fillStyle=rand()<.52?'#482d1e55':'#f6dfb890'
    ctx.beginPath();ctx.ellipse(x,z,.09+rand()*.12,.04+rand()*.08,rand()*3,0,tau);ctx.fill()
  }
  // Broken cart tracks follow the actual map splines. Double strokes make
  // a shallow bank on each side of the wheel rut instead of a solid line.
  const scattered=rng(413+map.mission)
  if(field)wheelRuts(ctx,field.roads,f)
  else{
    ctx.save()
    for(const path of map.roads){
      for(const side of [-1,1]){
        const points=path.map(([x,z],i)=>{
          const a=path[Math.max(0,i-1)],b=path[Math.min(path.length-1,i+1)]
          const dx=b[0]-a[0],dz=b[1]-a[1],f=side*.51/Math.max(.01,Math.hypot(dx,dz))
          return [x+dz*f,z-dx*f]
        })
        for(const [w,col,dz] of [[.23,'#512f1b27',0],[.083,'#ffd59554',.12],[.095,'#40231136',-.02]]){
          ctx.beginPath();ctx.moveTo(points[0][0],points[0][1]+dz)
          for(let i=1;i<points.length-1;i++){
            const [x,z]=points[i],[u,v]=points[i+1]
            ctx.quadraticCurveTo(x,z+dz,(x+u)/2,(z+v)/2+dz)
          }
          ctx.lineTo(...points.at(-1));ctx.strokeStyle=col;ctx.lineWidth=w;ctx.stroke()
        }
      }
    }
    ctx.restore()
  }
  if(field)groundShadows(ctx,map,field.sites,spot)
  // Windblown leaves and cool leaf litter collect beyond the roots.
  for(const n of map.nodes)if(n.type==='wood'){
    for(let i=0;i<38;i++){
      const a=scattered()*tau,r=.5+scattered()*2.75
      const x=n.x+r*cos(a),z=n.z+r*S(a)
      ctx.fillStyle=['#4229166b','#bc792778','#edb95189','#aa652067'][i%4]
      ctx.beginPath();ctx.ellipse(x,z,.075+scattered()*.096,.047,a+r,0,tau);ctx.fill()
    }
  }
  const geo=new T.PlaneGeometry(map.width+80,map.height+100,map.control?448:320,map.control?416:320);geo.rotateX(-PI/2);geo.translate(map.width/2,0,map.height/2)
  const p=geo.attributes.position
  for(let i=0;i<p.count;i++)p.setY(i,map.ground(p.getX(i),p.getZ(i)))
  geo.computeVertexNormals()
  const grain=canvas(512),img=grain.createImageData(512,512)
  for(let i=0;i<img.data.length;i+=4){
    const x=(i/4)%512,y=floor(i/2048)
    const a=217+rand()*32+f(x/16,y/16)*24
    img.data.set([a,a,a,255],i)
  }
  grain.putImageData(img,0,0)
  for(let i=0;i<2670;i++){
    const x=rand()*512,y=rand()*512,r=.55+rand()**2*3.1,a=rand()*PI
    for(const [shift,col] of [[.96,'#3b3b3b63'],[0,'#ffffff8e']]){
      grain.fillStyle=col;grain.beginPath();grain.ellipse(x+shift,y+shift,r,r*.49,a,0,tau);grain.fill()
    }
  }
  const mat=new T.MeshStandardNodeMaterial({roughness:.96})
  const noise=paint(grain,true,false)
  const micro=texture(noise,positionWorld.xz.mul(.085))
  const rock=texture(noise,positionWorld.zx.mul(.157))
  const soil=paint(ctx)
  let trackMask,groundTint=texture(soil,uv()).rgb.mul(micro.r.mul(1.15).add(rock.r.mul(.46)).sub(.44))
  if(field){
    // The path mask shares the painted road splines and their ragged edges.
    // Work in metres so the blades and the pebbles retain scale on any map.
    trackMask=new T.DataTexture(paths,N,N,T.RGFormat)
    trackMask.flipY=true
    trackMask.generateMipmaps=true
    trackMask.needsUpdate=true
    trackMask.minFilter=T.LinearMipmapLinearFilter
    trackMask.magFilter=T.LinearFilter
    const p=positionWorld.xz.mul(vec2(1,-1))
    const warp=vec2(sin(p.x.mul(.54).sub(p.y.mul(.46))),sin(p.y.mul(.67).add(p.x.mul(.31)))).mul(.21)
    const turf=surface(maps,'meadow',p.add(warp).mul(.43))
    const road=surface(maps,'track',p.sub(warp).mul(.36))
    const earth=surface(maps,'earth',p.add(warp).mul(.51))
    const weights=texture(trackMask,uv()).rg
    const mask=smoothstep(.13,.84,weights.r.add(turf.color.g.sub(1).mul(.19)))
    const soilMix=smoothstep(.04,.94,weights.g.add(earth.color.r.sub(1).mul(.12)))
    // The mesh is already in world metres. The separate render displacement
    // doesn't move any gameplay height samples or the tactical nav grid.
    const extent=vec2(map.width,map.height)
    const offset=texture(traces.marks,positionLocal.xz.div(extent)).level(0)
    mat.positionNode=positionLocal.add(vec3(0,offset.g.mul(RIM_HEIGHT).sub(offset.r.mul(PIT_DEPTH)),0))
    const st=positionWorld.xz.div(extent)
    const scar=texture(traces.marks,st)
    const worn=texture(traces.paths,st).r
    const ash=scar.r,lip=scar.g
    const burn=smoothstep(.016,.59,ash.add(lip.mul(.86)))
    const earthMix=soilMix.max(burn).max(worn.mul(.76))
    const ground=blendSurfaces(blendSurfaces(turf,road,mask),earth,earthMix)
    ground.relief=vec3(ground.relief.xy.add(scar.ba.sub(128/255)),ground.relief.z)
    finishSurface(mat,ground,.90)
    const tint=mix(mix(vec3(.89,.93,.86),vec3(1,.96,.925),mask),vec3(1.14,.91,.81),soilMix)
    groundTint=groundTint.mul(tint).mul(mix(vec3(1),ground.color,.69))
    const flattened=mix(vec3(.81,.69,.43),vec3(.48,.42,.36),mask)
    groundTint=groundTint.mul(mix(vec3(1),flattened,worn))
    const dirt=mix(vec3(.128,.071,.035),vec3(.268,.155,.081),lip)
    const charred=mix(dirt,vec3(.048,.031,.022),smoothstep(.06,.96,ash))
    groundTint=mix(groundTint,charred.mul(earth.color).mul(micro.r),burn)
  }else mat.normalNode=normalize(normalView.add(vec3(micro.r.sub(.9).mul(.56),rock.r.sub(.9).mul(.54),0)))
  // Height tint plus the ordinary sun shades the low grassy hill, so it reads
  // as actual terrain rather than a flat marker under the overhead camera.
  const hill=smoothstep(.32,4.95,positionWorld.y)
  const elevation=field?mix(vec3(.92,.96,1),vec3(1.27,1.09,.84),hill):mix(vec3(.94,.99,.99),vec3(1.16,1.10,.91),hill)
  mat.colorNode=map.relief?groundTint.mul(elevation):groundTint
  const mesh=new T.Mesh(geo,mat);mesh.receiveShadow=true
  const onPath=(x,z)=>paths[(floor((z+50)*Z)*N+floor((x+40)*K))*stride]>85
  return {mesh,onPath,ctx,noise,soil,trackMask}
}

// Fog of war, altitude haze, moving patches of light. Three compiles the node
// expressions to WGSL for WebGPU, or GLSL on the WebGL 2 fallback.
export function atmosphere(scene,clouds,clock,{width=160,height=140,control=false,practice=false}={}){
  const mask=canvas(width*2,height*2),t=paint(mask,false,false)
  t.flipY=false;t.generateMipmaps=false;t.minFilter=T.LinearFilter;t.anisotropy=1
  const p=positionWorld.xz,vis=texture(t,p.div(vec2(width,height))).r
  const cloud=texture(clouds,p.mul(.009).add(clock.mul(vec2(.003,.0015)))).r
  const eyeDepth=uniform(108),lowView=uniform(0)
  const far=positionView.z.negate().sub(control?eyeDepth:108)
  const outside=smoothstep(0,17,p.x.negate().max(p.y.negate()).max(p.x.sub(width)).max(p.y.sub(height)))
  const finalLight=output.rgb.mul(mix(.68,1.1,smoothstep(.22,.74,cloud)))
  const shaded=mix(finalLight.mul(vec3(.29,.375,.52)).add(vec3(.021,.036,.055)),finalLight,vis)
  const haze=control?mix(smoothstep(13,115,far).mul(.145),smoothstep(13,172,far).mul(.87),lowView)
    :smoothstep(2,54,far).mul(.29)
  const mist=haze.add(outside.mul(.65)).min(.95)
  scene.fogNode=vec4(mix(shaded,color(control?0xa9bdca:0xb7c5c2),mist),output.a)
  // The low camera sees past the last ridge. Project the same drifting
  // cloud field that shades the ground onto the sky above the horizon.
  let sky
  if(control){
    const mat=new T.MeshBasicNodeMaterial({side:T.BackSide,depthWrite:false,fog:false})
    const dir=normalize(positionLocal),height=dir.y.max(0)
    const uvSky=dir.xz.div(height.add(.09)).mul(.11).add(clock.mul(vec2(.003,.0015)))
    const vapor=texture(clouds,uvSky).r.mul(.78).add(texture(clouds,uvSky.mul(3.2)).r.mul(.22))
    const wisps=smoothstep(.48,.76,vapor).mul(smoothstep(.02,.16,height))
    const horizon=mix(color(0xe8debf),color(0x6596bb),smoothstep(0,.42,height).pow(.55))
    mat.colorNode=mix(horizon,color(0xfff4dd),wisps.mul(.82))
    sky=new T.Mesh(new T.SphereGeometry(425,40,20),mat)
    sky.renderOrder=-10;sky.visible=false;scene.add(sky)
  }
  if(practice){
    mask.fillStyle='#fff'
    mask.fillRect(0,0,width*2,height*2)
    t.needsUpdate=true
    return {reveal(){},mask,t,sky,eyeDepth,lowView}
  }
  const memory=control?fogMemory({width,height}):null
  const coarse=control?canvas(memory.w,memory.h):null
  const veil=control?canvas(memory.w,memory.h):null
  const gray=coarse?.createImageData(memory.w,memory.h),shade=veil?.createImageData(memory.w,memory.h)
  function reveal(entities){
    if(control){
      const cells=memory.update(entities)
      for(let i=0;i<cells.length;i++){
        const k=i*4,v=cells[i],w=memory.w
        // Soften the edge of sight without changing any detection tests.
        const edge=i<w||i>=cells.length-w||i%w===0||i%w===w-1
        const light=edge?v:(v*4+cells[i-1]+cells[i+1]+cells[i-w]+cells[i+w])/8
        gray.data[k]=gray.data[k+1]=gray.data[k+2]=light
        gray.data[k+3]=255
        shade.data[k]=7;shade.data[k+1]=16;shade.data[k+2]=32
        shade.data[k+3]=v===255?0:v?83:148
      }
      coarse.putImageData(gray,0,0)
      veil.putImageData(shade,0,0)
      mask.imageSmoothingEnabled=true
      mask.drawImage(coarse.canvas,0,0,width*2,height*2)
      t.needsUpdate=true
      return
    }
    mask.fillStyle='#000';mask.fillRect(0,0,width*2,height*2)
    mask.globalCompositeOperation='lighten'
    for(const b of entities)if(b.team===0){
      const radius=vision(b)*2
      const x=b.x*2,z=b.z*2
      const g=mask.createRadialGradient(x,z,radius*.68,x,z,radius*1.2)
      g.addColorStop(0,'white');g.addColorStop(.47,'#dcdcdc');g.addColorStop(1,'#000')
      mask.fillStyle=g;mask.fillRect(x-radius*1.3,z-radius*1.3,radius*2.6,radius*2.6)
    }
    mask.globalCompositeOperation='source-over';t.needsUpdate=true
  }
  return {reveal,mask,t,sky,eyeDepth,lowView,veil:veil?.canvas}
}
export const vision=b=>b.type==='hall'?28:b.type==='tower'?26:b.type==='rider'?23:b.kind==='building'?18:16

function riverSurface(map,tex,clock){
  const geo=new T.PlaneGeometry(240,240,1,1)
  geo.rotateX(-PI/2);geo.translate(80,-.93,70)
  const mat=new T.MeshStandardNodeMaterial({roughness:.28,metalness:.1})
  const p=positionWorld.xz,flow=clock.mul(vec2(.008,-.064))
  const current=texture(tex,p.mul(vec2(.32,.145)).add(flow)).r
  const ripple=texture(tex,p.mul(vec2(.24,.65)).add(flow.mul(.53)).add(current.mul(.12))).r
  const ref=texture(tex,p.mul(.027).add(ripple.mul(.04))).r
  const light=sin(p.x.mul(4).add(p.y.mul(14)).add(current.mul(7)).add(clock.mul(2))).mul(.5).add(.5)
  const spec=smoothstep(.715,.96,ripple.mul(.83).add(light.mul(.21))).mul(.87)
  mat.colorNode=mix(color(map.region?.water[0]??0x0d373b),color(map.region?.water[1]??0x4c8387),ref.mul(.75).add(current.mul(.24))).mul(ripple.mul(.5).add(.8))
  mat.emissiveNode=color(0xc9e6d9).mul(spec.add(ref.mul(.08)))
  mat.normalNode=normalize(normalView.add(vec3(current.sub(.5).mul(.36),ripple.sub(.5).mul(.43),0)))
  const mesh=new T.Mesh(geo,mat);mesh.receiveShadow=true
  return mesh
}

export function land(scene,map,maps){
  const rand=rng(4843+map.mission),tex=noiseMap(rand),clock=uniform(0)
  const visionMask=atmosphere(scene,tex,clock,map)
  const field=map.control&&maps?fieldLayout(map):null
  const traces=field?createFieldTraces(map):null
  const {mesh,onPath,ctx,noise,soil,trackMask}=meadows(map,rand,maps,field,traces)
  scene.add(mesh)
  if(!map.control)scene.add(riverSurface(map,tex,clock))
  return {clock,noise,soil,trackMask,maps,field,traces,...visionMask,onPath,base:ctx.canvas,tex}
}
