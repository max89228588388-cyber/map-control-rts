// Числовая проверка поз с оружием у новых бойцов — до снимков на стенде и в игре.
//   node .agents/skills/venets-units/scripts/check-poses.mjs
// На каждую позу: вытянутость рук, расхождение рукавов, кисть на оружии, оружие у головы.
// Код выхода 1, если что-то вышло за пределы. Пороги — те же, что в tests/*.test.js.
import {readFileSync} from 'node:fs';
import {Vector3, Matrix4} from 'three';
import {createSkeleton, HAND_FRAME} from '../../../../src/skeleton.js';
import {FIST, PIKE_FIST, MUZZLE, makePoseOutput, makePoseState, poseSoldier, RELOAD} from '../../../../src/soldier-poses.js';

const LIMITS={reach:.97, sleeve:.006, fist:.001, head:.13};
const FRAME=1/60;
// Что приказано бойцу в каждую секунду его собственной шкалы времени. Отдача/выпад
// проверяются двумя кадрами после выстрела, который приходит, когда наводка кончилась.
const PLANS={
  carry:()=>({anim:'idle'}),
  walk:()=>({anim:'walk',move:.83}),
  aim:()=>({anim:'attack',windup:.2,cd:0}),
  recoil:t=>t<1?{anim:'attack',windup:.2,cd:0}:{anim:'attack',windup:0,cd:RELOAD},
  load:t=>t<.5?{anim:'attack',windup:.2,cd:0}:{anim:'attack',windup:0,cd:RELOAD-1.5},
  ramrod:t=>t<.5?{anim:'attack',windup:.2,cd:0}:{anim:'attack',windup:0,cd:RELOAD-5},
  ready:t=>t<.5?{anim:'attack',windup:.2,cd:0}:{anim:'attack',windup:0,cd:1},
  // Пикенёр: ношение, марш, упор, выпад.
  veteran:()=>({type:'pikeman',variant:'veteran',anim:'idle'}),
  march:()=>({type:'pikeman',variant:'veteran',anim:'walk',move:.83}),
  pcarry:()=>({type:'pikeman',anim:'idle'}),
  pwalk:()=>({type:'pikeman',anim:'walk',move:.83}),
  paim:()=>({type:'pikeman',anim:'attack',windup:.2,cd:0}),
  pthrust:t=>t<1?{type:'pikeman',anim:'attack',windup:.2,cd:0}:{type:'pikeman',anim:'attack',windup:0,cd:1.2}
};
const DURATION={recoil:1+2*FRAME, pthrust:1+2*FRAME};
// Длина оружия в его рамке: у мушкета приклад на −.336, дуло на 1.17; у пики древко
// от −.95 до острия 2.52.
const WEAPON={musket:{butt:-.336,tip:1.17,fist:FIST},pike:{butt:-.95,tip:2.52,fist:PIKE_FIST}};

const skeleton=createSkeleton(JSON.parse(readFileSync(new URL('../../../../art/musketeer-next-clips.json',import.meta.url),'utf8')));
const I=name=>skeleton.index[name];
const bind=name=>new Vector3().setFromMatrixPosition(skeleton.bind[I(name)]);
const at=(m,x=0,y=0,z=0)=>new Vector3(x,y,z).applyMatrix4(m);

function settle(name){
  const plan=PLANS[name];
  if(!plan)throw new Error('Нет позы "'+name+'". Есть: '+Object.keys(PLANS).join(', '));
  // The pose state takes the soldier's kind at birth, so the type must be known first.
  const unit={id:1,x:0,z:0,angle:0,anim:'idle',type:plan(0).type??'musketeer',variant:plan(0).variant};
  const out=makePoseOutput(skeleton.n), st=makePoseState(unit);
  let time=0;
  const until=DURATION[name]??2.5;
  while(time<until-1e-9){
    time+=FRAME;
    const order=plan(time);
    unit.type=order.type??'musketeer';
    unit.anim=order.anim;
    unit.windup=order.windup??0;
    unit.cd=order.cd??0;
    if(order.move)unit.z+=order.move*FRAME;
    poseSoldier(skeleton,st,unit,time,FRAME,out);
  }
  return {out,pike:st.kind==='pike'};
}

function measure({out,pike},name){
  const weapon=WEAPON[pike?'pike':'musket'];
  const muzzle=new Vector3().setFromMatrixColumn(out.musket,1), grip=at(out.musket);
  const head=at(out.world[I('Head')]), tip=grip.clone().addScaledVector(muzzle,weapon.tip), butt=grip.clone().addScaledVector(muzzle,weapon.butt);
  let headway=1;
  for(let k=0;k<=50;k++)headway=Math.min(headway,butt.clone().lerp(tip,k/50).distanceTo(head));
  const arms={};
  for(const side of ['l','r']){
    const sign=side==='l'?1:-1, key=side==='l'?'left':'right', reach=out.reach[key];
    if(!reach){arms[side]={reach:0};continue}
    const skin=j=>out.world[I(j)].clone().multiply(skeleton.inverse[I(j)]);
    const upper=skin('upperarm_'+side), lower=skin('lowerarm_'+side), hand=skin('hand_'+side);
    const sleeve=Math.max(
      at(upper,...bind('lowerarm_'+side).toArray()).distanceTo(at(out.world[I('lowerarm_'+side)])),
      at(lower,...bind('hand_'+side).toArray()).distanceTo(at(out.world[I('hand_'+side)])));
    const fist=at(hand,...new Vector3(...weapon.fist).applyMatrix4(HAND_FRAME[sign]).add(bind('hand_'+side)).toArray());
    const axis=!pike&&muzzle.y>.999?at(out.musket,0,0,-.027):grip;
    const along=fist.clone().sub(axis).dot(muzzle);
    const bone=new Vector3(sign,0,0), hinge=new Vector3(0,-sign,0);
    const u=bone.clone().transformDirection(upper), v=bone.clone().transformDirection(lower);
    // During loading the firing hand follows the cartridge or the ramrod.
    const working=side==='r'&&(name==='load'||name==='ramrod');
    const error=working?fist.distanceTo(out.rightGrip):fist.clone().sub(axis).addScaledVector(muzzle,-along).length();
    if(working&&name==='load'&&(!(out.paper>0)||at(out.cartridge).distanceTo(out.rightGrip)>=.07))
      problems.push('load: патрон вне рабочей кисти');
    if(working&&name==='ramrod'&&(out.rod!==1||at(out.ramrod,0,1).distanceTo(out.rightGrip)>=.075||
       at(out.ramrod).distanceTo(at(out.musket,...MUZZLE))>=.026))
      problems.push('ramrod: проверь хват шомпола и положение у дульного среза');
    arms[side]={reach,sleeve,fist:error,
      elbow:u.cross(v).dot(hinge.transformDirection(upper))>0,support:along};
  }
  return {arms,headway,body:out.body*180/Math.PI,muzzle:muzzle.toArray().map(x=>x.toFixed(2)).join(',')};
}

const pad=(text,width)=>String(text).padStart(width);
const problems=[];
console.log('Пороги: вытянутость ≤ '+LIMITS.reach+', рукав ≤ '+LIMITS.sleeve*1000+' мм, кисть ≤ '+LIMITS.fist*1000+' мм, оружие-голова ≥ '+LIMITS.head+' м\n');
for(const name of Object.keys(PLANS)){
  const m=measure(settle(name),name);
  console.log(name.padEnd(8)+'тело '+pad(m.body.toFixed(0),5)+'°   остриё ('+m.muzzle+')   оружие-голова '+m.headway.toFixed(2)+' м');
  for(const side of ['l','r']){
    const a=m.arms[side], label=(side==='l'?'  левая ':'  правая')+' ';
    if(!a.reach){console.log(label+'— из клипа');continue}
    console.log(label+'вытянутость '+pad((a.reach*100).toFixed(0),3)+' %   рукав '+(a.sleeve*1000).toFixed(1).padStart(5)+' мм   кисть '+(a.fist*1000).toFixed(1).padStart(5)+' мм   хват на '+a.support.toFixed(2)+' м'+(a.elbow?'':'   ЛОКОТЬ НАЗАД'));
    if(a.reach>=LIMITS.reach)problems.push(name+': '+side+' рука перерастянута — '+(a.reach*100).toFixed(0)+' %');
    if(a.sleeve>LIMITS.sleeve)problems.push(name+': '+side+' рукав разошёлся на '+(a.sleeve*1000).toFixed(1)+' мм');
    if(a.fist>LIMITS.fist)problems.push(name+': '+side+' кисть отошла от оружия на '+(a.fist*1000).toFixed(1)+' мм');
    if(!a.elbow)problems.push(name+': '+side+' локоть гнётся назад');
  }
  if(m.headway<LIMITS.head)problems.push(name+': оружие проходит у головы — '+m.headway.toFixed(2)+' м');
}
if(problems.length){
  console.error('\nВышло за пределы:\n  '+problems.join('\n  '));
  process.exitCode=1;
}else console.log('\nВсе позы в пределах.');
