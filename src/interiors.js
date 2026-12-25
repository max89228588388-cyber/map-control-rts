import * as T from 'three/webgpu'
import {rng,clamp} from './map.js'
import {trades,jobStatus} from './economy.js'
import {DEFS} from './sim.js'
import {roman} from './emblems.js'

const {sin,cos,PI}=Math, tau=2*PI
const oak=0xa36335,edge=0xcc904e,dark=0x472b22,beam=0x66371f,iron=0x3e4242,ash=0xb3a38b,
  gold=0xe7aa4a,cream=0xffe6ac,navy=0x123264,blue=0x285995,red=0x8e3030
const scenes={
  ...Object.fromEntries(Object.entries(trades).map(([k,[name]])=>[k,[name,({church:'Прихожане собираются на службу',warehouse:'Приём и выдача грузов',market:'Купцы раскладывают товары'})[k]||name]])),
  hall:['Ратуша','Писцы ведут летопись, гонец разносит книги'],
  house:['Дом','Хозяева накрывают на стол'],
  barracks:['Казарма','Мечники упражняются в учебном зале'],
  farm:['Мельница','Жернова мелют зерно'],
  range:['Стрельбище','Лучники тренируются во дворе'],
  smithy:['Кузница','Кузнец работает у горна'],
  stable:['Конюшня','Конюх разносит корм'],
  tower:['Башня','Дозорный обходит галерею'],
  sawmill:['Лесопилка','Распил брёвен']
}
// Unindexed static geometry is batched per room. Only moving parts get
// independent transforms. The occupants use the same IK rigs as field units.
const shapes=new Map()
function shape(key){
  if(!shapes.has(key)){
    const geom=key==='box'?new T.BoxGeometry():key==='ball'?new T.SphereGeometry(1,10,7):new T.CylinderGeometry(1,1,1,16)
    shapes.set(key,geom.toNonIndexed());geom.dispose()
  }
  return shapes.get(key)
}
function room(type,level,material){
  const root=new T.Group(),r=rng(1421+level),updates=[],staff=[]
  let pos=[],cols=[],norm=[],uv=[]
  const mat=new T.Matrix4(),vec=new T.Vector3(),normal=new T.Matrix3(),pigment=new T.Color(),local=new T.Object3D()
  function piece(key,x,y,z,w,h,d,c,rx=0,ry=0,rz=0){
    const g=shape(key).attributes
    local.position.set(x,y,z);local.scale.set(w,h,d);local.rotation.set(rx,ry,rz,'YXZ');local.updateMatrix()
    mat.copy(local.matrix);normal.getNormalMatrix(mat);pigment.setHex(c)
    const tint=.91+r()*.16
    for(let i=0;i<g.position.count;i++){
      vec.fromBufferAttribute(g.normal,i).applyNormalMatrix(normal)
      const ny=vec.y,ax=Math.abs(vec.x)
      norm.push(vec.x,vec.y,vec.z)
      vec.fromBufferAttribute(g.position,i).applyMatrix4(mat)
      pos.push(vec.x,vec.y,vec.z)
      uv.push((ax>.7?vec.z:vec.x)*.46,Math.abs(ny)>.7?vec.z*1.6:vec.y*.94)
      const k=tint*(ny>.85?1:.86)
      cols.push(pigment.r*k,pigment.g*k,pigment.b*k)
    }
  }
  function flush(x=0,y=0,z=0,motion){
    const g=new T.BufferGeometry()
    for(const [k,a,n] of [['position',pos,3],['color',cols,3],['normal',norm,3],['uv',uv,2]])g.setAttribute(k,new T.Float32BufferAttribute(a,n))
    const m=new T.Mesh(g,material);m.castShadow=m.receiveShadow=true;m.position.set(x,y,z);root.add(m)
    if(motion)updates.push((t,b)=>motion(m,t,b))
    pos=[];cols=[];norm=[];uv=[]
    return m
  }
  const box=(x,y,z,w,h,d,c,yaw=0,roll=0,pitch=0)=>piece('box',x,y,z,w,h,d,c,pitch,yaw,roll)
  const cyl=(x,y,z,rad,h,c,roll=0,pitch=0)=>piece('cyl',x,y,z,rad,h,rad,c,pitch,0,roll)
  const ball=(x,y,z,w,h,d,c)=>piece('ball',x,y,z,w,h,d,c)
  function keg(x,z,y=0,k=1){
    cyl(x,y+.46*k,z,.371*k,.88*k,oak)
    for(let i=0;i<13;i++){
      const a=i/13*tau
      box(x+.37*k*sin(a),y+.46*k,z+.37*k*cos(a),.156*k,.91*k,.046*k,i%3?oak:edge,a)
    }
    for(const h of [.114,.69,.879])cyl(x,y+h*k,z,.402*k,.051*k,iron)
    cyl(x,y+.915*k,z,.34*k,.045*k,edge)
    box(x,y+.941*k,z,.54*k,.018*k,.046*k,oak,.54)
  }
  function table(x,z,w,d){
    for(const a of [-1,1])for(const b of [-1,1])box(x+a*(w*.5-.124),.48,z+b*(d*.5-.114),.137,.949,.136,beam)
    box(x,.859,z,w,.16,d-.114,dark)
    for(let j=0;j<5;j++)box(x,.967,z+d*(j-2)/5,w+.108,.094,d/5-.012,j%2?edge:oak)
  }
  function book(x,y,z,c,angle=0){
    box(x,y+.067,z,.478,.094,.36,cream,angle)
    for(const j of [.015,.124])box(x,y+j,z,.504,.023,.383,c,angle)
    box(x,y+.145,z,.34,.029,.03,gold,angle)
  }
  function stack(x,z){
    for(let i=0;i<3;i++){
      const y=.32+.513*i
      ball(x,y,z,.49,.395,.362,0xcfac72)
      cyl(x,y+.353,z,.084,.093,beam)
      ball(x+.026,y+.45,z,.116,.073,.12,cream)
    }
  }
  function light(x,y,z){
    cyl(x,y+.05,z,.148,.098,gold)
    cyl(x,y+.24,z,.079,.335,cream)
    ball(x,y+.48,z,.054,.126,.058,0xffba24)
  }
  const cast=(role,type,x,z,a,anim='idle',path=null)=>staff.push({inside:role,type,x,z,a,anim,path})
  const walk=(role,x1,z1,x2,z2,speed,offset=0,type='worker')=>{
    cast(role,type,0,0,0,'walk',t=>{
      const phase=t*speed+offset,f=.5-.5*cos(phase)
      return [x1+(x2-x1)*f,z1+(z2-z1)*f,Math.atan2(x2-x1,z2-z1)+PI*.5*(1-Math.tanh(6*sin(phase)))]
    })
  }
  const formal=type==='hall'||type==='barracks',masonry=type==='tower'||type==='smithy'||formal
  box(0,-.478,0,8.03,.86,6.12,0x645445)
  for(let j=0;j<18;j++){
    const z=(j-8.5)*.331
    const seam=(r()-.5)*5.31
    for(const [l,u] of [[-3.98,seam],[seam,3.98]]){
      const x=(l+u)/2
      box(x,-.036,z,u-l-.018,.07,.316,[0x9b6945,0xb17a48,0xb67e50,0x966040][j%4])
      box(x-.079,.004,z+.072,(u-l)*.74,.005,.014,0x845431)
      for(const end of [l+.079,u-.079])cyl(end,.01,z,.024,.016,iron)
    }
  }
  for(const s of [-1,1]){
    for(let j=0;j<10;j++)box((j-4.5)*.824,-.18,s*3.012,.806,.4,.32,j%3?ash:0x95816f)
    for(let j=0;j<8;j++)box(s*4,-.17,(j-3.5)*.743,.311,.416,.727,ash)
    box(s*4,.135,0,.242,.216,6,beam)
    box(s*4,.272,0,.261,.063,6,edge)
    for(let j=0;j<4;j++)box(s*3.97,.587,-2.9+j*1.94,.256,1.21,.263,beam)
    for(const j of [-2.88,-.96,.96,2.88])box(s*3.97,1.191,j,.303,.088,.298,edge)
    box(s*3.973,.945,-.991,.138,.136,3.77,oak)
  }
  for(let i=0;i<6;i++)for(let j=0;j<10;j++)
    box((j-4.5)*.78,.212+.423*i,-2.88,.769,.408,.206,masonry?[0x9d8a76,0xb7a087,0xc0ad8e][(i+j)%3]:0xe3bc83)
  for(const x of [-3.88,-1.34,1.34,3.88]){
    box(x,1.36,-2.74,.236,2.756,.241,beam)
    box(x,2.578,-2.736,.367,.175,.365,oak)
    box(x,.221,-2.735,.356,.413,.382,ash)
    for(const a of [-1,1])if(Math.abs(x+a)<4.4)box(x+.341*a,2.3,-2.697,.13,.965,.16,oak,0,-a*.842)
  }
  box(0,2.722,-2.806,8.175,.238,.392,dark)
  box(0,2.87,-2.806,8.224,.073,.432,edge)
  for(const x of [-2.563,2.563]){
    box(x,1.54,-2.739,1.07,1.486,.213,dark)
    for(const i of [-1,1])for(const j of [-1,1])box(x+i*.209,1.565+j*.319,-2.624,.371,.584,.038,j>0?0xffdb82:0xd28836)
    box(x,.801,-2.58,1.27,.14,.394,oak)
    box(x,2.256,-2.608,1.206,.184,.259,oak)
  }
  // Banner of the Polar Star, woven carpets and wood trim.
  box(0,2.551,-2.529,1.643,.08,.111,gold)
  box(0,1.671,-2.514,1.252,1.724,.061,blue)
  for(const x of [-.568,.568])box(x,1.685,-2.469,.058,1.764,.027,gold)
  for(let i=0;i<4;i++)box(0,1.749,-2.447,.101,.98-(i%2)*.288,.018,gold,0,i*PI/4)
  if(formal||type==='house'){
    for(const [j,w,d,c] of [[0,4.52,4.32,navy],[1,4.38,4.19,gold],[2,4.27,4.068,type==='house'?red:blue],[3,3.915,3.71,gold],[4,3.858,3.663,type==='house'?red:navy]])
      box(0,.026+j*.009,.321,w,.012,d,c)
    for(const side of [-1,1])for(let i=0;i<13;i++)
      box(side*2.045,.08,-1.541+i*.307,.086,.016,.083,cream,.768)
  }
  const fire=type==='smithy'||type==='house'
  if(fire){
    box(-2.39,.764,-2.16,2.38,1.56,1.146,0x423626)
    box(-2.39,.553,-1.621,1.51,1.1,.453,0x220e08)
    for(const a of [-1,1])for(let i=0;i<5;i++)box(-2.39+a*.965,.171+i*.351,-1.579,.412,.326,.572,ash)
    box(-2.39,1.594,-1.518,2.26,.345,.57,0xa37e59)
    for(let i=0;i<12;i++)ball(-2.97+r()*1.14,.136,-1.294-r()*.11,.118,.128,.116,i%2?0xff5807:0xffb52f)
  }
  if(type==='hall'){
    for(const x of [-3.35,3.35]){
      for(let j=0;j<4;j++){
        box(x,.332+j*.528,-1.917,1.007,.064,.73,dark)
        for(let i=0;i<5;i++)box(x+(i-2)*.173,.55+j*.528,-1.944,.153,.29+.155*r(),.519,[red,navy,beam,0x286762,edge][(i+j)%5])
      }
      for(const d of [-1,1])box(x+d*.502,1,-1.924,.084,2.252,.74,oak)
    }
    table(0,.222,4.145,1.197)
    for(const x of [-1.104,1.12]){
      box(x,1.021,-.056,.76,.018,.49,cream,.055)
      for(let j=0;j<6;j++)box(x,1.034,.093-j*.057,.51+r()*.13,.006,.014,beam,.055)
      cyl(x-.472,1.102,.021,.078,.15,navy)
      light(x*1.605,1.016,.512)
      cast('scribe','worker',x,-.717,0)
    }
    for(let j=0;j<4;j++)book(.087,1.012+j*.146,.177,j%2?red:blue,r()*.37)
    walk('carry',-2.79,1.98,2.56,1.98,.603)
    cast('watch','guard',-3.277,.044,1.132)
    keg(3.116,1.29)
  }
  if(type==='barracks'||type==='range'){
    for(const x of [-3.31,3.29]){
      box(x,.957,-1.837,1.048,.16,.34,beam)
      for(let i=-1;i<=1;i++)box(x+i*.251,.866,-1.919,.089,1.728,.085,edge)
      keg(x,1.969)
    }
    if(type==='barracks'){
      for(const j of [-1,1]){
        const z=1.129*j
        for(const a of [-1,1])cast('drill','guard',0,0,0,'attack',t=>[a*(.932+.167*cos(t*3.1+j)),z+.177*sin(t*2.35+a),-a*1.56])
      }
      walk('watch',2.92,-.77,2.92,1.08,1.13,0,'guard')
    }else{
      for(const j of [-1,1]){
        const x=1.612*j
        box(x,.654,-1.898,.123,1.33,.205,beam)
        for(let i=0;i<5;i++)cyl(x,1.412,-1.888+i*.036,.745-i*.144,.09,[edge,cream,red,cream,red][i],0,PI/2)
        cast('practice','archer',x,1.614,PI,'attack')
      }
    }
  }
  if(type==='farm'){
    for(const x of [2.28,3.224]){stack(x,-1.847);keg(x,1.671)}
    for(let i=0;i<8;i++){
      const a=i/8*tau
      box(-1.302+.97*sin(a),.3,-.531+.97*cos(a),.777,.61,.233,beam,a)
    }
    cyl(-1.302,.722,-.531,1.207,.373,ash)
    cyl(-1.302,1.048,-.531,1.14,.275,0x887968)
    cast('grain','worker',.475,-.313,-1.33)
    walk('grain',-2.83,1.892,1.174,1.892,.806)
    keg(-3.2,-1.988)
  }
  if(type==='sawmill'){
    for(const i of [-1,1]){
      for(const j of [-1,1])box(1.46*i,.422,.367*j,.18,.96,.186,beam,0,0,.371*j)
      box(i*1.46,.844,0,.192,.197,1.376,edge)
    }
    const log=(x,y,z,w)=>{
      cyl(x,y,z,.281,w,beam,PI/2)
      for(const j of [-1,1]){
        cyl(x+j*w/2,y,z,.243,.029,cream,PI/2)
        cyl(x+j*w/2,y,z,.151,.034,edge,PI/2)
      }
    }
    log(0,1.185,0,5.827)
    for(let i=0;i<5;i++)log(-1.87,.286+Math.floor(i/3)*.51,-2.339+i%3*.55+Math.floor(i/3)*.28,3.073)
    for(let j=0;j<9;j++)box(2.84,j*.113+.061,-1.918,1.68,.105,.7,j%2?oak:edge)
    for(let i=0;i<64;i++)box((r()-.5)*2,.024,(r()-.5)*3.66,.08,.019,.212,cream,r()*6)
    for(const j of [-1,1])cast('saw','worker',0,0,0,'idle',t=>[.285,j*(1.344-.138*sin(5*t)),j<0?0:PI])
    walk('carry',-2.68,2.234,2.68,2.234,.667)
  }
  if(type==='smithy'){
    box(-.773,.435,.352,.741,.866,.695,beam)
    for(const [w,y] of [[.874,.878],[.613,.979],[1.176,1.085]])box(-.773,y,.376,w,.153,.412,iron)
    box(-.769,1.17,.408,.61,.065,.132,0xff8829)
    cast('smith','worker',-.541,-.496,0,'work')
    table(2.72,-1.891,1.871,1.213)
    for(let i=0;i<5;i++)box(2.079+i*.294,1.126,-1.838,.233,.21,.49,iron)
    walk('carry',-2.411,1.954,2.617,1.954,.695)
    keg(2.912,.054)
  }
  if(type==='stable'){
    for(const j of [-1,1]){
      const x=j*1.971
      for(let i=0;i<60;i++)box(x+r()*2.38-1.19,.06,-2.32+r()*3.24,.102,.056,.61,0xd7ac4d,r()*6)
      cast('horse','rider',x,-.752,-.22*j)
      for(const s of [-1,1])box(x+s*1.456,.696,.954,.192,1.436,.188,beam)
      for(const y of [.5,.959])box(x,y,.937,3.05,.134,.121,oak)
      box(x,.605,1.031,1.43,.489,.477,beam)
      box(x,.868,1.045,1.313,.087,.373,0xd7ac4d)
    }
    walk('grain',-2.471,1.995,2.471,1.995,.711)
  }
  if(type==='house'){
    table(.59,.032,3.153,1.43)
    light(.488,1.025,.439)
    for(let i=0;i<4;i++){
      cyl(.683+(i%2?1:-1)*.84,1.032,i<2?.361:-.366,.243,.046,cream)
      ball(.703+(i%2?1:-1)*.845,1.104,i<2?.361:-.366,.179,.093,.11,i%2?edge:red)
    }
    cast('carry','worker',.735,-1.12,-.124)
    walk('grain',-2.553,1.92,2.451,1.92,.887)
    stack(3.071,-1.781);keg(3.2,.46)
  }
  if(type==='church'){
    for(const a of [-1,1]){
      for(let j=0;j<3;j++){
        const z=-.012+j*.89
        box(a*2.15,.481,z,2.52,.146,.49,oak)
        box(a*2.15,.79,z+.227,2.54,.522,.11,beam)
        for(const x of [-.92,.92])box(a*2.15+x,.247,z,.15,.45,.4,beam)
      }
      for(const x of [1.71,2.44,3.17]){
        box(a*x,1.53,-2.729,.56,1.51,.114,x===2.44?red:navy)
        box(a*x,1.61,-2.653,.063,1.41,.054,gold)
        box(a*x,1.74,-2.65,.53,.065,.044,gold)
      }
      light(1.13*a,1.025,-1.514)
    }
    table(0,-1.526,2.75,.95)
    book(0,1.013,-1.471,red)
    box(0,1.919,-2.547,.174,1.356,.176,gold)
    box(0,2.184,-2.535,1.046,.172,.177,gold)
    box(0,.026,1.03,1.296,.026,3.85,red)
    walk('carry',0,-.335,0,2.15,1.21)
  }
  if(type==='field'){
    box(0,.043,0,7.83,.133,5.63,0x775029)
    for(let i=0;i<11;i++)for(let j=0;j<5;j++){
      const x=-3.43+i*.677,z=-2.273+j*.742
      const h=.55+.47*r()
      for(let a=-1;a<=1;a++){
        box(x+.16*a,h/2,z,.074,h,.122,0xb7a552,0,a*.134)
        ball(x+.224*a,h,z,.089,.235,.09,0xefbc54)
      }
    }
    walk('grain',-2.565,2.01,2.946,2.01,.804)
    stack(3.399,1.77)
  }
  if(type==='pasture'){
    for(const j of [-1,1]){
      for(let i=0;i<34;i++)box(j*2.82+r()*1.7-.85,.024,r()*3.836-2.43,.112,.051,.723,0xd7ac4d,r()*6)
      keg(j*3.35,1.865)
    }
    for(const x of [-2.97,0,2.97])box(x,.551,.99,.126,1.13,.14,beam)
    for(const h of [.322,.893])box(0,h,.99,6.11,.107,.081,oak)
    walk('grain',-2.463,2.065,2.42,2.065,.763)
  }
  if(type==='warehouse'){
    for(const d of [-1,1]){
      for(const z of [-1.86,-1.03,-.2,.63])keg(d*3.06,z,0,.92)
      for(const z of [-1.92,-.94])stack(d*1.98,z)
      for(const i of [0,1])box(d*2.7,.32+i*.62,1.52,.98,.62,.85,i?edge:oak)
      light(d*3.41,1.98,-1.15)
    }
    table(0,-.96,2.38,.8)
    book(0,1.04,-.96,blue)
    book(.74,1.04,-.92,red,.14)
    cast('scribe','worker',0,-1.72,0)
    walk('grain',-1.91,.56,1.87,.56,.98)
    walk('carry',1.72,1.86,-1.78,1.86,1.12,.8)
  }
  if(['dairy','bakery','brewery','tavern','market','tailor','joiner','tannery'].includes(type)){
    const shop=type==='market',inn=type==='tavern'
    if(inn||shop){
      for(const a of [-1,1]){
        table(1.99*a,-.844,2.919,1.046)
        for(let i=0;i<5;i++){
          const x=a*1.99+(i-2)*.503
          if(shop){
            box(x,1.133,-.84,.456,.216,.825,[blue,red,edge,navy,gold][i])
            for(let j=0;j<4;j++)ball(x+r()*.32-.16,1.308,-1+r()*.432,.094,.084,.093,i%2?red:gold)
          }else{
            cyl(x,1.057,-.914,.214,.062,cream)
            cyl(x,1.128,-.544,.073,.22,edge)
            ball(x,1.117,-.938,.145,.084,.118,oak)
          }
        }
        cast('scribe','worker',a*1.99,-1.769,0)
        keg(a*3.25,.857)
        if(inn){light(a*3.353,1.033,-.747);box(a*1.908,.36,-.056,2.52,.15,.383,oak)}
      }
      walk(shop?'carry':'grain',-2.431,1.973,2.464,1.973,.736)
    }else{
      table(-.157,-.374,3.641,1.21)
      cast(type==='joiner'?'saw':'scribe','worker',-.277,-1.486,.02)
      walk(type==='tailor'?'carry':'grain',-2.19,1.728,2.275,1.728,.922)
      for(const d of [-1,1]){
        keg(3.25*d,1.533)
        if(type==='brewery'||type==='tannery'){
          keg(2.711*d,-1.15,0,1.804)
          cyl(2.711*d,1.715,-1.15,.596,.035,type==='brewery'?gold:0x61341a)
        }else if(type==='tailor'||type==='tannery'||type==='joiner'){
          for(let j=0;j<6;j++)box(3.12*d,.141+j*.212,-1.551,1.18,.212,1.104,type==='tailor'?[red,edge,navy][j%3]:oak)
        }else stack(3.22*d,-1.759)
      }
      for(let j=0;j<5;j++){
        const x=-1.42+j*.612
        if(type==='dairy'){cyl(x,1.161,-.413,.268,.267,gold);cyl(x,1.29,-.413,.223,.037,cream)}
        else if(type==='bakery'){
          ball(x,1.143,-.412,.231,.173,.413,0xce7d2c)
          for(let k=0;k<3;k++)box(x,1.312,-.583+k*.157,.255,.022,.037,cream,.32)
        }else if(type==='brewery')cyl(x,1.22,-.488,.167,.381,edge)
        else if(type==='joiner')box(-.156,1.083+j*.095,-.396,3.049,.082,.64,j%2?oak:edge)
        else box(x,1.099,-.379,.594,.137,.986,type==='tailor'?[navy,red,cream,blue,gold][j]:0x9b5434)
      }
      if(type==='tannery'||type==='tailor'){
        for(let i=0;i<3;i++)box(2.2+i*.43,1.725,-2.514,.402,1.544+.359*r(),.046,type==='tailor'?[cream,blue,red][i]:oak)
      }
    }
  }
  if(type==='tower'){
    for(const j of [-1,1]){
      keg(3.143*j,-1.866)
      for(let i=0;i<4;i++)box(3.342*j,1.137,-.527+i*.733,.492,.543,.427,ash)
    }
    table(0,-1.377,2.357,.87)
    book(0,1.029,-1.377,red);light(-.954,1.019,-1.355)
    walk('watch',-2.476,1.177,2.476,1.177,.664,0,'guard')
    cast('watch','archer',1.883,-1.344,.998)
  }
  if(level>1)for(const d of [-1,1]){
    cyl(d*3.956,1.274,2.89,.187,.134,gold)
    if(level>2)ball(d*3.956,1.492,2.89,.178,.192,.178,gold)
  }
  flush()
  if(type==='farm'){
    cyl(0,0,0,1.05,.273,0xbfb099)
    for(let i=0;i<12;i++){
      const a=i/12*tau
      box(sin(a)*.598,.148,cos(a)*.598,.038,.015,.831,0x635548,a)
      box(sin(a)*.877,1.376,cos(a)*.877,.187,.181,.35,oak,a)
    }
    cyl(0,.853,0,.133,2.411,beam)
    cyl(0,1.371,0,.794,.133,edge)
    for(const y of [.276,.792,1.851])cyl(0,y,0,.202,.125,iron)
    flush(-1.302,1.33,-.531,(m,t)=>m.rotation.y=t*1.53)
  }
  if(type==='sawmill'){
    box(0,0,0,.046,.289,2.404,0xa2acb0)
    for(const d of [-1,1])box(0,.014,d*.921,.251,.426,.103,oak)
    for(let i=0;i<22;i++)box(0,-.139,i*.101-1.11,.043,.081,.081,iron,0,0,.78)
    flush(.284,1.469,0,(m,t)=>{m.position.z=.314*sin(t*5);m.rotation.x=.047*cos(t*5)})
  }
  if(fire){
    for(let j=0;j<9;j++)ball(-.585+r()*1.195,.214,0,.082,.147+r()*.211,.102,j%3?0xffbf21:0xff6233)
    const m=flush(-2.393,.236,-1.229,(m,t)=>m.scale.y=.931+.196*sin(t*11)+.133*sin(t*17))
    m.castShadow=false
  }
  if(type==='pasture'){
    for(let i=0;i<5;i++){
      const col=[0x903919,0x282420,0x884022,0x9c501d,0x34261a][i]
      const x=(i-2)*1.354
      for(const j of [-1,1])for(const a of [-1,1]){
        cyl(.286*j,.411,.527*a,.102,.724,cream)
        cyl(.286*j,.109,.527*a,.116,.153,dark)
      }
      ball(0,.993,0,.481,.536,.921,cream)
      ball(-.062,1.087,-.339,.477,.497,.554,col)
      ball(.312,1.027,.198,.188,.328,.429,col)
      box(0,1.202,.58,.619,.515,.347,col)
      flush(x,0,-1.083,(m,t,b)=>{m.visible=i<b.herd})
      ball(0,.016,.138,.339,.396,.44,col)
      ball(0,-.108,.436,.272,.258,.212,cream)
      ball(0,-.211,.531,.265,.132,.179,0xce9683)
      for(const j of [-1,1]){
        ball(.232*j,.069,.426,.062,.067,.059,dark)
        ball(.372*j,.151,.126,.184,.076,.085,col)
        cyl(.248*j,.35,.147,.053,.29,cream,-j*.525)
      }
      cyl(0,-.428,.03,.095,.193,gold)
      flush(x,1.321,-.396,(m,t,b)=>{m.visible=i<b.herd;m.rotation.x=.279+.364*sin(t*1.716+i*3);m.rotation.y=.187*cos(t*1.32+i)})
    }
  }
  root.userData={staff,updates}
  return root
}

// The exterior stays in the picking tree while open. Losing the roof's
// original hit area would repeatedly open and close a tall building.
export class Workshops {
  constructor(view){
    this.view=view
    this.cache=new Map()
    this.label=document.createElement('div')
    this.label.id='workshop'
    this.label.hidden=true
    document.getElementById('game').append(this.label)
    this.material=new T.MeshStandardMaterial({vertexColors:true,roughness:.89})
  }
  close(){
    if(!this.active)return
    this.root.removeFromParent()
    this.body.visible=true
    this.active=null;this.label.hidden=true
  }
  update(s,enabled){
    const v=this.view,t=s.game.time,hover=s.hover
    const b=enabled&&!s.drag&&!s.mode&&!s.placing&&hover?.kind==='building'&&!hover.team&&!hover.fire&&hover.progress===1&&s.game.get(hover.id)===hover?hover:null
    if(b!==this.pending){
      this.pending=b;this.since=performance.now()
    }
    if(this.active&&(this.active!==b||this.model!==v.built.get(b?.id)))this.close()
    if(!b||performance.now()-this.since<380)return []
    const {type,level}=b
    if(!this.active){
      const model=v.built.get(b.id)
      if(!model||!model.visible)return []
      const cacheKey=type+level
      const body=model.children[0]
      if(!this.cache.has(cacheKey)){
        this.material.map=body.material.map
        this.cache.set(cacheKey,room(type,level,this.material))
      }
      this.model=model;this.body=body;this.root=this.cache.get(cacheKey)
      this.root.position.set(b.x,model.position.y+.59,b.z)
      this.root.scale.setScalar(b.radius*.215)
      this.root.rotation.y=body.rotation.y+(Math.cos(v.yaw-body.rotation.y)<0?PI:0)
      this.active=b;body.visible=false;v.scene.add(this.root)
      this.label.innerHTML='<strong></strong><span></span>'
      this.label.firstChild.textContent=scenes[type][0]+' · '+roman[level]
      this.label.dataset.room=type
      this.label.hidden=false
    }
    const root=this.root,{staff,updates}=root.userData
    const a=root.rotation.y,k=root.scale.x
    const p=v.project(b.x,b.z,root.position.y)
    const w=innerWidth,h=innerHeight
    const top=p.y-(4.8*v.sy+3*v.cy)*k*v.scale-66
    const x=clamp(p.x,Math.min(w/2,179),w-Math.min(w/2,179))
    const captions=document.getElementById('captions')
    const speech=captions&&!captions.hidden?captions.getBoundingClientRect():null
    const limit=speech&&x+168>speech.left&&x-168<speech.right?speech.bottom+8:68
    const below=Math.min(h*.708,p.y+4*k*v.scale*v.sy+15)
    const y=top>=limit?top:below>p.y+55?below:limit
    this.label.style.left=x+'px'
    this.label.style.top=clamp(y,limit,h-157)+'px'
    const job=b.queue[0]
    let text=job?(job.type==='upgrade'?'Улучшение':('Обучение · '+DEFS[job.type].name))+' · '+Math.floor(job.progress*100)+'%':scenes[type][1]
    if(!job&&type==='sawmill')text+=' · +'+level+' дерева за цикл'
    if(!job&&type==='farm')text+=' · +'+(1+level)+' еды/с'
    if(!job&&trades[type])text=jobStatus(s.game,b)||text
    if(!job&&type==='farm'&&s.game.peace)text+=' · '+jobStatus(s.game,b)
    if(this.label.lastChild.textContent!==text)this.label.lastChild.textContent=text
    for(const run of updates)run(t,b)
    return staff.map((u,i)=>{
      const [x,z,r]=u.path?u.path(t):[u.x,u.z,u.a]
      return {id:10000000+b.id*32+i,team:0,inside:u.inside,anim:u.anim,type:u.type,
        x:b.x+(x*cos(a)+z*sin(a))*k,z:b.z+(z*cos(a)-x*sin(a))*k,
        floor:root.position.y+.075*k,angle:a+r,size:k}
    })
  }
  dispose(){
    this.close();this.label.remove()
    for(const root of this.cache.values())root.traverse(o=>o.geometry?.dispose())
    this.cache.clear();this.material.dispose()
  }
}
