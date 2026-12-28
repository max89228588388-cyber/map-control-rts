import test from 'node:test'
import assert from 'node:assert/strict'
import {ControlGame} from '../src/control.js'
import {meleeDamage} from '../src/range-melee.js'
import {controlBot} from '../src/control-bot.js'
import {positionCrew} from '../src/range-crew.js'
import {applyFrame} from '../src/duel-client.js'
import {frame} from '../tools/duel-rooms.mjs'

const make=()=>new ControlGame({bots:[false,false],random:()=>0})
// Clear lane from a real grove near the southern road to the open meadow.
function place(g,u,x,z=212){
  g.clearOrder(u)
  Object.assign(u,{x,z,homeX:x,homeZ:z,angle:Math.PI/2})
  if(u.crew)positionCrew(u,g.time,0)
  return u
}
function man(g,team,x,role='musketeer'){
  return place(g,g.soldier(g.company(team,role),{x,z:212}),x)
}
test('forest follows mirrored tree crowns, excludes objectives and does not replace directional screens',()=>{
  const {map:m}=make()
  for(const tree of m.nodes)assert.ok(m.inForest(tree.x,tree.z))
  for(const point of m.points)assert.ok(!m.inForest(point.x,point.z))
  for(let x=.25;x<m.width;x+=3)for(let z=.75;z<m.height;z+=3)
    assert.equal(m.inForest(x,z),m.inForest(m.width-x,m.height-z))
  const row=m.cover.find(c=>c.id.startsWith('trees'))
  assert.ok(!m.inForest(row.x,row.z))
})
test('forest speed applies to the actual march and preserves each unit’s uphill modifier',()=>{
  const g=make()
  for(const [role,factor] of [['musketeer',.85],['grenadier',.85],['pikeman',.85],['jaeger',1],['fieldgun',.5]]){
    const [u]=g.muster(0,role)
    if(u.crew){u.towedBy=g.muster(0,'tow')[0].id;u.marchSpeed=2.25}
    function speed(x){
      place(g,u,x)
      const slope=g.map.travelFactor(x,u.z,1,0)
      g.time+=1;u.lastStep=g.time;u.speed=10;u.rangeCohesion=1
      g.approach(u,x+2,u.z,0,1/30)
      return u.speed/slope
    }
    const open=speed(147)
    assert.ok(open>0)
    assert.ok(Math.abs(speed(127)/open-factor)<1e-8,role)
  }
})
test('shooting out of the forest preserves musket, rifle, grenadier and gun range',()=>{
  const g=make(),t=man(g,1,147)
  for(const [role,range] of [['musketeer',22],['jaeger',28],['grenadier',20],['fieldgun',64]]){
    const u=place(g,g.muster(0,role)[0],127)
    place(g,t,127+range-.45)
    assert.ok(g.inForest(u)&&!g.inForest(t))
    const height=g.map.groundY(u.x,u.z)-g.map.groundY(t.x,t.z)
    assert.equal(g.combatReach(u,t),range+height*1.05)
    if(role==='fieldgun')man(g,0,t.x-4,'pikeman') // the battery needs a spotter at 64 m
    assert.ok(g.canHit(u,t),role)
    const before=g.shots[0]
    g.strike(u,t)
    assert.equal(g.shots[0],before+1,role)
  }
})
test('only bullets get the 20 percent reduction, using the actual victim at impact',()=>{
  const g=make(),shooter=man(g,0,147,'jaeger'),victim=man(g,1,127)
  g.strike(shooter,victim)
  g.resolveBullet(g.inFlight.pop())
  assert.equal(victim.maxHp-victim.hp,Math.round(shooter.damage*.8))
  const hp=victim.hp
  g.explodeRound({team:0,type:'grenade',damage:10,targetX:victim.x,targetZ:victim.z})
  assert.equal(hp-victim.hp,10)
  const pike=man(g,0,128,'pikeman')
  g.strike(pike,victim)
  assert.equal(hp-victim.hp,10+meleeDamage(pike,victim))
  const open=man(g,1,152)
  g.strike(shooter,open)
  g.resolveBullet(g.inFlight.pop())
  assert.equal(open.maxHp-open.hp,shooter.damage)
})
test('spotting is shared, independent of reach, and losing sight cancels an aimed shot without spending powder',()=>{
  const g=make(),rifle=place(g,g.muster(0,'fieldgun')[0],161),enemy=man(g,1,127)
  rifle.angle=rifle.rangeFacing=-Math.PI/2
  const attack=()=>g.command(0,{action:'order',mode:'attack',x:enemy.x,z:enemy.z,ids:[rifle.id],target:enemy.id})
  assert.ok(g.combatReach(rifle,enemy)>34)
  assert.equal(g.enemy(rifle),null)
  assert.match(attack(),/поля зрения/)
  const scout=man(g,0,150.79,'pikeman')
  assert.equal(g.enemy(rifle),enemy)
  assert.equal(attack(),'')
  rifle.strikeId=enemy.id;rifle.windup=.02
  const ammo=g.stock[0].ammo+g.rates(0).ammo/1800
  place(g,scout,150.81)
  g.tick(1/30)
  assert.equal(rifle.rangeAttack,null)
  assert.equal(rifle.strikeId,null)
  assert.equal(g.shots[0],0)
  assert.equal(g.stock[0].ammo,ammo)
  const gun=place(g,g.muster(0,'fieldgun')[0],159.21)
  assert.ok(!g.canSee(0,enemy))
  gun.x=159.19
  assert.ok(g.canSee(0,enemy))
})
test('hidden troops stay off the opposing LAN client, including crew, while visible squadmates remain targets',()=>{
  const g=make(),client=make(),a=man(g,1,127),b=g.soldier(g.companies.get(a.rangeSquad),{x:147,z:212})
  const gun=place(g,g.muster(1,'fieldgun')[0],128)
  const shooter=man(g,0,163,'jaeger')
  const sync=()=>applyFrame(client,structuredClone({...frame(g,0),events:[]}),0)
  sync()
  assert.ok(client.get(b.id)&&!client.get(a.id)&&!client.get(gun.id))
  assert.ok(gun.crew.every(m=>!client.get(m.id)))
  assert.ok(!client.companies.has(gun.rangeSquad))
  assert.ok(frame(g,1).units.some(u=>u.id===a.id))
  g.orderSquads([shooter.id],b.x,b.z,b.id,'attack')
  assert.equal(shooter.targetId,b.id)
  assert.deepEqual(g.attackTargets(shooter),[b])
  man(g,0,144)
  sync()
  assert.ok(client.get(a.id)&&client.get(gun.id).crew.every(m=>m.hp>0))
})
test('the bot cannot target a hidden company and searches groves when the enemy camp is gone',()=>{
  const g=make(),hidden=man(g,0,127),enemy=place(g,g.muster(1,'jaeger')[0],163)
  g.camps[0].hp=0
  controlBot(g,1)
  assert.ok(!enemy.rangeAttack&&!enemy.targetId)
  assert.ok(g.map.groves.includes(g.companies.get(enemy.rangeSquad).search))
  place(g,enemy,149)
  controlBot(g,1)
  assert.equal(enemy.targetId,hidden.id)
})
