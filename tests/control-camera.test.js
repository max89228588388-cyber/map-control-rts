import test from 'node:test'
import assert from 'node:assert/strict'
import {View} from '../src/view.js'
import {controlMap} from '../src/control-map.js'
import {ControlGame} from '../src/control.js'
import {CAMP_LABEL_HEIGHT} from '../src/control-view.js'
import {frontYaw,startControlCamera,toggleFront} from '../src/control-camera.js'
import {setTilt,tiltDegrees,viewFootprint} from '../src/control-lens.js'

function makeView(){
  globalThis.innerWidth=1440
  globalThis.innerHeight=900
  const v=new View(controlMap())
  v.x=120;v.z=179;v.span=5.4
  return v
}

test('the opening view frames the same approach roads from either camp at 25 degrees',()=>{
  globalThis.innerWidth=1465
  globalThis.innerHeight=801
  const map=controlMap(),v=new View(map)
  for(const seat of [0,1]){
    startControlCamera(v,seat)
    const home=seat?map.foe:map.home
    assert.equal(v.yaw,frontYaw(map,seat))
    assert.equal(v.tilt,25)
    assert.equal(v.span,112)
    // Match the camp and flag labels in the opening frame (CSS pixels).
    const label=(p,h,x,y)=>{
      const q=v.project(p.x,p.z,map.groundY(p.x,p.z)+h)
      assert.ok(Math.hypot(q.x-x,q.y-16-y)<3)
    }
    label(home,CAMP_LABEL_HEIGHT,771,656)
    label(map.points[seat*7],5.3,393,352)
    label(map.points[seat*7+1],5.3,1100,314)
    label(map.points[seat*7+2],5.3,689,179)
    assert.equal(toggleFront(v,seat),false)
    assert.equal(v.yaw,0)
    assert.equal(toggleFront(v,seat),true)
    assert.equal(v.tilt,25)
    label(home,CAMP_LABEL_HEIGHT,771,656)
  }
})

test('the HQ banner leaves all three guns and the crew clear from either opening angle',()=>{
  const g=new ControlGame({bots:[false,false]})
  for(const [w,h] of [[1280,720],[1460,900],[1920,1080]]){
    globalThis.innerWidth=w;globalThis.innerHeight=h
    const v=new View(g.map)
    for(const side of [0,1]){
      startControlCamera(v,side)
      const y=(p,height)=>v.project(p.x,p.z,g.map.groundY(p.x,p.z)+height).y
      const top=y(g.camps[side],CAMP_LABEL_HEIGHT)-16-12
      for(const gun of g.guns.filter(u=>u.team===side)){
        for(const u of [gun,...gun.crew])assert.ok(y(u,0)+4<top)
      }
    }
  }
})

test('unit overlays, terrain clicks and the 3D camera coincide from shoulder height to vertical',()=>{
  const v=makeView()
  for(const angle of [0,frontYaw(v.map),frontYaw(v.map,1),1.57]){
    v.yaw=angle
    for(const pitch of [3,5,12,19,25,32,37,38,52,73,89,90]){
      setTilt(v,pitch)
      assert.ok(Math.abs(tiltDegrees(v)-pitch)<1e-8)
      for(const [x,z] of [[120,179],[121,179],[119,178]]){
        const y=v.map.groundY(x,z)
        const expected=v.camera.position.clone().set(x,y,z).project(v.camera)
        const p=v.project(x,z,y)
        assert.ok(Math.abs((expected.x+1)*720-p.x)<.01)
        assert.ok(Math.abs((1-expected.y)*450-p.y)<.01)
        const pos=v.ground(p.x,p.y)
        assert.ok(Math.hypot(pos.x-x,pos.z-z)<.01)
      }
      if(v.lens){
        assert.ok(v.lens.y>v.map.groundY(v.lens.x,v.lens.z)+1)
        assert.ok(viewFootprint(v).every(p=>Number.isFinite(p.x+p.z)))
      }
    }
  }
})

test('orders reach the meadow by the horse flag and its counterpart from both camps',()=>{
  const v=makeView(),m=v.map
  v.span=64
  for(const side of [0,1]){
    v.yaw=frontYaw(m,side)
    for(const [x,z] of [[173,253],[180,243],[175,245],[186,244],[85,81],[166,25]]){
      v.x=side?m.width-x:x
      v.z=side?m.height-z:z
      assert.ok(m.groundY(v.x,v.z)>-.5)
      setTilt(v,25)
      const p=v.project(v.x,v.z)
      const q=v.ground(p.x,p.y)
      assert.ok(Math.hypot(q.x-v.x,q.z-v.z)<.01)
    }
  }
})

test('a visible surface below the old picking floor is still land at a low camera angle',()=>{
  const v=makeView()
  v.map.groundY=()=>-3
  v.span=64
  for(const angle of [3,12,25,37]){
    setTilt(v,angle)
    const p=v.project(v.x+5,v.z-8)
    const q=v.ground(p.x,p.y)
    assert.ok(Math.hypot(q.x-v.x-5,q.z-v.z+8)<.01)
  }
})

test('manual camera tilt survives zoom, sky refuses orders, auto restores the original pitch',()=>{
  const v=makeView()
  setTilt(v,-10)
  assert.ok(v.ground(720,0).sky)
  assert.equal(v.tilt,3)
  v.zoom(2,720,450)
  assert.equal(v.tilt,3)
  setTilt(v,125)
  assert.equal(v.tilt,90)
  assert.equal(v.camera.isOrthographicCamera,true)
  setTilt(v,null)
  assert.equal(v.pitch,.6)
  assert.equal(v.lens,null)
  v.zoom(5,720,450)
  assert.ok(v.pitch>.6)
})
