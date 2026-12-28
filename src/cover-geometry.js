// Local X measures signed distance across the wall, local Z runs along it.
// Unrotated cover on the training grounds uses the original world axes.
export function coverPoint(c,side,along=0){
  const {nx=1,nz=0}=c
  return {x:c.x+nx*side-nz*along,z:c.z+nz*side+nx*along}
}
export function coverSide(c,x,z){
  return (x-c.x)*(c.nx??1)+(z-c.z)*(c.nz??0)
}
export function coverAlong(c,x,z){
  return (z-c.z)*(c.nx??1)-(x-c.x)*(c.nz??0)
}
export function coverFacing(c,side){
  return Math.atan2(-side*(c.nx??1),-side*(c.nz??0))
}
export function inBox(x,z,c,pad=0){
  return Math.abs(coverSide(c,x,z))<=c.w/2+pad&&Math.abs(coverAlong(c,x,z))<=c.d/2+pad
}

// Clip the firing segment against the two local bounds of a shelter.
export function crosses(a,b,c){
  const x=coverSide(c,a.x,a.z),z=coverAlong(c,a.x,a.z)
  let lo=0,hi=1
  for(const [v,d,r] of [[x,coverSide(c,b.x,b.z)-x,c.w/2],[z,coverAlong(c,b.x,b.z)-z,c.d/2]]){
    if(Math.abs(d)<1e-9){if(v< -r||v>r)return false;continue}
    const i=(-r-v)/d,j=(r-v)/d
    lo=Math.max(lo,Math.min(i,j));hi=Math.min(hi,Math.max(i,j))
    if(lo>=hi)return false
  }
  return lo<hi
}

// The occupants of either endpoint can use its windows. A third building
// still blocks the ray, even when one of the shooters is inside.
export function buildingBetween(houses,a,b){
  if(!houses?.length)return false
  const dx=b.x-a.x,dz=b.z-a.z
  for(const c of houses){
    const x=c.x-a.x,z=c.z-a.z
    if(Math.abs(x-dx*.5)>Math.abs(dx)*.5+9||Math.abs(z-dz*.5)>Math.abs(dz)*.5+9)continue
    if(!inBox(a.x,a.z,c)&&!inBox(b.x,b.z,c)&&crosses(a,b,c))return true
  }
  return false
}

export function underCover(u){
  if(u.fortId&&u.duty&&u.task!=='move')return !!u.fortReady
  const spot=u.rangeCover
  return !!spot&&u.task!=='move'&&spot.slot.protectedSlot!==false&&
    (!spot.group.cover.indoor||!!u.rangeRoom)
}
