import {Group,Mesh} from 'three/webgpu'
import {Sculpt} from './nature.js'
import {coverPoint} from './cover-geometry.js'
import {visibleStake,rowAt} from './field-stakes.js'

// The dark transverse rail sits in the crotch of each pair of sharpened
// poles. The end of every pole and the lashings have their own cut colour.
function section(p,ground,logs,trim,stage){
  const at=(x,z,y)=>{
    const q=coverPoint(p,x,z)
    return [q.x,ground(q.x,q.z)+y,q.z]
  }
  const rise=Math.min(1,stage/5),rail=.14+.51*rise
  logs.rod(at(0,-.51,rail),at(0,.51,rail),.096,.09,0xb8946b,9)
  for(const side of [-1,1]){
    const along=.255*side
    const a=Math.max(0,Math.min(1,(stage-(side===1?3:0))/4))
    const flare=.64+.16*(1-a)
    const h=1.32+.1*Math.sin(p.x*23+p.z*41+side)
    for(const sign of [-1,1]){
      const end=along+.066*sign
      const pos=t=>at(sign*flare*(2*t-1),end+.045*side*t,.07-.19*a+(h*a+.095)*t)
      logs.rod(pos(0),pos(.86),.064,.055,sign>0?0xc5a481:0xac855b,7)
      trim.rod(pos(.86),pos(1),.056,.002,0xf0ce92,7)
      if(a===1){
        // A clipped side shoot and three turns of binding cord.
        logs.rod(pos(.72),at(sign*.37,end-side*.093,h*.72),.032,.021,0xa37d59)
        for(let j=-1;j<=1;j++){
          const t=.47+j*.021
          trim.rod(pos(t),pos(t+.018),.074,.074,0x64462b,7)
        }
      }
    }
    if(stage>=6)for(const j of [-1,1]){
      const z=along+j*.137
      trim.rod(at(0,z-.02,rail),at(0,z+.02,rail),.104,.104,0xc1975b,8)
    }
  }
}

export function stakeView(scene,ground,materials){
  let key='',last=null
  function clear(){
    if(!last)return
    last.removeFromParent()
    for(const mesh of last.children)mesh.geometry.dispose()
    last=null
  }
  return {
    update(view,g){
      const built=g.stakes.filter(p=>view.sees(p.x,p.z,2)&&visibleStake(g,p))
      const working=[],pulled=new Map()
      for(const c of g.companies.values()){
        const w=c.woodwork
        if(!w?.parts||!w.progress)continue
        const stage=Math.floor(8*w.progress)
        for(const p of w.parts){
          if(w.action==='dismantle'){pulled.set(p.id,8-stage);continue}
          if(view.sees(p.x,p.z,2)&&visibleStake(g,{...p,team:c.team}))working.push({p,stage})
        }
      }
      for(const p of built)working.push({p,stage:pulled.get(p.id)??8})
      const next=working.map(({p,stage})=>[p.x,p.z,p.nx,p.nz,stage].join('/')).join('|')
      if(next===key)return
      key=next;clear()
      if(!working.length)return
      const logs=new Sculpt(),trim=new Sculpt()
      for(const {p,stage} of working)section(p,ground,logs,trim,stage)
      last=new Group()
      for(const [shape,material] of [[logs,materials.logs],[trim,materials.trim]]){
        const mesh=new Mesh(shape.geometry(),material)
        mesh.castShadow=mesh.receiveShadow=true
        last.add(mesh)
      }
      scene.add(last)
    },
    dispose:clear
  }
}

export function woodOverlay(view,state,track,caption){
  const plan=state.woodPreview,g=view.game
  if(plan?.trees){
    for(const p of plan.trees){
      const ring=Array.from({length:17},(_,i)=>({x:p.x+1.05*Math.cos(i*Math.PI/8),z:p.z+1.05*Math.sin(i*Math.PI/8)}))
      track(ring,'#deee99',2,'#9bc34f40')
    }
    caption(plan.trees[0],'Нарубить веток','#e8f9b2')
  }
  if(plan?.part){
    const p=plan.part
    for(const q of rowAt(g,p))if(visibleStake(g,q))
      track([coverPoint(q,0,-.5),coverPoint(q,0,.5)],'#ffac69',4)
    caption(p,'Демонтаж','#ffcd98')
  }
  function ghost(parts,tint){
    for(const p of parts){
      const at=(x,z)=>coverPoint(p,x,z)
      track([at(-.49,-.48),at(.49,-.48),at(.49,.48),at(-.49,.48),at(-.49,-.48)],tint,1,tint+'48')
      track([at(.45,.43),at(-.45,-.43)],tint,1.6)
      track([at(.45,-.43),at(-.45,.43)],tint,1.6)
    }
  }
  if(plan?.parts){
    const tint=plan.error?'#ff907b':'#b5f696'
    ghost(plan.parts,tint)
    caption(plan.parts.at(-1),plan.parts.length+' м · останется '+(plan.available-plan.parts.length),tint)
  }
  for(const c of g.companies.values()){
    const w=c.woodwork
    if(!w?.parts?.length||c.team!==(g.playerTeam??0))continue
    const p=w.parts[Math.floor(w.parts.length/2)]
    if(!view.sees(p.x,p.z,12))continue
    if(w.action==='stakes'&&w.progress<.08)ghost(w.parts,'#ebd9a6')
    caption(p,w.blocked?'Освободите линию':(w.action==='stakes'?'Установка ':'Демонтаж ')+Math.floor(w.progress*100)+'%','#f8d291',w.progress)
  }
}
