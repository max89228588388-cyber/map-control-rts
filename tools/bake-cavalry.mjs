// node tools/bake-cavalry.mjs — same canvas colour space and WebP codec as infantry.
import {readFileSync,writeFileSync} from 'node:fs'
import {chromium} from 'playwright'
import {atlasSize,tileSize,tiles,gutter} from '../src/cavalry-atlas.js'

const sources=['cavalry','musketeer','veteran','musketeer-face','grenadier-face']
const images=sources.map(name=>'data:image/png;base64,'+readFileSync('tools/materials/'+name+'.png').toString('base64'))
const browser=await chromium.launch({channel:'chrome'})
try{
  const page=await browser.newPage()
  const maps=await page.evaluate(bake,{images,atlasSize,tileSize,tiles,gutter})
  for(const [name,url] of Object.entries(maps)){
    if(!url.startsWith('data:image/webp;'))throw Error('Missing WebP encoder')
    writeFileSync('art/cavalry-painted-'+name+'.webp',Buffer.from(url.split(',')[1],'base64'))
  }
}finally{await browser.close()}

async function bake({images,atlasSize,tileSize,tiles,gutter}){
  const [cavalry,cloth,metal,hussar,cuirassier]=await Promise.all(images.map(async (url,i)=>{
    const image=new Image()
    image.src=url
    await image.decode()
    const {width:w,height:h}=image
    if(i===2?w!==1024||h!==1536:w!==1254||h!==1254)throw Error('Unexpected source dimensions')
    const canvas=document.createElement('canvas')
    canvas.width=w;canvas.height=h
    const ctx=canvas.getContext('2d')
    ctx.drawImage(image,0,0)
    const {data}=ctx.getImageData(0,0,w,h)
    return (x,y)=>{
      const j=4*(Math.round(y)*w+Math.round(x))
      return [data[j],data[j+1],data[j+2]]
    }
  }))
  const clamp=n=>Math.min(1,Math.max(n,0))
  const grey=n=>[n,n,n]
  const blend=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t)
  // Neutral samples take their colour from the sculpt. For embroideries
  // both dyes are baked separately so the thread always keeps its gold.
  function trim(u,v,red,braid){
    const c=braid?cloth(6+611*v,536+61*u):cavalry(629+622*u,629+622*v)
    const gold=clamp((c[0]-c[2]+15)/83)
    const dye=red?[123,21,31]:[24,68,146]
    const shade=(c[1]+16)/(braid?51:45)
    const velvet=dye.map(x=>x*shade)
    return [blend(velvet,c.map(a=>1.13*a),gold),c[1]*.035+gold*6,203-95*gold,94*gold]
  }
  function armour(u,v,engraved){
    const d=metal(9+491*u,1029+495*v)[1]-105
    const base=grey(178+d*1.07)
    if(engraved){
      const x=(u-.5)/.49,y=(v-.39)/.53
      if(Math.max(Math.abs(x),Math.abs(y))<.5){
        const star=metal(768+498*x,1281+495*y),alpha=clamp((star[0]-36)/45)
        return [blend(base,star.map(n=>1.34*n),alpha),d*.031+alpha*3+star[1]*.027,105-d*.35,143]
      }
    }
    return [base,d*.031,106-d*.41,143]
  }
  // Each sample returns sRGB, height, perceptual roughness and metalness.
  const shaders={
    coat(u,v){
      const [r,g]=cavalry(6+614*u,6+614*v)
      const n=(r+g)*.5-86
      return [[189+n*1.09,186+n*1.2,184+n*1.34],n*.051,159-n*.39,0]
    },
    mane(u,v){
      const d=cavalry(634+611*u,6+614*v)[0]-48
      return [grey(165+1.91*d),d*.078,143-.44*d,0]
    },
    fur(u,v){
      const d=cavalry(6+614*u,633+613*v)[0]-51
      return [grey(163+1.96*d),d*.081,213-.36*d,0]
    },
    leather(u,v){
      const [r,g]=cloth(7+610*u,631+617*v)
      const d=(r+g)*.5-67
      return [[192+d,181+d*1.2,173+d*1.37],d*.061,145-.48*d,0]
    },
    blue:(u,v)=>trim(u,v,false,false), red:(u,v)=>trim(u,v,true,false),
    blueBraid:(u,v)=>trim(u,v,false,true), redBraid:(u,v)=>trim(u,v,true,true),
    wool(u,v){
      const d=cloth(6+611*u,5+514*v)[1]-42
      return [grey(184+2.27*d),d*.119,211-.47*d,0]
    },
    steel:(u,v)=>armour(u,v,false),
    breastplate:(u,v)=>armour(u,v,true),
    gold(u,v){
      const d=metal(11+486*u,1032+488*v)[1]-105
      return [grey(201+.89*d),d*.025,91-.3*d,125]
    },
    wood(u,v){
      const d=cloth(633+613*v,640+601*u)[1]-45
      return [grey(190+d*1.93),d*.075,135-.38*d,0]
    },
    skin(u,v){
      const d=cuirassier(268+115*u,562+116*v)[1]-97
      return [grey(192+d*.9),d*.046,183,0]
    },
    hussar:(u,v)=>face(hussar(176+910*u,4+1036*v)),
    cuirassier:(u,v)=>face(cuirassier(101+1054*u,103+1150*v))
  }
  function face(rgb){return [rgb.map(n=>n*1.09),rgb[1]*.021,177,0]}
  function map(size){
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=size
    const ctx=canvas.getContext('2d'),image=ctx.createImageData(size,size)
    return {data:image.data,encode(q){ctx.putImageData(image,0,0);return canvas.toDataURL('image/webp',q)}}
  }
  const n=atlasSize/2,albedo=map(atlasSize),normal=map(n),orm=map(n)
  const height=new Float32Array(n*n),rough=new Float32Array(n*n),metalness=new Float32Array(n*n)
  const span=tileSize-2*gutter-1
  for(const [name,tile] of Object.entries(tiles)){
    const shader=shaders[name]
    for(let y=-gutter;y<=span+gutter;y++)for(let x=-gutter;x<=span+gutter;x++){
      const [c,h,r,m]=shader(clamp(x/span),clamp(y/span))
      const i=tile.x+x,j=tile.y+y,k=(j>>1)*n+(i>>1)
      albedo.data.set([...c,255],4*(j*atlasSize+i))
      height[k]+=h/4;rough[k]+=r/4;metalness[k]+=m/4
    }
  }
  // Differentiate after the 2x downsample. Never mix adjacent materials.
  const side=tileSize/2
  for(let i=0;i<n*n;i++){
    const x=i%side,y=Math.floor(i/n)%side
    const l=height[x?i-1:i],r=height[x<side-1?i+1:i]
    const t=height[y?i-n:i],b=height[y<side-1?i+n:i]
    const dx=(l-r)*.19,dy=(b-t)*.19,f=127/Math.hypot(dx,dy,1)
    normal.data.set([128+dx*f,128+dy*f,128+f,255],4*i)
    const cavity=Math.max(0,(l+r+t+b)*.25-height[i])
    orm.data.set([255-Math.min(43,13*cavity),rough[i],metalness[i],255],4*i)
  }
  return {albedo:albedo.encode(.94),normal:normal.encode(.92),orm:orm.encode(.92)}
}
