import * as T from 'three/webgpu'
import {part,wheels,carriage} from './caravan.js'
import {offset,distance} from './range-tactics.js'
import {SUPPORT} from './control-rules.js'

const cloth=0xe6d9ad,wood=0x734932,oak=0xad7a45,steel=0x454344,brass=0xdab05d
const colour=team=>team?0xa23c2e:0x235282
const white=0xfff5d7,green=0x20645b
const pi=Math.PI
function chest(add,beam,x,y,z,w=.7){
  beam(oak,x,y,z,w,.39,.45)
  beam(wood,x,y+.18,z,w+.03,.05,.49)
  for(const s of [-1,1])beam(steel,x+s*w*.34,y,z,.039,.432,.494)
  beam(brass,x,y+.09,z+.24,.12,.093,.028)
}
function sign(beam,x,y,z,k,base){
  beam(base,x,y,z,k,k,.046)
  for(const s of [-1,1]){
    beam(white,x,y,z+s*.03,.7*k,.2*k,.028)
    beam(white,x,y,z+s*.03,.2*k,.71*k,.029)
  }
}

function infirmary(add,beam,team){
  const stripe=colour(team)
  // Double-pitched canvas with an open flap, timber cots and folded linen.
  for(const s of [-1,1]){
    beam(cloth,1.85*s,.84,0,.064,1.85,4.55)
    beam(wood,1.8*s,.1,0,.1,.1,4.65)
    for(let j=0;j<7;j++){
      const z=(j-3)*.696
      beam(j===0||j===6?stripe:j%2?cloth:0xf0e4c7,1.02*s,2.41,z,2.55,.085,.706,0,0,-s*.65)
      beam(0xb09a78,1.03*s,2.45,z+.34,2.55,.027,.023,0,0,-s*.65)
    }
    beam(cloth,s*1.39,.93,2.25,.96,1.88,.072,0,0,s*.1)
    for(const z of [-2.27,0,2.27]){
      beam(wood,s*1.84,.91,z,.09,1.99,.09)
      beam(wood,s*2.44,.87,z,.037,2.23,.037,0,0,.56*s)
      beam(wood,s*2.97,.1,z,.07,.42,.073)
    }
    beam(wood,1.12*s,.34,.18,.85,.14,3.2)
    beam(0xb4aa91,1.12*s,.5,.18,.8,.22,3.17)
    beam(cloth,1.12*s,.71,1.3,.68,.21,.44)
  }
  for(const s of [-1,1]){
    const z=2.28*s
    for(let j=0;j<12;j++)beam(cloth,0,1.84+j*.111,z,3.63-j*.294,.12,.08)
    beam(wood,0,1.59,z,.102,3.35,.102)
    sign(beam,0,2.21,z+s*.095,.86,green)
  }
  beam(cloth,0,.88,-2.25,3.7,1.86,.12)
  beam(wood,0,3.2,0,.107,.108,5.2)
  beam(wood,-2.01,2.13,2.42,.08,4.41,.08)
  add(new T.SphereGeometry(.108,10,7),brass,-2.01,4.37,2.42)
  sign(beam,-1.46,3.77,2.42,1.05,green)
  chest(add,beam,1.55,.24,2.82,1.15)
  chest(add,beam,1.73,.68,2.77,.74)
  for(let j=0;j<4;j++)add(new T.CylinderGeometry(.138,.138,.55,12),white,-1.51+(j%2)*.267,.18+Math.floor(j/2)*.267,2.76,pi/2)
}
function cartBody(add,beam,team,role){
  carriage(add,beam,role!=='medic')
  const stripe=colour(team)
  for(const s of [-1,1]){
    beam(stripe,.708*s,.5,0,.06,.215,1.64)
    for(let j=-2;j<=2;j++)beam(brass,.749*s,.5,j*.35,.023,.048,.048)
  }
  if(role==='evac'){
    // Ribbed cloth tilt with white insignia visible from the tactical camera.
    for(let j=-4;j<=4;j++){
      const a=j*pi/9
      beam(j%2?cloth:0xf2e4c0,.712*Math.sin(a),.88+.728*Math.cos(a),0,.27,.052,1.99,0,0,-a)
    }
    for(const s of [-1,1]){
      beam(cloth,.698*s,.82,0,.066,.54,1.99)
      beam(green,.742*s,.88,0,.038,.67,.77)
      beam(white,.769*s,.88,0,.022,.46,.143)
      beam(white,.769*s,.88,0,.022,.143,.48)
    }
    for(const z of [-.94,0,.94])add(new T.TorusGeometry(.738,.031,6,20,pi),wood,0,.874,z)
    beam(green,0,1.64,0,.68,.041,.75)
    beam(white,0,1.67,0,.51,.034,.15);beam(white,0,1.67,0,.15,.035,.51)
    beam(0x62564e,0,.45,0,1.12,.4,1.7)
    for(const z of [-.41,.45])beam(cloth,0,.68,z,1.09,.105,.72)
  }else if(role==='supply'){
    for(const side of [-1,1]){
      chest(add,beam,side*.342,.54,-.58,.63)
      chest(add,beam,side*.342,.54,.05,.63)
      const barrel=new T.CylinderGeometry(.263,.23,.66,14)
      add(barrel,oak,side*.35,.67,.64)
      for(const h of [.44,.86,.98])add(new T.CylinderGeometry(.275,.275,.048,14),steel,side*.35,h,.64)
    }
    chest(add,beam,0,.96,-.29,.96)
    for(const s of [-1,1]){
      beam(wood,s*.66,.95,-.9,.045,1.35,.045)
      beam(stripe,s*.66,1.47,-.88,.07,.36,.54)
      for(const dz of [-.12,0,.12])beam(brass,s*.66,1.47,-.88+dz,.084,.21,.05)
    }
  }else if(role==='medic'){
    for(const x of [-.37,.37])beam(wood,x,.568,0,.37,.061,1.67)
    beam(wood,0,1.04,-.94,.057,1.87,.056)
    sign(beam,0,1.89,-.94,.63,green)
    chest(add,beam,0,.45,-1.14,.89)
    for(let i=-1;i<=1;i++)add(new T.CylinderGeometry(.091,.091,.34,9),white,i*.208,.77,-1.12,pi/2)
  }else{
    for(const s of [-1,1])beam(wood,s*.49,.08,3.57,.046,.05,2.65)
    for(const s of [-1,1])beam(steel,s*.32,.08,-1.24,.09,.122,1.08,0,s*.58)
    beam(steel,0,.06,-1.62,.26,.11,.18)
    add(new T.TorusGeometry(.146,.044,7,18),brass,0,.06,-1.73,pi/2)
    add(new T.CylinderGeometry(.051,.043,.214,8),steel,0,.072,-1.74)
    chest(add,beam,0,.431,.57,1.11)
    for(let j=0;j<4;j++)add(new T.TorusGeometry(.422,.047,7,22),0xbe9461,0,.36+j*.093,-.27,pi/2)
    for(const x of [-.51,.51])beam(steel,x,.735,-.17,.083,.079,1.85)
  }
}

function barrelRack(add,beam){
  for(const z of [-.64,.53]){
    beam(wood,0,1.2,z,1.25,.11,.15)
    for(const x of [-.53,.53])beam(wood,x,1.03,z,.085,.42,.09)
  }
  for(const x of [-.35,-.12,.12,.35]){
    add(new T.CylinderGeometry(.099,.075,1.93,12),steel,x,1.35,-.18,pi/2)
    for(const z of [-1.1,-.61,.51,.7])add(new T.CylinderGeometry(.11,.11,.049,12),brass,x,1.35,z,pi/2)
    add(new T.CylinderGeometry(.06,.06,.018,12),0x191816,x,1.35,-1.15,pi/2)
  }
  for(const z of [-.62,.53])beam(cloth,0,1.46,z,1.1,.035,.078)
}

export function supportView(scene){
  const cache=new Map(),items=new Map()
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.84,side:T.DoubleSide})
  function mesh(name,build){
    if(!cache.has(name))cache.set(name,part(build))
    const m=new T.Mesh(cache.get(name),material)
    m.castShadow=m.receiveShadow=true
    return m
  }
  function get(id,role,team){
    if(items.has(id))return items.get(id)
    const body=mesh(role+team,(a,b)=>role==='tent'?infirmary(a,b,team):cartBody(a,b,team,role))
    const item={body}
    if(role!=='tent'){
      item.wheels=mesh('wheels',wheels)
      body.add(item.wheels)
      if(role==='supply'){
        item.rack=mesh('barrelRack',barrelRack)
        body.add(item.rack)
      }
      if(role==='tow'){
        item.bars=Array.from({length:3},()=>{
          const bar=mesh('towbar',(add,beam)=>{
            beam(oak,0,0,.5,.106,.105,1)
            for(const z of [.08,.86]){
              beam(steel,0,0,z,.144,.142,.19)
              add(new T.CylinderGeometry(.042,.042,.184,8),brass,0,0,z)
            }
            for(const side of [-1,1])beam(steel,.075*side,0,.94,.028,.075,.19)
          })
          scene.add(bar)
          return bar
        })
      }
    }
    items.set(id,item);scene.add(body)
    return item
  }
  function update(v,units,actors){
    const g=v.game,y=v.footY
    for(const {body,bars} of items.values()){body.visible=false;for(const bar of bars??[])bar.visible=false}
    for(const h of g.hospitals)if(g.camps[h.team].hp&&v.sees(h.x,h.z,8)){
      const {body}=get('hospital'+h.team,'tent',h.team)
      body.visible=true;body.position.set(h.x,y(h.x,h.z),h.z);body.rotation.y=h.angle
    }
    for(const u of units)if(u.support){
      const {body,wheels,bars,rack}=get(u.id,u.support,u.team)
      if(rack)rack.visible=!!u.kit
      const a=u.angle,f=offset(u,a,0,2.4),l=offset(u,a,.8),r=offset(u,a,-.8)
      const base=y(u.x,u.z)
      body.visible=true
      body.position.set(u.x,base+.57,u.z)
      body.rotation.set(-Math.atan2(y(f.x,f.z)-base,2.4),a,Math.atan2(y(l.x,l.z)-y(r.x,r.z),1.6),'YXZ')
      wheels.rotation.x=(u.travel??0)/.56
      const add=(i,p,type,inside,angle,anim,more={})=>actors.push({id:-10000-u.id*10-i,type,team:u.team,
        inside,size:1,x:p.x,z:p.z,angle,anim,windup:0,cd:0,...more})
      const pair=SUPPORT[u.support].cost.horses>=2
      for(const side of pair?[-1,1]:[0]){
        const horse=offset(u,a,side*.559,2.38)
        add(1+side,horse,'rider',side<0?'driver':'horse',a,u.anim)
        if(u.support==='tow')add(5+side,offset(u,a,side*.56,4.95),'rider','horse',a,u.anim)
      }
      if(u.staff)for(const [i,m] of u.staff.entries()){
        const side=i%2?1:-1
        add(3+i,m,'worker','medic',m.riding?a+side*pi/2:m.angle,m.anim,
          {riding:m.riding,treating:m.treating,floor:m.riding?base+1.15:undefined})
      }
      if(u.orderly){
        const m=u.orderly
        add(3,m,'worker','medic',m.angle,m.anim,{treating:!!u.loading})
      }
      if(bars&&u.towing&&u.mode!=='deliver'){
        const train=g.guns.filter(m=>m.towedBy===u.id).sort((a,b)=>a.slot-b.slot)
        let p=offset(u,a,0,-1.7)
        for(const gun of train){
          const bar=bars[gun.slot]
          if(!bar)continue
          const hook=offset(gun,gun.angle,0,-1.74)
          const span=distance(p,hook),rise=y(hook.x,hook.z)+.65-y(p.x,p.z)-.63
          bar.visible=span>.08&&span<3.8
          bar.position.set(p.x,y(p.x,p.z)+.63,p.z)
          bar.rotation.set(-Math.atan2(rise,span),bearingFlat(p,hook),0,'YXZ')
          bar.scale.z=Math.hypot(span,rise)
          p=offset(gun,gun.angle,0,.24)
        }
      }
    }
    for(const [id,it] of items)if(typeof id==='number'&&!g.get(id)){
      scene.remove(it.body);for(const bar of it.bars??[])scene.remove(bar);items.delete(id)
    }
  }
  return {update,dispose(){for(const geo of cache.values())geo.dispose();material.dispose()}}
}
function bearingFlat(p,q){return Math.atan2(q.x-p.x,q.z-p.z)}
