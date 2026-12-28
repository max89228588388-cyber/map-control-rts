import {rng,smooth,clamp} from './map.js'
import {uphillSpeed} from './combat-range.js'
import {inBox,coverAlong,coverSide} from './cover-geometry.js'
import {forestSpeed} from './control-rules.js'

export const CAPTURE_RADIUS=10
export const CAPTURE_SECONDS=12
const width=480,height=410
const mirror=([x,z,...rest])=>[width-x,height-z,...rest]
const pairs=rows=>[...rows,...rows.map(mirror)]
const home={x:28,z:378},foe={x:width-home.x,z:height-home.z}
const axis=Math.atan2(foe.z-home.z,foe.x-home.x)
const radians=d=>d*Math.PI/180
const oriented=(x,z,w,d,a)=>({x,z,w,d,nx:Math.cos(a),nz:Math.sin(a)})

// Keep the two players' approaches equivalent, including the side routes.
// The two lines of flags are staggered. The open saddle between them is
// wide enough for a second company to go around a firefight.
const flags=pairs([
  [48,296,'firearms'],[122,365,'blades'],[132,278,'ammo'],
  [61,181,'armor'],[58,68,'firearms'],[160,51,'ammo'],[197,139,'guns']
]).concat(pairs([[207,250,'horses']]))
// The new standards stand in existing clearings. Keep the seeded forest
// and all paths unchanged, including on the training map.
const objectives=pairs([[151,200,'victory']])
const lanes=[
  [[28,378],[47,350],[49,331],[48,296],[37,273],[33,245],[43,217],[61,181],[73,154],[61,121],[50,96],[58,68]],
  [[28,378],[64,365],[89,367],[122,365],[155,358],[184,363],[232,357],[261,368],[289,359],[320,359]],
  [[48,296],[73,300],[91,288],[132,278],[153,264],[185,267],[207,250],[223,229],[240,205]],
  [[122,365],[118,336],[132,310],[132,278],[149,246],[147,215],[175,195],[197,139]],
  [[58,68],[79,64],[108,72],[135,68],[160,51],[185,50],[203,61],[230,51],[248,53]],
  [[61,181],[78,167],[100,159],[137,166],[158,176],[182,161],[197,139],[235,138],[273,160]],
  [[160,51],[155,79],[186,105],[197,139]],
  [[49,331],[71,327],[93,336],[118,336]],
  [[61,121],[92,119],[111,134],[100,159]]
]
const roads=[...lanes,...lanes.map(path=>path.map(mirror))]
const types={
  rocks:['Валуны',1.9,.4,1.24,'kneel'],trees:['Молодые деревья',1.5,.74,3.3,'kneel'],
  fence:['Изгородь',.65,.65,1.04,'stand']
}
function covers(){
  return pairs([
    [57,286,'fence',-12,26],[114,355,'rocks',11,14],
    [75,185,'trees',8,19],[69,81,'rocks',-7,24],
    [206,127,'fence',-10,25],[206,235,'rocks',32,16],
    [104,229,'trees',-11,25],[31,103,'trees',-37,9],
    [83,315,'fence',-6,25],[233,293,'fence',-12,19],
    [203,336,'fence',7,26]
  ]).map(([x,z,type,turn,d],i)=>{
    const [name,w,protection,height,stance]=types[type]
    return {...oriented(x,z,w,d,axis+radians(turn)),id:type+i,name,protection,height,stance,directional:true}
  })
}

const plans={
  farm:['Фермерский дом',7.6,11.8,6.35,.42],
  mill:['Ветряная мельница',7.6,7.6,14.1,.48],
  barn:['Амбар',8.4,13.2,7.3,.55],
  lodge:['Каменная усадьба',8.6,12.4,7.5,.35]
}
function village(){
  const plots=[
    [71,338,'farm',8],[199,268,'barn',-41],[113,299,'mill',33],
    [85,133,'lodge',-7],[170,342,'lodge',8],[127,56,'farm',19]
  ]
  return pairs(plots).map(([x,z,style,angle],i)=>{
    const [name,w,d,height,protection]=plans[style]
    return {...oriented(x,z,w,d,radians(angle)),id:style+'-'+i,name,style,height,protection,
      indoor:true,stance:'stand',turn:i>=plots.length?Math.PI:0}
  })
}
// Adjacent strips follow the same plough direction across the farm.
const fields=pairs([
  [82,351,10,31,6,'rye'],[95,350,10,24,5,'stubble'],[117,321,12,20,-21,'plough'],
  [72,273,20,36,-9,'rye'],[92,265,16,29,-8,'stubble'],[114,260,17,26,-14,'rye'],
  [80,100,9,30,-9,'plough'],[103,91,20,22,-7,'rye'],[129,94,18,32,-6,'rye'],
  [99,143,13,20,18,'stubble'],[144,29,24,39,-13,'rye'],[182,81,16,25,-27,'stubble'],
  [176,284,17,30,-31,'plough'],[204,293,17,25,-30,'rye'],[229,277,9,26,15,'stubble'],
  [153,326,23,36,9,'rye'],[189,322,18,30,9,'stubble'],[207,322,11,20,9,'plough'],
  [248,389,16,35,9,'rye'],[264,390,11,30,9,'stubble']
]).map(([x,z,w,d,a,crop])=>({...oriented(x,z,w,d,radians(a)),crop}))

// Narrow spurs, long asymmetric ridges and broad uplands.
// Warp the sampling axes instead of repeating round concentric summits.
const hills=pairs([
  [120,179,28,27,5.9,8],[105,189,34,13,2.6,-29],[61,66,53,31,6.1,-36],
  [37,47,24,16,3.4,28],[138,117,41,14,2.3,23],[196,133,42,37,4.7,37],
  [235,93,63,21,6.9,-22],[260,79,32,15,2.8,-14],[87,244,16,38,2.7,-7],
  [115,302,35,18,3.9,-39],[245,296,73,32,4.1,-7],[231,274,19,14,2.5,16],
  [210,385,23,32,3,27],[22,140,17,28,2.6,-15],[24,201,19,38,2.8,14],
  [271,31,28,12,2.2,-6],[213,171,12,26,2.4,37]
])

// The canopy follows actual trunks, including clearings within larger woods.
export const CANOPY_RADIUS=3.75
function canopy(nodes){
  const radius=CANOPY_RADIUS,cell=8,stride=Math.ceil(width/cell)+2,bins=new Map()
  for(const p of nodes){
    for(let z=Math.floor((p.z-radius)/cell);z<=Math.floor((p.z+radius)/cell);z++){
      for(let x=Math.floor((p.x-radius)/cell);x<=Math.floor((p.x+radius)/cell);x++){
        const key=x+z*stride
        if(!bins.has(key))bins.set(key,[])
        bins.get(key).push(p)
      }
    }
  }
  return (x,z)=>{
    const nearby=bins.get(Math.floor(x/cell)+Math.floor(z/cell)*stride)
    if(nearby)for(const p of nearby)if((p.x-x)**2+(p.z-z)**2<=radius*radius)return true
    return false
  }
}

const groves=[
  [114,218,18,11,32,-6],[117,231,11,13,16,9],[21,134,13,32,48,-6],[24,172,9,13,10,27],
  [39,38,29,18,38,-28],[71,21,15,9,7,0],[142,139,9,5,6,23],
  [142,236,10,7,8,0],[27,314,13,18,18,17],[101,379,30,9,23,3],[44,397,22,6,12,14],
  [156,299,8,14,9,39],[169,194,9,6,7,4],[176,182,11,16,14,22],
  [94,190,6,8,5,10],[72,235,6,23,16,-10],[224,329,20,16,31,21],
  [233,343,18,9,21,8],[288,320,16,20,29,14],[284,304,8,12,12,-27],
  [262,226,11,8,10,3],[203,202,12,15,19,-28],[248,114,29,13,31,-23],
  [260,95,32,12,31,-23],[176,29,9,6,7,-6],[96,37,9,20,17,25]
]
// Keep the cleared strips and yards open. Replanting these spots would
// also shift later groves in the seeded forest and block existing routes.
// These rectangles only exclude tree seeds, never movement or construction.
const clearings=pairs([
  [148,287,10.6,36,0],[51,59,8.65,34,12],[144,44,10.6,34,-4],
  [184,142,9.5,34,6],[101,83,8.65,34,30],[232,184,10.6,34,0],
  [88,93,8.65,35,9],[171,298,9.9,34,-10],[130,193,10.6,34,12],
  [28,237,9.9,34,-7],[170,378,9.5,35,42]
]).map(([x,z,w,d,a])=>oriented(x,z,w,d,axis+radians(a)))
const meadows=pairs([
  [100,320,18.4,23.2,-17],[101,113,18.4,23.2,29],[67,95,17.6,17.6,15],
  [183,120,17.6,21.8,-25],[217,267,17.6,21.8,11],[191,351,17.6,21.8,-5]
]).map(([x,z,w,d,a])=>oriented(x,z,w,d,radians(a)))
function woods(cover,houses){
  const random=rng(713),trees=[],stands=[]
  const edges=roads.flatMap(path=>path.slice(1).map(([x,z],i)=>{
    const [a,b]=path[i],dx=x-a,dz=z-b
    return {a,b,dx,dz,l:dx*dx+dz*dz}
  }))
  for(const [cx,cz,rx,rz,n,tilt] of groves){
    const angle=radians(tilt),c=Math.cos(angle),s=Math.sin(angle)
    const start=trees.length
    for(let i=0;i<n*3&&trees.length<start+n;i++){
      const a=random()*Math.PI*2,r=Math.sqrt(random())*(.88+.22*Math.sin(a*3+cx))
      const u=rx*r*Math.cos(a),v=rz*r*Math.sin(a),x=cx+u*c-v*s,z=cz+u*s+v*c
      if(Math.min(x,z,width-x,height-z)<3||Math.hypot(x-home.x,z-home.z)<23)continue
      if(clearings.some(b=>inBox(x,z,b))||meadows.some(b=>inBox(x,z,b))||
        cover.some(b=>inBox(x,z,{...b,d:Math.max(26,b.d)},4))||
        houses.some(b=>inBox(x,z,b,5))||fields.some(f=>inBox(x,z,f,.8))||
        flags.some(([a,b])=>(x-a)**2+(z-b)**2<12**2))continue
      if(edges.some(({a,b,dx,dz,l})=>{
        const t=clamp(((x-a)*dx+(z-b)*dz)/l,0,1)
        return (x-a-t*dx)**2+(z-b-t*dz)**2<13
      }))continue
      if(!trees.some(([a,b])=>(x-a)**2+(z-b)**2<6.8))trees.push([x,z])
    }
    if(trees.length>start)stands.push(trees[start])
  }
  return {nodes:pairs(trees).map(([x,z])=>({x,z,type:'wood',radius:.53,amount:1})),
    groves:pairs(stands).map(([x,z])=>({x,z}))}
}

// Build the height field just once. Use a half-turn even for the small
// ripples, then grade a level floor and an apron around every building.
function elevation(houses){
  const W=width+1,data=new Float32Array(W*(height+1))
  const slopes=hills.map(([x,z,w,d,h,a])=>({...oriented(x,z,w,d,radians(a)),h}))
  for(let k=0;k<=data.length/2;k++){
    const x=k%W,z=Math.floor(k/W),u=x-width/2,v=z-height/2
    const px=x+1.7*Math.sin(.162*u+.08*v)+.84*Math.sin(.31*v-.07*u)
    const pz=z+1.25*Math.sin(.11*v-.15*u)+.71*Math.sin(.27*u+.19*v)
    let h=.12*Math.cos(u*.12+v*.09)+.085*Math.cos(u*.21-v*.04)+.25*Math.cos(u*.061+v*.055)
    for(const b of slopes){
      if(Math.abs(x-b.x)+Math.abs(z-b.z)>b.w+b.d+6)continue
      const f=coverSide(b,px,pz)/b.w,g=coverAlong(b,px,pz)/b.d
      h+=b.h*(1-smooth(.12,1,Math.sqrt(f*f+g*g)))
    }
    data[k]=data[data.length-1-k]=h
  }
  for(const b of houses){
    const floor=data[b.x+b.z*W]
    for(let z=b.z-15;z<=b.z+15;z++)for(let x=b.x-15;x<=b.x+15;x++){
      const t=Math.max(Math.abs(coverSide(b,x,z))-b.w/2,Math.abs(coverAlong(b,x,z))-b.d/2)
      const k=x+z*W
      data[k]=floor+smooth(1,6,t)*(data[k]-floor)
    }
  }
  return (x,z)=>{
    const edge=Math.max(0,-x,-z,x-width,z-height)
    x=clamp(x,0,width-.001);z=clamp(z,0,height-.001)
    const i=Math.floor(x),j=Math.floor(z),p=i+j*W,f=x-i,g=z-j
    return (1-g)*(data[p]*(1-f)+data[p+1]*f)+g*(data[p+W]*(1-f)+data[p+W+1]*f)+
      (edge?smooth(0,18,edge)*(5+Math.sin(x*.28+z*.33)):0)
  }
}

// The half-metre nav mesh queries nearly 800,000 positions per match.
function obstacles(objects){
  const stride=width/10,bins=[]
  for(const b of objects){
    const r=Math.hypot(b.w,b.d)/2
    for(let j=Math.floor((b.z-r)/10);j<=Math.floor((b.z+r)/10);j++)
      for(let i=Math.floor((b.x-r)/10);i<=Math.floor((b.x+r)/10);i++)
        (bins[j*stride+i]??=[]).push(b)
  }
  return (x,z)=>x<1||z<1||x>width-1||z>height-1||
    !!bins[Math.floor(z/10)*stride+Math.floor(x/10)]?.some(c=>inBox(x,z,c))
}

let ground
export function controlMap(){
  const cover=covers(),houses=village(),shelters=[...cover,...houses]
  ground??=elevation(houses)
  const {nodes,groves}=woods(cover,houses),inForest=canopy(nodes)
  return {version:3,mission:0,scenario:'control',range:true,control:true,battle:true,relief:true,
    width,height,home:{...home},foe:{...foe},ground,groundY:ground,cover,houses,shelters,fields,bridges:[],units:[],nodes,inForest,groves,
    points:flags.concat(objectives).map(([x,z,resource],i)=>({id:i+1,x,z,resource,owner:null,claim:null,progress:0,contested:false,
      ...resource==='victory'?{homeTeam:x<width/2?0:1}:{}})),
    region:{span:56,yaw:0,water:[0x0d373b,0x4c8387],pine:.58},
    river:()=>800,halfWidth:()=>0,bank:()=>300,crossing:()=>undefined,roads,
    blocked:obstacles(shelters),
    travelFactor:(x,z,dx,dz,u)=>uphillSpeed(ground,x,z,dx,dz)*(u&&inForest(x,z)?forestSpeed(u):1),
    buildings:[home,foe].map((p,team)=>({...p,type:'hall',team,radius:5,level:1}))}
}
