import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Matrix4,OrthographicCamera,Scene,Vector3} from 'three/webgpu'
import {createFieldTraces} from '../src/field-traces.js'
import {createVolleyFX} from '../src/volley-fx.js'

const map={width:40,height:32,groundY:(x,z)=>.04*x+.03*z,inForest:()=>false}
const road=()=>true
const shell={x:10,z:13,type:'gunImpact',duration:3.4,at:0}

test('the bowl, rim and scorch survive an off-screen bombardment without changing gameplay heights',()=>{
  const t=createFieldTraces(map)
  assert.equal(t.footY(10,13),map.groundY(10,13))
  t.impact(shell,0)
  const centre=t.footY(10,13)
  assert.ok(centre<map.groundY(10,13)-.06)
  assert.ok(t.footY(11.4,13)>map.groundY(11.4,13))
  t.impact({...shell,type:'grenadeImpact',x:23},0)
  assert.ok(t.footY(23,13)<map.groundY(23,13))
  assert.equal(t.footY(24.9,13),map.groundY(24.9,13))
  for(let i=0;i<120;i++)t.impact({...shell,x:31,z:9+i%13},i)
  t.impact({...shell,x:0,z:0},132)
  t.impact({...shell,x:40,z:32},133)
  assert.equal(t.hits.length,32)
  assert.equal(t.footY(10,13),centre)
  assert.equal(map.groundY(10,13),.79)
  t.reset()
  assert.equal(t.footY(10,13),map.groundY(10,13))
  assert.equal(t.hits.length,0)
  t.dispose()
})

function walker(type='musketeer',visible=true,terrain=map){
  const t=createFieldTraces(terrain)
  const u={x:8,z:3,angle:0,hp:80,id:4,type}
  const g={time:0,units:[u],canSee:()=>visible}
  function go(time,z,seen=true){
    g.time=time;u.z=z;visible=seen;t.update(g,road)
  }
  t.update(g,road)
  return {t,u,g,go}
}

test('motion, not repeated render frames, presses the meadow and raises dust. Grass recovers over time',()=>{
  const {t,go}=walker()
  for(let i=1;i<=35;i++)go(i*.1,3+i*.32)
  const p=t.paths.image.data
  assert.ok(p.some(v=>v>0))
  assert.ok(t.dust.length>0)
  const before=p.slice(),count=t.dust.length
  for(let i=0;i<150;i++)go(3.5,14.2)
  assert.deepEqual(p,before)
  assert.equal(t.dust.length,count)
  go(103,14.2)
  assert.ok(!p.some(Boolean))
  t.dispose()
})

test('field gun wheels leave two separate marks, matching the axle. Repeated movement is bounded',()=>{
  const {t,go}=walker('fieldgun')
  for(let i=1;i<=900;i++)go(i*.1,3+Math.abs((i%120)-60)*.22)
  const {width,height,data}=t.paths.image
  const value=x=>data[Math.floor(9*height/map.height)*width+Math.floor(x*width/map.width)]
  assert.ok(value(8-.83)>0&&value(8+.83)>0)
  assert.equal(value(8),0)
  assert.equal(t.dust.length,288)
  t.dispose()
})

test('concealment, network gaps and teleports cannot draw a route to a hidden squad',()=>{
  const {t,go}=walker('musketeer',false)
  for(let i=1;i<15;i++)go(i*.1,3+i*.4,false)
  go(1.5,9)
  go(1.6,28)
  go(2.8,26)
  go(2.9,25,false)
  go(3.0,24)
  assert.equal(t.dust.length,0)
  assert.ok(!t.paths.image.data.some(Boolean))
  t.dispose()
})

test('a canopy suppresses rising road dust even above a moving carriage',()=>{
  const {t,go}=walker('fieldgun',true,{...map,inForest:()=>true})
  for(let i=1;i<=36;i++)go(i*.1,3+i*.37)
  assert.ok(t.paths.image.data.some(v=>v>0))
  assert.equal(t.dust.length,0)
  t.dispose()
})

test('clouds use game time and world wind. Debris settles and survives after smoke clears',()=>{
  const t=createFieldTraces(map),fx=createVolleyFX(t)
  const camera=new OrthographicCamera(),scene=new Scene(),m=new Matrix4()
  const centre=mesh=>{mesh.getMatrixAt(0,m);return new Vector3().setFromMatrixPosition(m)}
  const muzzle={type:'muzzle',entityType:'musketeer',sourceId:2,at:0,duration:3.7,
    directionX:0,directionZ:1,origin:new Vector3(7,2.4,9)}
  t.impact(shell,0)
  fx.prime(scene)
  const draw=time=>fx.draw(scene,camera,[muzzle,shell],time)
  draw(.38)
  const soil=scene.getObjectByName('Ejected soil')
  const smoke=scene.getObjectByName('Volley smoke')
  const dust=scene.getObjectByName('Volley dust')
  assert.ok(soil.visible&&dust.visible&&smoke.visible)
  const first=centre(smoke)
  camera.position.set(11,3,-3);camera.lookAt(5,1,5)
  draw(.38)
  assert.ok(centre(smoke).distanceTo(first)<.001)
  draw(2.2)
  assert.ok(centre(smoke).x>first.x+.7)
  const resting=centre(soil)
  draw(8)
  assert.ok(!smoke.visible&&!dust.visible)
  assert.ok(centre(soil).equals(resting))
  fx.dispose();t.dispose()
  assert.equal(scene.children.length,0)
})
