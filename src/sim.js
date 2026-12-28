import {GUN} from './battery-rules.js'
import {trades,settlement,recipes,townTick,peacefulGoals,notice} from './economy.js'
import {makeMap} from './map.js'
import {closest,evacuate} from './depots.js'
import {cargoState,collect,transport,openRoute,workMine} from './logistics.js'
import { Navigation } from './path.js'

function building(name,desc,radius,cost,time,hp,train=[],damage=0,range=0) {
  return {name,desc,radius,cost,time,hp,train,damage,range,kind:'building'}
}
function unit(name,desc,radius,cost,time,hp,damage,range,speed,cooldown) {
  return {name,desc,radius,cost,time,hp,damage,range,speed,cooldown,kind:'unit'}
}
export const DEFS = {
  ...Object.fromEntries(Object.entries(trades).map(([k,args])=>[k,building(...args)])),
  hall: building('Ратуша','Нанимает крестьян и лечит отряды рядом после боя. Сохраните её, чтобы не проиграть.',5,{},0,2200,['worker'],12,10),
  house: building('Дом','Даёт 6 мест для жителей и солдат.',2.6,{wood:65},11,430),
  sawmill: building('Лесопилка','Лесорубы приносят на единицу дерева больше за цикл. Работает лучшая лесопилка.',3.35,{wood:95,stone:35},19,640),
  farm: building('Ферма','Приносит 2 ед. еды в секунду без участия крестьян.',3.8,{wood:90},16,460),
  barracks: building('Казарма','Готовит мечников для ближнего боя и осады.',3.7,{wood:120,stone:25},18,880,['guard']),
  range: building('Стрельбище','Обучает лучников для поддержки пехоты.',3.3,{wood:110,stone:25},18,740,['archer']),
  stable: building('Конюшня','Готовит всадников для прорыва и преследования.',3.6,{wood:145,stone:40},22,920,['rider']),
  smithy: building('Кузница','Урон всех ваших солдат +10%. Учитывается лучшая кузница.',3,{wood:110,stone:65,gold:40},21,700),
  tower: building('Башня','Обстреливает вражеские отряды в радиусе 13 м.',2.1,{wood:80,stone:90},20,940,[],20,13),
  road: {name:'Дорога',desc:'Каменная дорога ускоряет движение на 30%. Каждый метр стоит 1 ед. камня.',
    kind:'road',radius:1.5,cost:{stone:1},time:1},
  worker: unit('Крестьянин','Собирает припасы, строит и чинит здания.',.43,{food:40},8,50,5,.9,3.3,1.35),
  guard: unit('Мечник','Тяжёлая пехота. Наносит на 40% больше урона всадникам.',.49,{food:55,gold:12},11,122,16,1.04,3.45,1.26),
  archer: unit('Лучник','Стреляет с 10 м. Уязвим перед конницей, малоэффективен против зданий.',.46,{food:40,wood:28},12,68,13,10,3.55,1.55),
  musketeer: unit('Мушкетёр','Пехота полигона. Стреляет и занимает укрытия.',.46,{},0,70,23,22,2.05,9.5),
  pikeman: {...unit('Пикенёр','Пехота полигона. Вступает в ближний бой.',.46,{},0,93,28,1.48,2.9,1.55),windup:.40},
  gunner: unit('Артиллерист','Обслуживает полевую пушку.',.42,{},0,70,0,0,2.05,1),
  fieldgun: {...unit('12-фунтовая пушка','Орудие полевой батареи. Для перевозки нужен буксир.',.87,{},0,135,GUN.damage,GUN.range,0,GUN.aim+GUN.recoil+GUN.load),windup:GUN.aim},
  rider: unit('Всадник','Быстрая конница. Наносит на 50% больше урона лучникам.',.69,{food:90,gold:45},16,190,23,1.27,5.25,1.28)
}

const resourceNames = {wood:'дерева',food:'еды',stone:'камня',gold:'золота'}
const gatherAmount = {wood:4,food:4,stone:3,gold:2}
const assignment = ['wood','food','gold','stone','wood','gold','stone']
const clamp = (x,lo,hi) => Math.min(hi, Math.max(x, lo))
const distance = (a,b) => Math.hypot(a.x - b.x, a.z - b.z)
function lineDistance2(x,z,x1,z1,x2,z2,limit=1) {
  const dx = x2-x1, dz = z2-z1
  const t = clamp(((x-x1)*dx+(z-z1)*dz)/(dx*dx+dz*dz),0,limit)
  return (x-x1-t*dx)**2 + (z-z1-t*dz)**2
}
const isAlive = e => !!e && e.hp > 0
const ready = b => b.progress === 1 && b.hp > 0
const roman = ['','I','II','III']
const snapFields = [
  'time','difficulty','status','res','enemyRes','income','nextId','wave','nextWave','warned',
  'kills','losses','objectives','towers','raidEnd','repelled','guardSize','reinforce',
  'units','buildings','nodes','roads','inFlight','city','supply'
]

export class Game {
  constructor(map, difficulty=1, saved=null) {
    if(saved && (saved.mapVersion??1)!==map.version)map=makeMap(map.mission,saved.mapVersion??1)
    this.map = map
    this.supply=cargoState()
    this.mission = map.mission
    this.peace=this.mission>=3
    this.city=settlement(this.peace)
    this.events = []
    this.nav = new Navigation(map)
    this.byId = new Map()
    this.dirty = false
    if (saved) {
      if (saved.mission !== map.mission) throw Error('Сохранение относится к другой главе')
      const state = structuredClone(saved)
      for (const k of snapFields) this[k] = state[k]
      this.enemyRes ??= {food:280,wood:220,stone:0,gold:125}
      this.income.foe ??= 0
      this.supply ??= cargoState()
      this.roads ??= []
      this.city ??= settlement(this.peace)
      for (const e of [...this.units,...this.buildings,...this.nodes,...this.roads]) this.byId.set(e.id,e)
      this.nav.rebuild(this.buildings,this.nodes)
      this.nav.rev = state.revision
      this.refresh()
      return
    }

    this.time = this.wave = this.repelled = this.kills = this.losses = 0
    this.difficulty = clamp(Math.round(difficulty),0,2)
    this.status = 'playing'
    this.nextId = 1
    this.units = []
    this.buildings = []
    this.roads = []
    this.inFlight = []
    this.raidEnd = []
    this.objectives = []
    this.reinforce = 85
    this.warned = false
    this.nextWave = this.peace ? 0 : [115,120,128][map.mission] * [1.2,1,.85][this.difficulty]
    this.res = {wood:340,food:260,stone:170,gold:115}
    this.enemyRes = {food:210+75*this.mission,wood:165+45*this.mission,stone:0,gold:95+45*this.mission}
    this.income = {food:0,foe:0}
    for (const k in this.res)
      this.res[k] = Math.round((this.res[k] + this.mission * 30) * [1.32,1,.85][this.difficulty])

    if(this.peace){
      this.res.wood+=180
      this.res.stone+=110
      this.res.food+=110
    }
    this.nodes = map.nodes.map(n => this.add({...n,team:-1,kind:'node'}))
    for (const b of map.buildings) this.addBuilding(b.type,b.team,b.x,b.z,b.level || 1,true)
    this.towers = this.buildings.filter(b => b.team && b.type === 'tower').map(b => b.id)
    this.nav.rebuild(this.buildings,this.nodes)
    this.refresh()
    let workers = [0,0]
    for (const u of map.units) {
      const recruit = this.addUnit(u.type,u.team,u.x,u.z,u.level ?? (u.team ? 1 + this.mission : 1))
      if (u.type === 'worker') {
        const k = workers[u.team]++
        this.findResource(recruit,assignment[k % assignment.length])
      }
    }
    this.guardSize = this.units.filter(u => u.team && u.type !== 'worker').length
    this.refresh()
    this.checkObjectives()
  }

  save() {
    const state = {mapVersion:this.map.version,mission:this.mission,revision:this.nav.rev}
    for (const k of snapFields) state[k] = this[k]
    return structuredClone(state)
  }
  add(e) {
    e.id = this.nextId++
    this.byId.set(e.id,e)
    return e
  }
  get(id) { return this.byId.get(id) }
  event(type,e,data={}) {
    this.events.push({type,x:e.x,z:e.z,team:e.team,targetId:e.id,entityType:e.type,...data})
  }

  addBuilding(type,team,x,z,level=1,complete=false) {
    const def = DEFS[type]
    const b = this.add({
      type,team,x,z,level,kind:'building',radius:def.radius,
      progress:complete ? 1 : 0,queue:[],rally:null,cd:0,builders:0
    })
    if(type==='warehouse'){b.bin={};b.nextTrip=0;b.received=0;b.shipped=0}
    if(type==='pasture')b.herd=3
    if(type==='pasture'&&this.mission===4)b.mode=1
    this.buildingStats(b)
    b.hp = complete ? b.maxHp : b.maxHp * .1
    this.buildings.push(b)
    return b
  }
  buildingStats(b) {
    const def = DEFS[b.type], rank = b.level - 1
    b.maxHp = Math.round(def.hp * (1 + rank * .45))
    b.range = def.range ? def.range + rank : 0
    b.damage = Math.round(def.damage * (1 + rank * .35))
  }
  addUnit(type,team,x,z,level=1) {
    const def = DEFS[type]
    const p = this.nav.project(x,z)
    const u = this.add({
      type,team,x:p.x,z:p.z,level,kind:'unit',radius:def.radius,range:def.range,
      angle:team ? 2.45 : -.35,anim:'idle',task:'idle',targetId:null,focusId:null,
      path:null,cd:0,work:0,scan:0,lastCombat:-30,windup:0,strikeId:null,
      homeX:p.x,homeZ:p.z,raid:0
    })
    this.unitStats(u)
    u.hp = u.maxHp
    this.units.push(u)
    return u
  }
  unitStats(u) {
    const def = DEFS[u.type], rank = u.level - 1
    const strength = u.type === 'worker' ? 1 : 1 + rank * .15
    const forge = u.type === 'worker' ? 1 : 1 + .1 * this.forges[u.team]
    u.maxHp = Math.round(def.hp * strength)
    u.damage = Math.round(def.damage * strength * forge)
  }
  refresh() {
    this.halls = [null,null]
    this.depots = this.buildings.filter(b=>!b.team&&b.type==='warehouse'&&ready(b))
    this.forges = [0,0]
    this.mills = [0,0]
    this.cap = this.pop = this.reserved = this.foodRate = this.enemyFoodRate = 0
    for (const b of this.buildings) {
      if (!ready(b)) continue
      if (b.type === 'hall') this.halls[b.team] = b
      if (b.type === 'sawmill') this.mills[b.team] = Math.max(this.mills[b.team],b.level)
      if (b.type === 'smithy') this.forges[b.team] = Math.max(this.forges[b.team],b.level)
      if (b.team) {
        if (b.type === 'farm') this.enemyFoodRate += 1 + b.level
        continue
      }
      if (b.type === 'house') this.cap += 3 + 3 * b.level
      if (b.type === 'hall') this.cap += 8 + 4 * b.level
      if (b.type === 'farm') this.foodRate += 1 + b.level
      for (const job of b.queue) if (job.type !== 'upgrade') this.reserved++
    }
    this.cap = Math.min(100,this.cap)
    for (const u of this.units) {
      if (!u.team) this.pop++
      this.unitStats(u)
    }
  }
  rebuild() {
    this.nav.rebuild(this.buildings,this.nodes)
    for (const u of this.units) if (!this.nav.free(u.x,u.z))
      Object.assign(u,this.nav.project(u.x,u.z))
    this.dirty = false
  }

  missing(cost) {
    const needs = []
    for (const k in cost) if (this.res[k] < cost[k]) needs.push((cost[k]-this.res[k])+' '+resourceNames[k])
    return needs.length ? 'Не хватает '+needs.join(', ') : ''
  }
  spend(cost,sign=1) {
    for (const k in cost) this.res[k] -= cost[k] * sign
  }
  checkBuild(type,x,z) {
    const d = DEFS[type]
    if (this.status !== 'playing' || d?.kind !== 'building' || type === 'hall') return 'Недоступная постройка'
    if(this.peace&&['tower','barracks','stable','smithy','range'].includes(type))return 'Военные здания недоступны в мирной главе'
    const r = d.radius, m = this.map
    if (!Number.isFinite(x+z) || x < r+1 || z < r+1 || x > m.width-r-1 || z > m.height-r-1)
      return 'Слишком близко к краю карты'
    for (let j = -r; j <= r; j += .7) for (let i = -r; i <= r; i += .7) {
      if (i*i + j*j > (r+.3)**2) continue
      if (m.blocked(x+i,z+j) || m.crossing?.(x+i,z+j)) return 'Здесь вода или переправа'
    }
    for (const b of this.buildings) if ((x-b.x)**2 + (z-b.z)**2 < (r+b.radius+1.6)**2)
      return 'Слишком близко к другому зданию'
    const lane=m.route
    if(lane && lineDistance2(x,z,lane.x,lane.z,lane.x2,lane.z2)<(r+1.15)**2)
      return 'Оставьте место для тракта к промыслу'
    for (const t of this.roads) if (lineDistance2(x,z,t.x,t.z,t.x2,t.z2) < (r-.55)**2)
      return 'Здесь проходит дорога'
    for (const b of this.nodes) if ((x-b.x)**2 + (z-b.z)**2 < (r+b.radius+.55)**2)
      return 'Здесь находятся ресурсы'
    for (const u of this.units) if (u.team && (x-u.x)**2 + (z-u.z)**2 < (r+1.5)**2)
      return 'На участке противник'
    return this.missing(d.cost)
  }
  build(ids,type,x,z) {
    const workers = this.selected(ids).filter(u => u.type === 'worker')
    if (!workers.length) return 'Выберите крестьянина'
    const err = this.checkBuild(type,x,z)
    if (err) return err
    if (!workers.some(u => this.nav.project(x,z,u,DEFS[type].radius+1))) return 'Нет пути к участку'
    this.spend(DEFS[type].cost)
    const b = this.addBuilding(type,0,x,z)
    this.rebuild()
    for (const u of workers) this.assign(u,'build',b)
    return ''
  }
  roadCost(x,z,x2,z2) {
    return {stone:Math.ceil(Math.hypot(x2-x,z2-z))}
  }
  checkRoad(x,z,x2,z2,quote=false) {
    const m = this.map, length = Math.hypot(x2-x,z2-z)
    if (this.status !== 'playing') return 'Строительство недоступно'
    if (!Number.isFinite(length) || Math.min(x,z,x2,z2)<1 ||
        Math.max(x,x2)>m.width-1 || Math.max(z,z2)>m.height-1) return 'Дорога выходит за край карты'
    if (length<1.5) return 'Выберите конец дороги чуть дальше'
    // Sample the centre line using the very same water, ford and bridge
    // boundaries used by the movement grid. Existing dirt tracks can be paved.
    const samples = Math.ceil(length/.25)
    for (let i=0; i<=samples; i++) {
      if (m.blocked(x+(x2-x)*i/samples,z+(z2-z)*i/samples)) return 'Через реку можно пройти по мосту или броду'
    }
    for (const b of this.buildings)
      if (lineDistance2(b.x,b.z,x,z,x2,z2) < (b.radius-.55)**2) return 'На пути стоит здание'
    for (const n of this.nodes)
      if (lineDistance2(n.x,n.z,x,z,x2,z2) < (n.radius-.32)**2) return 'На пути деревья или залежи ресурсов'
    for (const r of this.roads)
      if (lineDistance2(x,z,r.x,r.z,r.x2,r.z2)<.36 && lineDistance2(x2,z2,r.x,r.z,r.x2,r.z2)<.36)
        return r.progress<1 ? 'Здесь уже строят дорогу' : 'Здесь уже есть дорога'
    return quote?'':this.missing(this.roadCost(x,z,x2,z2))
  }
  buildRoad(ids,x,z,x2,z2) {
    const workers = this.selected(ids).filter(u => u.type === 'worker')
    if (!workers.length) return 'Выберите крестьянина'
    const error = this.checkRoad(x,z,x2,z2)
    if (error) return error
    const length = Math.hypot(x2-x,z2-z)
    const sections = Math.ceil(length/2)
    const crew = workers.filter(u => {
      for (let i=0; i<sections; i++) {
        const t = (i+.5)/sections
        if (!this.nav.project(x+(x2-x)*t,z+(z2-z)*t,u,1.9)) return false
      }
      return true
    })
    if (!crew.length) return 'Нет пути к участку дороги'
    this.spend(this.roadCost(x,z,x2,z2))
    const road = this.add({
      type:'road',kind:'road',team:0,x,z,x2,z2,length,sections,
      radius:DEFS.road.radius,progress:0,builders:0,pulse:0
    })
    this.roads.push(road)
    for (const u of crew) this.assign(u,'road',road)
    return ''
  }
  onRoad(x,z) {
    for (const r of this.roads) if (r.progress>0 &&
      lineDistance2(x,z,r.x,r.z,r.x2,r.z2,r.progress) <= r.radius*r.radius) return true
    return false
  }
  pave(u,dt) {
    const road = this.get(u.targetId)
    if (!road || road.progress>=1) { this.assign(u,'idle'); return }
    // Work in sections. The crew stops to lay stones, then walks to the next
    // section together. Pausing an order never discards the finished portion.
    const section = Math.floor(road.progress*road.sections)
    const t = (section+.5)/road.sections
    const x = road.x+(road.x2-road.x)*t, z = road.z+(road.z2-road.z)*t
    const reach = this.nav.project(x,z,u,1.15) ? 1.15 : 1.9
    const arrived = this.approach(u,x,z,reach,dt)
    if (arrived<0) { this.assign(u,'idle'); return }
    if (!arrived) return
    u.anim = 'work'
    const extra = dt * (road.builders++ ? .58 : 1)
    road.progress = Math.min(1,road.progress + extra/road.length)
    if (road.progress>1-1e-8) road.progress = 1
    const completed = road.progress === 1
    if (road.builders===1) road.pulse -= dt
    if (road.pulse<=0 || completed) {
      road.pulse = 1.8
      const progress = road.progress
      this.event('pave',road,{progress,completed,
        x:road.x+(road.x2-road.x)*progress,z:road.z+(road.z2-road.z)*progress})
    }
    if (completed) {
      road.builders = 0
      const wasOpen=this.supply.open
      openRoute(this)
      for (const worker of this.units)if(worker.task==='road' && worker.targetId===road.id){
        if(!wasOpen&&this.supply.open)workMine(this,worker)
        else if(road.nextSection&&this.get(road.nextSection)?.progress<1)this.assign(worker,'road',this.get(road.nextSection))
        else if(road.origin&&this.get(worker.resumeNode)?.kind==='node')this.assign(worker,'gather',this.get(worker.resumeNode))
        else this.assign(worker,'idle')
      }
    }
  }
  recruitCost(type) {
    return type==='archer'&&this.city.stock.bow>0?{food:40}:DEFS[type].cost
  }
  train(id,type) {
    const b = this.get(id)
    if (this.status !== 'playing' || !b || b.team || !ready(b) || !DEFS[b.type].train.includes(type))
      return 'Найм недоступен'
    if (b.queue.length >= 5) return 'Очередь заполнена'
    if (this.pop + this.reserved >= this.cap) return this.cap >= 100 ? 'Достигнут предел населения' : 'Постройте или улучшите дом'
    const cost = this.recruitCost(type), err = this.missing(cost)
    if (err) return err
    this.spend(cost)
    const bow=type==='archer'&&!cost.wood
    if(bow)this.city.stock.bow--
    b.queue.push({type,...(bow?{bow:true}:{}),cost:{...cost},progress:0,time:DEFS[type].time/(1+.25*(b.level-1))})
    this.reserved++
    return ''
  }
  upgradeInfo(id) {
    const b = this.get(id)
    if (!b || b.kind !== 'building' || b.level >= 3) return null
    const n = b.level, l = n + 1
    const cost = b.type === 'hall'
      ? n === 1 ? {wood:160,stone:110,gold:80} : {wood:255,stone:180,gold:150}
      : {wood:Math.ceil(DEFS[b.type].cost.wood * .65 * n),stone:30*n,gold:20*n}
    const more = {
      hall:'Новый уровень построек, +4 места. Крестьяне собирают быстрее.',
      house:'+3 места для населения.',
      farm:'Доход еды вырастет до '+(l+1)+' ед. в секунду.',
      tower:'Урон вырастет до '+Math.round(DEFS.tower.damage*(1+n*.35))+', дальность до '+(13+n)+' м.',
      warehouse:'Радиус '+(18+n*6)+' м, вместимость '+(100+n*70)+', повозка берёт до '+(18+n*6)+' ед.',
      sawmill:'Лесорубы принесут на '+l+' ед. дерева больше за цикл.',
      smithy:'Урон солдат +'+l*10+'%. Учитывается лучшая кузница.'
    }
    return {cost,time:b.type === 'hall' ? 30*n : 15*n,desc:more[b.type] || (recipes[b.type]?'Скорость производства +'+n*25+'%.':b.type==='market'?'Цены продажи +'+n*25+'%.':b.type==='church'?'Вера растёт быстрее.':'') ||
      'Скорость найма +'+(25*n)+'%. Здоровье и урон новых бойцов +'+(15*n)+'%.'}
  }
  upgrade(id) {
    const b = this.get(id), info = this.upgradeInfo(id)
    if (this.status !== 'playing' || !info || b.team || !ready(b)) return 'Улучшение недоступно'
    if (b.queue.some(j => j.type === 'upgrade')) return 'Улучшение уже в очереди'
    if (b.queue.length >= 5) return 'Очередь заполнена'
    if (b.type !== 'hall' && this.halls[0].level <= b.level)
      return 'Нужна ратуша уровня '+roman[b.level+1]
    const err = this.missing(info.cost)
    if (err) return err
    this.spend(info.cost)
    b.queue.push({type:'upgrade',progress:0,time:info.time,cost:info.cost})
    return ''
  }
  cancel(id,index=0) {
    const b = this.get(id)
    if (this.status !== 'playing' || !b?.queue || b.team || !Number.isInteger(index) || !b.queue[index]) return
    const [job] = b.queue.splice(index,1)
    if(job.bow)this.city.stock.bow++
    this.spend(job.cost,-1)
    if (job.type !== 'upgrade') this.reserved--
  }

  selected(ids) {
    return [...new Set(ids)].map(id => this.get(id)).filter(e => isAlive(e) && !e.team)
  }
  assign(u,task,target=null,x=u.x,z=u.z) {
    if(u.resumeNode&&(task!=='road'||target?.origin!==this.get(u.targetId)?.origin))delete u.resumeNode
    u.task = task
    u.targetId = target?.id ?? null
    u.focusId = null
    u.goalX = x
    u.goalZ = z
    u.launchAt = this.time
    u.work = u.scan = u.windup = 0
    u.path = u.strikeId = u.slotTarget = null
    u.anim = 'idle'
    if (task === 'idle') {
      u.homeX = u.x
      u.homeZ = u.z
    }
    if (task === 'gather') u.resource = target.type
  }
  findResource(u,type) {
    const candidates = []
    for (const n of this.nodes) {
      if (n.type !== type || n.amount <= 0 || (n.remote&&!this.supply.open)) continue
      const d = (u.x-n.x)**2 + (u.z-n.z)**2
      // Avoid abandoning a village to cross the entire map for a depleted mine.
      if (d < 42**2) candidates.push({n,d})
    }
    candidates.sort((a,b) => a.d-b.d)
    for (const {n} of candidates) if (this.nav.project(n.x,n.z,u,n.radius+1.15)) {
      this.assign(u,'gather',n)
      return
    }
    this.assign(u,'idle')
  }
  formation(units,x,z,task) {
    if (!units.length) return
    const anchor = this.nav.project(x,z,units[0])
    if (!anchor) return
    if (units.length === 1) {
      this.assign(units[0],task,null,anchor.x,anchor.z)
      return
    }
    const avgX = units.reduce((a,u) => a+u.x,0)/units.length
    const avgZ = units.reduce((a,u) => a+u.z,0)/units.length
    const angle = Math.atan2(x-avgX,z-avgZ)
    const dx = Math.sin(angle), dz = Math.cos(angle)
    // Ranks face the destination. Sort along the frontage to minimise crossings.
    const rank = {guard:0,rider:0,archer:1,musketeer:1,worker:2}
    const across = (a,b) => (a.x-b.x)*dz - (a.z-b.z)*dx
    units.sort((a,b) => rank[a.type]-rank[b.type] || across(a,b))
    const cols = Math.ceil(Math.sqrt(units.length * 1.65))
    const rows = Math.ceil(units.length / cols)
    for (let j = 0; j < rows; j++) {
      const row = units.slice(j*cols,(j+1)*cols).sort(across)
      for (let i = 0; i < row.length; i++) {
        const side = (i - (row.length-1)/2) * 1.58
        const ahead = ((rows-1)/2 - j) * 1.8
        const px = anchor.x + dx * ahead + dz * side
        const pz = anchor.z + dz * ahead - dx * side
        const to = this.nav.project(px,pz,row[i]) || anchor
        this.assign(row[i],task,null,to.x,to.z)
        // Front ranks step off first. Spread very large orders over several
        // ticks so a hundred long paths need not be found in a single frame.
        row[i].launchAt += Math.floor((j*cols+i)/14) * .05
      }
    }
  }
  order(ids,x,z,targetId=null,mode='auto') {
    if (this.status !== 'playing') return
    const target = this.get(targetId)
    const moving = []
    let attackers = 0
    for (const e of this.selected(ids)) {
      if (mode === 'stop') {
        if (e.kind === 'building') e.rally = null
        else this.assign(e,'idle')
        continue
      }
      if (!Number.isFinite(x+z)) continue
      if (e.kind === 'building') {
        if (DEFS[e.type].train.length) e.rally = {x,z,targetId:target?.id ?? null}
      } else if (target?.team === 1) {
        this.assign(e,'attack',target)
        if (distance(e,target) > 25) e.launchAt += Math.floor(attackers++/14) * .05
      }
      else if (e.type === 'worker' && target?.kind === 'node') {
        if(!target.remote||this.supply.open)this.assign(e,'gather',target)
      }
      else if (e.type === 'worker' && target?.kind === 'road' && target.progress<1)
        this.assign(e,'road',target)
      else if (e.type === 'worker' && target?.kind === 'building' && target.progress < 1)
        this.assign(e,'build',target)
      else if (e.type === 'worker' && target?.kind === 'building' && (target.fire||target.hp < target.maxHp))
        this.assign(e,'repair',target)
      else moving.push(e)
    }
    this.formation(moving,x,z,mode === 'attack' ? 'patrol' : 'move')
  }
  turn(u,dx,dz,dt) {
    const difference = Math.atan2(dx,dz) - u.angle
    const max = dt * (u.type === 'rider' ? 6.5 : 10)
    u.angle += clamp(Math.atan2(Math.sin(difference),Math.cos(difference)),-max,max)
  }
  navigation(u){return this.nav}
  displace(u,dx,dz) {
    const x = u.x + dx, z = u.z + dz
    const nav=this.navigation(u)
    if (nav.free(x,z)) { u.x = x; u.z = z; return true }
    if (dx && nav.free(x,u.z)) { u.x = x; return true }
    if (dz && nav.free(u.x,z)) { u.z = z; return true }
    return false
  }
  // Return 1 on arrival, 0 while walking, -1 if the target is unreachable.
  approach(u,x,z,reach,dt) {
    const dist = Math.hypot(u.x-x,u.z-z)
    if (dist <= (reach || (this.map.range ? .08 : .25))) {
      u.path = null
      this.turn(u,x-u.x,z-u.z,dt)
      return 1
    }
    if (u.launchAt >= this.time - .00001) {
      this.turn(u,x-u.x,z-u.z,dt)
      return 0
    }
    const nav=this.navigation(u)
    if (u.path?.length && u.rev !== nav.rev) {
      const next = u.path[0]
      if (nav.line(u.x,u.z,next.x,next.z)) u.rev = nav.rev
    }
    if (!u.path || u.rev !== nav.rev || u.reach !== reach ||
        Math.hypot(u.pathX-x,u.pathZ-z) > Math.min(4,dist * .20 + .22)) {
      u.path = nav.path(u,x,z,reach)
      u.pathX = x
      u.pathZ = z
      u.rev = nav.rev
      u.reach = reach
      u.slow = 0
      u.closest = 1e5
    }
    if (!u.path) return -1
    const spot = u.path[0]
    if (!spot) { u.path = null; return reach ? 0 : 1 }
    const dx = spot.x-u.x, dz = spot.z-u.z
    const d = Math.hypot(dx,dz)
    this.turn(u,dx,dz,dt)
    u.anim = 'walk'
    // Pivot before setting off, accelerate over the first stride and brake
    // near the destination. Mounted units take longer to reverse direction.
    const facing = d ? (dx*Math.sin(u.angle)+dz*Math.cos(u.angle))/d : 1
    const acceleration = u.type === 'rider' ? 12 : 16
    const prior = this.time-u.lastStep < dt*1.5 ? u.speed : 0
    const surface = this.surfaceSpeed?.(u)??(this.roads.length && this.onRoad(u.x,u.z) ? 1.3 : 1)
    const terrain = this.map.travelFactor?.(u.x,u.z,dx,dz,u) ?? 1
    const forward = (u.marchSpeed??DEFS[u.type].speed) * surface * terrain * (u.rangeCohesion??1) * (.08 + .92*Math.max(0,facing))
    const braking = u.path.length === 1 ? Math.sqrt(2*acceleration*d) : Infinity
    u.speed = Math.min(prior + acceleration*dt,forward,braking)
    u.lastStep = this.time
    const step = Math.min(d,u.speed*dt)
    if (d && !this.displace(u,dx*step/d,dz*step/d)) u.path = null
    else if (d <= step + .001) {
      u.path.shift()
      u.closest = 1e5
      if (!u.path.length) {
        u.path = null
        if (!reach) return 1
      }
    } else {
      if (d < u.closest - .15) { u.closest = d; u.slow = 0 }
      else if ((u.slow += dt) > .85) {
        if (!reach && dist < 3.75 && (!this.map.range || nav.line(u.x,u.z,x,z))) {
          u.path = null
          return 1
        }
        u.path = null
      }
    }
    return 0
  }
  separate() {
    const list = this.map.range ? this.units.filter(u=>!u.parentId) : this.units
    for (let i = 0; i < list.length; i++) {
      const a = list[i]
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j]
        let dx = a.x-b.x
        if (Math.abs(dx) > 1.5) continue
        // The drawbars govern spacing within a train. A reversing wagon
        // otherwise pushes its own trailer back into its path every tick.
        if ((a.towedBy||b.towedBy)&&(a.towedBy??a.id)===(b.towedBy??b.id)) continue
        let dz = a.z-b.z
        // Squadmates may turn sideways to pass at a choke point. Restore
        // full spacing at rest, on contact, and around the gun carriage.
        const passing = this.map.range && a.team===b.team && !a.crew && !b.crew &&
          (a.anim==='walk' || b.anim==='walk')
        if (passing && a.rangeSquad===b.rangeSquad && (a.squeezeUntil>this.time || b.squeezeUntil>this.time)) continue
        const r = passing ? .58 : a.radius+b.radius+.06
        if (dx*dx + dz*dz >= r*r) continue
        if (!dx && !dz) { dx = .01 * Math.cos(i+j); dz = .01 * Math.sin(i+j) }
        const d = Math.hypot(dx,dz)
        const correction = (r - d) * .8 / d
        const aWeight = passing && a.anim!=='walk' ? .03 : a.anim === 'attack' ? .19 : a.anim === 'walk' ? .55 : 1
        const bWeight = passing && b.anim!=='walk' ? .03 : b.anim === 'attack' ? .19 : b.anim === 'walk' ? .55 : 1
        const fraction = aWeight / (aWeight+bWeight)
        const ax = dx*correction, az = dz*correction
        const moved = this.displace(a,ax*fraction,az*fraction)
        this.displace(b,-ax*(moved ? 1-fraction : 1),-az*(moved ? 1-fraction : 1))
      }
    }
  }
  work(u,dt) {
    const t = this.get(u.targetId)
    if (u.task === 'gather' && !t?.amount) { this.findResource(u,u.resource); return }
    if (!t || t.hp <= 0 || (t.kind === 'building' && ready(t) && !t.fire && t.hp >= t.maxHp)) {
      this.assign(u,'idle')
      return
    }
    const arrived = this.approach(u,t.x,t.z,t.radius+1.16,dt)
    if (arrived < 0) { this.assign(u,'idle'); return }
    if (!arrived) return
    u.anim = 'work'
    if(t.fire){
      t.fire=Math.max(0,t.fire-dt)
      if(t.fire<1e-8){t.fire=0;notice(this,'Огонь потушен. Крестьяне ремонтируют здание.',t)}
      return
    }
    if (u.task === 'gather') {
      const hall = this.halls[u.team]
      u.work += dt * (1 + .2 * ((hall?.level ?? 1) - 1)) * (!u.team&&closest(this,t,1)?1.25:1)
      if (u.work < 1.8) return
      u.work -= 1.8
      const amount = Math.min(t.amount,gatherAmount[t.type]+(t.type==='wood'?this.mills[u.team]:0))
      t.amount -= amount
      collect(this,u,t,amount)
      this.event('gather',u,{resource:t.type,amount})
      if (t.amount <= 0) {
        this.byId.delete(t.id)
        this.nodes.splice(this.nodes.indexOf(t),1)
        this.dirty = true
      }
    } else if (t.progress < 1) {
      const rate = (t.builders++ ? .58 : 1) / DEFS[t.type].time
      const extra = Math.min(1-t.progress,dt*rate)
      t.progress += extra
      t.hp = Math.min(t.maxHp,t.hp + extra * t.maxHp * .9)
      if (t.progress >= 1 - 1e-8) {
        t.progress = 1
        if (t.maxHp-t.hp < .01) t.hp = t.maxHp
        this.refresh()
        this.event('build',t)
      }
    } else {
      u.task = 'repair'
      t.hp = Math.min(t.maxHp,t.hp + 27 * dt / (1 + t.builders++ * .6))
    }
  }

  finishJob(b,dt) {
    const job = b.queue[0]
    if (!job) return
    job.progress = Math.min(1,job.progress + dt / job.time)
    if (job.progress < 1 - 1e-8) return
    if (job.type === 'upgrade') {
      b.level++
      const old = b.maxHp
      this.buildingStats(b)
      b.hp += b.maxHp-old
      b.queue.shift()
      for (const queued of b.queue) queued.time = DEFS[queued.type].time/(1+.25*(b.level-1))
      this.refresh()
      this.event('upgrade',b)
      return
    }
    if (this.pop >= this.cap) return
    const u = this.spawn(b,job.type)
    if (!u) return
    b.queue.shift()
    this.pop++
    this.reserved--
    this.event('train',u)
    if (b.rally) this.order([u.id],b.rally.x,b.rally.z,b.rally.targetId)
  }
  spawn(b,type) {
    let best = null, score = Infinity
    for (let i=0; i<32; i++) {
      const a = (i%2 ? 1 : -1) * Math.ceil(i/2) * Math.PI/16
      const x = b.x + Math.sin(a)*(b.radius+1.35)
      const z = b.z + Math.cos(a)*(b.radius+1.35)
      if (!this.nav.free(x,z)) continue
      let penalty = i
      for (const u of this.units) if ((u.x-x)**2 + (u.z-z)**2 < 2.2) penalty += 50
      if (penalty < score) { best = {x,z}; score = penalty }
      if (score === 0) break
    }
    if (!best) best = this.nav.project(b.x,b.z,null,b.radius+3)
    return best && this.addUnit(type,b.team,best.x,best.z,b.level)
  }

  // Idle defenders have a leash. Attack-move regroups on the original
  // destination after every engagement, unlike a direct attack order.
  enemy(u) {
    let best = null, score = Infinity
    const sentry = u.kind === 'building'
    const idle = u.task === 'idle'
    const watch = sentry ? u.range : idle ? 13 : 11
    const consider = e => {
      if (e.team === u.team || e.hp <= 0) return
      const dx = e.x-u.x, dz = e.z-u.z
      // Nearby troops intervene when an archer is picking off a neighbour.
      const active = idle && e.kind === 'unit' && this.time-e.lastCombat < 4
      const hall = this.halls[u.team]
      const alarm = active && hall && Math.hypot(u.homeX-hall.x,u.homeZ-hall.z) < 17 && distance(e,hall) < 17
      const notice = alarm ? 34 : active ? 19 : watch
      if (Math.abs(dx) > notice+e.radius || Math.abs(dz) > notice+e.radius) return
      const d = Math.hypot(dx,dz) - e.radius
      if (d > notice) return
      if (idle && !alarm && Math.hypot(e.x-u.homeX,e.z-u.homeZ) > 20+e.radius) return
      if (e.kind === 'building' && idle && !e.damage && d > u.range+.5) return
      const threat = e.kind === 'building' ? (e.damage ? 2 : 5) : e.type === 'worker' ? 3 : 0
      const cost = d + threat - (u.focusId === e.id ? 2.5 : 0)
      if (cost < score) { best = e; score = cost }
    }
    for (const e of this.units) consider(e)
    if (!sentry) for (const e of this.buildings) consider(e)
    return best
  }
  hit(t,source,amount) {
    if (!isAlive(t)) return
    t.hp = Math.max(0,t.hp-amount)
    t.lastCombat = this.time
    this.event('hit',t,{team:source.team,entityType:source.type,amount})
    if (t.hp > 0) return
    this.event('death',t)
    if (t.kind === 'building') {evacuate(this,t);this.dirty = true}
    else if (t.team) this.kills++
    else this.losses++
    this.casualties = true
  }
  strike(u,t) {
    let damage = u.damage
    if (u.type === 'guard' && t.type === 'rider') damage *= 1.4
    if (u.type === 'rider' && t.type === 'archer') damage *= 1.5
    if (t.kind === 'building') {
      damage *= u.type === 'archer' ? .31 : u.type === 'guard' ? 1 : .72
      damage *= 1 - (t.level - 1) * .1
    }
    if (u.team) damage *= [.72,1,1.15][this.difficulty]
    damage = Math.max(1,Math.round(damage))
    if (u.range >= 5) {
      const duration = Math.max(.12,distance(u,t)/27)
      this.event('shot',u,{targetId:t.id,targetX:t.x,targetZ:t.z,duration})
      this.inFlight.push({id:t.id,type:u.type,team:u.team,damage,time:this.time+duration})
    } else this.hit(t,u,damage)
  }
  // Give melee troops room to encircle a building instead of piling onto
  // the single point where their route first touches its walls.
  assaultPosition(u,t,dt) {
    const r = t.radius + u.range - .18
    if (u.slotTarget !== t.id || u.slotRev !== this.nav.rev) {
      const bearing = Math.atan2(u.x-t.x,u.z-t.z)
      const count = Math.floor(Math.PI*2*r/(u.radius*2+.18))
      const step = Math.PI*2/count
      const start = Math.round(bearing/step)
      const component = this.nav.region[this.nav.cell(u.x,u.z)]
      u.slotTarget = null
      for (let i=0; i<count; i++) {
        const a = step * (start + Math.ceil(i/2)*(i%2 ? 1 : -1))
        const x = t.x + r*Math.sin(a), z = t.z + r*Math.cos(a)
        if (this.nav.region[this.nav.cell(x,z)] !== component) continue
        let taken = false
        for (const e of this.units) {
          if (e === u || e.team !== u.team) continue
          const d2 = (u.radius + e.radius + .05)**2
          const reserved = e.slotTarget === t.id && (e.targetId === t.id || e.focusId === t.id)
          if ((e.x-x)**2 + (e.z-z)**2 < d2 || (reserved && (e.slotX-x)**2 + (e.slotZ-z)**2 < d2)) {
            taken = true
            break
          }
        }
        if (taken) continue
        u.slotTarget = t.id
        u.slotRev = this.nav.rev
        u.slotX = x
        u.slotZ = z
        u.path = null
        break
      }
    }
    if (u.slotTarget !== t.id) return this.approach(u,t.x,t.z,t.radius+u.range,dt)
    if (this.approach(u,u.slotX,u.slotZ,0,dt) !== 1) return 0
    if (distance(u,t) > t.radius+u.range+.08) { u.slotTarget = null; return 0 }
    this.turn(u,t.x-u.x,t.z-u.z,dt)
    return 1
  }
  combatReach(u,t) { return u.range }
  fight(u,t,dt) {
    const d = distance(u,t)
    const assault = t.kind === 'building' && u.range < 5 && d > t.radius+u.range && d < t.radius+7
    const arrived = assault ? this.assaultPosition(u,t,dt) : this.approach(u,t.x,t.z,t.radius+this.combatReach(u,t),dt)
    if (arrived < 0) {
      u.focusId = null
      if (u.task === 'attack') this.assign(u,'idle')
      return
    }
    if (!arrived) return
    u.anim = 'attack'
    u.lastCombat = this.time
    if (u.cd <= 0) {
      u.windup = DEFS[u.type].windup ?? (u.type === 'musketeer' ? .27 : u.type === 'archer' ? .44 : .32)
      u.strikeId = t.id
    }
  }
  updateUnit(u,dt,workDt=dt) {
    u.anim = 'idle'
    u.cd -= workDt
    if (u.windup > 0) {
      const t = this.get(u.strikeId)
      u.windup = Math.max(0,u.windup-workDt)
      if (isAlive(t)) {
        u.anim = 'attack'
        this.turn(u,t.x-u.x,t.z-u.z,dt)
        if (u.windup <= 0) {
          if (t.rangeRoom || distance(u,t) <= this.combatReach(u,t) + t.radius + 1.25) this.strike(u,t)
          u.cd = u.attackRecovery ?? DEFS[u.type].cooldown - (DEFS[u.type].windup ?? (u.type === 'musketeer' ? .27 : u.type === 'archer' ? .44 : .32))
          u.strikeId = null
        }
        return
      }
      u.windup = 0
      u.strikeId = null
    }
    const hall = this.halls[u.team]
    if (!this.map.control && isAlive(hall) && u.hp < u.maxHp && this.time-u.lastCombat > 10 && distance(u,hall) < 14)
      u.hp = Math.min(u.maxHp,u.hp + (1 + hall.level)*dt)
    if (u.task === 'road') { this.pave(u,dt); return }
    if (u.task === 'build' || u.task === 'repair' || u.task === 'gather') {
      this.work(u,dt)
      return
    }
    if (u.task === 'attack') {
      const t = this.get(u.targetId)
      if (isAlive(t)) { this.fight(u,t,dt); return }
      this.assign(u,'idle')
    }
    if (u.type !== 'worker' && u.task !== 'move') {
      let t = this.get(u.focusId)
      u.scan -= dt
      if (u.scan <= 0 || (u.focusId && !isAlive(t))) {
        t = this.enemy(u)
        u.scan = .25+(u.id%6)*.025
        if (u.focusId !== (t?.id ?? null)) u.path = null
        u.focusId = t?.id ?? null
      }
      if (isAlive(t)) { this.fight(u,t,dt); return }
    }
    if (u.task === 'move' || u.task === 'patrol') {
      if (this.approach(u,u.goalX,u.goalZ,0,dt)) this.assign(u,'idle')
    } else if (u.type !== 'worker' && Math.hypot(u.homeX-u.x,u.homeZ-u.z) > 3) {
      if (this.approach(u,u.homeX,u.homeZ,0,dt)) this.assign(u,'idle')
    }
  }
  updateBuildings(dt) {
    let food=this.foodRate
    for(const b of this.buildings)if(!b.team&&b.type==='farm'&&b.fire)food-=1+b.level
    this.income.food += food * dt
    const harvested = Math.floor(this.income.food + 1e-9)
    this.res.food += harvested
    this.income.food -= harvested
    this.income.foe += this.enemyFoodRate * dt
    const enemyHarvest = Math.floor(this.income.foe + 1e-9)
    this.enemyRes.food += enemyHarvest
    this.income.foe -= enemyHarvest
    for (const b of this.buildings) {
      b.builders = 0
      if (!ready(b)) continue
      if(b.fire)continue
      if (b.queue.length) this.finishJob(b,dt)
      if (b.damage && (b.cd -= dt) <= 0) {
        const t = this.enemy(b)
        if (t) this.strike(b,t)
        b.cd = !t ? .2 : b.type === 'tower' ? 1.55 : 2.15
      }
    }
  }

  // Enemy recruitment draws from actual mines, fields and lumber camps.
  // Even a bankrupt settlement can call up one local militiaman per raid.
  aiRecruit(source,type,levy=false) {
    const cost = DEFS[type].cost
    let affordable = true
    for (const k in cost) if (this.enemyRes[k] < cost[k]) affordable = false
    if (!affordable && !levy) return null
    const unit = this.spawn(source,type)
    if (unit && affordable) for (const k in cost) this.enemyRes[k] -= cost[k]
    return unit
  }
  raid() {
    const home = this.halls[0], foe = this.halls[1]
    if (!isAlive(home) || !isAlive(foe)) return
    const bases = {}
    for (const b of this.buildings) if (b.team && ready(b))
      for (const k of DEFS[b.type].train) bases[k] = b
    this.wave++
    const m = this.mission
    const starting = [3,5,7][m], limit = [7,13,21][m]
    const growth = (this.wave-1) * [1.5,1.8,2.4][m]
    const count = Math.round(Math.min(limit,starting+growth) * [.72,1,1.25][this.difficulty])
    const troops = []
    const roster = m ? ['guard','guard','archer','rider','archer','guard','rider'] : ['guard','guard','archer']
    for (let i=0; i<count; i++) {
      let type = roster[i%roster.length], source = bases[type]
      // Knocking out production buildings weakens later attacks.
      if (!source && !m && type === 'archer') source = bases.guard
      if (!source && i < 2) { source = foe; type = 'guard' }
      if (!source) continue
      const u = this.aiRecruit(source,type,i===0)
      if (!u) continue
      u.raid = this.wave
      troops.push(u)
    }
    this.formation(troops,home.x,home.z,'patrol')
    this.raidEnd.push({wave:this.wave,time:this.time})
    this.event('wave',troops[0] || foe,{text:'Враг идёт к городу. Численность отряда — '+troops.length+'.'})
    this.nextWave = Math.max(80,[126,135,137][m] - Math.max(0,this.wave-2)*6) * [1.16,1,.86][this.difficulty]
    this.warned = false
  }
  ai(dt) {
    const foe = this.halls[1]
    if (!isAlive(foe)) return
    this.nextWave -= dt
    if (!this.warned && this.nextWave <= 25) {
      this.warned = true
      this.event('warn',foe,{text:'Разведчики заметили сбор войск. До выхода врага 25 секунд.'})
    }
    if (this.nextWave <= 0) this.raid()
    // Recall a stranded remnant after a long, unsuccessful sortie.
    for (let i=this.raidEnd.length-1; i>=0; i--) {
      const raid = this.raidEnd[i]
      const survivors = this.units.filter(u => u.raid === raid.wave && u.hp>0)
      if (survivors.length) {
        if (this.time-raid.time < 140 || survivors.some(u => this.time-u.lastCombat < 30)) continue
        for (const u of survivors) u.raid = 0
        this.formation(survivors,foe.x,foe.z+7,'move')
      }
      this.raidEnd.splice(i,1)
      this.repelled++
    }
    if ((this.reinforce -= dt) > 0) return
    this.reinforce = [84,60,44][this.mission] * [1.4,1,.8][this.difficulty]
    const villagers = this.units.filter(u => u.team && u.type === 'worker')
    if (villagers.length < 3 && !this.units.some(u => !u.team && distance(u,foe)<18)) {
      const resource = ['gold','food','wood'].find(k => !villagers.some(u => u.resource === k))
      const worker = this.aiRecruit(foe,'worker')
      if (worker) this.findResource(worker,resource)
      return
    }
    const garrison = this.units.filter(u => u.team && !u.raid && u.type !== 'worker').length
    if (garrison >= this.guardSize) return
    const bases = this.buildings.filter(b => b.team && ready(b) && b.type !== 'hall' && DEFS[b.type].train.length)
    if (bases.length) {
      const b = bases[garrison % bases.length]
      this.aiRecruit(b,DEFS[b.type].train[0])
    }
  }
  keepTown(){
    if(!this.peace||this.status!=='won')return false
    this.city.free=true
    this.status='playing'
    this.checkObjectives()
    return true
  }
  checkObjectives() {
    const home = this.halls[0], foe = this.halls[1]
    if (!isAlive(home)) { this.status = 'lost'; return }
    if(this.peace){
      if(this.city.free){
        this.objectives=[{text:'Свободное строительство',done:true},{text:'Жители · '+this.pop+'/'+this.cap,done:false},{text:'Доход города · '+this.city.earned,done:false}]
        return
      }
      this.objectives=peacefulGoals(this)
      if(this.objectives.every(o=>o.done))this.status='won'
      return
    }
    if (this.mission === 0) {
      const count = this.units.reduce((n,u) => n + (!u.team && u.type !== 'worker' ? 1 : 0),0)
      const built = this.objectives[0]?.done || this.buildings.some(b => !b.team && b.type === 'barracks' && ready(b))
      const enlisted = this.objectives[1]?.done || count >= 6
      this.objectives = [
        {text:'Построить казарму',done:built},
        {text:'Собрать войско · '+(enlisted ? 6 : count)+'/6',done:enlisted},
        {text:'Отразить набеги · '+Math.min(2,this.repelled)+'/2',done:this.repelled >= 2}
      ]
    } else if (this.mission === 1) {
      const destroyed = this.towers.filter(id => !this.get(id)).length
      this.objectives = [
        {text:'Улучшить ратушу до II уровня',done:home.level>=2},
        {text:'Снести вражеские башни · '+destroyed+'/'+this.towers.length,done:destroyed===this.towers.length}
      ]
    } else {
      this.objectives = [{text:'Разрушить вражескую ратушу',done:!isAlive(foe)}]
    }
    if (!isAlive(foe) || this.objectives.every(o => o.done)) this.status = 'won'
  }
  tick(dt) {
    if (this.status !== 'playing' || dt <= 0) return
    this.time += dt
    for (let i = this.inFlight.length-1; i>=0; i--) {
      const shot = this.inFlight[i]
      if (shot.time > this.time) continue
      this.hit(this.get(shot.id),shot,shot.damage)
      this.inFlight.splice(i,1)
    }
    if(!this.peace)this.ai(dt)
    townTick(this,dt)
    this.updateBuildings(dt)
    for (const road of this.roads) if (road.progress<1) road.builders = 0
    for (const u of this.units) if (u.hp > 0) this.updateUnit(u,dt)
    if (this.casualties) {
      this.casualties = false
      const keep = e => {
        if (e.hp > 0) return true
        this.byId.delete(e.id)
        return false
      }
      this.units = this.units.filter(keep)
      this.buildings = this.buildings.filter(keep)
      this.refresh()
    }
    if (this.dirty) this.rebuild()
    this.separate()
    if(this.halls[0])transport(this,dt)
    this.checkObjectives()
  }
}
