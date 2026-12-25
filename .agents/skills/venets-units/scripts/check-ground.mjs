// Контакт бойца с землёй по вершинам сетки — до снимков на стенде и в игре.
//   node .agents/skills/venets-units/scripts/check-ground.mjs [musketeer|jaeger|grenadier|veteran]
// Суставы могут стоять верно, пока подошвы висят в воздухе: здесь каждая часть ставится
// той же матрицей, что в движке, и ищется её низшая вершина над землёй под ней.
// Код выхода 1, если что-то вышло за пределы. Пороги — те же, что в tests/soldier-next.test.js.
import {readFileSync} from 'node:fs';
import {Matrix4, Vector3} from 'three';
import {createSkeleton, unpack} from '../../../../src/skeleton.js';
import {makePoseOutput, makePoseState, poseSoldier} from '../../../../src/soldier-poses.js';

const KIND=process.argv[2]==='pikener'?'veteran':process.argv[2]??'musketeer', PROPS=new Set(['musket','pike']);
const art=name=>new URL('../../../../art/'+name,import.meta.url);
// Низшая вершина тела в покое: над землёй не больше (подошва не висит) и не меньше (не утоплена).
const LIMITS={bind:.002, standFlat:.003, standSlope:.012, walk:-.02, kneel:-.03, fallen:-.04};
const SKIRTS=['skirt_fl','skirt_fr','skirt_bl','skirt_br'];

const skeleton=createSkeleton(JSON.parse(readFileSync(art((KIND==='veteran'?'pikener':'musketeer')+'-next-clips.json'),'utf8')));
const model=JSON.parse(readFileSync(art(KIND+'-next.json'),'utf8'));
const pieces=model.parts.map(part=>({name:part.name,joint:part.joint,panel:SKIRTS.indexOf(part.name),prop:PROPS.has(part.name),
  pivot:new Matrix4().makeTranslation(...part.pivot),p:unpack(part.p,Int16Array)}));
const body=pieces.filter(piece=>!piece.prop);
const hanger=pieces.find(piece=>piece.name==='hanger');
// How the scabbard hangs, as the renderer derives it.
const point=new Vector3();
let hang=null;
if(hanger){
  let far=0;
  hang={at:new Vector3(...hanger.pivot.elements.slice(12,15)),dir:new Vector3(),length:0};
  for(let i=0;i<hanger.p.length;i+=3){
    point.set(hanger.p[i]/8192,hanger.p[i+1]/8192,hanger.p[i+2]/8192);
    if(point.lengthSq()>far){far=point.lengthSq();hang.dir.copy(point).normalize()}
  }
  hang.length=Math.sqrt(far);
}

const FRAME=1/60, root=new Matrix4(), local=new Matrix4(), tilt=new Matrix4();
function place(piece,out){
  local.multiplyMatrices(out.world[piece.joint],skeleton.inverse[piece.joint]);
  if(piece===hanger)local.multiply(out.hanger);
  if(piece.panel>=0)local.multiply(out.skirt[piece.panel]);
  local.multiply(piece.pivot).premultiply(root);
}
// The lowest vertex of a part above the ground under it, in the last posed frame.
function lowest(piece,ground){
  let low=Infinity;
  for(let i=0;i<piece.p.length;i+=3){
    point.set(piece.p[i]/8192,piece.p[i+1]/8192,piece.p[i+2]/8192).applyMatrix4(local);
    low=Math.min(low,point.y-ground(point.x,point.z));
  }
  return low;
}
// Simulates one soldier; returns the lows of every part at the end and the worst of the whole motion.
function live(unit,seconds,opts){
  const out=makePoseOutput(skeleton.n), st=makePoseState(unit), options=Object.assign({hang},opts), ground=options.ground;
  let time=0, motion=Infinity, motionAt=0, motionPart='';
  const stand=()=>{
    root.makeRotationY(st.yaw+out.body);
    if(out.tilt.w<.99999)root.premultiply(tilt.makeRotationFromQuaternion(out.tilt));
    root.setPosition(unit.x,ground(unit.x,unit.z)+out.lift,unit.z);
  };
  while(time<seconds-1e-9){
    time+=FRAME;
    if(unit.speed)unit.z+=unit.speed*FRAME;
    poseSoldier(skeleton,st,unit,time,FRAME,out,options);
    if(Math.round(time/FRAME)%2===0){
      stand();
      let low=Infinity, name='';
      for(const piece of body){place(piece,out);const l=lowest(piece,ground);if(l<low){low=l;name=piece.name}}
      if(low<motion){motion=low;motionAt=time;motionPart=name}
    }
  }
  stand();
  const rest=body.map(piece=>{place(piece,out);return [lowest(piece,ground),piece.name]});
  rest.sort((a,b)=>a[0]-b[0]);
  return {rest,motion,motionAt,motionPart,lift:out.lift};
}

const pad=text=>String(text).padStart(7), mm=x=>(x*1000).toFixed(0).padStart(4)+' мм', at=x=>x.toFixed(2)+' с';
const problems=[];
const flat=()=>0, yaw=Math.PI/2;
const type=KIND==='veteran'?'pikeman':'musketeer', idle={id:3,x:0,z:0,angle:0,anim:'idle',type,variant:KIND};
const SLOPES=[['ровная',flat],['поперёк .19',(x,z)=>.19*z],['поперёк .34',(x,z)=>.34*z],['в гору .34',x=>.34*x,yaw],['под гору .34',x=>-.34*x,yaw],['наискось .3/.2',(x,z)=>.3*x+.2*z,.7]];

// The bind pose stands on the floor: the soles on it, nothing through it.
let bindLow=Infinity;
for(const piece of body){
  let low=Infinity;
  for(let i=0;i<piece.p.length;i+=3)low=Math.min(low,piece.pivot.elements[13]+piece.p[i+1]/8192);
  bindLow=Math.min(bindLow,low);
  if(low<-LIMITS.bind)problems.push('связанная поза: '+piece.name+' ниже пола на '+mm(-low));
}
console.log(KIND+': низ связанной позы '+mm(bindLow)+'\n');
if(Math.abs(bindLow)>LIMITS.bind)problems.push('связанная поза: подошвы не на полу ('+mm(bindLow)+')');

function report(name,r,whole){
  console.log(name.padEnd(30)+'подъём '+pad(r.lift.toFixed(3))+'   в покое: '+r.rest.slice(0,3).map(([low,part])=>part+' '+mm(low)).join(', ')
    +'   за всё движение: '+r.motionPart+' '+mm(r.motion)+' на '+at(r.motionAt));
  if(whole!==undefined&&r.motion<whole)problems.push(name+': за движение ниже '+mm(whole)+' — '+r.motionPart+' '+mm(r.motion)+' на '+at(r.motionAt));
}
for(const [name,ground,facing=0] of SLOPES){
  const still=ground===flat?LIMITS.standFlat:LIMITS.standSlope;
  // Kneeling and falling start from the stance, so the first frames count as motion too.
  const r=live({...idle,angle:facing},3,{ground});
  report('стоит · '+name,r);
  if(r.rest[0][0]<-still||r.rest[0][0]>still)problems.push('стоит · '+name+': низшая точка '+mm(r.rest[0][0])+' (нужно ±'+mm(still)+') — '+r.rest[0][1]);
  report('идёт 2,05 м/с · '+name,live({...idle,angle:facing,anim:'walk',speed:2.05},4,{ground}),LIMITS.walk);
  for(const [what,order] of [['целится',{windup:.2,cd:0}],['заряжает',{windup:0,cd:7.5}]]){
    const k=live({...idle,...order,angle:facing,anim:'attack'},3,{ground,kneel:true});
    report('на колене, '+what+' · '+name,k,LIMITS.kneel);
    if(k.rest[0][0]<LIMITS.kneel)problems.push('на колене, '+what+' · '+name+': в покое '+mm(k.rest[0][0])+' — '+k.rest[0][1]);
  }
}
for(const [name,ground,facing=0] of [['ровная',flat],['наискось .3/.2',(x,z)=>.3*x+.2*z,.7],['в гору .34',x=>.34*x,yaw]]){
  const f=live({...idle,angle:facing,rangeDeadAt:1},5,{ground});
  report('убит · '+name,f,LIMITS.fallen);
  if(Math.abs(f.rest[0][0])>LIMITS.standSlope)
    problems.push('убит · '+name+': нет контакта с землёй в покое — '+mm(f.rest[0][0]));
  if(f.rest[0][0]<LIMITS.fallen)problems.push('убит · '+name+': в покое '+mm(f.rest[0][0])+' — '+f.rest[0][1]);
}
if(hang)console.log('\nтесак: длина '+hang.length.toFixed(3)+', направление ('+hang.dir.toArray().map(x=>x.toFixed(2)).join(',')+')');
if(problems.length){
  console.error('\nВышло за пределы:\n  '+problems.join('\n  '));
  process.exitCode=1;
}else console.log('\nВсё стоит на земле.');
