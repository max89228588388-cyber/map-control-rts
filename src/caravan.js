import * as T from 'three/webgpu'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// One vertex-coloured mesh per part. Axles are at the origin, the horse faces +Z.
export function part(draw){
  const pieces=[]
  function add(shape,tint,x,y,z,rx=0,ry=0,rz=0){
    const g=shape.index?shape.toNonIndexed():shape
    g.deleteAttribute('uv')
    g.rotateX(rx);g.rotateY(ry);g.rotateZ(rz);g.translate(x,y,z)
    const col=new T.Color(tint),v=new Float32Array(3*g.attributes.position.count)
    for(let i=0;i<v.length;i+=3)col.toArray(v,i)
    g.setAttribute('color',new T.BufferAttribute(v,3))
    pieces.push(g)
  }
  const beam=(tint,x,y,z,w,h,d,rx=0,ry=0,rz=0)=>add(new T.BoxGeometry(w,h,d),tint,x,y,z,rx,ry,rz)
  draw(add,beam)
  const geometry=mergeGeometries(pieces)
  for(const g of pieces)g.dispose()
  return geometry
}
const dark=0x55321e,oak=0x986039,edge=0xc58b50,iron=0x34363b,rope=0xe3c080,pi=Math.PI
export function wheels(add,beam){
  for(const x of [-.79,.79]){
    for(const [r,t,c] of [[.495,.056,oak],[.55,.028,iron],[.127,.024,iron]])
      add(new T.TorusGeometry(r,t,6,24),c,x,0,0,0,pi/2)
    for(let k=0;k<6;k++)beam(k%2?edge:oak,x,0,0,.065,.947,.05,k*pi/6)
    add(new T.CylinderGeometry(.114,.129,.31,12),dark,x,0,0,0,0,pi/2)
    add(new T.CylinderGeometry(.072,.072,.336,10),iron,x,0,0,0,0,pi/2)
  }
}
export function carriage(add,beam,pair=false){
  beam(iron,0,0,0,1.77,.13,.15)
  for(let i=0;i<6;i++)beam(i%2?edge:oak,i*.214-.535,.119,0,.207,.09,1.86)
  if(pair){
    beam(dark,0,.205,1.99,.095,.12,2.6,-.102)
    beam(iron,0,.33,2.65,1.9,.097,.095)
  }
  for(const s of [-1,1]){
    if(!pair)beam(dark,s*.475,.205,1.01,.087,.11,3.8,-.102)
    beam(iron,s*.475,.357,2.52,.11,.13,.12,-.102)
    beam(dark,s*.396,.36,2.54,.06,.085,.38,-.1,s*.54)
    for(let j=0;j<3;j++){
      const y=.244+j*.16
      beam(j===1?oak:edge,s*(.617+.015*j),y,0,.07,.144,1.89,0,0,-s*.098)
      beam(j===1?edge:oak,0,y,s*.91,1.19,.137,.07)
      beam(dark,s*(.656+.015*j),y+.038,.09,.009,.009,1.39)
    }
    for(const z of [-.815,.815]){
      beam(dark,s*.684,.369,z,.082,.64,.094)
      for(const y of [.223,.53])beam(iron,s*.684,y,z,.096,.06,.11)
    }
  }
}
function load(goods){
  return part((add,beam)=>{
    if(goods==='wood'){
      for(let j=0;j<3;j++)for(let i=0;i<4-j;i++){
        const x=(i-1.5+j*.5)*.291,y=.34+j*.259,z=.11*Math.sin(7*i+j)
        add(new T.CylinderGeometry(.144,.152,2.13,10),i%2?dark:0x705038,x,y,z,pi/2)
        for(const s of [-1,1])add(new T.CylinderGeometry(.132,.132,.022,10),edge,x,y,z+s*1.065,pi/2)
      }
      for(const z of [-.55,.55])beam(rope,0,1,z,.59,.032,.04)
    }else if(goods==='board'){
      for(let j=0;j<5;j++)for(let i=-1;i<2;i++)beam((i+j)%2?edge:oak,i*.36,.31+j*.133,0,.343,.124,1.85)
      for(const z of [-.54,.54])beam(rope,0,.868,z,1.095,.035,.064)
    }else if(['grain','food','flour'].includes(goods)){
      for(const x of [-.265,.27])for(const z of [-.53,0,.53]){
        add(new T.SphereGeometry(.327,10,7).scale(.88,1.15,.84),x<0?rope:0xe9c994,x,.54,z)
        add(new T.CylinderGeometry(.11,.04,.14,8),rope,x,.932,z)
        add(new T.CylinderGeometry(.065,.065,.046,8),dark,x,.89,z)
      }
    }else if(goods!=='stone'&&goods!=='gold'){
      for(const k of [-1,0,1]){
        beam(oak,0,.56,k*.57,1.09,.676,.54)
        for(let i=-2;i<=2;i++)beam(i%2?edge:oak,i*.211,.92,k*.57,.203,.053,.54)
        for(const x of [-.42,.42])beam(dark,x,.971,k*.57,.055,.048,.55)
      }
    }else{
      const tones=goods==='gold'?[0x735737,0xb28939,0xd3a445,0xffdb71]:[0x5d6065,0xa0a0a2,0x939597,0xcac7bf]
      for(let i=0;i<22;i++){
        const inner=i>=15
        add(new T.DodecahedronGeometry(.234+.05*Math.sin(i)),tones[i%4],
          inner?Math.sin(i*3)*.26:i%3*.365-.365,inner?.78:.519,inner?(i-18)*.184:Math.floor(i/3)*.34-.68,i,i*2,.43*i)
      }
    }
  })
}

export function caravans(scene){
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.83})
  const pool=[],shapes={}
  function mesh(key,factory){
    const m=new T.Mesh(shapes[key]??=factory(),material)
    m.castShadow=m.receiveShadow=true
    return m
  }
  function wagon(){
    const body=mesh('body',()=>part(carriage)),wheel=mesh('wheel',()=>part(wheels)),goods=mesh('wood',()=>load('wood'))
    body.add(wheel,goods);scene.add(body)
    return {body,wheel,goods}
  }
  const sync=(v,actors)=>{
    let count=0
    for(const f of v.game.supply.loads){
      if(!f.travel||!v.sees(f.x,f.z,6))continue
      actors.push({id:f.id,type:f.cart?'rider':'worker',team:0,inside:f.cart?'driver':'grain',
        size:1,x:f.x,z:f.z,angle:f.angle,anim:f.path?'walk':'idle',windup:0,cd:0})
      if(!f.cart)continue
      const {body,wheel,goods}=pool[count]??=wagon()
      count++
      const a=f.angle,dx=Math.sin(a),dz=Math.cos(a),x=f.x-2.37*dx,z=f.z-2.37*dz
      const ground=v.map.groundY,y=ground(x,z)
      body.visible=true;body.position.set(x,y+.56,z)
      body.rotation.set(-Math.atan2(ground(f.x,f.z)-y,2.37),a,
        Math.atan2(ground(x+dz*.74,z-dx*.74)-ground(x-dz*.74,z+dx*.74),1.48),'YXZ')
      goods.geometry=shapes[f.goods]??=load(f.goods)
      wheel.rotation.x=f.travel/.56
    }
    for(let i=count;i<pool.length;i++)pool[i].body.visible=false
  }
  sync.dispose=()=>{
    for(const g of Object.values(shapes))g.dispose()
    material.dispose()
    pool.forEach(q=>scene.remove(q.body))
  }
  return sync
}
