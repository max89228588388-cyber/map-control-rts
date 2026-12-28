import * as T from 'three/webgpu'
import {attribute,screenCoordinate,uv,vec2} from 'three/tsl'
import {finishSurface,surface} from './field-materials.js'
import {rng} from './map.js'
import {coverPoint,inBox} from './cover-geometry.js'

const {cos,sin,PI,abs}=Math
const oak=0xb47743,light=0xe7ad74,iron=0x454744,steel=0x858889,hide=0x503420,canvas=0xdec8a3

// Sewn canvas panels. Both ends hang below the ground plane to seal the
// small variations in height at a campsite.
function flysheet(){
  const g=new T.PlaneGeometry(1,1,12,20),p=g.attributes.position
  for(let i=0;i<p.count;i++){
    const u=p.getX(i)+.5,v=p.getY(i)+.5
    const sag=sin(PI*u)*(.085+.03*cos(v*34))+.038*sin(PI*v)
    p.setXYZ(i,u*1.77-sag,2.36-u*2.54-sag,(v-.5)*4.12)
  }
  g.computeVertexNormals()
  return g
}

function tentEnd(){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([-1.69,-.16,0,1.69,-.16,0,0,2.32,0],3))
  g.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,.5,1],2))
  g.computeVertexNormals()
  return g
}

function armorPiece(profile,helmet=false){
  const g=new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),16)
  const p=g.attributes.position
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),y=p.getY(i)
    // Upswept helmet brim and the central keel of a forged breastplate.
    if(helmet)p.setY(i,y+Math.max(0,abs(z)-.17)*.9)
    else p.setZ(i,z*.63+Math.max(0,z-abs(x)*1.7)*.21)
  }
  g.computeVertexNormals()
  return g
}

function makeStyles(){
  const metal={metalness:.44,roughness:.54}
  const side=T.DoubleSide
  const styles={
    board:[new T.BoxGeometry(),{},'timber'],
    shingles:[new T.BoxGeometry(),{},'shingle'],
    bar:[new T.BoxGeometry()],
    post:[new T.CylinderGeometry(.49,.5,1,8)],
    rim:[new T.TorusGeometry(1,.078,5,18)],
    stone:[new T.DodecahedronGeometry(.5),{flatShading:true}],
    hay:[new T.LatheGeometry([[0,0],[.66,0],[.88,.22],[.82,.75],[.54,1.04],[.16,1.22],[0,1.25]].map(p=>new T.Vector2(...p)),14),{},'straw',4],
    well:[new T.CylinderGeometry(1,1,1,16,1,true),{side},'rubble',3],
    fly:[flysheet(),{side},'linen'],
    end:[tentEnd(),{side},'linen'],
    barrel:[new T.LatheGeometry([[0,0],[.36,0],[.42,.45],[.36,.9],[0,.9]].map(p=>new T.Vector2(...p)),14),{},'boards',2],
    iron:[new T.IcosahedronGeometry(.5,1),metal],
    point:[new T.OctahedronGeometry(.5),metal],
    cuirass:[armorPiece([[0,.02],[.28,0],[.28,.03],[.235,.105],[.24,.18],[.316,.41],[.31,.49],[.248,.56],[.131,.61],[.138,.665],[.12,.675],[.1,.57]]),metal],
    helmet:[armorPiece([[0,0],[.26,0],[.265,.014],[.17,.038],[.16,.111],[.131,.177],[.075,.211],[0,.228]],true),metal]
  }
  return styles
}

function buildSite(site,place){
  const {kind,team}=site
  const crate=(a,b,h=0)=>{
    place('board',oak,a,h+.32,b,1.29,.68,.76)
    for(const s of [1,-1]){
      for(const k of [1,-1]){
        place('board',light,a,h+.32+k*.278,b+s*.4,1.28,.084,.068)
        place('bar',iron,a+s*.49,h+.32,b+k*.399,.066,.69,.055)
      }
      place('board',light,a,h+.32,b+s*.397,1.13,.09,.071,0,0,.455)
      place('bar',iron,a+.49*s,h+.673,b,.065,.033,.83)
    }
  }
  const barrel=(a,b)=>{
    place('barrel',0xc58750,a,-.055,b,1,1,1)
    for(const y of [.08,.39,.75]){
      const w=y===.39?.87:.787
      place('post',iron,a,y,b,w,.073,w)
    }
    place('post',0x865027,a,.85,b,.64,.019,.64)
  }
  const wheel=(a,b,h,yaw=0)=>{
    place('rim',0x654026,a,h,b,.61,.61,.61,0,yaw+PI/2)
    for(let i=0;i<5;i++)place('bar',oak,a,h,b,.07,1.17,.06,PI*i/5,yaw)
    place('post',iron,a,h,b,.22,.27,.22,0,yaw,PI/2)
  }
  const balls=(a,b)=>{
    for(let row=0;row<3;row++)for(let i=0;i<3-row;i++)for(let j=0;j<3-row;j++){
      place('iron',0x323739,a+(i+.5*row)*.32,.14+row*.235,b+(j+.5*row)*.32,.32,.32,.32)
    }
  }
  if(kind==='tent'){
    const stripe=team?0x9d3224:0x2f5188
    for(const s of [-1,1]){
      place('fly',canvas,0,0,0,1,1,1,0,s<0?PI:0)
      place('bar',stripe,.83*s,1.17,1.75,2.97,.066,.18,0,0,-s*.963)
      place('post',hide,0,1.16,2.01*s,.105,2.51,.105)
      place('post',light,0,2.47,2.01*s,.14,.1,.14)
      for(const z of [-1.96,0,1.96]){
        place('post',hide,1.92*s,.15,z,.073,.53,.073,0,0,-s*.18)
        place('post',light,1.67*s,.47,z,.031,.75,.031,0,0,s*.83)
      }
    }
    place('end',0xb29c7a,0,0,-1.99,1,1,1)
    place('end',0xceba96,0,1.37,1.96,.375,.375,1)
    place('post',oak,0,2.32,0,.085,4.27,.085,PI/2)
    crate(.17,-.85)
    return
  }
  if(kind==='cart'){
    for(const s of [-1,1]){
      wheel(s*.86,0,.62)
      place('board',light,.72*s,1.06,0,.08,.59,2.29)
      for(let k=-1;k<=1;k++)place('board',oak,.77*s,1.07,k*.99,.065,.73,.094)
      place('board',oak,.6*s,.57,1.58,.1,.109,2.97,.1)
    }
    place('board',oak,0,.71,0,1.49,.2,2.31)
    place('board',light,0,.99,-1.086,1.39,.41,.091)
    crate(0,.14,.8)
    return
  }
  if(kind==='supplies'){crate(-.5,0);barrel(.68,0);return}
  if(kind==='victory'){
    // A field map, two scrolls and a brass lantern beside the standard.
    for(const a of [-.86,.86])for(const b of [-.4,.4])place('board',hide,a,.42,b,.11,.94,.11)
    place('board',oak,0,.9,0,2.12,.12,1.14)
    place('bar',0xffe2a1,-.14,.977,0,1.19,.025,.8,0,.1)
    for(const a of [-.72,.44])place('post',canvas,a,1.02,0,.095,.88,.095,PI/2,.1)
    for(const s of [-1,1]){
      place('bar',0x924127,.02*s,.995,s*.08,.59,.012,.035,0,s*.6)
      place('post',iron,.83,1.19+s*.18,0,.31,.066,.31)
    }
    place('post',0xffcf68,.83,1.19,0,.24,.32,.24)
    place('point',0xd4a354,.83,1.45,0,.27,.25,.27)
    return
  }
  if(kind==='ammo'){
    barrel(-1,-.33);barrel(-.13,-.27);barrel(-.57,.47)
    balls(.48,-.28)
    return
  }
  if(kind==='horses'){
    for(const s of [-1,1]){
      place('post',oak,1.16,.47,s*.71,.12,1.12,.12)
      place('board',light,1.1,.56,s*.48,.52,.42,.058)
      place('board',oak,1.09+s*.25,.51,0,.066,.39,1.03)
    }
    place('board',light,1.16,1,0,.102,.11,1.64)
    place('bar',0xbda457,1.1,.688,0,.47,.084,.95)
    for(let i=0;i<7;i++)place('stone',0xe6bf64,1.13,.72,(i-3)*.132,.45,.15,.23,i)
    return
  }
  if(kind==='guns'){
    wheel(-.83,.32,.62,PI/2);wheel(-.83,-.31,.62,PI/2)
    place('board',oak,-.83,.61,0,.13,.13,1.16)
    for(const x of [-1.2,-.47])place('board',light,x,.07,0,.17,.15,.94)
    barrel(.66,-.44);balls(.48,.16)
    return
  }
  crate(-.79,.11)
  if(kind==='armor'){
    // A timber stand carries a pair of breastplates and helmets.
    for(const x of [.31,1.03]){
      place('board',oak,x,.735,0,.085,1.52,.085)
      place('board',oak,x,.06,0,.13,.16,.93)
      place('cuirass',steel,x,.71,0,1,1,1)
      place('post',hide,x,.852,0,.51,.064,.38)
      place('bar',0xcf9d48,x,.855,.196,.081,.064,.031)
      for(const s of [-1,1]){
        place('bar',hide,x+s*.194,1.208,.115,.069,.184,.039,-.62,0,-s*.27)
        place('iron',0x666d71,x+.261*s,1.18,0,.169,.153,.256)
        place('iron',0xe7c182,x+.194*s,1.178,.179,.036,.036,.032)
      }
      place('helmet',steel,x,1.447,0,.95,1,.92)
      place('iron',0x494e55,x,1.604,0,.046,.237,.267)
    }
    return
  }
  const pikes=kind==='blades'
  for(let j=0;j<5;j++){
    const x=.13+j*.284
    place('post',hide,x,.71,.07,.082,1.53,.082,-.29)
    if(pikes){
      place('post',oak,x,1.65,-.21,.073,.54,.073,-.29)
      place('point',0xb1b5ae,x,2.04,-.33,.19,.53,.12,-.29)
    }else{
      place('bar',oak,x,.21,.225,.112,.515,.155,-.29)
      place('bar',oak,x,.66,.092,.094,.32,.114,-.22)
      place('post',iron,x,1.275,-.138,.073,.99,.073,-.29)
      place('bar',steel,x+.059,.728,.083,.041,.159,.08,-.46)
      for(const h of [.49,.836,1.58])place('post',0xb29250,x,h,.237-h*.294,.105,.042,.109,-.29)
    }
  }
  place('board',light,.695,.88,0,1.55,.09,.13)
  for(const x of [.022,1.37]){
    place('board',oak,x,.41,0,.073,1.08,.11)
    place('board',oak,x,.075,0,.11,.15,.78)
  }
}

// Test a short segment from chest height towards the camera, in the local
// axes of the prop. Units hidden by fog must never cause a cutaway.
function obscures(p,units,view){
  const reach=Math.max(0,p.height-1)*view.cy/Math.max(.08,view.sy)
  const u=(p.c*view.s-p.s*view.c)*reach,v=(p.s*view.s+p.c*view.c)*reach
  for(const man of units){
    const dx=p.x-man.x,dz=p.z-man.z
    if(abs(dx)>reach+4||abs(dz)>reach+4)continue
    const x=p.c*dx-p.s*dz,z=p.s*dx+p.c*dz
    const t=Math.max(0,Math.min(1,(u*x+v*z)/(reach*reach||1)))
    if(abs(x-u*t)<p.rx+.27&&abs(z-v*t)<p.rz+.27)return true
  }
  return false
}

export function createFieldDressing(scene,map,layout,maps,seat=0){
  const styles=makeStyles(),batches=new Map(),obj=new T.Object3D()
  // The guest sees the second camp as team 0. Only colours and live camp
  // indices change. The layout stays in the shared world coordinates.
  const sites=layout.sites.map(p=>({...p,team:seat&&p.team!=null?1-p.team:p.team,
    c:cos(p.yaw),s:sin(p.yaw),visibility:1}))
  function local(x,z,yaw,site){
    const ground=map.groundY(x,z),c=cos(yaw),s=sin(yaw)
    return (key,tint,a,h,b,w,k,l,rx=0,ry=0,rz=0)=>{
      obj.position.set(x+a*c+b*s,ground+h,z-a*s+b*c)
      obj.rotation.set(rx,yaw+ry,rz,'YXZ')
      obj.scale.set(w,k,l)
      obj.updateMatrix()
      if(!batches.has(key))batches.set(key,[])
      batches.get(key).push({matrix:obj.matrix.clone(),color:new T.Color(tint),site})
    }
  }
  for(const p of sites)buildSite(p,local(p.x,p.z,p.yaw,p))
  for(const q of map.points){
    const place=local(q.x,q.z,0)
    place('post',0x645846,0,.035,0,1.04,.18,1.04)
    place('post',0x786854,0,.16,0,.81,.11,.81)
  }
  const random=rng(753)
  // A working farm extends beyond its walls. Keep doors, capture markers
  // and the approach to the defensive line clear of yard equipment.
  const clear=p=>!map.shelters.some(b=>inBox(p.x,p.z,b,2.5))&&
    !map.points.some(q=>Math.hypot(q.x-p.x,q.z-p.z)<5)&&
    !layout.roads.some(path=>path.some(([x,z])=>Math.hypot(x-p.x,z-p.z)<2.75))
  for(const b of map.houses){
    const place=(a,t,kind)=>{
      const p=coverPoint(b,a,t)
      if(!clear(p))return
      const draw=local(p.x,p.z,-Math.atan2(b.nz,b.nx)+.27)
      if(kind!=='well')return buildSite({kind},draw)
      draw('well',0xd7b790,0,.41,0,1,.9,1)
      draw('post',0x2f3332,0,.52,0,1.93,.11,1.93)
      draw('rim',0xae865b,0,.88,0,1,1,1,PI/2)
      for(const s of [-1,1]){
        draw('board',oak,s*.87,1.18,0,.14,2.48,.14)
        draw('shingles',0x995f40,s*.58,2.35,0,1.35,.13,1.92,0,0,-s*.49)
      }
      draw('post',oak,0,1.55,0,.22,2.16,.22,0,0,PI/2)
      draw('bar',hide,0,1.01,0,.055,1.13,.055)
    }
    place(b.w/2+3,b.d/2+.7,b.style==='farm'||b.style==='lodge'?'well':'cart')
    place(-b.w/2-2.84,-b.d/2+.58,'supplies')
  }
  for(const f of map.fields)if(f.crop==='stubble'){
    for(let j=-1;j<=1;j++){
      const p=coverPoint(f,f.w*.24,j*f.d*.28+random()*1.4)
      if(!clear(p))continue
      const draw=local(p.x,p.z,random()*PI)
      draw('hay',0xd7a353,0,-.13,0,1.6,1.65,1.55)
      draw('post',oak,0,1.2,0,.11,2.45,.11)
      draw('rim',0x8a653d,0,1.22,0,1.22,1.22,1.22,PI/2)
    }
  }
  for(const c of map.cover)for(let i=0;i<23;i++){
    const p=coverPoint(c,(random()-.5)*(c.w+1.8),(random()-.5)*(c.d+1.9)),k=.13+random()**3*.4
    const color=[0x8a7b68,0x978169,0x605949,0x635f54][i%4]
    local(p.x,p.z,random()*PI)('stone',color,0,.024,0,k,k*.56,k*.78,.2)
  }
  const fades=[]
  // A screen-space stipple keeps depth testing, including on the WebGL path.
  // The same mask is used across all pieces of a tent or stack of supplies.
  const noise=screenCoordinate.x.floor().mul(.06711056).add(screenCoordinate.y.floor().mul(.00583715)).fract().mul(52.982).fract()
  for(const [key,list] of batches){
    const [geo,opts,skin,wrap=1]=styles[key]
    const mat=new T.MeshStandardNodeMaterial({roughness:.86,...opts})
    if(skin&&maps[skin]){
      const coords=key==='shingles'?uv().yx:uv().mul(vec2(wrap,1))
      finishSurface(mat,surface(maps,skin,coords),.74)
    }
    // Avoid matrices larger than a WebGL uniform block, as in nature.js.
    const capacity=list.length>256?Math.max(1001,list.length):list.length
    const mesh=new T.InstancedMesh(geo,mat,capacity)
    mesh.name='scenery:'+key
    if(skin)mesh.userData.surface=skin
    mesh.count=list.length
    list.forEach(({matrix,color},i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color)})
    if(key!=='stone'){
      const weights=new T.InstancedBufferAttribute(new Float32Array(capacity).fill(1),1)
      weights.setUsage(T.DynamicDrawUsage)
      geo.setAttribute('sceneryVisibility',weights)
      mat.maskNode=attribute('sceneryVisibility','float').greaterThan(noise)
      fades.push({weights,owners:list.map(q=>q.site)})
    }
    mesh.receiveShadow=true
    mesh.castShadow=key!=='stone'
    scene.add(mesh)
  }
  const paddocks=sites.filter(p=>p.kind==='horses')
  return {
    remounts(actors,view){
      for(const [i,p] of paddocks.entries())if(p.visibility>.5&&view.sees(p.x,p.z,4))
        actors.push({id:-7900-i,type:'rider',variant:'remount',inside:'horse',size:.93,team:i%2,
          x:p.x-.37*p.c,z:p.z+.37*p.s,angle:p.yaw+PI/2,anim:'idle',cd:0,windup:0})
    },
    update(view,units,camps,dt){
      let changed=false
      for(const p of sites){
        const gone=p.team!=null&&camps[p.team].hp<=0
        const target=gone ? 0 : obscures(p,units,view) ? .19 : 1
        const step=dt>0?dt*5:1
        const visibility=p.visibility+Math.sign(target-p.visibility)*Math.min(step,abs(target-p.visibility))
        if(p.visibility!==visibility){p.visibility=visibility;changed=true}
      }
      if(changed)for(const {weights,owners} of fades){
        for(let i=0;i<owners.length;i++)weights.array[i]=owners[i]?.visibility??1
        weights.needsUpdate=true
      }
    }
  }
}
