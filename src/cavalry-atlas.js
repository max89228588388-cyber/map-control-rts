// Shared by the procedural meshes and tools/bake-cavalry.mjs. The UV origin
// is at the top left of each tile. Extend edge pixels into the mip gutters.
export const tileSize=512, gutter=16, atlasSize=4*tileSize
export const swatches=[
  'coat','mane','fur','leather',
  'blue','red','blueBraid','redBraid',
  'wool','steel','breastplate','gold',
  'wood','skin','hussar','cuirassier'
]
export const tiles=Object.fromEntries(swatches.map((name,i)=>[
  name,{x:(i%4)*tileSize+gutter, y:Math.floor(i/4)*tileSize+gutter}
]))
const span=(tileSize-2*gutter-1)/atlasSize
export function addUV(uv,tile,u,v){
  const {x,y}=tiles[tile]
  uv.push((x+.5)/atlasSize+span*u, 1-(y+.5)/atlasSize-span*v)
}
