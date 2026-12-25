import * as T from 'three/webgpu'
import {surface,finishSurface,villageSurfaces} from './field-materials.js'

// Model space follows the shelter's axes. Two long facades have actual
// openings, short walls support the gables and the ridge runs along +Z.
// Bake small pieces by surface and by the part that can become transparent.
const {cos,sin,PI}=Math
const beam=0x744120,oak=0xc59252,cream=0xfde2ae,iron=0x47443f
const plaster=0xffe8c0,red=0x9f4831
const shape=new T.BoxGeometry().toNonIndexed()
function batch(group,mats){
  const buckets=new Map(),transform=new T.Matrix4(),angles=new T.Euler(),rot=new T.Quaternion()
  const p=new T.Vector3(),n=new T.Vector3(),scale=new T.Vector3(),tint=new T.Color()
  let part='floor'
  function box(x,y,z,w,h,d,color,key='timber',rx=0,ry=0,rz=0){
    const id=part+':'+key
    if(!buckets.has(id))buckets.set(id,{part,key,position:[],normal:[],uv:[],color:[]})
    const b=buckets.get(id),a=shape.attributes
    rot.setFromEuler(angles.set(rx,ry,rz,'YXZ'))
    transform.compose(p.set(x,y,z),rot,scale.set(w,h,d))
    tint.setHex(color)
    for(let i=0;i<a.position.count;i++){
      p.fromBufferAttribute(a.position,i).applyMatrix4(transform)
      n.fromBufferAttribute(a.normal,i)
      const u=n.x?d:w,v=n.y?d:h
      n.applyQuaternion(rot)
      b.position.push(p.x,p.y,p.z);b.normal.push(n.x,n.y,n.z)
      const s=a.uv.getX(i),t=a.uv.getY(i)
      if(key==='timber'){
        // The grain follows each beam, including rafters, posts and braces.
        b.uv.push((u>=v?s*u:t*v)/2.8,(u>=v?t*v:s*u)*.73+(x+y+z)*.31)
      }else if(key==='linen'){
        b.uv.push(s,t)
      }else if(key==='pantile'||key==='shingle'){
        // Project across the entire roof slope. Each overlapping board
        // continues the course above it, with both eaves pointing downhill.
        if(Math.abs(n.y)>.5)b.uv.push(p.z/3.35,-Math.abs(p.x)/2.28)
        else b.uv.push(s*u/3.35,t*v/2.85)
      }else{
        // Continuous joints across the separate panels around each window.
        const size=key==='brick'?1.93:key==='rubble'?2.7:key==='boards'?3.05:2.45
        b.uv.push((Math.abs(n.x)>.5?p.z:p.x)/size,(Math.abs(n.y)>.5?p.z:p.y)/size)
      }
      b.color.push(tint.r,tint.g,tint.b)
    }
  }
  function build(){
    for(const {part,key,position,normal,color,uv} of buckets.values()){
      const geo=new T.BufferGeometry()
      for(const [k,data] of Object.entries({position,normal,color,uv}))
        geo.setAttribute(k,new T.Float32BufferAttribute(data,k==='uv'?2:3))
      const mesh=new T.Mesh(geo,mats[key])
      mesh.name=part;mesh.userData.surface=key
      mesh.castShadow=mesh.receiveShadow=true
      group.add(mesh)
    }
  }
  return {box,build,section:name=>{part=name}}
}

function model(b,mats){
  const root=new T.Group(),{box,build,section}=batch(root,mats)
  const barn=b.style==='barn',lodge=b.style==='lodge',mill=b.style==='mill'
  const wall=barn?3.85:lodge?4.12:3.15,w=b.w,d=b.d
  const shutter=barn?0x84432c:lodge?0x336563:mill?red:0x557060
  const infill=barn?0xb87750:mill?0xe7c387:lodge?0xd0c4ae:plaster
  const skin=barn?'boards':lodge?'rubble':'limewash'
  const roofing=barn||mill?'shingle':'pantile'
  // The low foundation remains opaque even in cutaway view.
  box(0,-.18,0,w,.42,d,0xb6a38b,'rubble')
  const count=Math.round(w/.43)
  for(let i=0;i<count;i++)box((i+.5-count/2)*w/count,.048,0,w/count-.018,.046,d-.21,
    i%3?0xc59d6e:0xb9966a)
  for(const end of [-1,1]){
    box(end*w/2,.21,0,.39,.51,d+.19,0x9e8972,'rubble')
    box(0,.21,end*d/2,w,.51,.39,0x9e8972,'rubble')
    for(const s of [-1,1]){
      box(s*(w/2-.67),.3,end*(d/2-.72),.88,.43,.64,oak)
      box(s*(w/2-.67),.53,end*(d/2-.72),.92,.07,.7,beam)
    }
  }
  function facade(side,end){
    section((end?'z':'x')+side)
    const length=end?w:d,depth=(end?d:w)/2
    const bays=length>10?5:3,step=length/bays
    const place=(a,y,out,width,h,t,col,key='timber',roll=0)=>{
      const x=end?a:side*(depth+out),z=end?side*(depth+out):a
      box(x,y,z,width,h,t,col,key,0,end?0:-PI/2,roll)
    }
    const band=(a,y,span,h)=>place(a,y,0,span,h,.26,infill,skin)
    place(0,wall-.08,0,length+.25,.24,.38,beam)
    for(let k=0;k<=bays;k++){
      const a=(k-bays*.5)*step
      place(a,wall*.5,0,.19,wall+.16,.39,beam)
      if(k===bays)break
      const m=a+step/2
      if(!end&&k===(bays-1)/2){
        // Inset stable doors with wrought hinges and two diagonal braces.
        band(m,(wall+2.42)*.5,step,wall-2.42)
        for(const s of [-1,1]){
          const dx=step*.25*s
          place(m+dx,1.18,.02,step*.5-.045,2.36,.18,0x956137,'boards')
          for(const y of [.36,1.84])place(m+dx,y,.139,step*.45,.082,.054,iron)
          place(m+dx,1.09,.14,step*.5+ .56,.092,.072,oak,'timber',-s*1.02)
          place(m+.12*s,1.04,.18,.068,.26,.09,iron)
        }
        place(m,2.42,.13,step+.31,.2,.55,beam)
        continue
      }
      const win=barn?1.27:1.1
      band(m,.69,step,.7)
      band(m,(wall+2.16)*.5,step,wall-2.16)
      for(const s of [-1,1]){
        const gap=(step-win)/2
        band(m+s*(step-gap)/2,1.6,gap,1.12)
        place(m+s*win/2,1.59,.105,.094,1.12,.22,beam)
        place(m+s*(win/2+.21),1.6,.2,.34,1.03,.08,shutter)
        for(const y of [1.23,1.95])place(m+s*(win/2+.21),y,.253,.31,.048,.05,iron)
      }
      place(m,1.59,-.11,.055,1.05,.067,beam)
      place(m,1.05,.04,win+.36,.12,.5,oak)
      place(m,2.18,.04,win+.31,.13,.31,beam)
      if(!lodge||!end)place(m,2.21+(wall-2.21)/2,.16,Math.hypot(step-.22,wall-2.38),.12,.1,
        beam,'timber',(k%2?1:-1)*Math.atan2(wall-2.38,step-.22))
      if(barn)for(let j=-2;j<=2;j++)place(m+j*step/5,.7,.14,.046,.67,.048,beam)
    }
    for(const y of [.44,2.27])place(0,y,.03,length+.19,.15,.32,beam)
  }
  for(const s of [-1,1]){facade(s,false);facade(s,true)}
  section('roof')
  function gable(y,width,depth,rise,tile){
    const half=width/2+.48,run=Math.hypot(half,rise),pitch=Math.atan2(rise,half)
    for(const s of [-1,1]){
      // Lapped roofing and long boards on the lower edge.
      const rows=Math.ceil(run/.42)
      for(let j=0;j<rows;j++){
        const t=(j+.5)/rows
        box(s*half*t,y+rise*(1-t),0,run/rows+.08,.16,depth+1.06,tile,roofing,0,0,-s*(pitch+.095))
      }
      box(s*half,y-.03,0,.16,.21,depth+1.18,beam)
      for(let j=0;j<19;j++){
        const t=(j+.5)/19
        box(0,y+t*rise,s*depth/2,(1-t)*width,rise/19+.025,.16,barn||mill?oak:cream,barn||mill?'boards':'limewash')
      }
      for(const sign of [-1,1]){
        box(sign*half*.5,y+rise*.5,s*(depth/2+.54),run+.19,.26,.2,beam,'timber',0,0,-sign*pitch)
        box(sign*width*.19,y+rise*.28,s*(depth/2+.14),width*.42,.15,.18,beam,'timber',0,0,-sign*.52)
      }
      box(0,y+rise*.41,s*(depth/2+.12),.2,rise*.82,.23,beam)
      box(0,y+rise*.34,s*(depth/2+.24),.79,.82,.1,0x38251d)
      for(let j=-1;j<=1;j++)box(j*.21,y+rise*.34,s*(depth/2+.31),.06,.82,.09,oak)
    }
    box(0,y+rise+.08,0,.3,.26,depth+1.26,0xa25c38)
  }
  if(mill){
    // A timber post mill with an overhanging gallery and rotating lattice sails.
    box(0,3.22,0,w+.82,.31,d+.82,beam)
    for(let i=0;i<12;i++){
      const k=1-i*.022
      box(0,3.49+i*.424,0,w*k,.439,d*k,i%3===0?0xa66e45:0xaf784c,'boards')
    }
    for(const s of [-1,1]){
      box(s*3.93,4.33,0,.09,.11,d+.32,oak)
      box(0,4.33,s*3.93,w+.32,.11,.09,oak)
      for(let j=-4;j<=4;j++){
        box(s*3.93,3.85,j*.98,.08,.91,.08,beam)
        box(j*.98,3.85,s*3.93,.08,.91,.08,beam)
      }
      for(const dir of [-1,1])box(s*3.37,5.91,dir*3.37,.21,5.38,.21,beam,'timber',-dir*.19,0,s*.19)
      box(s*3.19,6.77,0,.18,1.33,.94,0x281b15)
      box(s*3.31,6.1,0,.25,.17,1.16,beam)
    }
    gable(8.4,5.95,5.9,2.65,0x88705a)
    box(0,7.53,3.85,.58,.58,2.25,beam)
    section('sails')
    for(let i=0;i<4;i++){
      const angle=i*PI/2
      const blade=(x,y,z,w,h,d,color,skin='timber')=>box(x*cos(angle)-y*sin(angle),y*cos(angle)+x*sin(angle),z,w,h,d,color,skin,0,0,angle)
      blade(0,3.22,0,.19,6.51,.24,beam)
      blade(.71,4.2,0,1.21,4.41,.06,0xffecc5,'linen')
      blade(1.29,4.18,.06,.065,4.68,.108,oak)
      for(let j=0;j<11;j++)blade(.62,1.93+j*.45,.115,1.54,.073,.079,beam)
    }
    box(0,0,.1,.8,.8,.58,iron)
  }else{
    gable(wall,w,d,barn?3.28:lodge?3.08:2.9,lodge?0xb15338:barn?0x89725b:0xc87045)
    if(!barn){
      const y=wall+2.2
      for(const s of lodge?[-1,1]:[1]){
        box(1.42,y,s*d*.31,.8,3.19,.94,0xb96f52,'brick')
        box(1.42,y+1.55,s*d*.31,.99,.25,1.12,red,'brick')
        box(1.42,y+1.71,s*d*.31,.61,.1,.76,iron)
      }
    }
  }
  build()
  for(const o of root.children)if(o.name==='sails')o.position.set(0,7.53,4.91)
  return root
}

// The parapet is below muzzle height. Each side has three embrasures,
// oak revetments and a stone footing. A breach leaves only loose timbers.
function redoubtModel(materials,team){
  const root=new T.Group(),{box,section,build}=batch(root,materials)
  const color=team?0xd93924:0x2679db
  section('walls')
  for(let i=0;i<4;i++){
    const angle=i*PI/2
    const piece=(x,y,z,w,h,d,paint,mat,tilt=0)=>
      box(cos(angle)*x+sin(angle)*z,y,cos(angle)*z-sin(angle)*x,w,h,d,paint,mat,tilt,angle)
    piece(0,.12,2.79,5.85,.56,.96,0xb19268,'rubble')
    piece(0,.55,2.71,5.42,.68,.59,0xb89b76,'rubble')
    for(let row=0;row<4;row++)piece(0,.22+row*.21,2.44,5.04,.19,.16,row%2?oak:beam)
    piece(0,.95,2.72,5.6,.16,.74,oak)
    for(const x of [-2.31,-.78,.78,2.31]){
      piece(x,1.17,2.73,.91,.31,.59,0x976438)
      piece(x,1.36,2.74,.95,.08,.64,oak)
      piece(x,.69,2.31,.18,1.39,.2,beam)
      piece(x,.67,3.09,.21,1.31,.24,oak,'timber',-.13)
      piece(x,.66,3.21,.23,.09,.12,iron)
    }
    for(let j=0;j<5;j++)piece(2.72,.14+j*.29,2.72,.89,.26,.91,j%2?beam:oak)
    piece(2.72,1.48,2.72,.96,.11,.97,0xcba064)
    for(const y of [.38,1.15])piece(2.72,y,2.72,.92,.078,.93,iron)
    piece(0,.67,3.12,.72,.63,.05,color,'linen')
    piece(0,.48,3.16,.74,.05,.04,cream)
  }
  box(-2.72,1.91,-2.72,.10,3.84,.10,oak)
  box(-2.72,3.88,-2.72,.17,.18,.17,0xffcb63)
  box(-2.03,3.25,-2.72,1.32,.85,.045,color,'linen')
  box(-2.03,3.25,-2.72,1.34,.12,.055,cream)
  box(-2.22,3.25,-2.72,.12,.86,.06,cream)
  section('ruins')
  for(let i=0;i<26;i++){
    const a=i*2.4,r=1.1+i%5*.46
    box(r*cos(a),.04+i%4*.039,r*sin(a),i%3?.92:2,.18+i%3*.11,.47,
      i%2?0x6b5640:0x8f7760,i%3?'rubble':'timber',.16,a*2,i%2?.15:-.06)
  }
  build()
  return root
}

export function farmsteads(parent,map,maps){
  const materials={},fade={}
  for(const name of villageSurfaces){
    if(name==='straw')continue
    const m=materials[name]=new T.MeshStandardNodeMaterial({vertexColors:true})
    if(maps[name])finishSurface(m,surface(maps,name),name==='linen'?.54:.86)
    const ghost=fade[name]=m.clone()
    ghost.transparent=true;ghost.depthWrite=false;ghost.opacity=.085
  }
  const templates=new Map(),forts=new Map()
  const sites=map.houses.map(b=>{
    if(!templates.has(b.style))templates.set(b.style,model(b,materials))
    const obj=templates.get(b.style).clone()
    obj.position.set(b.x,map.groundY(b.x,b.z),b.z)
    obj.rotation.y=-Math.atan2(b.nz,b.nx)+b.turn
    for(const mesh of obj.children)mesh.userData.rangeCover=b
    parent.add(obj)
    return {b,obj}
  })
  return {
    garrisons(view,redoubts){
      const guards=[]
      for(const obj of forts.values())obj.visible=false
      for(const b of redoubts){
        if(!view.sees(b.x,b.z,8)||!view.game.canSee(0,b))continue
        const key='redoubt'+b.team
        if(!templates.has(key))templates.set(key,redoubtModel(materials,b.team))
        if(!forts.has(b.id)){
          const obj=templates.get(key).clone()
          obj.position.set(b.x,map.groundY(b.x,b.z),b.z)
          obj.rotation.y=b.angle
          forts.set(b.id,obj);parent.add(obj)
        }
        const obj=forts.get(b.id)
        obj.visible=true
        for(const part of obj.children)part.visible=part.name===(b.hp?'walls':'ruins')
        if(b.hp)for(const u of b.guards)if(u.hp)guards.push(u)
      }
      return guards
    },
    update(view,id,time){
      for(const {b,obj} of sites){
        const open=b.id===id,turn=b.turn?-1:1
        const x=turn*(view.s*b.nx+view.c*b.nz),z=turn*(view.c*b.nx-view.s*b.nz)
        for(const mesh of obj.children){
          const part=mesh.name
          if(part==='sails')mesh.rotation.z=time*.32+.01*b.x
          const cut=open&&(part==='roof'||part==='sails'||part==='x'+Math.sign(x)||part==='z'+Math.sign(z))
          mesh.material=(cut?fade:materials)[mesh.userData.surface]
          mesh.castShadow=!cut
        }
      }
    },
    dispose(){
      for(const m of [...Object.values(materials),...Object.values(fade)])m.dispose()
    }
  }
}
