import test from 'node:test'
import assert from 'node:assert/strict'
import {makeMap,dist} from '../src/map.js'
import {Game} from '../src/sim.js'
import {cartPath,connect,quoteRoute} from '../src/depot-roads.js'
import {capacity,total,due,recruitGatherer} from '../src/depots.js'
import {collect,transport,sendCrew} from '../src/logistics.js'
import {validate} from '../src/saves.js'

function town(){
 const m=makeMap(4)
 m.nodes=[];m.buildings=m.buildings.filter(b=>b.type==='hall')
 m.units=m.units.slice(0,4)
 const g=new Game(m)
 const b=g.addBuilding('warehouse',0,145,100,1,true)
 const w=g.addBuilding('sawmill',0,145,115,1,true)
 const j=g.addBuilding('joiner',0,133,109,1,true)
 g.rebuild();g.refresh()
 return {g,b,w,j,h:g.halls[0]}
}
const tick=(g,n)=>{for(let i=0;i<Math.round(20*n);i++)g.tick(.05)}
const cargo=(g,n)=>{for(let i=0;i<Math.round(20*n);i++){g.time+=.05;transport(g,.05)}}
const state=g=>JSON.parse(JSON.stringify({...g.save(),ids:[],groups:{},camera:{...g.map.home,yaw:0,span:36}}))
const resumed=g=>new Game(makeMap(g.mission),1,validate(state(g)))
function load(g,key,n,remote=false){
 collect(g,{x:151,z:89,team:0},{id:800,x:151,z:88,type:key,remote},n)
}
function pave(g,a,b){
 const q=quoteRoute(g,a,b)
 if(q.linked)return
 assert.ok(q.price>0)
 assert.equal(connect(g,a,b),'')
 for(const r of g.roads)r.progress=1
 g.units.forEach(u=>g.assign(u,'idle'))
 assert.ok(cartPath(g,a,b))
}
test('Porters reserve space and store cargo locally until the whole city road is ready',()=>{
 const {g,b,h,w,j}=town(),wood=g.res.wood
 w.stopped=j.stopped=true
 load(g,'wood',11)
 assert.equal(due(g,b),11)
 assert.equal(g.supply.loads[0].cart,false)
 cargo(g,9)
 assert.equal(b.bin.wood,11);assert.equal(g.res.wood,wood)
 const stock=g.res.stone,q=quoteRoute(g,b,h)
 assert.equal(connect(g,b,h),'')
 assert.equal(g.res.stone,stock-q.price)
 tick(g,4);assert.equal(cartPath(g,b,h),null)
 g.order(g.units.map(u=>u.id),0,0,null,'stop')
 assert.equal(connect(g,b,h),'')
 assert.equal(g.res.stone,stock-q.price)
 tick(g,42)
 assert.equal(b.shipped,11)
 assert.equal(g.res.wood,wood+11)
 assert.equal(g.city.harvest,11)
})
test('Timber reaches a connected sawmill before town, boards reach the joiner without double charging',()=>{
 const {g,b,w,j}=town()
 pave(g,b,w);pave(g,b,j)
 g.res.wood=0
 load(g,'wood',12)
 tick(g,9)
 assert.equal(w.input.wood,12)
 assert.equal(g.city.harvest,12)
 assert.equal(g.res.wood,0)
 tick(g,36)
 assert.equal(g.city.made.board,6)
 assert.ok(g.city.made.chair>=1)
 assert.equal(g.city.stock.board,0)
 assert.equal(g.res.wood,0)
 assert.equal(g.city.made.board,(j.input?.board||0)+(b.bin.board||0)+due(g,j,'board')+g.city.made.chair*2)
})
test('Full stores cannot overbook their last spaces, surplus follows the original route',()=>{
 const {g,b}=town()
 b.bin.stone=capacity(b)-5
 const stock=g.res.stone
 load(g,'stone',5);load(g,'stone',4)
 assert.equal(due(g,b),5)
 cargo(g,32)
 assert.equal(total(b.bin),capacity(b))
 assert.equal(g.res.stone,stock+4)
})
test('Saved warehouse, porters and carts resume with exactly one remote gold delivery',()=>{
 const {g,b,h}=town(),gold=g.res.gold
 pave(g,b,h);load(g,'gold',13,true)
 cargo(g,3)
 assert.equal(g.supply.loads[0].target,b.id)
 const walking=resumed(g)
 for(const sim of [g,walking])cargo(sim,5)
 assert.deepEqual(state(walking),state(g))
 assert.ok(g.supply.loads[0].depot)
 assert.equal(g.supply.delivered,0)
 const cart=resumed(g)
 for(const sim of [g,cart])cargo(sim,14)
 assert.equal(cart.res.gold,gold+13)
 assert.equal(cart.supply.delivered,13)
 assert.deepEqual(state(cart),state(g))
})
test('Joined roads follow a bend. A gap or unfinished section does not carry cargo',()=>{
 const {g,b,h}=town()
 const id=[g.units[0].id]
 for(const coords of [[145,95,145,85],[145,85,116,85],[116,85,116,94]])assert.equal(g.buildRoad(id,...coords),'')
 g.roads[0].progress=1;g.roads[2].progress=1
 assert.equal(cartPath(g,b,h),null)
 g.roads[1].progress=1
 const path=cartPath(g,b,h)
 assert.ok(path&&path.some(p=>p.z<87))
 b.bin.stone=15
 for(let k=0;k<200;k++){
   cargo(g,.05)
   const f=g.supply.loads[0]
   if(!f)break
   if(dist(b,f)>8&&dist(h,f)>10)assert.equal(g.onRoad(f.x,f.z),true)
 }
})
test('A burning depot pauses loading, a destroyed depot redirects both stock and approaching porters',()=>{
 const {g,b,h}=town()
 const stone=g.res.stone
 pave(g,b,h)
 b.bin.stone=14
 load(g,'stone',6)
 b.fire=9;cargo(g,4)
 assert.equal(b.bin.stone,14)
 g.hit(b,{type:'guard',team:1},9999)
 tick(g,22)
 assert.equal(g.res.stone,stone-quoteCost(g)+20)
 assert.equal(g.supply.loads.length,0)
 function quoteCost(sim){return sim.roads.reduce((a,r)=>a+Math.ceil(r.length),0)}
})
test('Bad inventory entries in imported saves are rejected',()=>{
 const {g}=town(),copy=state(g)
 const b=copy.buildings.find(b=>b.type==='warehouse')
 for(const bin of [{stone:-1},{food:101},{stone:'3'},{unknown:1}]){
   b.bin=bin
   assert.throws(()=>validate(copy))
 }
})


test('The north quarry needs only a short branch from the existing tract',()=>{
 const g=new Game(makeMap(1)),h=g.halls[0]
 assert.equal(g.checkBuild('warehouse',59,21),'')
 const b=g.addBuilding('warehouse',0,59,21,1,true)
 g.rebuild();g.refresh()
 assert.equal(sendCrew(g),'')
 tick(g,80)
 assert.equal(g.supply.open,true)
 assert.ok(b.bin.stone>0)
 const q=quoteRoute(g,b,h)
 assert.ok(q.price>0&&q.price<=9)
 assert.equal(connect(g,b,h),'')
 tick(g,40)
 assert.ok(b.shipped>0)
 assert.ok(cartPath(g,b,h).some(p=>p.z>35&&p.z<60))
})
test('Assign a local logger, pay only for the missing road and save on the way to a workshop',()=>{
 const g=new Game(makeMap(4))
 const b=g.addBuilding('warehouse',0,139,101,1,true)
 const w=g.addBuilding('sawmill',0,144,115,1,true)
 g.rebuild();g.refresh()
 assert.equal(recruitGatherer(g,b,'wood'),'')
 tick(g,20)
 assert.ok(b.bin.wood)
 const was=g.res.stone
 g.res.stone=0
 assert.ok(connect(g,b,w))
 assert.equal(g.roads.length,0)
 g.res.stone=was
 assert.equal(connect(g,b,w),'')
 const cart=()=>g.supply.loads.find(f=>f.target===w.id&&f.depot===b.id&&f.travel>1)
 for(let i=0;i<1000&&!cart();i++)g.tick(.05)
 assert.ok(cart())
 const copy=resumed(g)
 for(const s of [copy,g])tick(s,15)
 assert.deepEqual(state(g),state(copy))
 assert.ok(w.input.wood>0)
})
