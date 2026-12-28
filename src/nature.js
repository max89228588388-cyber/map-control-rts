import * as T from 'three/webgpu'
import {vec3, positionLocal, normalViewGeometry, sin, uv, texture, positionWorld, vec2,smoothstep} from 'three/tsl'
import {blendSurfaces,finishSurface,surface} from './field-materials.js'
import {rng, clamp} from './map.js'
import {canvas} from './terrain.js'
import {coverPoint} from './cover-geometry.js'
const {cos,sin:s,PI}=Math,tau=PI*2
const up=new T.Vector3(0,1,0),white=new T.Color(0xffffff)
export class Sculpt{
  pos=[];col=[];uv=[];idx=[];normal=[]
  patch(points,c,norms,coords){
    const j=this.pos.length/3, col=c.isColor?c:new T.Color(c)
    points.forEach(([x,y,z],i)=>{
      this.pos.push(x,y,z);this.col.push(col.r,col.g,col.b)
      if(coords)this.uv.push(...coords[i])
      else this.uv.push(i===1||i===2?1:0,i>1?1:0)
      if(norms)this.normal.push(...norms[i])
    })
    for(let i=2;i<points.length;i++)this.idx.push(j,j+i-1,j+i)
  }
  rod(a,b,r,t,c,n=5){
    const v=new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a))
    const length=v.length(),around=tau*(r+t)*.5
    v.normalize()
    const u=new T.Vector3().crossVectors(v,Math.abs(v.y)>.97?new T.Vector3(1,0,0):up).normalize()
    const w=new T.Vector3().crossVectors(v,u)
    const p=(pt,i,sz)=>new T.Vector3().fromArray(pt).addScaledVector(u,cos(tau*i/n)*sz).addScaledVector(w,s(tau*i/n)*sz).toArray()
    // Unroll each timber in metres. U follows its axis even on diagonal rails.
    for(let i=0;i<n;i++){
      const lo=i*around/n,hi=(i+1)*around/n
      this.patch([p(a,i,r),p(a,i+1,r),p(b,i+1,t),p(b,i,t)],c,null,[[0,lo],[0,hi],[length,hi],[length,lo]])
    }
    this.patch(Array.from({length:n},(_,i)=>p(b,i,t)),c,null,
      Array.from({length:n},(_,i)=>[t*cos(tau*i/n),t*s(tau*i/n)]))
  }
  geometry(){
    const geo=new T.BufferGeometry()
    const add=(name,arr,size=3)=>geo.setAttribute(name,new T.Float32BufferAttribute(arr,size))
    add('position',this.pos);add('color',this.col);add('uv',this.uv,2);geo.setIndex(this.idx)
    if(this.normal.length===this.pos.length)add('normal',this.normal);else geo.computeVertexNormals()
    return geo
  }
  // An angled fan of leaves with an outward gradient in its normals
  fan(x,y,z,a,w,h,len,c){
    const p=(j,k)=>[x+j*w*cos(a)+k*len*s(a), y+h*k,z-j*w*s(a)+k*len*cos(a)]
    const n=(j,k)=>new T.Vector3(.5*j*cos(a)+k*s(a),.83,k*cos(a)-.5*j*s(a)).normalize().toArray()
    this.patch([p(-.5,0),p(.5,0),p(.5,1),p(-.5,1)],c,[n(-1,.1),n(1,.1),n(1,.8),n(-1,.8)])
  }
}
function leafTexture(mode,rand){
  const c=canvas(256)
  function twig(x,y,u,v,rgb,width){
    c.strokeStyle=rgb;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke()
  }
  const shade=k=>'rgb('+k+','+k+','+k+')'
  if(mode==='broad'||mode==='berry'){
    for(let i=0;i<62;i++){
      const a=rand()*tau,d=Math.sqrt(rand()),x=128+93*cos(a)*d,y=127+92*s(a)*d
      twig(128,235,x,y,'#555',3)
    }
    for(let j=0;j<90;j++){
      const a=rand()*tau,d=Math.sqrt(rand()),x=128+100*cos(a)*d,y=126+105*s(a)*d
      for(let i=0;i<22;i++){
        c.fillStyle=shade((.46+.33*(1-y/256)+rand()*.32)*255)
        c.beginPath();c.ellipse(x+rand()*43-21,y+rand()*38-18,3+rand()*7,2+rand()*4,rand()*3,0,tau);c.fill()
      }
    }
  }else if(mode==='pine'){
    twig(128,255,128,15,'#666',6)
    for(let i=0;i<62;i++){
      const f=i/62,x=128+rand()*28-14,y=258-232*f
      const u=x+(i%2?1:-1)*(.5+rand()*.55)*(122-f*95),v=y-30-rand()*39
      twig(x,y,u,v,shade(107+f*72),4)
      for(let j=0;j<52;j++){
        const w=rand(),X=x+(u-x)*w,Y=y+(v-y)*w
        twig(X,Y,X+rand()*31-15,Y-7-rand()*21,shade(100+rand()*95+f*65),2+rand()*3)
      }
    }
  }else{
    for(let i=0;i<90;i++){
      const x=17+rand()*220,y=rand()*150+22, k=rand()*86+144
      c.fillStyle=shade(k);c.beginPath();c.moveTo(x,260);c.lineTo(x+rand()*43-22,y);c.lineTo(x+rand()*6+2,260);c.fill()
    }
  }
  const tex=new T.CanvasTexture(c.canvas);tex.colorSpace=T.NoColorSpace;tex.anisotropy=4;return tex
}
function bendPlants(material,position,traces,map,amount){
  // positionLocal already contains the instance transform here. Sample the
  // same ground imprint as the soil and bend tips more than roots.
  const p=positionLocal.xz.div(vec2(map.width,map.height))
  const scar=texture(traces.marks,p).level(0)
  const blast=smoothstep(.035,.42,scar.r.add(scar.g))
  const wear=texture(traces.paths,p).level(0).r.mul(.86)
  const tip=uv().y.mul(amount)
  const down=blast.mul(1.36).add(wear.mul(1.05)).mul(tip).add(blast.mul(.39))
  material.positionNode=position.add(vec3(wear.mul(tip).mul(.27),down.negate(),wear.mul(tip).mul(.09)))
  // A wide crossed leaf card can straddle the rim with all four corners
  // outside the crater. Cut away its centre against the same scorch map.
  const ground=texture(traces.marks,positionWorld.xz.div(vec2(map.width,map.height)))
  material.maskNode=ground.r.add(ground.g).lessThan(.27)
}

function plant(kind,rand,clock,maps,traces,map){
  const trunk=new Sculpt(),leaves=new Sculpt(),branch=0x5e4430
  if(kind==='pine'){
    trunk.rod([0,-.3,0],[.12,8.6,0],.25,.04,branch,7)
    for(let i=0;i<62;i++){
      const t=i/62,y=2.1+t*6.4,a=i*2.4,len=(1.87-1.6*t)*(.75+rand()*.41)
      leaves.fan(.09*t,y,0,a,len*1.14+.24,-.81+.94*t+rand()*.59,len,new T.Color(0xe0f3e8).multiplyScalar(.52+t*.48))
      if(maps&&i%2===0)leaves.fan(.09*t,y+.06,0,a+1.04,len*.95,-.22+.84*t,len*.91,new T.Color(0xd7e2cf).multiplyScalar(.58+t*.4))
      if(i<14)trunk.rod([0,y,0],[s(a)*len*.85,y-.57,cos(a)*len*.85],.06,.02,branch,4)
    }
    for(let i=0;i<3;i++)leaves.fan(.1,7.99,0,i*2,.87,1.3,.14,white)
  }else if(kind==='brush'){
    // Low undergrowth has no individual berries or woody branches.
    for(let i=0;i<12;i++){
      const t=i/12,a=i*2.4,r=.62*(1-t)
      leaves.fan(s(a)*r,.02+t*.22,cos(a)*r,a,.85,.32+rand()*.39,.27+r,white.clone().multiplyScalar(.58+t*.56))
    }
  }else if(kind==='broad'||kind==='berry'){
    let berry=kind==='berry',scale=berry?.52:1
    if(!berry){
      trunk.rod([0,-.27,0],[.16,4.71,-.13],.32,.095,branch,8)
      for(let i=0;i<6;i++)trunk.rod([0,.64,0],[cos(i)*.67,-.1,s(i)*.67],.16,.11,branch)
    }
    for(let i=0;i<(berry?7:13);i++){
      const a=i*2.4, r=(1.77-i*.125)*scale,x=r*s(a),z=r*cos(a)
      const y=berry?.46+rand()*.34:3.21+i*.23+rand()*.59
      if(!berry)trunk.rod([.08,y*.5,0],[x,y,z],.12,.04,branch,5)
      const n=berry?5:7
      for(let j=0;j<n;j++){
        const b=tau*j/n+rand()*.48,d=scale*(1.18+rand()*.62)
        const col=new T.Color(0xffffff).multiplyScalar(berry?1:(.57+.046*i)*(.82+rand()*.35))
        leaves.fan(x,y-.53*scale,z,b,d*1.32,d*(.25+rand()*.83),d*(.43+.4*rand()),col)
      }
      if(berry)for(let k=0;k<8;k++){
        const X=x+s(a)*.47+rand()*.4-.2,Z=z+cos(a)*.47+rand()*.4-.2,Y=y+.09+rand()*.43
        trunk.rod([X,Y-.04,Z],[X,Y+.055,Z],.064,.047,rand()<.4?0xff6343:0xc41c04,5)
      }
    }
  }else if(maps){
    for(let j=0;j<3;j++)leaves.fan(0,-.045,0,j*tau/3,.86,.54+rand()*.15,.09,white)
    // Tuck each tuft into the ground with darker roots and sunlit tips.
    for(let i=0;i<leaves.col.length;i++)leaves.col[i]=.23+leaves.uv[Math.floor(i/3)*2+1]*1.31
  }else{
    for(let j=0;j<24;j++){
      const a=rand()*tau,x=rand()-.5,z=rand()-.5,w=.025+rand()*.031
      const u=w*cos(a),v=-w*s(a),l=rand()*.27
      leaves.patch([[x-u,-.05,z-v],[x+u,-.05,z+v],[x+l*s(a),.28+rand()*.36,z+l*cos(a)]],
        new T.Color(0xe4ddbb).multiplyScalar(.62+rand()*.6),[[0,1,0],[0,1,0],[s(a)*.5,1,cos(a)*.5]])
      const last=leaves.col.length
      for(let i=last-9;i<last-3;i++)leaves.col[i]*=.38
    }
  }
  const leafMap=maps?maps[kind==='pine'?'spruce':kind==='grass'?'grass':'leaves']:kind==='grass'?null:leafTexture(kind,rand)
  const m=new T.MeshStandardNodeMaterial({map:leafMap,vertexColors:true,side:T.DoubleSide,roughness:.96,alphaTest:.39})
  m.alphaToCoverage=!!leafMap
  if(kind==='grass'&&maps)m.alphaTest=.29
  m.normalNode=normalViewGeometry
  m.color.setScalar(kind==='grass'?1.13:1.16)
  const wind=sin(positionLocal.x.mul(.73).add(positionLocal.z.mul(.55)).add(clock.mul(1.75)))
  m.positionNode=positionLocal.add(vec3(wind.mul(uv().y).mul(kind==='grass'?.061:.105),0,wind.mul(.04)))
  if(traces&&(kind==='grass'||kind==='brush'))bendPlants(m,m.positionNode,traces,map,kind==='grass'?.57:.78)
  const parts=[{geo:leaves.geometry(),mat:m,leaf:true}]
  if(trunk.pos.length){
    const geo=trunk.geometry()
    let mat
    if(maps&&kind!=='berry'){
      // Bark runs vertically in the source swatch.
      const coords=geo.attributes.uv
      for(let i=0;i<coords.count;i++)coords.setXY(i,coords.getY(i),coords.getX(i)*.64)
      mat=finishSurface(new T.MeshStandardNodeMaterial({vertexColors:true}),surface(maps,'bark'))
    }else mat=new T.MeshStandardMaterial({vertexColors:true})
    parts.push({geo,mat})
  }
  return parts
}
function rocks(type,rand,tex,maps){
  const g=new Sculpt()
  function chunk(x,y,z,r,h,c){
    const n=5+Math.floor(rand()*3),base=[],top=[],ring=[]
    for(let i=0;i<n;i++){
      const a=tau*i/n,q=r*(.71+rand()*.37),u=q*cos(a),v=q*s(a)
      base.push([x+u,y-.3,z+v]);ring.push([x+u*1.02,y+h*(.15+rand()*.31),z+v*1.02])
      top.push([x+u*.58+.12*r,y+h*(.77+.22*rand()),z+v*.63])
    }
    const tone=()=>new T.Color(c).multiplyScalar(.74+rand()*.54)
    for(let i=0;i<n;i++){
      const j=(i+1)%n
      g.patch([base[i],ring[i],ring[j],base[j]],tone());g.patch([ring[i],top[i],top[j],ring[j]],tone())
      g.patch([top[j],top[i],[x,y+h,z]],tone())
    }
  }
  const gold=type==='gold'
  for(let i=0;i<10;i++){
    const a=rand()*tau,r=i?.65+rand()*.55:0
    chunk(r*s(a),0,r*cos(a),i===0?1:.27+rand()*.43,i===0?1.44:.26+rand()*.63,gold?0x766650:0x9d9a95)
  }
  if(gold)for(let i=0;i<25;i++){
    const a=rand()*tau,r=.11+rand()*.91
    chunk(r*s(a),1.44-r*.92,r*cos(a),.13+rand()*.22,.26+rand()*.25,rand()<.4?0xf9bd29:0xe69d1e)
  }
  const mat=new T.MeshStandardNodeMaterial({vertexColors:true,roughness:.78})
  if(maps){
    const geo=g.geometry(),{uv:coords,position:p,normal:n,color:c}=geo.attributes
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
      const a=Math.abs(n.getX(i)),b=Math.abs(n.getY(i)),d=Math.abs(n.getZ(i))
      coords.setXY(i,(a>b&&a>d?z:x)*.76,(b>a&&b>d?z:y)*.76)
      const foot=clamp(.5-y*.94,0,.5)
      c.setXYZ(i,c.getX(i)*(.9-foot),c.getY(i)*(.95-foot*.74),c.getZ(i)*(.96-foot*1.3))
    }
    return [{geo,mat:finishSurface(mat,surface(maps,'granite'))}]
  }
  const p=positionWorld.xz.add(positionWorld.y.mul(vec2(.26,.9)))
  const vein=texture(tex,p.mul(.62)).r, grit=texture(tex,p.mul(.28)).b
  mat.colorNode=vec3(vein.mul(.6).add(grit.mul(.53)).add(.36))
  return [{geo:g.geometry(),mat}]
}
// Ground-following sections share their edges, including on a slope.
export function fieldWorks(cover,ground,tex,maps){
  const g=new Sculpt(),rand=rng(1640),{d,w}=cover
  const bank=cover.id.startsWith('bank'),timbers=maps&&bank?new Sculpt():g
  const at=(side,t,y)=>{
    const {x,z}=coverPoint(cover,side,t)
    return [x,ground(x,z)+y,z]
  }
  if(bank){
    let last
    for(let i=0;i<=32;i++){
      const t=d*(i/32-.5),end=Math.min(1,i/3,(32-i)/3)
      const shape=[[-.53,-.13],[-.38,.54],[-.24,.96],[-.07,1],[.19,.93],[.36,.60],[.55,-.12]]
      const row=shape.map(([side,h])=>at(side*w+.16*(rand()-.5),t,h*cover.height*end+.12*(rand()-.5)))
      if(last)for(let j=0;j<row.length-1;j++){
        const base=j===2||j===3?0x78813c:j===0||j===5?0x72573a:rand()<.7?0x857045:0x797339
        const coords=(step,edge)=>[step*d/32/2.9,edge/6]
        g.patch([last[j],row[j],row[j+1],last[j+1]],new T.Color(maps?0xffffff:base).multiplyScalar(.86+.26*rand()),null,
          [coords(i-1,j),coords(i,j),coords(i,j+1),coords(i-1,j+1)])
      }
      if(i%4===0&&i!==0&&i!==32){
        for(const side of [-1,1]){
          timbers.rod(at(side*(maps?1.46:1.16),t,-.1),at(side*(maps?.98:.73),t,.94),.11,.088,0x67432a,7)
          if(maps&&i>4)for(const h of [.29,.55]){
            const x=side*(1.34-h*.45)
            timbers.rod(at(x,t-d/8-.07,h),at(x,t+.07,h),.135,.127,0x886342,9)
          }
        }
      }
      last=row
    }
  }else{
    const spans=Math.max(4,Math.round(d/1.7))
    for(let i=0;i<=spans;i++){
      const t=d*(i/spans-.5),lean=rand()*.14-.07
      g.rod(at(0,t,-.15),at(lean,t,1.19+rand()*.16),.115,.093,0x6f4828,6)
      if(!i)continue
      for(const h of [.46,.94]){
        const col=rand()>.5?0x885d35:0x976936
        g.rod(at(-.10,t-d/spans-.08,h),at(-.10,t+.08,h),.077,.075,col,5)
      }
      if(i%3===0)g.rod(at(.1,t-d/spans,.28),at(.1,t,1.08),.064,.059,0x755633,5)
    }
  }
  const mat=new T.MeshStandardNodeMaterial({vertexColors:true,roughness:.96,side:T.DoubleSide})
  if(maps){
    const finish=(shape,material)=>{
      const mesh=new T.Mesh(shape.geometry(),material)
      mesh.castShadow=mesh.receiveShadow=true
      mesh.userData.rangeCover=cover
      return mesh
    }
    const wood=surface(maps,'oak',uv().mul(vec2(.59,1.35)))
    const rails=finish(timbers,finishSurface(mat,wood,.76))
    if(!bank)return rails
    // The UV crosses the ridge from one foot to the other. Roots follow
    // both slopes, while the grass keeps its scale on the irregular crest.
    const soil=surface(maps,'earth',uv())
    const grass=surface(maps,'meadow',positionWorld.xz.mul(.43))
    const crown=uv().y.sub(.5).abs().add(soil.color.r.sub(1).mul(.077))
    const mix=smoothstep(.13,.26,crown).oneMinus()
    soil.color=soil.color.mul(vec3(.197,.099,.044))
    grass.color=grass.color.mul(vec3(.155,.21,.048))
    const sod=new T.MeshStandardNodeMaterial({vertexColors:true,side:T.DoubleSide})
    const mesh=finish(g,finishSurface(sod,blendSurfaces(soil,grass,mix),.84))
    mesh.add(rails)
    return mesh
  }
  const grain=texture(tex,positionWorld.xz.add(positionWorld.y.mul(.36)).mul(vec2(1.63,.37))).r
  mat.colorNode=vec3(grain.mul(.75).add(.54))
  const mesh=new T.Mesh(g.geometry(),mat)
  mesh.castShadow=mesh.receiveShadow=true
  mesh.userData.rangeCover=cover
  return mesh
}
function bridge(scene,map,b,rand,tex){
  const g=new Sculpt(),{x,z,r,half:h}=b
  const y=u=>b.ford?-.81:.14+.7*(1-((u-x)/h)**2)
  for(let i=0;i<46;i++){
    const u=x-h+i*h/23
    if(b.ford){g.rod([u,y(u)-.27,z-r],[u,y(u)-.27,z+r],h/37,h/37,0xa9a08c,4);continue}
    const c=new T.Color(0x997552).multiplyScalar(.8+rand()*.53),w=u+h/23
    const a=z-r-.04-rand()*.15,d=z+r+.04+rand()*.15
    const face=(x,p,v)=>[x,y(x)+v,p]
    const strip=(left,right,lo,hi,col,y=.016)=>g.patch([face(left,lo,y),face(left,hi,y),face(right,hi,y),face(right,lo,y)],col)
    strip(u,w,a,d,0x382820,.002)
    strip(u+.019,w-.012,a,d,c)
    for(const end of [a,d]){
      const f=end===a?-1:1
      g.patch([face(u,end,-.22),face(w,end,-.22),face(w,end,.017),face(u,end,.017)],0x644728)
      for(const inset of [.52,1.3]){
        const mid=(w+u)/2,v=end-f*inset
        g.rod([mid,y(mid),v],[mid,y(mid)+.041,v],.045,.04,0x362d26,5)
      }
    }
    for(let i=0;i<8;i++){
      const left=u+.021+rand()*(w-u-.07),v=z-r+rand()*1.7*r
      const length=rand()*1.83
      const c2=c.clone().multiplyScalar(.64+rand()*.68)
      g.patch([face(left,v,.021),face(left+.006,v+length,.021),face(left+.018,v+length*.27,.021)],c2)
    }
  }
  if(!b.ford)for(const d of [-1,1]){
    let v=z+d*(r-.06)
    for(let i=0;i<=12;i++){
      let u=x-h+h*i/6
      g.rod([u,-1.96,v],[u,y(u)+1.08,v],.24,.15,0x563622,6)
      g.rod([u,y(u)+.83,v],[u,y(u)+.99,v],.18,.18,0x382e28,6)
      if(i<12)for(const e of [-.35,.27,.76]){
        const w=u+h/6
        g.rod([u,y(u)+e,v],[w,y(w)+e,v],e<0?.29:.1,e<0?.29:.1,0x78502e,5)
      }
    }
  }
  const planks=new T.MeshStandardNodeMaterial({vertexColors:true,roughness:.9,side:T.DoubleSide})
  const fibre=texture(tex,positionWorld.xz.mul(vec2(1.7,.26))).r
  const dust=texture(tex,positionWorld.xz.mul(.071)).b
  planks.colorNode=vec3(fibre.mul(.58).add(dust.mul(.26)).add(.5))
  const mesh=new T.Mesh(g.geometry(),planks)
  mesh.castShadow=mesh.receiveShadow=true;scene.add(mesh)
}
const palette={
  pine:[0x688841,0x5c8062,0x4b7660,0x658553,0x608039],
  broad:[0x81983c,0x8eaa46,0x719139,0xd78f32,0xc05e1d,0xe6b63c,0x9f9e38],
  berry:[0x69902d,0x81972d,0x5f782a],
  brush:[0x76803d,0x66723c,0x748044,0x8f7733,0x68783c],
  grass:[0x91a93d,0xb9b54b,0x8da349,0xc9ae61,0x91a54a,0x7d9940],
  stone:[0xb6b8bf,0xe2e6e9,0xffffff],gold:[0xffffff]
}
function growEdges(map,land,nodes,add){
  const random=rng(21825)
  function drift(x,z,r,scale,n){
    for(let i=0;i<n;i++){
      const a=random()*tau,d=random()*r,u=x+cos(a)*d,v=z+s(a)*d
      if(!land.onPath(u,v))add('grass',u,v,scale*(.5+random()*.82))
    }
  }
  for(const n of nodes)for(let i=0;i<3;i++){
    const x=n.x+(random()-.5)*6,z=n.z+(random()-.5)*6
    drift(x,z,1.25,.92,4)
    if(random()<.4&&!land.onPath(x,z))add('brush',x,z,.42+random()*.55)
  }
  for(const c of map.cover)for(let i=0;i<14;i++){
    const p=coverPoint(c,(random()<.5?-1:1)*(c.w*.53+.36),c.d*(random()-.5))
    drift(p.x,p.z,.94,.8,4)
  }
  for(let i=0;i<490;i++){
    const x=random()*map.width,z=random()*map.height
    for(let j=0;j<5;j++)drift(x+(random()-.5)*6+j*.6,z+(random()-.5)*4,1.66,.47+random()*.43,3)
  }
}

export function grow(scene,map,land,nodes){
  const area=map.region,tones={...palette,pine:area?.needles??palette.pine,broad:area?.broad??palette.broad,grass:area?.herbs??palette.grass}
  const rand=rng(3111),batches={},obj=new T.Object3D()
  const pick=a=>a[floor(rand()*a.length)],floor=Math.floor
  for(const b of map.bridges)bridge(scene,map,b,rand,land.tex)
  if(area&&!map.control)shoreline(scene,map)
  function add(tag,x,z,size,source=null,variant=tag){
    const data=batches[variant]??={tag,variant,items:[]}
    obj.position.set(x,map.ground(x,z)-.014,z)
    obj.rotation.y=rand()*tau;obj.scale.set(size,size*(.85+.28*rand()),size);obj.updateMatrix()
    const tint=new T.Color(pick(tones[tag]))
    if(variant==='rye')tint.setRGB(.88+rand()*.24,.87+rand()*.25,.81)
    data.items.push({x,z,source,matrix:obj.matrix.clone(),tint})
  }
  for(const n of nodes){
    const {x,z,type}=n
    const tag=type==='wood'?(rand()<(area?.pine??.57)?'pine':'broad'):type==='food'?'berry':type
    add(tag,x,z,type==='wood'?.67+rand()*.54:.83+.22*rand(),n.id)
  }
  // Low, irregular grain rows keep individual soldiers legible at 25°.
  for(const f of map.fields??[])if(f.crop==='rye'){
    for(let a=-f.w/2+.8;a<f.w/2-.6;a+=.54)for(let b=-f.d/2+1;b<f.d/2-.8;b+=.43){
      const {x,z}=coverPoint(f,a+.11*s(b*.25)+rand()*.15,b+rand()*.35)
      if(!land.onPath(x,z)&&!map.blocked(x,z))add('grass',x,z,.8+rand()*.36,null,'rye')
    }
  }
  for(const cover of map.cover??[]){
    const {id,d}=cover
    const place=(tag,side,t,size)=>{
      const {x,z}=coverPoint(cover,side,t)
      add(tag,x,z,size)
    }
    if(id.startsWith('rocks')){
      const n=Math.round(d/1.42)
      for(let i=0;i<n;i++)place('stone',.24*(rand()-.5),(i+.5-n/2)*d/n,.72+rand()*.24)
    }else if(id.startsWith('trees')){
      const n=Math.round(d/2)
      for(let i=0;i<n;i++){
        place('broad',.48*(rand()-.5),(i+.5-n/2)*d/n,.39+rand()*.13)
        place('berry',.36*(rand()-.5),(i+.7-n/2)*d/n,.40+rand()*.18)
      }
    }
    if(id!=='house')for(let i=0;i<28;i++)place('grass',(rand()-.5)*(cover.w+1),d*(rand()-.5),.76+rand()*.52)
  }
  for(let i=0;i<710;i++){
    let x=rand()*(map.width+42)-21,z=rand()*(map.height+40)-20
    if(map.bank(x,z)<.4||!(x<0||x>map.width||z<0||z>map.height))continue
    if(rand()<.52)add('pine',x,z,.5+rand())
    else add('stone',x,z,.5+rand()*2.2,null,'cliff')
  }
  for(let i=0;i<(area&&map.mission===5?1700:map.control?16000:6400);i++){
    const x=rand()*map.width,z=rand()*map.height,b=map.bank(x,z)
    if(b<0||land.onPath(x,z)||map.buildings.some(p=>(p.x-x)**2+(p.z-z)**2<p.radius*p.radius))continue
    for(let j=0;j<3;j++)add('grass',x+rand()*1.41,z+rand(),.26+rand()*.39)
  }
  if(land.field)growEdges(map,land,nodes,add)
  if(!map.control)for(let i=0;i<490;i++){
    const z=rand()*142,x=map.river(z)+(rand()<.5?1:-1)*(map.halfWidth(z)+rand()*2-1)
    if(map.crossing(x,z))continue
    if(rand()<.59)add('stone',x,z,.09+rand()*.59,null,'pebble')
    else add('grass',x,z,1.3+rand()*.5)
  }
  // Low meadow flowers in small families, one static batch.
  const flowers=new Sculpt(),flowerRand=rng(map.mission+4059)
  for(let k=0;k<(area?[630,440,1080,1100,480,0][map.mission]:630);k++){
    const mx=flowerRand()*map.width,mz=flowerRand()*map.height
    if(map.bank(mx,mz)<.8||land.onPath(mx,mz)||map.route&&Math.hypot(mx-map.route.x,mz-map.route.z)<60&&
      Math.abs((mx-map.route.x)*(map.route.z2-map.route.z)-(mz-map.route.z)*(map.route.x2-map.route.x))<170)continue
    if(land.maps){
      for(let j=0;j<2;j++){
        const x=mx+flowerRand()*1.45,z=mz+flowerRand()*1.45,h=.34+flowerRand()*.25
        for(let k=0;k<2;k++)flowers.fan(x,map.ground(x,z)-.03,z,j+k*PI*.5,h*1.2,h,.06,white)
      }
      continue
    }
    const petal=area&&map.mission===2?0xbb77c6:[0xffe6a8,0xeab33a,0xe9ded2,0xa8a3d8][k%4]
    for(let j=0;j<7;j++){
      const x=mx+flowerRand()*1.45,z=mz+flowerRand()*1.45,y=map.ground(x,z),h=.14+flowerRand()*.2
      const r=.038+flowerRand()*.045
      flowers.patch([[x-.018,y,z],[x+.017,y,z],[x+.036,y+h,z-.02]],0x557021)
      const points=[]
      for(let i=0;i<6;i++)points.push([x+.029+r*s(i*tau/6),y+h+(i%2?.018:0),z+r*cos(i*tau/6)])
      flowers.patch(points,petal)
      flowers.patch([[x,y+h+.021,z-.019],[x+.054,y+h+.021,z-.012],[x+.024,y+h+.025,z+.033]],0xd68615)
    }
  }
  const petalMat=land.maps
    ?new T.MeshStandardNodeMaterial({map:land.maps.flowers,side:T.DoubleSide,roughness:.93,alphaTest:.32,alphaToCoverage:true})
    :new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:.89})
  if(land.maps)petalMat.normalNode=normalViewGeometry
  if(land.traces)bendPlants(petalMat,positionLocal,land.traces,map,.53)
  const petals=new T.Mesh(flowers.geometry(),petalMat)
  petals.receiveShadow=true;scene.add(petals)
  for(const batch of Object.values(batches)){
    const {items,tag,variant}=batch;batch.meshes=[]
    const meshes=tag==='stone'||tag==='gold'?rocks(tag,rand,land.tex,land.maps):plant(tag,rand,land.clock,land.maps,land.traces,map)
    for(const {geo,mat,leaf} of meshes){
      if(variant==='rye'&&land.maps)mat.map=land.maps.rye
      // A 16 KiB WebGL uniform block holds 256 transforms. Three r180
      // uses vertex attributes for instance buffers larger than 1000.
      const capacity=items.length>256?Math.max(1001,items.length):items.length
      const o=new T.InstancedMesh(geo,mat,capacity)
      o.castShadow=tag!=='grass'&&tag!=='brush';o.receiveShadow=true;o.frustumCulled=false
      if(leaf)o.setColorAt(0,white)
      scene.add(o)

      batch.meshes.push({o,leaf})
    }
  }
  let prev=''
  return (cam,list)=>{
    const open=cam.workshops?.active
    const paving=cam.game.roads.reduce((a,r)=>a+Math.round(r.length*r.progress*2),0)
    const stamp=[paving,open?.id??0,Math.round(cam.x/3),Math.round(cam.z/3),Math.round(cam.span/3),Math.round(cam.yaw*36),Math.round(cam.pitch*65),list.length,innerWidth,innerHeight].join('/')
    if(stamp===prev)return
    prev=stamp
    const alive=new Set(list.map(n=>n.id))
    for(const batch of Object.values(batches)){
      const range=batch.tag==='grass'?7:batch.tag==='broad'||batch.tag==='pine'?23:12
      let i=0
      for(const q of batch.items){
        if((q.source!=null&&!alive.has(q.source))||!cam.sees(q.x,q.z,range))continue
        // Keep tall crowns in front of an inspected room from masking its actors.
        // This only affects drawing. The resource remains in the economy and map.
        if(batch.tag==='grass'&&paving&&cam.game.onRoad(q.x,q.z))continue
        if(open&&q.source!=null){
          const dx=q.x-open.x,dz=q.z-open.z
          const side=dx*cam.c-dz*cam.s,front=dx*cam.s+dz*cam.c
          const tall=batch.tag==='pine'||batch.tag==='broad'
          if(Math.abs(side)<open.radius+(tall?1.38:.15)&&front>-open.radius*.65&&front<open.radius*.67+(tall?8*cam.cy/cam.sy:0))continue
        }
        for(const {o,leaf}of batch.meshes){o.setMatrixAt(i,q.matrix);if(leaf)o.setColorAt(i,q.tint)}
        i++
      }
      for(const {o,leaf}of batch.meshes){o.count=i;o.instanceMatrix.needsUpdate=true;if(leaf)o.instanceColor.needsUpdate=true;o.visible=i>0}
    }
  }
}

// Riparian details live below the walkable bank, clear of every crossing.
function shoreline(scene,map){
  const g=new Sculpt(),random=rng(3871+map.mission*71)
  const marsh=map.mission===1||map.mission===3,frozen=map.mission===5
  for(let i=0;i<130;i++){
    const z=random()*140,side=random()<.5?-1:1
    if(map.bridges.some(b=>Math.abs(b.z-z)<b.r+1.6))continue
    const bank=map.river(z)+side*map.halfWidth(z)
    if(marsh){
      for(let j=0;j<9;j++){
        const x=bank-(.21+random())*side,v=z+random()*1.25,h=.62+random()*.88
        if(map.bank(x,v)>.25)continue
        const tip=[x+.08,-.93+h,v+.12]
        g.rod([x,-1.38,v],tip,.021,.013,0x84824a,3)
        if(j%3===0)g.rod([tip[0]-.013,tip[1]-.19,tip[2]-.02],tip,.047,.044,0x66371c,5)
        for(let l=0;l<3;l++)g.fan(x,-1.01,v,random()*tau,.062,h*(random()*.35+.46),.25,l%2?0x5e7932:0xb6b256)
      }
      for(let j=0;j<5;j++){
        const x=bank-side*(1+random()*2.2),v=z+random()*2,r=.08+random()*.19
        if(map.bank(x,v)>-.4)continue
        g.patch(Array.from({length:10},(_,k)=>[x+r*s(k*tau/10),-.91,v+r*cos(k*tau/10)]),j%2?0x708840:0x537742)
        if(!j)for(let k=0;k<6;k++)g.fan(x,-.9,v,k*tau/6,.066,.094,.1,0xffedde)
      }
    }else if(frozen||map.mission===2){
      const x=bank-(1.4+random()*1.8)*side,h=.1+random()*.36
      if(map.bank(x,z)>-.7)continue
      const r=.27+random()*1.18,arc=random()*tau,aspect=.37+random()*.57
      const top=frozen?-.89+h*.28:-.85+h
      const cap=[],edge=[],foot=[],n=5+Math.floor(random()*4)
      for(let j=0;j<n;j++){
        const a=tau*(j+random()*.39)/n,d=r*(.62+random()*.53)
        const u=cos(a)*d,v=s(a)*d*aspect,dx=u*cos(arc)-v*s(arc),dz=u*s(arc)+v*cos(arc)
        const y=top-random()*(frozen?.07:.28)
        cap.push([x+dx*.84,y,z+dz*.84])
        edge.push([x+dx,y-.067,z+dz])
        foot.push([x+dx*1.14,-1.55,z+dz*1.14])
      }
      for(let j=0;j<n;j++){
        const b=(j+1)%n
        g.patch([foot[j],edge[j],edge[b],foot[b]],frozen?0x8db6cd:0x574e4e)
        g.patch([edge[j],cap[j],cap[b],edge[b]],frozen?0xb5d1e1:0x78737a)
        g.patch([[x,top+.018,z],cap[b],cap[j]],frozen?(j%2?0xd4e7ef:0xd9e9ee):0x898380)
      }
    }
  }
  if(!g.pos.length)return
  const mesh=new T.Mesh(g.geometry(),new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:.79}))
  mesh.receiveShadow=true;scene.add(mesh)
}
