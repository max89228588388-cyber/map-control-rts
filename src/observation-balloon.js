import * as T from 'three/webgpu'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {BALLOON_HEIGHT} from './control-vision.js'

const tau=Math.PI*2
// Sixteen sewn gores, two embroidered bands and a compass rose on the crown.
function silk(red){
  const canvas=document.createElement('canvas')
  canvas.width=1024;canvas.height=512
  const c=canvas.getContext('2d')
  const dark=red?'#86271d':'#17406e',tone=red?'#d8432b':'#286cac'
  for(let i=0;i<16;i++){
    const x=i*64,g=c.createLinearGradient(x,0,x+64,0)
    g.addColorStop(0,i%2?'#b89a62':dark)
    g.addColorStop(.45,i%2?'#fff0bc':tone)
    g.addColorStop(1,i%2?'#b8965d':dark)
    c.fillStyle=g;c.fillRect(x,0,64,512)
    c.strokeStyle='#ecd18c';c.lineWidth=2;c.beginPath();c.moveTo(x,0);c.lineTo(x,512);c.stroke()
    for(const y of [0,512]){
      const dir=y?-1:1
      c.beginPath();c.moveTo(x,y);c.lineTo(x+32,y+dir*(i%2?100:137));c.lineTo(x+64,y);c.closePath()
      c.fillStyle=dark;c.fill();c.stroke()
    }
  }
  for(const y of [123,344]){
    c.fillStyle=dark;c.fillRect(0,y,30*64,31)
    c.fillStyle='#ecc46d'
    for(const line of [0,5,24,29])c.fillRect(0,y+line,1024,2)
    for(let x=0;x<1024;x+=32){
      c.beginPath();c.moveTo(x+6,y+15);c.lineTo(x+16,y+8);c.lineTo(x+26,y+15);c.lineTo(x+16,y+22);c.fill()
    }
  }
  const tex=new T.CanvasTexture(canvas)
  tex.colorSpace=T.SRGBColorSpace
  tex.anisotropy=4
  return tex
}

function build(red){
  const root=new T.Group()
  const mesh=(geo,props)=>{
    const m=new T.Mesh(geo,new T.MeshStandardMaterial(props))
    m.castShadow=true;m.receiveShadow=true;root.add(m);return m
  }
  const profile=[[.52,-3.88],[.59,-3.54],[1.1,-3.02],[1.85,-2.38],[2.42,-1.66],
    [2.87,-.87],[3.04,.04],[2.96,.88],[2.62,1.72],[2.10,2.40],[1.4,2.91],[.68,3.2],[0,3.27]]
  const geo=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),128)
  const {position:p,uv}=geo.attributes
  for(let i=0;i<p.count;i++){
    const k=1+.027*Math.sin(uv.getX(i)*tau*8)**2
    p.setXYZ(i,p.getX(i)*k,p.getY(i),p.getZ(i)*k)
  }
  geo.computeVertexNormals()
  mesh(geo,{map:silk(red),roughness:.86})
  const frame=[],gilt=[]
  const ring=(y,r,tube,parts=gilt)=>parts.push(new T.TorusGeometry(r,tube,6,48).rotateX(tau/4).translate(0,y,0))
  const cable=(a,b,r,parts=frame)=>{
    const d=b.clone().sub(a),mid=b.clone().lerp(a,.5)
    const g=new T.CylinderGeometry(r,r,d.length(),6)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.normalize()))
    parts.push(g.translate(mid.x,mid.y,mid.z))
  }
  const at=(r,y,a)=>new T.Vector3(r*Math.sin(a),y,r*Math.cos(a))
  for(let i=0;i<16;i++){
    const a=tau*i/16
    cable(at(2.92,-.79,a),at(1.05,-4.4,a),.018)
    if(i%2===0)cable(at(1.05,-4.4,a),at(.78,-5.63,a),.024)
  }
  ring(-4.4,1.05,.065);ring(-3.83,.55,.066);ring(3.21,.63,.07)
  ring(-.76,2.98,.038,frame)
  mesh(new T.CylinderGeometry(.84,.69,1.06,16).translate(0,-6.12,0),{color:0x986335})
  for(let j=0;j<10;j++)ring(-6.63+j*.116,.7+.015*j,j===9?.074:.022,frame)
  for(let i=0;i<8;i++){
    const a=tau*i/8
    cable(at(.7,-6.63,a),at(.84,-5.58,a),.043)
    const p=at(.87,-6,a)
    gilt.push(new T.SphereGeometry(.18,8,6).scale(1,1.55,1).translate(p.x,p.y,p.z))
  }
  mesh(mergeGeometries(frame),{color:0x513626,roughness:.84})
  mesh(mergeGeometries(gilt),{color:0xd8a553,roughness:.54,metalness:.27})
  root.name='Observation balloon'
  return root
}

export function observationBalloons(scene){
  const pair=[build(false),build(true)]
  scene.add(...pair)
  return {
    update(view,g){
      for(const [i,m] of pair.entries()){
        const b=g.balloons[i]
        m.visible=!!b&&view.visible(b)&&view.sees(b.x,b.z,22)
        if(!m.visible)continue
        const t=g.time+i*3
        m.position.set(b.x,g.map.groundY(b.x,b.z)+BALLOON_HEIGHT+.24*Math.sin(t*.72),b.z)
        m.rotation.set(.026*Math.sin(t*.87),.32+.14*Math.sin(t*.18),.035*Math.cos(t*.58))
      }
    },
    pick(view,x,y){
      const side=view.game.playerTeam??0,m=pair[side]
      if(!m.visible)return
      for(const height of [0,-2.2,-5.8]){
        const q=view.project(m.position.x,m.position.z,m.position.y+height)
        if(!q.behind&&Math.hypot(q.x-x,q.y-y)<Math.max(10,(height===0?3.12:height===-2.2?2.18:1.09)*(q.scale??view.scale)))return view.game.balloons[side]
      }
    }
  }
}
