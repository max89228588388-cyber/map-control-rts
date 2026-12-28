import test from 'node:test'
import assert from 'node:assert/strict'
import {ControlGame} from '../src/control.js'
import {View} from '../src/view.js'
import {tacticalOverlay} from '../src/range-overlay.js'

// Use the game camera, terrain and visibility checks. Record just the
// numbers and health bars drawn by the overlay without a browser canvas.
function battle(role='musketeer'){
  globalThis.innerWidth=1200
  globalThis.innerHeight=720
  globalThis.Path2D=class{}
  const g=new ControlGame({bots:[false,false]}),v=new View(g.map)
  const a=g.muster(0,role),b=g.muster(1,'jaeger')
  for(const [i,u] of a.entries())Object.assign(u,{x:48+(i-10)*1.14,z:320})
  for(const [i,u] of b.entries())Object.assign(u,{x:75+i*1.14,z:316})
  Object.assign(v,{game:g,z:318,span:24,yaw:0,tilt:70})
  function draw(x){
    v.x=x;v.update()
    const rendered=g.units.filter(u=>v.sees(u.x,u.z,7)&&v.visible(u))
    const marks=[],rings=[]
    v.ctx=new Proxy({
      arc(x,y,r,from,to){
        if(r===8.4&&from===-Math.PI/2)rings.push({team:g.get(v.rangeBadges.at(-1).id).team,ratio:(to-from)/(2*Math.PI)})
      },
      fillText(n,dx,dy){
        if(dy===5&&typeof n==='number'){
          const badge=v.rangeBadges.at(-1)
          marks[g.get(badge.id).team]={...badge,n}
        }
      },
      fillRect(dx,dy,w){
        const badge=v.rangeBadges.at(-1)
        if(dy===13)marks[g.get(badge.id).team].hp=w/(badge.width-2)
      }
    },{get:(t,k)=>t[k]??(()=>{})})
    tacticalOverlay(v,{ids:[]},rendered)
    return {rendered,marks,rings}
  }
  return {a,b,g,draw}
}

test('a sliver of the friendly line retains its whole living count and health, with a clickable badge',()=>{
  const {a,draw}=battle()
  a[0].hp=0
  a[1].hp=a[1].maxHp/2
  const full=draw(48).marks[0]
  assert.equal(full.n,20)
  assert.ok(Math.abs(full.hp-19.5/20)<1e-6)
  for(const x of [18,78]){
    const {rendered,marks:[badge]}=draw(x)
    assert.ok(rendered.filter(u=>!u.team).length<10)
    assert.equal(badge.n,full.n)
    assert.equal(badge.hp,full.hp)
    assert.ok(badge.x>=badge.width/2&&badge.x<=innerWidth-badge.width/2)
  }
  assert.equal(draw(88).marks[0],undefined)
})

test('enemy numbers ignore camera clipping but exclude soldiers and injuries hidden by fog',()=>{
  const {b,g,draw}=battle()
  const seen=b.filter(u=>g.canSee(0,u))
  assert.ok(seen.length>10&&seen.length<b.length)
  for(const u of b)if(!seen.includes(u))u.hp=1
  const full=draw(85).marks[1]
  const {rendered,marks:[,partial]}=draw(60)
  assert.ok(rendered.filter(u=>u.team).length<seen.length)
  assert.equal(full.n,seen.length)
  assert.equal(partial.n,full.n)
  assert.equal(partial.hp,1)
  assert.equal(draw(50).marks[1],undefined)
  g.balloons[0].x=90;g.balloons[0].z=310
  const revealed=draw(60).marks[1]
  assert.equal(revealed.n,b.length)
  assert.ok(revealed.hp<1)
})

test('the friendly ammunition ring counts every cartridge off camera and ignores enemy reserves and grenades',()=>{
  for(const role of ['musketeer','grenadier','jaeger','reiter']){
    const {a,g,draw}=battle(role)
    const count=role==='grenadier'?5:10
    const ratio=x=>draw(x).rings.find(b=>b.team===0)?.ratio??0
    const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' vs '+y)
    if(role==='grenadier')g.companies.get(a[0].rangeSquad).grenades=0
    near(ratio(48),1)
    assert.ok(!draw(60).rings.some(b=>b.team))
    a[0].rounds--
    near(ratio(48),1-1/(count*a.length))
    for(const u of a)u.rounds=count-1
    near(ratio(48),(count-1)/count)
    if(role!=='reiter')near(ratio(78),(count-1)/count)
    for(const u of a)u.rounds=0
    near(ratio(48),0)
    a.at(-1).rounds=count
    a[0].hp=0
    near(ratio(48),1/(a.length-1))
    for(const u of a)Object.assign(u,g.gate(0))
    g.service()
    for(const [i,u] of a.entries())Object.assign(u,{x:48+(i-10)*1.14,z:320})
    near(ratio(48),1)
  }
  assert.equal(battle('pikeman').draw(48).rings.length,0)
})
