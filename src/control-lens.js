import {clamp} from './map.js'

export const minTilt=3
export const tiltDegrees=v=>v.pitch*180/Math.PI
export function setTilt(v,degrees){
  v.tilt=degrees==null?null:clamp(degrees,minTilt,90)
  v.update()
}

// Keep the size at the centre of the picture constant while the parallel
// tactical view opens into a perspective view at a shallow angle.
export function lowLens(v){
  const t=clamp((38-v.tilt)/26,0,1),blend=t*t*(3-2*t)
  if(blend<.001)return null
  const halfTan=.46*blend,dist=v.span/(2*halfTan)
  const eyeX=v.x+v.s*v.cy*dist,eyeZ=v.z+v.c*v.cy*dist
  const ground=v.map.groundY
  let focus=ground(v.x,v.z)+1.34*blend
  // Clear a hill behind the selected formation, including its near crest.
  if(v.sy<.52){
    for(let i=1;i<=16;i++){
      const k=i/16,h=ground(v.x+(eyeX-v.x)*k,v.z+(eyeZ-v.z)*k)
      focus=Math.max(focus,h+.36+1.15*k-dist*v.sy*k)
    }
  }
  return {dist,focus,halfTan,x:eyeX,y:focus+dist*v.sy,z:eyeZ}
}
export function projectLow(v,x,z,y){
  const {dist,focus}=v.lens
  const u=x-v.x,w=z-v.z,toward=u*v.s+w*v.c,h=y-focus
  const depth=dist-toward*v.cy-h*v.sy
  if(depth<=.11)return {x:-1e5,y:-1e5,behind:true,scale:0}
  const scale=v.scale*dist/depth
  return {x:innerWidth/2+(u*v.c-w*v.s)*scale,
    y:innerHeight/2+(toward*v.sy-h*v.cy)*scale,scale,depth}
}

// The ray through the pixel is expressed in units of forward camera depth.
// Look for the first visible slope. A fixed-point height lookup can jump
// through a ridge or oscillate between its two sides at grazing angles.
function ray(v,u,w){
  const {dist,x,y,z}=v.lens,side=u/dist,down=w/dist
  const ahead=down*v.sy-v.cy
  return {x,y,z,dx:v.c*side+v.s*ahead,dy:-v.sy-down*v.cy,dz:-v.s*side+v.c*ahead}
}
export function lowGround(v,px,py){
  const r=ray(v,(px-innerWidth/2)/v.scale,(py-innerHeight/2)/v.scale)
  const {groundY}=v.map
  const gap=d=>r.y+d*r.dy-groundY(r.x+r.dx*d,r.z+r.dz*d)
  // Skip empty air above the hills, but keep tracing to the first surface
  // even below zero. A fixed floor used to turn low ground into sky.
  const start=r.dy<-.00001?Math.max(.1,(r.y-15)/-r.dy):.1
  const end=v.lens.dist+400
  for(let d=start;d<=end+.5;d+=.5){
    if(r.y+d*r.dy>15&&r.dy>=0)break
    if(gap(d)>0)continue
    let lo=d-.5,hi=d
    for(let i=0;i<12;i++){
      const mid=(lo+hi)/2
      if(gap(mid)>0)lo=mid
      else hi=mid
    }
    return {x:r.x+r.dx*hi,z:r.z+r.dz*hi}
  }
  return {x:-1000,z:-1000,sky:true}
}
export function viewFootprint(v){
  const {dist}=v.lens,h=v.span*.5,w=h*v.aspect
  const y=v.map.groundY(v.x,v.z)
  return [[-w,h],[w,h],[w,-h],[-w,-h]].map(([x,z])=>{
    const r=ray(v,x,z)
    const d=r.dy<0?clamp((y-r.y)/r.dy,0,dist+145):dist+145
    return {x:r.x+d*r.dx,z:r.z+d*r.dz}
  })
}
