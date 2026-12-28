import test from 'node:test'
import assert from 'node:assert/strict'
import {Matrix4,NormalBlending,OrthographicCamera,PerspectiveCamera,Scene,Vector3} from 'three/webgpu'
import {createVolleyFX} from '../src/volley-fx.js'

test('priming volley materials leaves the empty starting battlefield clear',()=>{
  const fx=createVolleyFX(),scene=new Scene(),camera=new OrthographicCamera()
  fx.prime(scene)
  assert.deepEqual(scene.children.map(m=>m.name).sort(),
    ['Volley blur','Volley dust','Volley fire','Volley glow','Volley lead','Volley smoke'])
  assert.ok(scene.children.every(mesh=>mesh.visible&&mesh.count===1))
  fx.draw(scene,camera,[],0)
  assert.ok(scene.children.every(mesh=>!mesh.visible&&mesh.count===0))
  fx.dispose()
  assert.equal(scene.children.length,0)
})

test('lead starts at the muzzle, arcs to the fixed impact and disappears on contact',()=>{
  const fx=createVolleyFX(),scene=new Scene(),camera=new OrthographicCamera()
  const shot={type:'shot',entityType:'musketeer',at:1,duration:.25,
    origin:new Vector3(1,2,4),targetX:23,targetY:1,targetZ:4}
  const draw=t=>fx.draw(scene,camera,[shot],t)
  draw(.95)
  const ball=scene.getObjectByName('Volley lead'),blur=scene.getObjectByName('Volley blur')
  const position=()=>{
    const mat=new Matrix4()
    ball.getMatrixAt(0,mat)
    return new Vector3().setFromMatrixPosition(mat)
  }
  for(const mesh of [ball,blur]){
    assert.equal(mesh.count,0)
    assert.ok(mesh.material.depthTest&&!mesh.material.depthWrite)
    assert.equal(mesh.material.blending,NormalBlending)
  }
  draw(1)
  assert.equal(ball.count,1)
  assert.equal(blur.count,0)
  assert.deepEqual(position(),shot.origin)
  draw(1.125)
  const mid=position()
  assert.equal(mid.x,12)
  assert.equal(mid.z,4)
  assert.ok(mid.y>1.5&&mid.y<1.60)
  assert.equal(blur.count,1)
  draw(1.24999)
  assert.ok(position().distanceTo(new Vector3(23,1,4))<.002)
  draw(1.25)
  assert.ok(scene.children.every(m=>!m.visible))
  fx.dispose()
})

test('the shutter stays short at both ranges and collapses along the sight line',()=>{
  const fx=createVolleyFX(),scene=new Scene(),camera=new PerspectiveCamera()
  camera.position.z=10
  const shot={type:'shot',entityType:'musketeer',at:0,origin:new Vector3(0,0,0),targetY:0,targetZ:0}
  for(const range of [8,32]){
    const duration=range/95
    const flight={...shot,duration,targetX:range}
    for(const scale of [28,200]){
      const draw=()=>fx.draw(scene,camera,[flight],duration/2,{scale,lens:{dist:10}})
      draw()
      const blur=scene.getObjectByName('Volley blur'),m=new Matrix4()
      assert.equal(blur.count,1)
      blur.getMatrixAt(0,m)
      const length=new Vector3().setFromMatrixColumn(m,0).length()
      assert.ok(length>0&&length<=.341&&length*scale<18.01)
      draw()
      const copy=new Matrix4()
      blur.getMatrixAt(0,copy)
      assert.ok(m.equals(copy))
    }
  }
  fx.draw(scene,camera,[{...shot,targetX:0,targetZ:-15,duration:.16}],.08)
  assert.equal(scene.getObjectByName('Volley blur').count,0)
  assert.equal(scene.getObjectByName('Volley lead').count,1)
  fx.dispose()
})

test('a miss lifts dirt above the local slope and settles without a flash',()=>{
  const fx=createVolleyFX(),scene=new Scene(),camera=new OrthographicCamera()
  const miss={type:'roundMiss',at:1,duration:.54,x:22,groundY:7,z:9,directionX:1,directionZ:0}
  fx.draw(scene,camera,[miss],1.13)
  const dust=scene.getObjectByName('Volley dust')
  assert.ok(dust.count>2)
  const m=new Matrix4()
  dust.getMatrixAt(0,m)
  assert.ok(m.elements[13]>7&&m.elements[12]>22)
  assert.ok(scene.children.every(mesh=>mesh===dust||!mesh.visible))
  fx.draw(scene,camera,[miss],1.55)
  assert.equal(dust.count,0)
  fx.dispose()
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
