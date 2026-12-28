import test from 'node:test'
import assert from 'node:assert/strict'
import {ControlGame} from '../src/control.js'
import {PracticeGame} from '../src/practice.js'
import {controlBot} from '../src/control-bot.js'
import {formationBar} from '../src/formation-ui.js'
import {MARCH_SPEED,companySize} from '../src/control-rules.js'
import {centre,distance,deployment,frontage} from '../src/range-tactics.js'
import {frame} from '../tools/duel-rooms.mjs'
import {applyFrame} from '../src/duel-client.js'

const game=()=>new ControlGame({bots:[false,false],random:()=>.98})
test('one icon per available formation, with names in hints and keys only for field orders',()=>{
  const musket={role:'musketeer',formation:'square'},horse={role:'reiter',formation:'column'}
  const html=formationBar([musket])
  assert.deepEqual(Array.from(html.matchAll(/data-grid="(.)"/g),m=>m[1]),['T','Y','U','I'])
  assert.equal(html.replace(/<[^>]*>/g,''),'')
  for(const title of ['Линия','Колонна','Три шеренги','Каре'])assert.ok(html.includes('data-hint="'+title))
  assert.match(html,/formation:square"[^>]*aria-pressed="true"/)
  assert.match(formationBar([musket,horse]),/formation:column"[^>]*aria-pressed="mixed"/)
  for(const role of Object.keys(MARCH_SPEED)){
    const slots=Array.from(formationBar([{role}]).matchAll(/formation:(\w+)" data-grid="(.)"/g),m=>m[1]+m[2])
    assert.deepEqual(slots.slice(0,2),['columnT',role==='jaeger'?'skirmishY':'lineY'])
  }
  assert.doesNotMatch(formationBar([horse]),/formation:(ranks|square)/)
  assert.equal(formationBar([{role:'tow'},{role:'fieldgun'}]),'')
  const practice=formationBar([musket],true)
  assert.match(practice,/practiceShape:square/)
  assert.doesNotMatch(practice,/data-grid|aria-keyshortcuts/)
})
function place(g,role,team=0,n=companySize(role),z=206){
  const c=g.company(team,role)
  return Array.from({length:n},(_,i)=>{
    const u=g.soldier(c,{x:53+(i-(n-1)/2)*1.14,z})
    return Object.assign(u,{angle:0,homeX:u.x,homeZ:u.z,silent:true})
  })
}
const cmd=(g,a,action,data={})=>g.command(a[0].team,{ids:a.map(u=>u.id),action,...data})
const form=(g,a,formation='column')=>cmd(g,a,'formation',{formation})
const run=(g,seconds)=>{for(let i=0;i<30*seconds;i++)g.tick(1/30)}
const near=(x,y,eps=1e-6)=>assert.ok(Math.abs(x-y)<eps,x+' vs '+y)
const ranks=posts=>{
  const rows=new Map()
  for(const p of posts){
    const z=Math.round(p.z*100)
    rows.set(z,(rows.get(z)??0)+1)
  }
  return [...rows].sort(([x],[y])=>y-x).map(r=>r[1])
}

test('three abreast for foot and mounted companies, with a centred partial last rank',()=>{
  for(const [role,speed] of Object.entries(MARCH_SPEED)){
    const g=game(),a=place(g,role)
    assert.equal(form(g,a),'')
    assert.ok(a.every(u=>!u.guard&&!u.bayonet&&u.formation==='column'))
    const posts=a.map(u=>u.rangePost)
    const horse=a[0].type==='rider'
    assert.deepEqual(ranks(posts),horse?[3,3,3,1]:[3,3,3,3,3,3,3])
    near(frontage(a),3*(horse?1.85:1.14))
    near(distance(centre(posts),centre(a)),0)
    for(const u of a)near(u.marchSpeed,speed*1.2)
    for(const n of [1,2,4,5,8,9]){
      const aim={x:53,z:222}
      const slots=deployment(g,a.slice(0,n),aim.x,aim.z,0)
      assert.equal(slots.length,n)
      assert.equal(new Set(slots.map(p=>p.id)).size,n)
      assert.equal(ranks(slots).length,Math.ceil(n/3))
      assert.ok(ranks(slots).every(count=>count<=3))
      near(distance(centre(slots),aim),0)
    }
    assert.equal(form(g,a),'')
    assert.ok(a.every(u=>!u.formation&&u.marchSpeed===speed))
  }
})

test('marchers fall in near the start of a long order and retain the destination across changes',()=>{
  const g=game(),a=place(g,'musketeer')
  // Isolate straight cross-country file spacing from the faster curved road.
  g.nav.tracks=null
  assert.equal(cmd(g,a,'order',{x:53,z:267,angle:0,mode:'move'}),'')
  assert.equal(form(g,a),'')
  run(g,12)
  assert.ok(Math.max(...a.map(u=>u.x))-Math.min(...a.map(u=>u.x))<3)
  near(centre(a).z,229,2)
  near(a[10].speed,2.46,.03)
  near(centre(a.map(u=>u.rangePost)).z,267)
  assert.equal(form(g,a,'ranks'),'')
  assert.equal(a.filter(u=>u.guard&&u.bayonet).length,7)
  assert.ok(a.every(u=>u.marchSpeed===2.05))
  assert.equal(form(g,a),'')
  assert.ok(a.every(u=>!u.guard&&!u.bayonet))
  near(centre(a.map(u=>u.rangePost)).z,267)
  run(g,21)
  assert.ok(a.every(u=>distance(u,u.rangePost)<.2))
  assert.deepEqual(ranks(a.map(u=>u.rangePost)),[3,3,3,3,3,3,3])
})

test('column coexists with manual bayonets and attack-move, retreat clears the bonus',()=>{
  const g=game(),a=place(g,'musketeer')
  assert.equal(cmd(g,a,'bayonet'),'')
  assert.equal(form(g,a),'')
  assert.ok(a.every(u=>u.bayonet&&!u.guard))
  assert.equal(cmd(g,a,'bayonet'),'')
  assert.ok(a.every(u=>!u.bayonet&&u.formation==='column'))
  assert.equal(cmd(g,a,'order',{x:53,z:252,angle:0,mode:'attack'}),'')
  assert.equal(form(g,a),'')
  assert.equal(form(g,a),'')
  assert.ok(a.every(u=>u.rangePatrol&&Math.abs(u.rangePatrol.destination.z-252)<1e-6))
  assert.equal(cmd(g,a,'retreat'),'')
  assert.ok(a.every(u=>!u.formation&&u.retreating&&u.marchSpeed===MARCH_SPEED.musketeer))
  assert.ok(form(g,a))
})

test('both column penalties apply once, including projectiles already in flight',()=>{
  const g=game(),a=place(g,'musketeer',0,3),b=place(g,'musketeer',1,3,218)
  const unit=b[1]
  function hit(source){
    unit.hp=unit.maxHp
    g.hit(unit,source,32)
    return unit.maxHp-unit.hp
  }
  assert.equal(hit(a[0]),32)
  form(g,a)
  assert.equal(hit(a[0]),24)
  a[1].silent=false
  g.strike(a[1],unit)
  const shot=g.inFlight.at(-1)
  assert.equal(shot.formation,'column')
  form(g,b)
  assert.equal(hit(a[0]),30)
  form(g,a)
  assert.equal(hit(a[0]),40)
  assert.equal(hit(shot),30)
  form(g,b)
  assert.equal(hit(shot),24)
  const gren=place(g,'grenadier',0,3,213)
  form(g,gren)
  assert.equal(cmd(g,gren,'grenade',{x:53,z:220}),'')
  form(g,gren)
  assert.equal(hit(g.inFlight.at(-1)),24)
})

test('mixed orders, loss of a marcher, and a reversed LAN seat keep the right formation',()=>{
  const g=game(),a=place(g,'pikeman',1),gun=g.muster(1,'fieldgun'),cart=g.muster(1,'medic')
  assert.ok(form(g,gun))
  assert.ok(form(g,cart))
  assert.ok(form(g,a,'square'))
  assert.ok(g.command(0,{action:'formation',ids:[a[0].id],formation:'column'}))
  assert.equal(form(g,[...a,...gun,...cart]),'')
  assert.ok(!gun[0].formation&&!cart[0].formation)
  g.hit(a[10],{team:0,type:'pikeman'},500)
  run(g,1)
  const left=a.filter(u=>u.hp>0)
  assert.deepEqual(ranks(left.map(u=>u.rangePost)),[3,3,3,3,3,3,2])
  const client=game()
  applyFrame(client,structuredClone({...frame(g,1),events:[]}),1)
  assert.equal(client.companies.get(a[0].rangeSquad).formation,'column')
  const copy=client.army(0).find(m=>m[0].type==='pikeman')
  assert.equal(copy.length,20)
  assert.ok(copy.every(u=>u.formation==='column'&&u.marchSpeed===2.64))
})

test('practice deployment uses the same preview, shape and speed on restart',()=>{
  for(const role of ['jaeger','musketeer','reiter']){
    const g=new PracticeGame(undefined,()=>.98)
    const {error,units}=g.place({team:0,role,formation:'column',x:215,z:45,angle:0})
    assert.ok(!error,error)
    assert.ok(units.every(u=>u.formation==='column'&&u.marchSpeed===MARCH_SPEED[role]*1.2))
    const positions=units.map(({x,z})=>({x,z}))
    g.restart()
    assert.deepEqual(g.army(0)[0].map(({x,z})=>({x,z})),positions)
    assert.ok(g.army(0)[0].every(u=>u.formation==='column'))
  }
})

test('the bot uses a column on long transfers and deploys when it spots a threat',()=>{
  const g=game(),a=g.muster(1,'musketeer')
  g.points=g.points.filter(p=>distance(g.camps[1],p)>90)
  controlBot(g,1)
  assert.ok(a.every(u=>u.formation==='column'&&u.rangePatrol))
  const foe=g.company(0,'jaeger')
  const b=g.soldier(foe,{x:a[0].x-15,z:a[0].z+12})
  assert.ok(g.canSee(1,b))
  controlBot(g,1)
  assert.ok(a.every(u=>u.formation!=='column'&&u.marchSpeed===MARCH_SPEED.musketeer))
})
