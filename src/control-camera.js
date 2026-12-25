import {offset} from './range-tactics.js'

export const CONTROL_TILT=25, CONTROL_MAX_SPAN=112

// The main view projects horizontal coordinates as x*cos(yaw) - z*sin(yaw).
// Use the actual camp centres, since the map is rectangular and the two
// spawn offsets need not be equal. The guest looks in the opposite direction.
export function frontYaw(map,seat=0){
  const side=seat?-1:1
  return Math.atan2(side*(map.home.x-map.foe.x),side*(map.home.z-map.foe.z))
}
export const aligned=(yaw,target)=>Math.cos(yaw-target)>1-1e-7

export function startControlCamera(view,seat=0){
  const home=seat?view.map.foe:view.map.home
  view.yaw=frontYaw(view.map,seat)
  // Keep the gate and all three nearby flags above the command panel.
  // The same camera-relative offset mirrors the opening for the guest.
  Object.assign(view,offset(home,view.yaw,-4,-68))
  view.span=CONTROL_MAX_SPAN
  view.tilt=CONTROL_TILT
  view.update()
}

export function toggleFront(view,seat){
  const target=frontYaw(view.map,seat)
  const home=seat?view.map.foe:view.map.home
  const visible=view.sees(home.x,home.z)
  const snap=!aligned(view.yaw,target)
  view.yaw=snap?target:0
  // Only the automatic tilt needs help keeping the camp clear of the roster.
  // At a fixed tilt, rotating back must preserve the chosen framing.
  const dx=Math.sin(target),dz=Math.cos(target),depth=.265*view.span/view.sy
  if(snap&&view.tilt==null&&visible&&(home.x-view.x)*dx+(home.z-view.z)*dz>depth){
    view.x=home.x-dx*depth
    view.z=home.z-dz*depth
  }
  view.update()
  return snap
}

// Fit all four corners into the 480 x 420 logical canvas. Both the mini-map
// and the Tab view use the same matrix, including for input between frames.
export function mapTransform(map,yaw){
  const c=Math.cos(yaw),s=Math.sin(yaw),{width:w,height:h}=map
  const scale=Math.min(480/(w*Math.abs(c)+h*Math.abs(s)),420/(w*Math.abs(s)+h*Math.abs(c)))
  const a=c*scale,b=s*scale
  return {a,b,scale,tx:240-(a*w-b*h)/2,ty:210-(b*w+a*h)/2}
}
export function mapTarget(map,transform,u,v){
  const {a,b,scale,tx,ty}=transform,px=u*480-tx,py=v*420-ty
  const x=(a*px+b*py)/(scale*scale),z=(a*py-b*px)/(scale*scale)
  if(x<0||z<0||x>map.width||z>map.height)return null
  return {x,z}
}
