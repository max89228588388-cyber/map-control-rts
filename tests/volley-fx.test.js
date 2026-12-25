import test from 'node:test'
import assert from 'node:assert/strict'
import {Matrix4,OrthographicCamera,Scene,Vector3} from 'three/webgpu'
import {createVolleyFX} from '../src/volley-fx.js'

test('priming volley materials leaves the empty starting battlefield clear',()=>{
  const fx=createVolleyFX(),scene=new Scene(),camera=new OrthographicCamera()
  fx.prime(scene)
  assert.equal(scene.children.length,3)
  assert.ok(scene.children.every(mesh=>mesh.visible&&mesh.count===1))
  fx.draw(scene,camera,[],0)
  assert.ok(scene.children.every(mesh=>!mesh.visible&&mesh.count===0))
  fx.dispose()
  assert.equal(scene.children.length,0)
})

test('the flash tracks recoil but the smoke stays at the firing position and dissipates',()=>{
  const fx=createVolleyFX(),scene=new Scene(),camera=new OrthographicCamera()
  camera.position.set(4,8,6)
  camera.lookAt(0,0,0)
  const origin=new Vector3(2,1.5,3),tip=origin.clone(),barrel=new Vector3(1,.08,0).normalize()
  const burst={type:'muzzle',entityType:'musketeer',sourceId:3,at:1,duration:3.7,
    directionX:1,directionZ:0,origin,tip,barrel}
  const draw=t=>fx.draw(scene,camera,[burst],t)
  const first=mesh=>{const mat=new Matrix4();mesh.getMatrixAt(0,mat);return mat}
  draw(1.02)
  const fire=scene.getObjectByName('Volley fire'),light=scene.getObjectByName('Volley glow')
  const smoke=scene.getObjectByName('Volley smoke')
  for(const t of [1.03,1.09]){
    tip.addScaledVector(barrel,-.05)
    draw(t)
    assert.equal(fire.count,1)
    assert.ok(light.visible&&smoke.visible)
    assert.ok(new Vector3(-.48,0,0).applyMatrix4(first(fire)).distanceTo(tip)<1e-5)
  }
  draw(1.5)
  assert.equal(fire.count+light.count,0)
  assert.equal(smoke.count,7)
  const cloud=first(smoke)
  tip.x+=5
  draw(1.5)
  assert.ok(first(smoke).equals(cloud))
  draw(2.5)
  assert.ok(first(smoke).elements[13]>cloud.elements[13])
  draw(4.71)
  assert.ok(scene.children.every(m=>!m.visible&&m.count===0))
  fx.dispose()
  assert.equal(scene.children.length,0)
})
