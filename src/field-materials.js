import * as T from 'three/webgpu'
import {mix,normalMap,texture,uv,vec2,vec3} from 'three/tsl'

// Each surface has diffuse detail and a packed tangent normal (RG) / roughness
// (B). Separate repeating samplers keep neighbouring swatches out of the mips.
const surfaces=['oak','bark','granite','meadow','track','earth','masonry','clay','standard']
export const villageSurfaces=['pantile','shingle','limewash','boards','rubble','brick','timber','linen','straw']
const foliage=['leaves','spruce','grass','flowers','rye']
export async function loadFieldMaps(){
  const loader=new T.TextureLoader(),maps={}
  const tiles=[...surfaces,...villageSurfaces]
  const names=[...tiles,...tiles.map(k=>k+'-relief'),...foliage]
  await Promise.all(names.map(async name=>{
    const url=new URL(`../art/field/${name}.webp`,import.meta.url)
    const t=await loader.loadAsync(url.href)
    t.name='field/'+name
    if(!name.endsWith('-relief'))t.colorSpace=T.SRGBColorSpace
    if(!foliage.includes(name)&&!name.startsWith('standard'))t.wrapS=t.wrapT=T.RepeatWrapping
    t.anisotropy=4
    maps[name]=t
  }))
  return maps
}

export function surface(maps,key,coords=uv()){
  return {
    color:texture(maps[key],coords).rgb.mul(1/.36),
    relief:texture(maps[key+'-relief'],coords).rgb
  }
}

export function blendSurfaces(a,b,weight){
  return {color:mix(a.color,b.color,weight),relief:mix(a.relief,b.relief,weight)}
}

export function finishSurface(mat,layer,depth=1){
  mat.colorNode=layer.color
  mat.normalNode=normalMap(vec3(layer.relief.xy,1),vec2(depth))
  mat.roughnessNode=layer.relief.z
  return mat
}
