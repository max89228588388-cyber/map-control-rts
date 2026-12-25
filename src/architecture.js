import * as T from 'three/webgpu'
import { attribute, positionLocal, time, sin, vec3 } from 'three/tsl'
import {blendSurfaces,finishSurface,surface} from './field-materials.js'

const types=['hall','house','farm','barracks','range','stable','smithy','tower','blades','sawmill','field','pasture','dairy','tannery','tailor','joiner','bakery','brewery','tavern','church','market','warehouse']
const angles=[-.215,.261,-.123,.207,-.21,-.19,.224,-.287,0,-.173,-.13,.124,-.211,.167,-.148,.218,-.122,.205,-.113,.176,-.116,-.18]
function chimneyPositions(type,level,rotation) {
  const y=level===3?9.84:8.08
  const anchors={
    bakery:[[1.27,level===3?6.832:5.03,-1.1]],brewery:[[1.51,level===3?6.832:5.03,-1.1]],tavern:[[1.6,level===3?8.66:6.86,-1.1]],
    hall:[[-3.038,y,-1.13],[3.038,y,-1.13]],
    house:[[level===1?.994:1.093,level===1?4.35:6.13,-.583]],
    smithy:[[1.694,level===3?6.61:5.92,-.281]],
    stable:level===3?[[-1.992,6.71,-1.39]]:[],
    barracks:level>1?[[-2.212,7.2,-1.139]]:[]
  }
  return (anchors[type]||[]).map(p=>new T.Vector3(...p).applyEuler(rotation))
}

// A tileable detail layer combining weather stains, mineral grain and tiny flecks.
function weathering() {
  let seed=18351145
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const size=256, px=new Float32Array(size*size)
  for(const n of [4,8,16,32,64,128,256]){
    const src=Float32Array.from({ length:n*n },()=>rand()-.5)
    const get=(x,y)=>src[(x%n)+(y%n)*n]
    for(let i=0;i<px.length;i++){
      const x=(i%size)*n/size,y=(i>>8)*n/size,k=x|0,l=y|0,a=x-k,b=y-l
      px[i]+=((1-b)*((1-a)*get(k,l)+a*get(k+1,l))+b*((1-a)*get(k,l+1)+a*get(k+1,l+1)))*(n===256?42:25)
    }
  }
  const bytes=new Uint8Array(px.length*4)
  for(let i=0;i<px.length;i++){
    const c=T.MathUtils.clamp(218+px[i]-(rand()<.026?97:0),82,255)
    bytes[i*4]=bytes[i*4+1]=bytes[i*4+2]=c
    bytes[i*4+3]=255
  }
  const tex=new T.DataTexture(bytes,size,size)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.anisotropy=4
  tex.magFilter=T.LinearFilter
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.generateMipmaps=true
  tex.needsUpdate=true
  return tex
}

function material(maps) {
  const m=new T.MeshStandardNodeMaterial({
    vertexColors:true,map:maps?null:weathering(),roughness:.89,color:new T.Color().setScalar(1.166)
  })
  if(maps){
    const weights=attribute('surface','vec3')
    let layer={color:vec3(.94),relief:vec3(.5,.5,.81)}
    layer=blendSurfaces(layer,surface(maps,'masonry'),weights.x)
    layer=blendSurfaces(layer,surface(maps,'clay'),weights.y)
    layer=blendSurfaces(layer,surface(maps,'oak'),weights.z)
    finishSurface(m,layer,.8)
  }
  const ripple=attribute('flutter','float').mul(sin(positionLocal.x.mul(4.44).sub(time.mul(5.2))))
  m.positionNode=positionLocal.add(vec3(0,ripple.mul(.087),ripple.mul(.163)))
  return m
}

// RIV1 stores the Blender palette with per-corner occlusion. The channel
// ratios identify each finish even in shadow. Keep heraldry and glass intact.
function hallFace(data,p,n,badge,positions,uv,weights){
  const r=data.getUint8(p+6),g=data.getUint8(p+7)/r,b=data.getUint8(p+8)/r
  const roof=g<.54&&b<.33||b>1.55&&g>1.22
  const wood=!roof&&g<.77&&b<.53
  const stone=g>.8&&g<1&&b>.57
  const weight=badge?[0,0,0]:stone?[.84,0,0]:roof?[0,.94,0]:wood?[0,0,.9]:[0,0,0]
  const first=positions.length/3-n
  // Use the longest edge as the grain direction on posts and diagonal braces.
  let dx=1,dy=0,longest=0
  if(wood)for(let i=0;i<n;i++){
    const a=(first+i)*2,b=(first+(i+1)%n)*2
    const x=uv[b]-uv[a],y=uv[b+1]-uv[a+1],len=Math.hypot(x,y)
    if(len>longest){dx=x/len;dy=y/len;longest=len}
  }
  for(let i=first;i<first+n;i++){
    weights.push(...weight)
    const x=uv[i*2],y=uv[i*2+1]
    uv[i*2]=(x*dx+y*dy)*(wood?1.05:1.75)
    uv[i*2+1]=(y*dx-x*dy)*(wood?2.84:1.75)
  }
}

// RIV1 is written from Blender by tools/architecture.py. Decode each distinct building
// only once for a team. Position, normal and corner colour live in one indexed mesh.
export async function loadArchitecture(winter=false,maps=null) {
  const file=await fetch(new URL('../art/architecture.bin',import.meta.url))
  if (!file.ok) throw new Error('Не удалось загрузить здания')
  const view=new DataView(await file.arrayBuffer()), offsets=[], cache=new Map()
  if(view.getUint32(0)!==0x52495631) throw new Error('Неверный формат моделей')
  for(let p=4;p<view.byteLength;){
    const id=view.getUint8(p++),level=view.getUint8(p++),count=view.getUint32(p,true)
    p+=4
    offsets[id*4+level]={p,count}
    for(let j=0;j<count;j++) p+=5+view.getUint8(p)*9
  }
  const mat=material(maps),frost=new T.Color(0xe4f0ff)
  function geometry(id,team,level) {
    const key=id*4+level+(team?128:0)
    if(cache.has(key)) return cache.get(key)
    let {p,count}=offsets[id*4+level]
    const positions=[],colors=[],normals=[],uv=[],flutter=[],indices=[],weights=[]
    const c=new T.Color()
    for(let j=0;j<count;j++){
      const n=view.getUint8(p++),nx=view.getInt8(p++)/127,ny=view.getInt8(p++)/127,nz=view.getInt8(p++)/127
      const mask=view.getUint8(p++),badge=mask&3
      if((badge===2&&team)||(badge===3&&!team)){ p+=9*n;continue }
      const start=positions.length/3, a=Math.abs(nx),b=Math.abs(ny),d=Math.abs(nz)
      for(let i=0;i<n;i++,p+=9){
        const x=view.getInt16(p,true)/2048,y=view.getInt16(p+2,true)/2048,z=view.getInt16(p+4,true)/2048
        const r=view.getUint8(p+6),g=view.getUint8(p+7),blue=view.getUint8(p+8)
        if(team&&badge===1)c.setRGB(Math.min(1,blue/225),r/271,g/322,T.SRGBColorSpace)
        else c.setRGB(r/255,g/255,blue/255,T.SRGBColorSpace)
        if(winter&&ny>.36&&id!==8&&!badge){
          const drift=.6+.19*Math.sin(x*2+z)+.17*Math.sin(z*3+y*2)
          const exposure=T.MathUtils.clamp((ny-.36)*2.8,0,1)
          c.lerp(frost,exposure*drift*(y>2?.96:.44))
        }
        positions.push(x,y,z)
        normals.push(nx,ny,nz)
        colors.push(c.r,c.g,c.b)
        uv.push((a>b&&a>d?z:x)*.485,(b>d&&b>a?z:y)*.485)
        const mast=mask>>2
        flutter.push(mast?T.MathUtils.clamp((x-(mast-32)/8)*.77,0,1):0)
        if(i>1) indices.push(start,start+i-1,start+i)
      }
      if(maps)hallFace(view,p-9*n,n,badge,positions,uv,weights)
    }
    const geo=new T.BufferGeometry()
    if(maps)geo.setAttribute('surface',new T.Float32BufferAttribute(weights,3))
    for(const [name,arr,size] of [['position',positions,3],['normal',normals,3],['color',colors,3],['uv',uv,2],['flutter',flutter,1]])
      geo.setAttribute(name,new T.Float32BufferAttribute(arr,size))
    geo.setIndex(indices)
    geo.computeBoundingSphere()
    cache.set(key,geo)
    return geo
  }
  return function makeBuilding(type,team=0,level=1){
    const root=new T.Group(), id=types.indexOf(type)
    level=T.MathUtils.clamp(Math.floor(level),1,3)
    const mesh=(k)=>{
      const m=new T.Mesh(geometry(k,team,level),mat)
      m.receiveShadow=m.castShadow=true
      m.name=types[k]
      return m
    }
    const body=mesh(id)
    root.add(body)
    body.rotation.y=angles[id]
    root.userData.chimneys=chimneyPositions(type,level,body.rotation)
    if(type==='farm'){
      const sails=mesh(8)
      body.add(sails)
      sails.position.set(-1.175,3.97,1.45)
      sails.rotation.z=.694
      root.userData.update=(seconds)=>{ sails.rotation.z=.694+seconds*.61 }
    }
    return root
  }
}
