import * as T from 'three/webgpu'
import {stakeView,woodOverlay} from './stake-view.js'
import {Sculpt} from './nature.js'
import {rng} from './map.js'
import {finishSurface,surface} from './field-materials.js'
import {offset} from './range-tactics.js'
import {built,gate,mount,post,turnedOutline,visibleFort,wallLine,LIGHT,FORT_PROTECTION,gunHeight,gunLength} from './field-forts.js'

// Earth, fascines, stakes and pennants are batched. All heights are sampled
// at the actual vertices, so a wall on a ridge never bridges the valley.
function parapets(f,ground,stage){
  const soil=new Sculpt(),logs=new Sculpt(),trim=new Sculpt()
  const rand=rng(-f.parts[0].id)
  for(const p of f.parts){
    const h=p.hp?Math.max(.08,stage/6)*(p.hp<p.maxHp*.5?.93:1):.09
    const at=(x,z,dy)=>{
      const q=post(p,x,z)
      return [q.x,ground(q.x,q.z)+dy,q.z]
    }
    const l=p.length/2,steps=Math.ceil(p.length*3)
    // Mitre both slopes where intact perpendicular banks meet. Leave a
    // cut end beside the gate and at either end of a breach.
    const joins=sign=>{
      const end=post(p,sign*l,0)
      return p.hp&&f.parts.some(q=>q.hp&&Math.abs(Math.cos(q.angle-p.angle))<.01&&
        Math.hypot(q.x-end.x,q.z-end.z)<q.length/2+.01)
    }
    const left=joins(-1),right=joins(1)
    let last
    const slope=[[-.71,-.2],[-.42,.81],[-.24,1.08],[.30,1.05],[.72,.71],[1.3,-.19]]
    for(let i=0;i<=steps;i++){
      const x=p.length*i/steps-l
      const turn=(right?Math.max(0,1-(l-x)/1.5):0)-(left?Math.max(0,1-(x+l)/1.5):0)
      const row=slope.map(([z,y])=>at(x+turn*z,z+(rand()-.5)*.09*(1-Math.abs(turn)),y*h+.11*(rand()-.5)*(1-Math.abs(turn))))
      for(let j=1;j<row.length;j++)if(last){
        const v=j*.2,u=x*.49
        const color=new T.Color(j===3?0x92844d:!p.hp?0x644332:0x8c6e54).multiplyScalar(.85+rand()*.26)
        soil.patch([last[j-1],last[j],row[j],row[j-1]],color,null,[[u-.16,v-.2],[u-.16,v],[u,v],[u,v-.2]])
      }
      if(!i&&!left||i===steps&&!right){
        const end=[...row,at(x,0,-.26)]
        soil.patch(i?end:end.reverse(),0x80553d)
      }
      last=row
    }
    if(!p.hp){
      for(const s of [-1,1]){
        logs.rod(at(s*(l-.28),.25,-.1),at(s*(l-.65),.4,.49),.115,.07,0x523522)
        logs.rod(at(s*l,.01,.34),at(s*(l-1.18),.68,.1),.10,.08,0x694934)
      }
      continue
    }
    // Horizontal logs on the steep inner face, driven piles on both sides.
    const count=Math.ceil(p.length/1.32)
    for(let i=0;i<=count;i++){
      const x=i*p.length/count-l
      logs.rod(at(x,-.74,-.19),at(x+.08*rand(),-.61,h*(1.22+rand()*.12)),.11,.089,0x8e623c,7)
      if(!i)continue
      for(let k=0;k<5*h;k++){
        const z=-.56+.03*k
        logs.rod(at(x-p.length/count-.02,z,k*.212+.1),at(x+.02,z,k*.212+.1),.113,.115,k%2?0x806045:0x99734c,7)
      }
      if(i<count&&stage>=4){
        logs.rod(at(x,.78,.07),at(x,.95,1.03*h),.093,.064,0x815c3a,6)
        trim.rod(at(x,.95,1.03*h),at(x,.99,1.22*h),.066,.008,0xbd9569,6)
      }
    }
  }
  // Wicker gabions flank the open, unroofed rear gate.
  if(built(f))for(const sign of [-1,1]){
    const q=offset(f,f.angle,sign*1.99,-f.d/2-.12),y=ground(q.x,q.z)
    const point=(a,h,r=.38)=>[q.x+Math.cos(a)*r,y+h,q.z+Math.sin(a)*r]
    const top=[q.x,y+1.22,q.z],bottom=[q.x,y-.09,q.z]
    soil.rod(bottom,top,.38,.40,0x67452a,12)
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5
      logs.rod(point(a,-.1),point(a,1.31,.415),.039,.035,0xa9804d)
    }
    for(let j=0;j<7;j++)logs.rod([q.x,y+j*.17,q.z],[q.x,y+j*.17+.12,q.z],.417,.425,0xb9955b,12)
    if(!f.company)continue
    logs.rod(top,[q.x,y+2.45,q.z],.047,.034,0xa28660)
    const tail=offset(q,f.angle,sign*.76,.11)
    const pos=a=>[q.x,y+a,q.z]
    trim.patch([pos(2.4),pos(1.94),[tail.x,y+2.13,tail.z]],f.team?0xda4b32:0x297ab9)
    trim.rod(pos(2.43),pos(2.54),.068,.02,0xe4bb64)
  }
  return {soil,logs,trim}
}

function gun(kind){
  const s=new Sculpt(),hook=kind==='hook',r=hook?.065:.136,l=gunLength(kind)
  const axis=z=>[0,0,z]
  // Distinct long iron barrels and short flared bronze mouths.
  s.rod(axis(-.67),axis(l),r*1.26,r,hook?0x363c40:0x976535,12)
  s.rod(axis(l-.18),axis(l+.03),r*1.03,r*(hook?1.16:1.44),hook?0x655e52:0xd19b4f,12)
  s.rod(axis(l+.028),axis(l+.034),r*.85,r*.85,0x130e0b,12)
  for(const z of [-.53,-.19,.17,l-.26])s.rod(axis(z),axis(z+.048),r*1.32,r*1.32,0xce9c50,12)
  s.rod([0,-r,-.84],[0,-r,.36],r*1.15,r*.88,0x6d3820,6)
  if(hook)s.rod([0,-.14,0],[0,-.36,.12],.045,.034,0x393536,7)
  else{
    s.rod([-.28,0,0],[.28,0,0],.078,.078,0x806a51,8)
    for(const side of [-1,1])s.rod([side*.14,-.42,0],[side*.25,.05,0],.062,.078,0x67553d)
  }
  return s
}

export function fieldFortView(scene,ground,maps){
  const cache=new Map()
  const mat=()=>new T.MeshStandardNodeMaterial({vertexColors:true,side:T.DoubleSide,roughness:.86})
  const materials={logs:finishSurface(mat(),surface(maps,'oak'),.74),
    soil:finishSurface(mat(),surface(maps,'earth'),.83),trim:mat(),
    gun:new T.MeshStandardMaterial({vertexColors:true,roughness:.52,metalness:.43,side:T.DoubleSide})}
  const stakes=stakeView(scene,ground,materials)
  function add(group,shape,mat){
    if(!shape.pos.length)return
    const m=new T.Mesh(shape.geometry(),mat)
    m.castShadow=m.receiveShadow=true
    group.add(m)
    return m
  }
  function drop(id){
    const {group}=cache.get(id)
    group.removeFromParent()
    for(const o of group.children)o.geometry.dispose()
    cache.delete(id)
  }
  return {
    update(view,g){
      stakes.update(view,g)
      for(const id of cache.keys())if(!g.fleches.some(f=>f.id===id))drop(id)
      for(const f of g.fleches){
        let entry=cache.get(f.id)
        const ready=visibleFort(g,f)&&view.sees(f.x,f.z,12)
        if(!ready){if(entry)entry.group.visible=false;continue}
        const stage=Math.floor(f.progress*6)
        const key=[f.x,f.z,f.angle,stage,f.team,!!f.company,f.revision,f.parts.map(p=>Math.ceil(2*p.hp/p.maxHp)+(p.delivered?'d':'')).join('')].join('/')
        if(entry?.key!==key){
          if(entry)drop(f.id)
          const group=new T.Group(),guns=new Map()
          const geometry=parapets(f,ground,stage)
          for(const [k,s] of Object.entries(geometry))add(group,s,materials[k])
          const stands=new Sculpt()
          for(const p of f.parts)if(p.armed||p.delivered){
            const q=mount(p),y=ground(q.x,q.z),h=gunHeight(p.weapon)
            stands.rod([q.x,y-.16,q.z],[q.x,y+h-.07,q.z],.12,.103,0x8d613d,8)
            for(const sign of [-1,1]){
              const b=post(q,.34*sign,-.27)
              stands.rod([b.x,ground(b.x,b.z),b.z],[q.x,y+h*.76,q.z],.059,.05,0x82552f)
            }
            const m=add(group,gun(p.weapon),materials.gun)
            m.position.set(q.x,y+h,q.z)
            guns.set(p.index,m)
          }
          add(group,stands,materials.logs)
          scene.add(group)
          entry={key,group,guns};cache.set(f.id,entry)
        }
        entry.group.visible=true
        for(const [i,m] of entry.guns){
          const p=f.parts[i],q=mount(p)
          const man=g.units.find(u=>u.fortId===f.id&&u.station===i&&u.hp>0&&u.task!=='move')
          const angle=man&&Math.cos(man.angle-p.angle)>.32?man.angle:p.angle
          const recoil=p.armed?.18*Math.max(0,1-(g.time-(man?.rangeLastShot??-100))/.53):0
          if(!p.armed){
            m.position.y=ground(q.x,q.z)+.2+(gunHeight(p.weapon)-.2)*p.install
            m.rotation.x=-.35*(1-p.install)
          }
          m.rotation.y=angle
          m.position.x=q.x-Math.sin(angle)*recoil;m.position.z=q.z-Math.cos(angle)*recoil
        }
      }
    },
    dispose(){
      stakes.dispose()
      for(const id of cache.keys())drop(id)
      for(const m of Object.values(materials))m.dispose()
    }
  }
}

export function drawFortOverlay(view,state){
  const {game:g,ctx:c}=view,plan=state.fortPlan
  c.save()
  c.lineJoin='round';c.lineCap='round';c.textAlign='center';c.font='600 12px system-ui'
  function track(points,color,width,fill){
    c.beginPath()
    for(const p of points){
      const q=view.project(p.x,p.z,g.map.groundY(p.x,p.z)+.16)
      if(q.behind)return
      c.lineTo(q.x,q.y)
    }
    if(fill){c.fillStyle=fill;c.fill()}
    c.lineWidth=width;c.strokeStyle=color;c.stroke()
  }
  function caption(p,label,tint,progress){
    const q=view.project(p.x,p.z,g.map.groundY(p.x,p.z)+1.8)
    if(q.behind)return
    const width=c.measureText(label).width+22
    const x=Math.max(width/2+3,Math.min(innerWidth-width/2-3,q.x)),y=Math.max(38,q.y-25)
    c.fillStyle='#101d28ed';c.fillRect(x-width/2,y-16,width,23)
    c.fillStyle=tint;c.fillText(label,x,y)
    if(progress!=null)c.fillRect(x-width/2,y+5,width*progress,2)
  }
  woodOverlay(view,state,track,caption)
  function boundary(f,color){
    const at=(x,z)=>offset(f,f.angle,x,z)
    const d=f.d/2,line=wallLine(f).map(([x,z])=>at(x,z))
    track(line,color,2,color+'1a')
    track(line.slice(2,4),color,4)
    track([at(-1.08,d+1.3),at(0,d+2.6),at(1.08,d+1.3)],color,3)
    track([at(0,d+.6),at(0,d+2.25)],color,3)
    track([at(-.88,-d-1.4),at(0,-d-.55),at(.88,-d-1.4)],'#ffe0a5',2)
  }
  if(plan?.f){
    const tint=plan.error?'#ff876e':'#a3eac2'
    boundary(plan.f,tint)
    const label=state.mode==='turnFort'?(plan.error?'Текущий фронт':plan.f.w<plan.f.d?'Фронт · короткая сторона':'Фронт · длинная сторона'):
      plan.error?'Здесь строить нельзя':'Фронт'
    caption(post(plan.f,0,plan.f.d/2),label,tint)
    caption(post(gate(plan.f),0,1.5),'Вход','#ffe0a5')
  }
  for(const f of g.fleches){
    if(!view.sees(f.x,f.z,14)||!visibleFort(g,f))continue
    const hover=state.hover?.fortId===f.id||state.hover?.coverId===f.id
    const chosen=state.ids.some(id=>g.get(id)?.fortId===f.id)
    const tint=!f.company?'#efd79f':f.team?'#ff987b':'#98dcff'
    if(f.work){
      const w=f.work
      const label=w.paused?'Работы приостановлены':w.kind==='turn'?'Меняем фронт':'Ремонт вала'
      caption(f,label+' · '+Math.floor(w.progress*100)+'%',tint,w.progress)
      if(w.kind==='turn'&&chosen)boundary(turnedOutline(f,w.angle),tint)
    }
    if(!built(f)){
      boundary(f,tint)
      caption(post(f,0,f.d/2),'Редут · '+Math.floor(f.progress*100)+'%',tint,f.progress)
      continue
    }
    if(!hover&&!chosen||chosen&&state.mode==='turnFort')continue
    // Leave the wounded markers exposed for a right-click through the garrison.
    if(hover&&state.ids.some(id=>g.get(id)?.support==='evac'))continue
    for(const p of f.parts){
      const color=!p.hp?'#ff694e':p.hp<p.maxHp?'#ffbc60':tint
      track([post(p,-p.length/2+.09,.75),post(p,p.length/2-.09,.75)],color,1.5)
      if(!p.hp||p.hp<p.maxHp&&hover)caption(p,p.hp?'Вал · '+p.hp+'/'+p.maxHp:'Брешь',color)
    }
    if(chosen)for(const kind of Object.keys(LIGHT)){
      if(!g.units.some(u=>u.fortId===f.id&&u.duty===kind))continue
      const a=kind==='hook'?f.angle:f.angle+Math.PI,q=offset(f,a,0,f.d/2-1.5)
      const spec=LIGHT[kind],arc=Math.acos(spec.arc)
      c.setLineDash([4,5])
      track([q,...Array.from({length:49},(_,i)=>offset(q,a+arc*(i/24-1),0,spec.range)),q],'#fdd79c99',1,'#fdd79c0a')
      c.setLineDash([])
    }
    if(hover){
      const info=!f.company?'ПКМ · занять редут':f.team!==(g.playerTeam??0)?'Редут · ПКМ для атаки':'За валом · от '+Math.round((1-FORT_PROTECTION)*100)+'% защиты от мушкетов'
      caption(post(f,0,f.d/2),info,tint)
    }
  }
  c.restore()
}
