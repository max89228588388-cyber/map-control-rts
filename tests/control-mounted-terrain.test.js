import test from 'node:test'
import assert from 'node:assert/strict'
import {ControlGame} from '../src/control.js'
import {PracticeGame} from '../src/practice.js'
import {centre,distance} from '../src/range-tactics.js'
import {coverPoint,inBox} from '../src/cover-geometry.js'
import {CAVALRY} from '../src/control-rules.js'

const make=()=>new ControlGame({bots:[false,false],random:()=>.5})
const run=(g,seconds)=>{for(let i=0;i<seconds*15;i++)g.tick(1/15)}
const order=(g,a,params)=>g.command(a[0].team,{action:'order',ids:[a[0].id],...params})
function place(g,u,p){
  g.clearOrder(u)
  Object.assign(u,{...p,homeX:p.x,homeZ:p.z,goalX:p.x,goalZ:p.z})
}

test('all three cavalry types go around a dense grove, including travel in a column',()=>{
  for(const role of Object.keys(CAVALRY)){
    const g=make(),a=g.muster(0,role),nav=g.navigation(a[0])
    for(const [i,u] of a.entries())place(g,u,{x:82+i%2*2,z:218+(Math.floor(i/2)-2)*2})
    const inside={x:115,z:218}
    assert.ok(g.nav.free(inside.x,inside.z)&&g.map.inForest(inside.x,inside.z))
    assert.ok(!nav.free(inside.x,inside.z))
    assert.ok(!nav.line(82,218,146,218))
    assert.ok(distance(nav.project(inside.x,inside.z,a[0]),inside)>5)
    if(role==='cuirassier')assert.equal(order(g,a,{action:'formation',formation:'column'}),'')
    assert.equal(order(g,a,{x:146,z:218,mode:'move',angle:Math.PI/2}),'')
    let edge=false,detour=0
    for(let i=0;i<42*15;i++){
      g.tick(1/15)
      for(const u of a){
        assert.ok(nav.free(u.x,u.z),role)
        if(g.inForest(u))edge=true
        detour=Math.max(detour,Math.abs(u.z-218))
      }
    }
    assert.ok(edge&&detour>8)
    assert.ok(distance(centre(a),{x:146,z:218})<1)
    assert.ok(!a.some(u=>u.task==='move'))
    assert.equal(order(g,a,{...inside,mode:'move'}),'')
    assert.ok(a.every(u=>nav.free(u.goalX,u.goalZ)))
    g.rebuildNavigation()
    assert.notEqual(g.navigation(a[0]),nav)
    assert.ok(!g.navigation(a[0]).free(inside.x,inside.z))
  }
})

test('a cavalry charge stops when its last visible melee target reaches the forest interior',()=>{
  const g=make(),riders=g.muster(0,'hussar')
  for(const [i,u] of riders.entries())place(g,u,{x:148+i%2*2,z:218+2*(Math.floor(i/2)-2)})
  const t=g.soldier(g.company(1,'jaeger'),{x:140,z:218})
  t.silent=true
  Object.assign(g.balloons[0],{x:115,z:218,goalX:115,goalZ:218})
  const attack=()=>order(g,riders,{mode:'attack',x:t.x,z:t.z,target:t.id})
  assert.equal(attack(),'')
  run(g,.25)
  assert.ok(riders.some(u=>u.rangeAttack))
  place(g,t,{x:115,z:218})
  assert.ok(g.canSee(0,t))
  run(g,.5)
  assert.ok(riders.every(u=>!u.rangeAttack&&u.task!=='attack'))
  assert.match(attack(),/лес/)
  assert.equal(t.hp,t.maxHp)
})

test('an occupied house cannot be assaulted, hit during a swing or acquired by mounted melee on attack-move',()=>{
  const g=make(),house=g.map.houses[0],a=g.muster(0,'jaeger')
  for(const [i,u] of a.entries()){
    const p=coverPoint(house,-house.w/2-5-Math.floor(i/7),i%7-3)
    place(g,u,g.nav.project(p.x,p.z))
    u.silent=true
  }
  const occupy={mode:'auto',x:house.x,z:house.z,cover:house.id}
  assert.equal(order(g,a,occupy),'')
  run(g,12)
  assert.ok(a.every(u=>u.rangeRoom===house.id))
  const t=a[0]
  for(const role of ['hussar','cuirassier','reiter']){
    const horse=g.soldier(g.company(1,role),coverPoint(house,house.w/2+1))
    const group=[horse]
    const empty=g.map.houses[1]
    assert.match(order(g,group,{mode:'auto',cover:empty.id,x:empty.x,z:empty.z}),/пехота/)
    assert.ok(!horse.rangeEnter&&!horse.rangeRoom)
    assert.ok(g.canSee(1,t))
    if(role==='reiter'){
      assert.equal(order(g,group,occupy),'')
      assert.ok(horse.rangeAttack)
      run(g,8)
      assert.ok(g.shots[1]>0)
      assert.ok(!horse.rangeEnter&&!horse.rangeRoom&&!inBox(horse.x,horse.z,house))
      continue
    }
    assert.match(order(g,group,occupy),/штурмовать/)
    assert.match(order(g,group,{mode:'attack',target:t.id,x:t.x,z:t.z}),/штурмовать/)
    assert.equal(g.patrolTarget(group,a),null)
    assert.equal(g.enemy(horse),null)
    const hp=t.hp
    g.strike(horse,t)
    assert.equal(t.hp,hp)
    assert.equal(g.canHit(horse,t),false)
  }
})

test('practice rejects cavalry placements deep in a grove',()=>{
  const g=new PracticeGame()
  for(const role of Object.keys(CAVALRY))assert.match(g.plan({role,x:115,z:218}).error,/опушка/)
})
