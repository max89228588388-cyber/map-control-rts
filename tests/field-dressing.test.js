import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Texture,Color} from 'three/webgpu'
import {controlMap,CAPTURE_RADIUS} from '../src/control-map.js'
import {fieldLayout} from '../src/field-layout.js'
import {createFieldDressing} from '../src/field-dressing.js'
import {ControlGame} from '../src/control.js'
import {inBox} from '../src/cover-geometry.js'
import {distance,offset} from '../src/range-tactics.js'

test('both sides get the same supply sites, clear of roads, flags and cover',()=>{
  const map=controlMap(),{sites,roads}=fieldLayout(map)
  const stores=sites.filter(p=>p.team==null)
  assert.equal(stores.length,map.points.length)
  for(const [i,p] of stores.entries()){
    const flag=map.points[i]
    const radius=Math.hypot(p.rx,p.rz)
    assert.equal(p.kind,flag.resource)
    assert.ok(distance(flag,p)>radius+1.5)
    assert.ok(distance(flag,p)+radius<CAPTURE_RADIUS)
    assert.ok(!map.cover.some(c=>inBox(p.x,p.z,c,radius)))
    assert.ok(!roads.some(road=>road.some(([x,z])=>Math.hypot(x-p.x,z-p.z)<radius+1.2)))
    const opposite=stores.find(q=>Math.hypot(q.x+p.x-map.width,q.z+p.z-map.height)<1e-6)
    assert.equal(opposite.kind,p.kind)
    assert.ok(Math.abs(Math.cos(p.yaw-opposite.yaw)+1)<1e-6)
  }
  for(const [i,road] of roads.entries()){
    assert.deepEqual(road[0],map.roads[i][0])
    assert.deepEqual(road.at(-1),map.roads[i].at(-1))
    assert.ok(road.flat().every(Number.isFinite))
  }
})

test('both camps have a clear gate and off-centre tents outside reinforcement positions',()=>{
  const game=new ControlGame({bots:[false,false]}),{sites}=fieldLayout(game.map)
  for(const team of [0,1]){
    const camp=game.camps[team],props=sites.filter(p=>p.team===team)
    assert.equal(props.filter(p=>p.kind==='tent').length,4)
    assert.equal(props.filter(p=>p.kind==='cart').length,2)
    for(const p of props){
      const blocked=q=>{
        const x=p.x-q.x,z=p.z-q.z,c=Math.cos(p.yaw),s=Math.sin(p.yaw)
        return Math.abs(c*x-s*z)<p.rx+.4&&Math.abs(s*x+c*z)<p.rz+.4
      }
      for(const side of [-3,0,3])for(const d of [5.95,9,11,15])
        assert.ok(!blocked(offset(camp,camp.gateAngle,side,d)))
      for(const r of [11,15])for(let i=0;i<6;i++)
        assert.ok(!blocked(offset(camp,camp.gateAngle+i*Math.PI/3,0,r)))
    }
  }
})

test('a visible soldier reveals the space behind canvas without moving or changing the battlefield',()=>{
  const map=controlMap(),layout=fieldLayout(map),scene=new Scene(),camps=[{hp:1},{hp:1}]
  const before=JSON.stringify(map)
  const dressing=createFieldDressing(scene,map,layout,{oak:new Texture()})
  const tents=scene.getObjectByName('scenery:fly')
  for(const m of scene.children){
    assert.ok(m.isInstancedMesh&&m.instanceMatrix.array.every(Number.isFinite))
    assert.ok(m.geometry.attributes.position.array.every(Number.isFinite))
    assert.ok(m.count<=m.instanceMatrix.count)
    assert.ok(!m.userData.rangeCover)
  }
  const weights=tents.geometry.attributes.sceneryVisibility.array
  const at=layout.sites.find(p=>p.kind==='tent'),camera={s:0,c:1,sy:1,cy:0}
  const unit=Object.freeze({x:at.x,z:at.z})
  dressing.update(camera,[unit],camps,.08)
  assert.ok(weights[0]>0&&weights[0]<1)
  assert.equal(weights[2],1)
  dressing.update(camera,[],camps,1)
  assert.ok(weights.every(x=>x===1))
  dressing.update({...camera,sy:.2,cy:.98},[{x:at.x,z:at.z-4}],camps,1)
  assert.ok(weights[0]<.25)
  camps[0].hp=0
  dressing.update(camera,[],camps,1)
  assert.equal(weights[0],0)
  assert.equal(weights[tents.count-1],1)
  assert.equal(JSON.stringify(map),before)
})

test('the guest sees blue tents at the opposite camp, using local team health',()=>{
  const map=controlMap(),layout=fieldLayout(map)
  const scene=new Scene(),dressing=createFieldDressing(scene,map,layout,{oak:new Texture()},1)
  const bars=scene.getObjectByName('scenery:bar'),colors=[]
  const color=new Color()
  for(let i=0;i<bars.count;i++){
    bars.getColorAt(i,color)
    if([0x9d3224,0x2f5188].includes(color.getHex()))colors.push(color.getHex())
  }
  assert.deepEqual(colors,[...Array(8).fill(0x9d3224),...Array(8).fill(0x2f5188)])
  dressing.update({s:0,c:1,sy:1,cy:0},[],[{hp:0},{hp:1}],1)
  const tents=scene.getObjectByName('scenery:fly')
  const weights=tents.geometry.attributes.sceneryVisibility.array
  assert.equal(weights[0],1)
  assert.equal(weights[tents.count-1],0)
})
