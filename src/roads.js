import * as T from 'three/webgpu'
import {canvas} from './terrain.js'
import {rng,clamp} from './map.js'
function masonry(){
  const c=canvas(256,512),r=rng(43)
  c.fillStyle='#594e3b';c.fillRect(0,0,256,512)
  for(let i=0;i<16;i++){
    let left=-(i%2)*26
    while(left<256){
      const size=left<0?51:30+r()*40
      const x=left+1,y=i*32+1
      c.fillStyle=['#b39e7a','#ae9a80','#988971','#b8a78d','#a59688','#968369'][Math.floor(r()*6)]
      c.beginPath();c.roundRect(x,y,size-2,28+r()*3,3+r()*8);c.fill()
      c.strokeStyle='#e7d3aaaf';c.lineWidth=1.6;c.stroke()
      left+=size
    }
  }
  for(let i=0;i<50000;i++){
    c.fillStyle=r()<.5?'#523f3052':'#f7edd842'
    c.fillRect(r()*256,r()*512,1+r()*2,1+r()*2)
  }
  c.globalCompositeOperation='destination-in'
  const grad=c.createLinearGradient(0,0,256,0)
  ;['transparent','black','black','transparent'].forEach((q,i)=>grad.addColorStop([0,.12,.88,1][i],q))
  c.fillStyle=grad;c.fillRect(0,0,256,512)
  const texture=new T.CanvasTexture(c.canvas)
  texture.wrapT=T.RepeatWrapping;texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4
  return new T.MeshStandardMaterial({map:texture,transparent:true,roughness:.89,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2})
}
function ribbon(r,map,mat){
  const n=Math.ceil(r.length*3),geo=new T.PlaneGeometry(3,1,6,n)
  const a=geo.attributes.position,uv=geo.attributes.uv
  const dx=r.x2-r.x,dz=r.z2-r.z
  for(let i=0;i<a.count;i++){
    const u=a.getX(i)/r.length,t=Math.floor(i/7)/n
    const x=r.x+dx*t+u*dz,z=r.z+dz*t-u*dx
    a.setXYZ(i,x,map.groundY(x,z)+.049,z);uv.setY(i,t*r.length/6)
  }
  geo.computeVertexNormals()
  const mesh=new T.Mesh(geo,mat)
  mesh.receiveShadow=true;mesh.renderOrder=1;return mesh
}
function survey(route,map){
  const c=canvas(128,256)
  for(const [color,w] of [['#513615',9],['#ffe69c',5]]){
    c.fillStyle=color
    for(let i=0;i<6;i++)c.fillRect(64-w/2,4+i*43,w,25)
  }
  const tex=new T.CanvasTexture(c.canvas)
  tex.wrapT=T.RepeatWrapping;tex.colorSpace=T.SRGBColorSpace
  const mat=new T.MeshBasicMaterial({map:tex,transparent:true,opacity:.81,depthWrite:false})
  return ribbon({...route,length:Math.hypot(route.x2-route.x,route.z2-route.z)},map,mat)
}
export function renderRoads(view){
  const route=view.map.route
  if(route){
    if(!view.survey){
      view.survey=survey(route,view.map)
      view.scene.add(view.survey)
    }
    view.survey.visible=!view.game.supply.open
  }
  for(const r of view.game.roads){
    if(!view.roadMeshes){view.roadMeshes=new Map();view.stones=masonry()}
    if(!view.roadMeshes.has(r.id)){
      const mesh=ribbon(r,view.map,view.stones);view.scene.add(mesh);view.roadMeshes.set(r.id,mesh)
    }
    const m=view.roadMeshes.get(r.id),geo=m.geometry
    m.visible=Math.round(r.progress*geo.index.count/36)>0
    geo.setDrawRange(0,Math.round(r.progress*geo.index.count/36)*36)
  }
}
export function pickRoad(roads,x,z){
  for(const r of roads){
    const dx=r.x2-r.x,dz=r.z2-r.z,t=clamp(((x-r.x)*dx+(z-r.z)*dz)/(r.length*r.length),0,1)
    if(Math.hypot(x-r.x-t*dx,z-r.z-t*dz)<1.54)return r
  }
}
export function roadOverlay(v,s){
  const c=v.ctx
  function line(a,b,stroke,width=2){
    c.save();c.lineWidth=width;c.setLineDash([6,5]);c.strokeStyle=stroke
    c.beginPath()
    for(let i=0;i<=26;i++){
      const p=v.project(a.x+(b.x-a.x)*i/26,a.z+(b.z-a.z)*i/26)
      if(!i)c.moveTo(p.x,p.y);else c.lineTo(p.x,p.y)
    }
    c.stroke();c.restore()
  }
  for(const r of v.game.roads){
    const b={x:r.x2,z:r.z2}
    if(r.progress<1){
      const a={x:r.x+(r.x2-r.x)*r.progress,z:r.z+(r.z2-r.z)*r.progress}
      line(a,b,'#ffe0a6',2)
      const p=v.project(a.x,a.z)
      c.fillStyle='#081727e6';c.fillRect(p.x-28,p.y-25,56,6)
      c.fillStyle='#f6d893';c.fillRect(p.x-27,p.y-24,54*r.progress,4)
    }
    if(s.hover===r||s.ids.includes(r.id))line(r,b,'#ace3f7',3)
  }
  if(s.placing==='road'&&s.anchor){
    const col=s.valid?'#9df4c9':'#ff845c'
    line(s.anchor,s.cursor,col+'40',v.scale*2)
    line(s.anchor,s.cursor,col)
    v.ellipse(s.anchor.x,s.anchor.z,1.5,col)
  }
}
