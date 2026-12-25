import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three/webgpu'
import {uniform} from 'three/tsl'
import {loadFieldMaps,villageSurfaces} from '../src/field-materials.js'
import {farmsteads} from '../src/farmsteads.js'
import {fieldLayout} from '../src/field-layout.js'
import {createFieldDressing} from '../src/field-dressing.js'
import {loadArchitecture} from '../src/architecture.js'
import {controlMap} from '../src/control-map.js'
import {createStandards} from '../src/control-view.js'
import {fieldWorks} from '../src/nature.js'

async function loadMaps(t){
  // Exercise the URLs and the actual packaged files without a browser decoder.
  t.mock.method(T.TextureLoader.prototype,'loadAsync',async url=>{
    const data=readFileSync(new URL(url))
    assert.equal(data.toString('ascii',8,12),'WEBP')
    assert.equal(data.readUInt32LE(4)+8,data.length)
    return new T.Texture()
  })
  return loadFieldMaps()
}

function checkGeometry(mesh){
  const {position,uv}=mesh.geometry.attributes
  assert.equal(uv.count,position.count)
  assert.ok(uv.array.every(Number.isFinite))
  assert.ok(mesh.material.colorNode&&mesh.material.normalNode&&mesh.material.roughnessNode)
}

test('field maps repeat only on continuous surfaces and sample relief in linear space',async t=>{
  const maps=await loadMaps(t)
  assert.equal(Object.keys(maps).length,41)
  for(const [name,texture] of Object.entries(maps)){
    const tile=!/^(standard|flowers|leaves|grass|spruce|rye)/.test(name)
    assert.equal(texture.wrapS,tile?T.RepeatWrapping:T.ClampToEdgeWrapping)
    assert.equal(texture.wrapS,texture.wrapT)
    assert.equal(texture.colorSpace,name.endsWith('-relief')?T.NoColorSpace:T.SRGBColorSpace)
    if(name.endsWith('-relief'))assert.ok(maps[name.slice(0,-7)])
  }
})

test('the village uses all nine material pairs, including the cutaway and the farmyard',async t=>{
  const maps=await loadMaps(t),map=controlMap(),scene=new T.Scene()
  const houses=farmsteads(scene,map,maps),used=new Set()
  for(const [i,root] of scene.children.entries()){
    const surfaces=new Set()
    for(const mesh of root.children){
      checkGeometry(mesh)
      surfaces.add(mesh.userData.surface)
      used.add(mesh.userData.surface)
    }
    const {style}=map.houses[i]
    assert.ok(surfaces.has(style==='mill'||style==='barn'?'shingle':'pantile'))
    assert.ok(surfaces.has({mill:'linen',lodge:'rubble',barn:'boards',farm:'limewash'}[style]))
  }
  houses.update({s:0,c:1},map.houses[0].id,0)
  for(const m of scene.children[0].children.filter(m=>m.material.transparent))checkGeometry(m)
  houses.dispose()
  createFieldDressing(scene,map,fieldLayout(map),maps)
  for(const key of ['well','hay','board','shingles','barrel','fly']){
    const mesh=scene.getObjectByName('scenery:'+key)
    checkGeometry(mesh)
    used.add(mesh.userData.surface)
  }
  assert.deepEqual(used,new Set(villageSurfaces))
})

test('camp surfaces preserve team markings and leave the original building mesh intact',async t=>{
  const maps=await loadMaps(t)
  t.mock.method(globalThis,'fetch',async url=>new Response(readFileSync(url)))
  const make=await loadArchitecture(false,maps),plain=await loadArchitecture()
  for(const side of [0,1]){
    const body=make('hall',side).children[0],base=plain('hall',side).children[0]
    checkGeometry(body)
    const {position,color,surface}=body.geometry.attributes
    assert.deepEqual(position.array,base.geometry.attributes.position.array)
    assert.deepEqual(color.array,base.geometry.attributes.color.array)
    assert.equal(surface.count,position.count)
    const finishes=new Set()
    for(let i=0;i<surface.count;i++){
      const x=surface.getX(i),y=surface.getY(i),z=surface.getZ(i)
      finishes.add(x?'stone':y?'clay':z?'wood':'plain')
    }
    assert.equal(finishes.size,4)
  }
})

test('timber and sod keep the same cover references and have finite UVs',async t=>{
  const maps=await loadMaps(t),map=controlMap()
  for(const spot of map.cover.filter(p=>/^(bank|fence)/.test(p.id))){
    const mesh=fieldWorks(spot,map.groundY,null,maps)
    assert.equal(mesh.children.length,spot.id.startsWith('bank')?1:0)
    mesh.traverse(m=>{
      assert.equal(m.userData.rangeCover,spot)
      checkGeometry(m)
    })
  }
})

test('standards share their geometry while dye and height follow each point independently',async t=>{
  const maps=await loadMaps(t),map=controlMap(),scene=new T.Scene()
  const standards=createStandards(scene,map,maps,uniform(0))
  assert.equal(scene.children.length,map.points.length)
  const flags=scene.children.map(group=>group.children.find(m=>m.geometry instanceof T.PlaneGeometry))
  const game={points:map.points,time:1}
  game.points[1].owner=0
  game.points[2].owner=1
  game.points[2].progress=.5
  standards.update(game)
  assert.equal(flags[0].geometry,flags[1].geometry)
  assert.deepEqual(flags.slice(0,3).map(m=>m.material.color.getHex()),[0xffe8ae,0x285eb4,0xcf3821])
  assert.ok(flags[2].position.y<flags[1].position.y)
  game.points[2].owner=null
  game.points[2].progress=0
  standards.update(game)
  assert.equal(flags[2].position.y,flags[0].position.y)
  assert.ok(flags[2].material.color.equals(flags[0].material.color))
})
