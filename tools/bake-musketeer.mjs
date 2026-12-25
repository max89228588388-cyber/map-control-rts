// Run from the project root with node tools/bake-musketeer.mjs [musketeer|grenadier|jaeger|veteran].
// Use the actual game mesh. Repacking the Blender scene can move UV islands.
// Chrome supplies the same WebP codec and canvas colour space as the game.
import {readFileSync,writeFileSync} from 'node:fs'
import {chromium} from 'playwright'

// UV-connected triangles in export order, excluding the lining in the upper left.
function islands(p){
  const read=k=>new Uint16Array(Uint8Array.from(Buffer.from(p[k],'base64')).buffer)
  const uv=read('uv'), ix=read('i')
  const keys=Array.from({length:p.count},(_,i)=>uv[2*i]*65536+uv[2*i+1])
  const parent=new Map()
  function root(a){while(parent.has(a))a=parent.get(a);return a}
  for(let i=0;i<ix.length;i++){
    const a=root(keys[ix[i]]),b=root(keys[ix[i-i%3]])
    if(a!==b)parent.set(a,b)
  }
  const boxes=new Map()
  for(const i of ix){
    const key=root(keys[i])
    if(!boxes.has(key))boxes.set(key,[1,1,0,0])
    const box=boxes.get(key),x=uv[i*2]/65535,y=1-uv[i*2+1]/65535
    box[0]=Math.min(box[0],x);box[1]=Math.min(box[1],y)
    box[2]=Math.max(box[2],x);box[3]=Math.max(box[3],y)
  }
  return [...boxes.values()].filter(a=>a[1]>.5||a[0]>=.49999)
}
const kind=process.argv[2]??'musketeer'
if(!['musketeer','grenadier','jaeger','veteran'].includes(kind))throw Error('Unknown infantry model')
const combined=kind==='jaeger'||kind==='veteran'
const parts=JSON.parse(readFileSync('art/'+kind+'-next.json')).parts
const layout=Object.fromEntries(parts.map(p=>[p.name,islands(p)]))
// Reuse empty albedo space for embroidery. Tangent normals and ORM still use
// the original coordinates. Each placement is [island, x, y, width, height].
const patches=kind==='grenadier'?{
  tunic:[0,970,1330,430,314],
  upperarm_l:[0,1430,1330,270,230],upperarm_r:[0,1730,1330,270,230],
  pouch:[1,1430,1590,210,190],neck:[2,1670,1590,344,51],
  head:[19,970,1670,415,140],
  lowerarm_l:[1,1670,1670,324,116],lowerarm_r:[1,1670,1816,324,116],
  skirt_fl:[0,970,1840,148,148],skirt_fr:[0,1146,1840,148,148],
  skirt_bl:[0,1322,1840,148,148],skirt_br:[0,1498,1840,148,148]
 }:kind==='jaeger'?{
  tunic:[0,710,1595,540,410],upperarm_l:[0,1280,1595,358,315],upperarm_r:[0,1668,1595,358,315],
  pouch:[1,1690,1365,190,194]
}:kind==='veteran'?{
  plate_breast:[0,720,1710,920,312],head:[15,1670,1710,350,186]
}:{
  head:[0,965,1607,1040,407],
  upperarm_l:[0,1350,1400,148,175],upperarm_r:[0,1522,1400,148,175],
  lowerarm_l:[0,1694,1400,148,175],lowerarm_r:[0,1866,1400,148,175]
}
function detailCoordinates(){
  const result={}
  for(const p of parts){
    const uv=Uint8Array.from(Buffer.from(p.uv,'base64'))
    const data=new Uint16Array(uv.buffer),patch=patches[p.name]
    const [index,x,y,w,h]=patch??[]
    const box=patch&&layout[p.name][index]
    for(let i=0;i<data.length;i+=2){
      const u=data[i]/65535,v=1-data[i+1]/65535
      for(const [,left,top,width,height] of Object.values(patches)){
        if(u*2048>left-20&&v*2048>top-20&&u*2048<left+width+20&&v*2048<top+height+20)
          throw Error('Reserved atlas region occupied by '+p.name)
      }
      if(!box||u<box[0]||u>box[2]||v<box[1]||v>box[3])continue
      data[i]=Math.round((x+w*(u-box[0])/(box[2]-box[0]))/2048*65535)
      data[i+1]=Math.round((1-(y+h*(v-box[1])/(box[3]-box[1]))/2048)*65535)
    }
    if(patch)result[p.name]=Buffer.from(uv).toString('base64')
  }
  return result
}
const detailUV=detailCoordinates()
const channels=['albedo','normal','orm']
const files=['tools/materials/musketeer.png','tools/materials/'+kind+(combined?'.png':'-face.png'),...channels.map(c=>'art/'+kind+'-next-'+c+'.webp')]
if(kind==='grenadier')files.push('tools/materials/grenadier.png')
const images=files.map(path=>'data:image/'+path.split('.').pop()+';base64,'+readFileSync(path).toString('base64'))
const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage()
  const maps=await page.evaluate(bake,{layout,images,patches,kind})
  if(detailUV)writeFileSync('art/'+kind+'-painted-uv.json',JSON.stringify(detailUV))
  channels.forEach((name,i)=>writeFileSync('art/'+kind+'-painted-'+name+'.webp',Buffer.from(maps[i].split(',')[1],'base64')))
}finally{await browser.close()}

async function bake({layout,images,patches,kind}){
  const [sheet,face,base,normal,orm,uniform]=await Promise.all(images.map(async url=>{
    const image=new Image()
    image.src=url
    await image.decode()
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
    canvas.width=image.width;canvas.height=image.height
    ctx.drawImage(image,0,0)
    const pixels=ctx.getImageData(0,0,image.width,image.height)
    return {w:image.width,data:pixels.data,save(q){ctx.putImageData(pixels,0,0);return canvas.toDataURL('image/webp',q)}}
  }))
  const size=base.w
  if(size!==2048||normal.w!==1024||orm.w!==1024||sheet.w!==1254||face.w!==(kind==='jaeger'||kind==='veteran'?1024:1254)||uniform&&uniform.w!==1254)throw Error('Unexpected source dimensions')
  const clamp=x=>Math.max(0,Math.min(1,x))
  const mix=(a,b,t)=>a+(b-a)*t
  const blend=(a,b,t)=>a.map((c,i)=>mix(c,b[i],t))
  const scale=(a,t)=>a.map(c=>c*t)
  function sample(image,x,y){
    const i=4*(Math.round(y)*image.w+Math.round(x))
    return [image.data[i],image.data[i+1],image.data[i+2]]
  }
  const height=new Float32Array(size*size)
  const paint=(part,index,shader)=>{
    const [l,t,r,b]=layout[part][index].map(n=>n*size)
    const patch=patches[part]
    if(patch&&patch[0]===index){
      const [,left,top,width,height]=patch
      for(let y=top-10;y<Math.min(size,top+height+10);y++)for(let x=left-10;x<left+width+10;x++){
        const u=clamp((x+.5-left)/width),v=clamp((y+.5-top)/height)
        const old=sample(base,Math.min(size-1,mix(l,r,u)),Math.min(size-1,mix(t,b,v)))
        base.data.set(shader(u,v,old)[0],4*(y*size+x))
      }
    }
    // The packer leaves 24px between islands. Extrude the borders for mipmaps.
    for(let y=Math.max(0,Math.floor(t)-10);y<Math.min(size,b+10);y++){
      for(let x=Math.max(0,Math.floor(l)-10);x<Math.min(size,r+10);x++){
        const i=y*size+x, original=sample(base,x,y)
        const [color,relief=0,roughness,aoFloor]=shader(clamp((x+.5-l)/(r-l)),clamp((y+.5-t)/(b-t)),original)
        base.data.set(color,4*i)
        height[i]=relief
        const surface=4*((y>>1)*orm.w+(x>>1))
        if(roughness!==undefined)orm.data[surface+1]=roughness
        if(aoFloor!==undefined)orm.data[surface]=Math.max(orm.data[surface],aoFloor)
      }
    }
  }
  const grey=n=>[n,n,n]
  const wool=(u,v)=>sample(sheet,6+612*u,8+512*v)[1]
  const braid=(u,v)=>sample(sheet,4+615*u,537+57*v)
  const leather=(u,v)=>sample(sheet,5+614*u,630+618*v)
  if(kind==='jaeger'||kind==='veteran')paintInfantry(kind==='veteran')
  else if(uniform)paintGrenadier()
  else paintMusketeer()

  function paintMusketeer(){
    function coat(u,v,old){
      const grain=wool(u,v)-41
      return [grey(old[1]*.95+grain*.98),grain*.19,209]
    }
    function hide(u,v,old){
      const c=leather(u,v)
      return [blend(old,c,.56),c[1]*.056,145]
    }
    function walnut(u,v,old){
      const c=sample(sheet,636+609*v,728+386*u)
      return [blend(old,scale(c,1.18),.57),c[1]*.035,135]
    }
    function linen(u,v,old,strength){
      const d=sample(sheet,638+605*v,10+606*u)[1]-197
      const l=old[1]*.42+130+strength*d
      // Bends expose texels hidden inside the gathered sleeves in the bind pose.
      return [[l+10,l+1,l-15],d*.14*strength,216,146]
    }
    for(const name of ['tunic','hips','skirt_fl','skirt_fr','skirt_bl','skirt_br'])paint(name,0,coat)
    // The leather sash passes behind the buff bandolier. Keep its pale tanned colour.
    paint('tunic',18,hide)
    paint('tunic',19,(u,v,old)=>{
      const grain=leather(u,v)[1]-50
      return [old.map(c=>c+grain*.47),grain*.05,176]
    })
    for(const i of [51,53])paint('tunic',i,(u,v,old)=>linen(u,v,old,.21))
    for(const side of ['l','r']){
      for(const part of ['upperarm','lowerarm']){
        paint(part+'_'+side,0,(u,v,old)=>linen(u,side==='l'?v:1-v,old,.62))
      }
      paint('upperarm_'+side,1,coat)
      paint('lowerarm_'+side,2,(u,v,old)=>linen(v,u,old,.42))
      paint('thigh_'+side,0,(u,v,old)=>{
        const fold=Math.sin(43*v+u*3+1.3*Math.sin(17*v))
        const f=coat(u,v,old)
        return [scale(f[0],1+.063*fold),f[1]+fold*2,202]
      })
      paint('calf_'+side,0,(u,v,old)=>linen(u,v,old,.22))
      paint('calf_'+side,1,coat)
      for(const piece of ['ball','boot','foot'])paint(piece+'_'+side,0,hide)
    }
    for(const [name,i] of [['belt',0],['pouch',0],['pouch',1]])paint(name,i,hide)
    paint('musket',0,walnut)
    paint('box',2,(u,v,old)=>walnut(v,u,old))
    for(const i of [14,15])paint('head',i,(u,v,old)=>{
      const d=wool(u,v)-41
      return [old.map(c=>c+d*.40),d*.13,219]
    })
    paint('head',16,hide)
    // The skull seam crosses the nose. Match the brow, eye line, lips and beard
    // to the vertical landmarks of the sculpt before tapering towards the temples.
    paint('head',0,(u,v,old)=>{
      const arc=u>.5?u-1:u
      const weight=clamp((.214-Math.abs(arc))/.079)*clamp((v-.24)/.085)
      const x=632+448*Math.sin(6.283*arc)
      const y=v<.475?345+(v-.475)*1920:v<.687?345+(v-.475)*2060:782+(v-.687)*2230
      const c=sample(face,x,Math.min(1190,Math.max(18,y)))
      return [blend(old,scale(c,1.045),weight),0,172]
    })
    paint('head',1,(u,v,old)=>[blend(old,sample(face,44+115*u,155+445*v),.52)])
    for(const i of [3,4,5,6,7,9,10,11,12,13])paint('head',i,(u,v,old)=>{
      const c=sample(face,1010+170*v,45+245*u+25*(i%5))
      return [blend(old,scale(c,.87),.76),c[1]*.05,192]
    })
  }

  function paintGrenadier(){
    // These UV landmarks belong to the grenadier's own rig. Its skull seam is
    // on the nose, its cap bends after unwrapping, and its arms are packed sideways.
    const wrap=u=>u>.5?u-1:u
    const cloth=(u,v,old)=>{
      const f=sample(uniform,8+610*u,8+610*v)[1]-39
      return [grey(old[1]*1.01+f*1.65),f*.3,204-f*.38]
    }
    const ochre=(u,v,old)=>{
      const f=sample(uniform,635+610*u,8+610*v)[1]-149
      return [grey(old[1]*.95+f*.83),f*.17,204-f*.23]
    }
    const gold=(c,under)=>{
      const alpha=clamp((c[0]-46)/112)
      return [blend(under[0],c,alpha),mix(under[1],10,alpha),mix(under[2],143,alpha)]
    }
    const laurel=(u,v)=>gold(sample(uniform,5+611*u,866+103*v),[grey(71),0,205])
    const braid=(u,v)=>gold(sample(uniform,5+611*u,1060+82*v),[grey(79),0,205])
    function badge(u,v,under){
      if(u<0||u>1||v<0||v>1)return under
      return gold(sample(uniform,702+478*u,631+589*v),under)
    }
    paint('head',0,(u,v,old)=>{
      const arc=wrap(u)
      const weight=clamp((.195-Math.abs(arc))/.052)*clamp((v-.23)/.08)
      const x=627+Math.max(-468,Math.min(468,arc*3220))
      // Eyes at V=.498, lips at .718, chin at .878.
      const y=Math.min(1237,Math.max(35,2050*v-550))
      return [blend(old,sample(face,x,y),weight)]
    })
    paint('head',1,(u,v,old)=>[blend(old,sample(face,628+Math.sin(u*6.283)*74,327+447*v),.86)])
    for(const i of [3,6,7,8,9,10,13,14,15,16,17])paint('head',i,(u,v,old)=>{
      const lock=sample(face,222+792*(i===3?u:v),7+62*(i===3?v:u))
      return [blend(old,lock,.69),lock[1]*.06,177]
    })
    paint('head',18,(u,v,old)=>v>.61&&v<.92?braid(u*2%1,(v-.61)/.31):cloth(u,v,old))
    paint('head',19,(u,v,old)=>{
      if(v>.475&&v<.693)return laurel((u*3)%1,(v-.475)/.218)
      return cloth(u,v,old)
    })
    paint('head',22,(u,v,old)=>ochre(u,v,old))
    paint('tunic',0,(u,v,old)=>{
      const edge=Math.abs(wrap(u))
      if(edge<.032)return braid(v*3%1,edge/.032)
      return cloth((u*2+.5)%1,v,old)
    })
    paint('neck',2,(u,v,old)=>v>.22&&v<.78?laurel(u*2%1,(v-.22)/.56):cloth(u,v,old))
    // Buff crossbelts have stitched edges. Leave the existing buckle in relief.
    for(const i of [10,13])paint('tunic',i,(u,v,old)=>{
      const f=leather((u*4)%1,v)[1]-55
      const edge=Math.min(v,1-v)
      const seam=edge<.09?-.24:edge<.2?.07:0
      return [scale(old,1+seam+f*.0026),f*.04+seam*12,157]
    })
    for(const [part,i] of [['hips',0],['tunic',11],['pouch',0],['pouch',5]]){
      paint(part,i,(u,v,old)=>{
        const c=leather((u*(part==='hips'?3:1))%1,clamp((v-.06)/.88))
        return [blend(old,c,.78),c[1]*.054,142-c[1]*.2]
      })
    }
    // The pouch flap goes over the top of the bag. Only the last half faces out.
    paint('pouch',1,(u,v)=>{
      const c=leather(1-v,u)
      return badge((.66-v)/.32,(u-.41)/.405,[c,c[1]*.05,139])
    })
    for(const part of ['skirt_fl','skirt_fr','skirt_bl','skirt_br']){
      // Only the two rear panels are turned sideways by the atlas packer.
      paint(part,0,(u,v,old)=>{
        const [across,down]=part.startsWith('skirt_b')?[1-v,u]:[u,v]
        if(down>.795&&down<.95)return braid(across,(down-.795)/.155)
        return cloth(across,down,old)
      })
    }
    for(const side of ['l','r']){
      paint('upperarm_'+side,0,(u,v,old)=>{
        const patch=cloth(v,1-u,old)
        return badge((v-.56)/.263,(.78-u)/.30,patch)
      })
      paint('lowerarm_'+side,0,(u,v,old)=>cloth(v,1-u,old))
      paint('lowerarm_'+side,1,(u,v,old)=>{
        return v>.55&&v<.91?laurel(u,(v-.55)/.36):ochre(u,v,old)
      })
      paint('thigh_'+side,0,(u,v,old)=>ochre(side==='l'?v:1-v,u,old))
      paint('calf_'+side,1,ochre)
      paint('calf_'+side,0,(u,v,old)=>[scale(old,.98+(wool(v,u)-41)*.006),0,202])
      for(const part of ['foot','boot','ball'])paint(part+'_'+side,0,(u,v,old)=>{
        const c=leather(u,.08+.84*v)
        return [blend(old,scale(c,.71),.68),c[1]*.046,124]
      })
    }
    paint('musket',0,(u,v,old)=>{
      const c=sample(sheet,636+609*u,730+375*v)
      return [blend(old,scale(c,1.18),.84),c[1]*.045,116+c[1]*.3]
    })
  }

  function paintInfantry(armored){
    // The front seam of both skulls lies along the nose. Align the eyes and
    // mouth separately, since the two skulls have different cap margins.
    const wrap=u=>u>.5?u-1:u
    paint('head',0,(u,v,old)=>{
      const arc=wrap(u),edge=clamp((.201-Math.abs(arc))/.062)
      const x=512+Math.max(-418,Math.min(418,arc*(armored?2760:2590)))
      const y=armored?303+(v-.47)*1500:345+(v-.498)*1810
      return [blend(old,scale(sample(face,x,Math.max(48,Math.min(996,y))),1.07),edge*clamp((v-.18)/.13))]
    })
    paint('head',1,(u,v,old)=>{
      const c=sample(face,512+Math.sin(6.283*u)*79,(armored?199:212)+v*417)
      return [blend(old,scale(c,1.06),.86)]
    })
    const emblem=(u,v,under)=>{
      if(u<=0||u>=1||v<=0||v>=1)return under
      const c=sample(face,513+509*u,1014+519*v)
      const a=clamp((c[0]-c[2]-8)/36)*clamp((c[0]-31)/43)
      return [blend(under[0],scale(c,armored?1.44:1.24),a),under[1]+a*13,mix(under[2],118,a)]
    }
    const fabric=(u,v,old)=>{
      const d=armored?wool(u,v)-41:sample(face,9+493*u,1025+495*v)[1]-32
      return [scale(old,1+d*.014),d*.29,202-d*.34]
    }
    const steel=(u,v,old)=>{
      const d=sample(face,10+485*u,1027+496*v)[1]-103
      return [blend(old,[129+d,134+d,139+d],.63),d*.13,133-d*.31]
    }
    const hide=(u,v,old)=>{
      const c=leather(u,.07+.86*v)
      return [blend(old,c,.68),c[1]*.05,145-c[1]*.24]
    }
    const edging=(u,v,under)=>{
      const c=braid(u,v),a=clamp((c[0]-67)/128)
      return [blend(under[0],[235,178,78],a),under[1]+a*8,mix(under[2],136,a)]
    }
    if(armored){
      paint('head',2,(u,v,old)=>[blend(old,sample(face,140+750*u,795+208*v),.81),0,179])
      for(const i of [5,10])paint('head',i,(u,v,old)=>[blend(old,sample(face,370+285*u,596+69*v),.65)])
      paint('head',15,(u,v,old)=>{
        const iron=steel(u,v,old)
        return v>.755&&v<.865?edging(u*5%1,(v-.755)/.11,iron):iron
      })
      paint('plate_breast',0,(u,v,old)=>{
        const iron=steel(u*2%1,v,old)
        // Center the brass sun across the breastplate seam.
        const d=Math.min(v,1-v)
        if(d>.036&&d<.081)return edging(u*5%1,(d-.036)/.045,iron)
        return emblem(.5+wrap(u)/.147,(v-.242)/.37,iron)
      })
      for(const i of [17,28])paint('plate_breast',i,hide)
      for(let i=0;i<6;i++)paint('pike',i,(u,v,old)=>{
        const c=sample(sheet,638+600*u,732+368*v)
        return [blend(old,c,.59),c[1]*.035,144]
      })
      paint('doublet',0,hide)
    }else{
      for(const i of [3,6,7,8,9,10,13,14,15,16,17])paint('head',i,(u,v,old)=>{
        const c=sample(face,31+65*(i===3?u:v),85+650*(i===3?v:u))
        return [blend(old,c,.65),c[1]*.05,186]
      })
      for(const i of [18,20])paint('head',i,fabric)
      paint('head',21,(u,v,old)=>edging(u*3%1,v,hide(u,v,old)))
      paint('tunic',0,(u,v,old)=>{
        const cloth=fabric(u*2%1,v,old),d=Math.abs(wrap(u))
        return d>.026&&d<.043?edging(v*3%1,(d-.026)/.017,cloth):cloth
      })
      for(const i of [11,14])paint('tunic',i,hide)
      paint('tunic',23,(u,v,old)=>{
        const d=Math.min(v,1-v),cloth=fabric(u,v,old)
        return d<.19?edging(u*3%1,d/.19,cloth):cloth
      })
      paint('musket',0,(u,v,old)=>{
        const c=sample(sheet,638+600*u,732+368*v)
        return [blend(old,scale(c,1.14),.82),c[1]*.04,131]
      })
      paint('pouch',0,hide)
      paint('pouch',1,(u,v,old)=>emblem((.705-v)/.41,(u-.415)/.41,hide(u,v,old)))
    }
    for(const name of ['skirt_fl','skirt_fr','skirt_bl','skirt_br'])paint(name,0,(u,v,old)=>{
      const [x,y]=armored?[v,u]:[u,v]
      const c=armored?hide(x,y,old):fabric(x,y,old)
      return y>.84&&y<.94?edging(x,(y-.84)/.10,c):c
    })
    for(const side of ['l','r']){
      paint('upperarm_'+side,armored?1:0,(u,v,old)=>{
        const cloth=fabric(u,v,old)
        return armored?cloth:emblem((v-.56)/.263,(.78-u)/.30,cloth)
      })
      paint('lowerarm_'+side,armored?1:0,fabric)
      if(!armored)paint('lowerarm_'+side,1,(u,v,old)=>{
        const c=fabric(u,v,old)
        return v>.59&&v<.91?edging(u*2%1,(v-.59)/.32,c):c
      })
      paint('thigh_'+side,0,fabric)
      paint('calf_'+side,1,fabric)
      for(const name of armored?['ball','foot']:['ball','foot','boot'])paint(name+'_'+side,0,hide)
    }
  }

  // Height differences in tangent space. Keep the original normal, occlusion
  // and metalness, adjusting roughness only on the new materials.
  for(let y=1;y<normal.w-1;y++)for(let x=1;x<normal.w-1;x++){
    const p=2*y*size+2*x,k=4*(y*normal.w+x)
    const dx=height[p-2]-height[p+2],dy=height[p+2*size]-height[p-2*size]
    if(!dx&&!dy)continue
    const a=normal.data[k]-128+dx*1.8,b=normal.data[k+1]-128+dy*1.8,c=normal.data[k+2]-128
    const m=127/Math.max(1,Math.hypot(a,b,c))
    normal.data.set([128+a*m,128+b*m,128+c*m],k)
  }
  return [base.save(.96),normal.save(.94),orm.save(.94)]
}
