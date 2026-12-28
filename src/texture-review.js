import * as T from 'three/webgpu'
import {firingProfile,makeReviewActors,REVIEW_YAW} from './range-review.js'

// A level floor and a camera following the midpoint keep the two poses comparable.
const floor=()=>0
export function createTextureReview(){
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,30)
  const backdrop=document.createElement('canvas')
  backdrop.width=512;backdrop.height=512
  const bg=backdrop.getContext('2d')
  const glow=bg.createRadialGradient(256,245,0,256,245,350)
  glow.addColorStop(0,'#526068');glow.addColorStop(.65,'#303c46');glow.addColorStop(1,'#131c27')
  bg.fillStyle=glow;bg.fillRect(0,0,512,512)
  const map=new T.CanvasTexture(backdrop)
  map.colorSpace=T.SRGBColorSpace
  const wall=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map}))
  camera.add(wall);scene.add(camera)
  const key=new T.DirectionalLight(0xffedce,2.45),rim=new T.DirectionalLight(0xd6e8ff,1.9)
  key.position.set(-3,4,5);rim.position.set(2,3,-4)
  scene.add(new T.HemisphereLight(0xf1f5ff,0xdac5b4,1.5),key,rim)
  const s=Math.sin(REVIEW_YAW),c=Math.cos(REVIEW_YAW)
  return {
    draw(view,review,dt){
      const {ctx,renderer,rigs}=view,units=makeReviewActors(review)
      const {veteran}=rigs
      const mounted=units[0].type==='rider'
      const active=mounted?veteran:rigs[review.variant??'musketeer']
      const other=units[1].variant!==units[0].variant?rigs[units[1].variant]:null
      for(const rig of Object.values(rigs))if(rig!==active&&rig!==other)rig.attach(view.scene)
      view.actors.attach(mounted?scene:view.scene)
      active.attach(scene)
      if(mounted){
        view.actors.sync(units,review.time,dt,floor)
        veteran.sync([],review.time,dt,floor,null,view.actors.armour)
      }else if(other){
        other.attach(scene)
        active.sync([units[0]],review.time,dt,floor)
        other.sync([units[1]],review.time,dt,floor)
      }else active.sync(units,review.time,dt,floor)
      const x=(units[0].x+units[1].x)/2,z=(units[0].z+units[1].z)/2
      const w=innerWidth,h=innerHeight,menu=document.getElementById('journal').getBoundingClientRect()
      const below=w<600, left=below?0:menu.right+12, top=below?64:20
      const width=w-left,height=Math.max(1,(below?menu.top:h)-top)
      const profile=firingProfile(review)
      const pikeRun=review.mode==='run'&&review.variant==='veteran'
      const runSide=review.mode==='run'&&!review.detail?Math.sin(review.turn*Math.PI/2):0
      const horseSide=mounted&&review.turn%2
      const horseSpan=horseSide?(review.detail?5.22:7.62):review.detail?3.68:4.96
      const span=mounted?horseSpan:review.detail?2.3:profile?6.6:pikeRun?6.1:Math.abs(runSide)>.5?4.6:3.95
      const frame=mounted?(review.detail?1.68:3.86):review.detail?1.12:pikeRun?3.85:2.68
      const scale=Math.min(width/span,height/frame)
      const lead=mounted?0:profile*.86+runSide*(pikeRun?.49:.29)
      const cx=left+width/2-lead*scale,cy=top+height/2
      const aim=mounted?(review.detail?2.32:1.56):review.detail?1.34:pikeRun?1.56:1.01
      Object.assign(camera,{left:-cx/scale,right:(w-cx)/scale,top:cy/scale,bottom:(cy-h)/scale})
      camera.position.set(x+10*s,aim+(mounted?.62:review.detail?-.70:-.21),z+10*c)
      camera.lookAt(x,aim,z);camera.updateProjectionMatrix()
      wall.scale.set(w/scale,h/scale,1)
      wall.position.set((w/2-cx)/scale,(cy-h/2)/scale,-20)
      view.drawVolleys(scene,camera,units,review)
      renderer.render(scene,camera)
      ctx.clearRect(0,0,w,h)
      ctx.textAlign='center'
      const p=new T.Vector3()
      for(const u of units){
        p.set(u.x,0,u.z).project(camera)
        const px=(p.x+1)*w/2,py=(1-p.y)*h/2
        if(!review.detail){
          ctx.save();ctx.translate(px,py+2);ctx.scale(horseSide?2.3:mounted?1.43:1,mounted?.18:.105)
          const shadow=ctx.createRadialGradient(0,0,0,0,0,.57*scale)
          shadow.addColorStop(0,'#070e17a0');shadow.addColorStop(1,'#070e1700')
          ctx.fillStyle=shadow;ctx.fillRect(-scale,-scale,scale*2,scale*2);ctx.restore()
        }
        const labelY=review.detail?top+height-22:py+Math.min(42,scale*.23)
        ctx.font='600 '+(w<900?12:16)+'px system-ui'
        if(review.detail){
          const half=ctx.measureText(u.label).width/2+13
          ctx.fillStyle='#0a141eee';ctx.fillRect(px-half,labelY-20,half*2,29)
        }
        ctx.fillStyle=u.painted?'#ffdf9c':'#e4e9ec'
        ctx.shadowColor='#06101b';ctx.shadowBlur=5
        ctx.fillText(u.label,px,labelY)
        ctx.shadowBlur=0
      }
    },
    dispose(){wall.geometry.dispose();wall.material.dispose();map.dispose()}
  }
}
