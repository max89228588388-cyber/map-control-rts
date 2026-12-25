import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Scene,TextureLoader,Texture,SRGBColorSpace,NoColorSpace} from 'three/webgpu'
import {loadCharacters} from '../src/characters.js'
import {atlasSize,swatches,tileSize,gutter} from '../src/cavalry-atlas.js'
import {makeReviewActors} from '../src/range-review.js'

const roles=['hussar','reiter','cuirassier']
async function actors(t){
  const scene=new Scene(),disposed=[]
  const load=t.mock.method(TextureLoader.prototype,'loadAsync',async href=>{
    const url=new URL(href),data=readFileSync(url)
    assert.equal(data.toString('ascii',8,12),'WEBP')
    assert.equal(data.readUInt32LE(4)+8,data.length)
    const tex=new Texture()
    tex.name=url.pathname.split('/').pop()
    tex.addEventListener('dispose',()=>disposed.push(tex.name))
    return tex
  })
  const rig=await loadCharacters(scene,true,true)
  const visible=()=>scene.getObjectByName('Retinues').children.filter(m=>m.visible)
  t.after(()=>{
    rig.dispose()
    assert.equal(load.mock.callCount(),3)
    assert.deepEqual(disposed.sort(),['albedo','normal','orm'].map(c=>'cavalry-painted-'+c+'.webp'))
  })
  return {scene,rig,visible}
}

function checkTiles(mesh){
  const {position,uv}=mesh.geometry.attributes
  assert.equal(uv.count,position.count)
  const ids=[]
  for(let i=0;i<uv.count;i++){
    const x=uv.getX(i)*atlasSize,y=(1-uv.getY(i))*atlasSize
    for(const n of [x,y]){
      assert.ok(n>=0&&n<atlasSize)
      assert.ok(n%tileSize>=gutter&&n%tileSize<tileSize-gutter)
    }
    ids.push(swatches[Math.floor(y/tileSize)*4+Math.floor(x/tileSize)])
  }
  const index=mesh.geometry.index.array
  for(let i=0;i<index.length;i+=3){
    assert.equal(ids[index[i]],ids[index[i+1]],mesh.name)
    assert.equal(ids[index[i]],ids[index[i+2]],mesh.name)
  }
  return new Set(ids)
}

test('both cavalry LODs share one atlas, keep triangles inside their tiles and retain team embroidery',async t=>{
  const {rig,visible}=await actors(t)
  let material
  for(const scale of [32,12,20])for(const team of [0,1])for(const variant of roles){
    const unit={type:'rider',id:7,variant,team,x:10,z:2,angle:0,anim:'walk',cd:0}
    rig.sync([unit],1,.016,()=>0,scale)
    const meshes=visible()
    assert.ok(meshes.length>=14)
    material??=meshes[0].material
    assert.equal(material.map.colorSpace,SRGBColorSpace)
    assert.equal(material.normalMap.colorSpace,NoColorSpace)
    assert.equal(material.aoMap,material.roughnessMap)
    assert.equal(material.aoMap,material.metalnessMap)
    assert.equal(material.aoMap.colorSpace,NoColorSpace)
    assert.equal(rig.armour.length,variant==='reiter'?1:0)
    const used=new Set()
    for(const mesh of meshes){
      assert.equal(mesh.material,material)
      assert.ok(mesh.name.startsWith(scale<16?'far:':'near:'))
      assert.ok(mesh.instanceMatrix.array.every(Number.isFinite))
      for(const name of checkTiles(mesh))used.add(name)
    }
    for(const tile of ['coat','mane','steel','gold','leather',team?'red':'blue',team?'redBraid':'blueBraid'])
      assert.ok(used.has(tile),variant+' needs '+tile)
    assert.ok(!used.has(team?'blue':'red'))
    assert.equal(used.has('wood'),variant==='reiter')
    assert.equal(used.has('breastplate'),variant==='cuirassier')
    assert.equal(used.has('fur'),variant==='hussar')
  }
})

test('the studio compares matching horse poses and returns to painted cavalry without stale instances',async t=>{
  const {rig,visible,scene}=await actors(t)
  const studio=new Scene()
  rig.attach(studio)
  for(const variant of roles)for(const team of [0,1])for(const mode of ['drill','run']){
    const pair=makeReviewActors({textures:true,team,variant,mode,turn:1,time:2.45})
    assert.deepEqual(pair.map(u=>u.painted),[false,true])
    assert.ok(pair.every(u=>u.type==='rider'&&u.variant===variant&&u.team===team&&!u.look))
    assert.equal(pair[0].rangeLastShot!=null,mode==='drill'&&variant==='reiter')
    rig.sync(pair,2.45,.033,()=>0)
    const meshes=studio.getObjectByName('Retinues').children.filter(m=>m.visible)
    const barrels=meshes.filter(m=>m.name.includes(':barrel:'))
    assert.equal(barrels.length,2)
    assert.notEqual(barrels[0].material,barrels[1].material)
    assert.deepEqual(barrels[0].instanceMatrix.array.slice(0,12),barrels[1].instanceMatrix.array.slice(0,12))
    assert.equal(rig.armour.length,variant==='reiter'?2:0)
  }
  rig.attach(scene)
  assert.equal(studio.children.length,0)
  rig.sync([{id:40,type:'rider',variant:'hussar',team:0,angle:1,x:2,z:2,anim:'idle'}],3,.03,()=>0)
  assert.ok(visible().length>0&&visible().every(mesh=>mesh.material.normalMap))
  assert.equal(rig.armour.length,0)
})
