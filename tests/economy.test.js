import {sendCrew} from '../src/logistics.js'
import {Game,DEFS} from '../src/sim.js'
import {makeMap} from '../src/map.js'
import {civic,weather,active,trades,settlement} from '../src/economy.js'
import {validate} from '../src/saves.js'
import test from 'node:test'
import assert from 'node:assert/strict'
const tick=(g,n)=>{for(let i=0;i<Math.round(n*20);i++)g.tick(.05)}
const find=(g,k)=>g.buildings.find(b=>b.type===k&&!b.team)
const save=g=>JSON.parse(JSON.stringify({...g.save(),ids:[g.halls[0].id],groups:{},camera:{x:37,z:102,span:36,yaw:.33}}))
function build(g,type){
 const h=g.halls[0]
 for(let r=9;r<24;r+=2)for(let i=0;i<30;i++){
   const x=h.x+Math.cos(i*.21)*r,z=h.z+Math.sin(i*.21)*r
   if(g.checkBuild(type,x,z))continue
   const candidates=g.units.filter(u=>u.type==='worker'&&!['build','repair'].includes(u.task)).sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z))
   if(candidates.length&&!g.build([candidates[0].id],type,x,z))return g.buildings.at(-1)
 }
 assert.fail('Не удалось построить '+type+' '+JSON.stringify(g.res))
}
for(const m of [3,4,5])for(const difficulty of [0,1,2])test('Мирная глава '+m+' • сложность '+difficulty,()=>{
 const g=new Game(makeMap(m),difficulty)
 assert.ok(!g.halls[1]&&!g.units.some(u=>u.team||u.type!=='worker'))
 assert.ok(g.checkBuild('barracks',10,10))
 civic(g,'tax',0);civic(g,'meal',2)
 for(const type of m===3?['pasture','dairy']:m===4?['sawmill','joiner','tannery','tailor','bakery','market']:['church','brewery','bakery','tavern','house'])build(g,type)
 if(m===4)assert.equal(sendCrew(g),'')
 let queued=0
 for(let t=0;t<500&&g.status==='playing';t++){
  const c=g.city
  if(c.petition)civic(g,'answer',c.petition.key==='birth'?0:1)
  if(g.buildings.some(b=>b.fire)){
    const b=g.buildings.find(b=>b.fire)
    if(!g.units.some(u=>u.targetId===b.id))g.order([g.units[0].id],b.x,b.z,b.id)
  }
  if(m===4&&!c.fair)civic(g,'festival','fair')
  if(m===5&&!c.feast&&g.pop>=20)civic(g,'festival','feast')
  if(m!==4&&queued<9&&g.res.food>100&&!g.train(g.halls[0].id,'worker'))queued++
  tick(g,1)
 }
 assert.equal(g.wave,0)
 assert.equal(g.status,'won',JSON.stringify({goals:g.objectives,time:g.time,stock:g.city.stock,buildings:g.buildings.map(b=>[b.type,b.progress])}))
 console.log('Глава',m,'за',Math.ceil(g.time),'секунд')
})
test('Одни запасы зерна, разделение стада, экономия древесины и возврат лука',()=>{
 const g=new Game(makeMap(0))
 for(const type of ['pasture','sawmill','joiner','range'])g.addBuilding(type,0,45,95,1,true)
 const cow=find(g,'pasture'),farm=find(g,'farm'),joiner=find(g,'joiner')
 g.city.stock.grain=2;joiner.mode=1
 tick(g,12);assert.equal(g.city.stock.grain,0);assert.equal(g.city.stock.milk,0)
 farm.stopped=true;g.city.stock.grain=10
 tick(g,12);assert.equal(g.city.stock.milk,4)
 cow.mode=1
 tick(g,12);assert.equal(cow.herd,2);assert.equal(g.city.stock.hide,2)
 tick(g,12);assert.equal(cow.herd,3);assert.equal(g.city.stock.hide,2)
 assert.ok(g.city.stock.bow>=2)
 const wood=g.res.wood,bows=g.city.stock.bow
 const id=find(g,'range').id
 assert.equal(g.train(id,'archer'),'');assert.equal(g.res.wood,wood)
 assert.equal(g.city.stock.bow,bows-1);g.cancel(id)
 assert.equal(g.city.stock.bow,bows)
})
test('Огонь и последствия урагана устраняются крестьянином',()=>{
 const g=new Game(makeMap(4))
 weather(g,'fire')
 const b=g.buildings.find(b=>b.fire)
 tick(g,7);assert.ok(b.hp<b.maxHp-15)
 const q=new Game(makeMap(4),1,validate(save(g)))
 const w=q.get(b.id)
 q.order(q.units.slice(0,3).map(u=>u.id),w.x,w.z,w.id)
 tick(q,36);assert.ok(!w.fire);assert.equal(w.hp,w.maxHp)
 weather(q,'storm');assert.equal(q.buildings.filter(b=>b.hp<b.maxHp).length,3)
})
test('Старая партия и новая запись с решениями и историей',()=>{
 const legacy=save(new Game(makeMap(0)))
 delete legacy.city
 const old=new Game(makeMap(0),1,validate(legacy))
 assert.deepEqual(old.city,settlement(false))
 const g=new Game(makeMap(3))
 tick(g,70)
 assert.equal(g.city.petition.key,'birth')
 const q=new Game(makeMap(3),1,validate(save(g)))
 for(const sim of [g,q]){
   assert.equal(civic(sim,'answer',0),'')
   assert.ok(active(sim,'favor'))
   assert.ok(civic(sim,'answer',0))
   tick(sim,57)
 }
 assert.deepEqual(save(q),save(g))
})
test('Ярмарка списывает товар, временно повышает цены, повторный запуск ограничен',()=>{
 const g=new Game(makeMap(3))
 g.addBuilding('market',0,45,94,1,true)
 assert.ok(civic(g,'festival','fair'))
 Object.assign(g.city.stock,{bread:3,chair:2,cheese:2})
 assert.equal(civic(g,'festival','fair'),'')
 assert.equal(g.city.stock.bread+g.city.stock.chair,0)
 assert.ok(civic(g,'festival','fair'))
 const gold=g.res.gold
 assert.equal(civic(g,'sell','cheese'),'')
 assert.equal(g.res.gold-gold,18)
 tick(g,61);assert.ok(!active(g,'fair'))
})
test('Высокий налог приносит золото и вызывает отток, льготы привлекают жителей',()=>{
 const g=new Game(makeMap(3))
 const n=g.pop;g.units.forEach(u=>g.assign(u,'idle'))
 const gold=g.res.gold
 civic(g,'tax',3);tick(g,40);assert.ok(g.pop<n);assert.ok(g.res.gold>gold)
 civic(g,'tax',0);civic(g,'meal',2);tick(g,100);assert.ok(g.pop>n)
})

test('После победы город остаётся доступен, события и прогресс переживают загрузку',()=>{
 const g=new Game(makeMap(3))
 assert.equal(g.keepTown(),false)
 g.status='won'
 assert.equal(g.keepTown(),true)
 tick(g,80)
 const resumed=new Game(makeMap(3),1,validate(save(g)))
 tick(resumed,120)
 assert.equal(resumed.city.free,true)
 assert.equal(resumed.status,'playing')
 assert.ok(resumed.buildings.some(b=>b.fire))
})
