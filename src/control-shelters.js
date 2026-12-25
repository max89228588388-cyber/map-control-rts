import {coverAlong,coverPoint,coverSide,inBox} from './cover-geometry.js'
import {centre,distance} from './range-tactics.js'

const spacing=1.14
export function shelterAt(map,x,z,id){
  return id?map.shelters.find(c=>c.id===id):
    map.houses.find(c=>inBox(x,z,c,.4))??map.cover.find(c=>inBox(x,z,c,2))
}

export function occupant(game,house,viewer){
  return game.units.find(u=>u.hp>0&&u.rangeRoom===house.id&&
    (game.map.practice||game.canSee(viewer,u)))
}

// Give the full company a single firing line, even when only the middle
// files are screened. Neither a reserve rank nor a phantom wall at the ends.
function line(game,cover,side,squad){
  const places=[],taken=game.coverGroups.flatMap(g=>g.slots)
    .filter(p=>p.id&&!squad.some(u=>u.id===p.id))
  const n=squad.length
  const ordered=squad.slice().sort((a,b)=>coverAlong(cover,a.x,a.z)-coverAlong(cover,b.x,b.z))
  const seat=i=>{
    const along=i*spacing
    const p=coverPoint(cover,side*(cover.w/2+1),along)
    if(!game.nav.free(p.x,p.z)||taken.some(q=>distance(q,p)<1))return
    places.push({...p,along})
  }
  if(n%2)seat(0)
  for(let offset=n%2?1:.5;places.length<n&&offset<=n/2+4;offset++){
    seat(-offset)
    if(places.length<n)seat(offset)
  }
  if(places.length<n)return null
  const points=places.sort((a,b)=>a.along-b.along).map((p,i)=>{
    const u=ordered[i],protectedSlot=Math.abs(p.along)<=cover.d/2-.4
    return {...p,id:u.id,slot:i,row:0,type:u.type,protectedSlot,
      strength:protectedSlot?cover.protection:1}
  })
  return {cover,side,points}
}

// Fill the windows on all four sides before assigning interior posts.
// The physical approaches use the two doors, never a path into a blocked cell.
function interior(game,cover,side,squad){
  const leader=squad[0],taken=game.units.some(u=>u.hp>0&&u.rangeSquad!==leader.rangeSquad&&
    (u.rangeRoom===cover.id||u.team===leader.team&&u.rangeEnter&&u.rangeCover?.group.cover.id===cover.id)&&
    (game.map.practice||game.canSee(leader.team,u)))
  if(taken)return null
  const posts=[],w=cover.w/2-1.03,d=cover.d/2-1.04
  for(const i of [0,-1,1,-2,2]){
    for(const s of [-1,1])posts.push(coverPoint(cover,s*w,i*d*.5))
    if(Math.abs(i)<2)for(const s of [-1,1])posts.push(coverPoint(cover,i*w*.5,s*d))
  }
  for(const j of [0,1,-1])for(const k of [-1,1,0])posts.push(coverPoint(cover,k*w*.5,j*d*.47))
  if(squad.length>posts.length)return null
  const sorted=squad.slice().sort((a,b)=>distance(a,cover)-distance(b,cover))
  const points=sorted.map((u,i)=>{
    const door=coverPoint(cover,side*(cover.w/2+1),(i%3-1)*.58)
    const p=posts[i]
    return {...door,id:u.id,type:u.type,row:0,slot:i,roomX:p.x,roomZ:p.z,
      angle:Math.atan2(p.x-cover.x,p.z-cover.z),protectedSlot:true,strength:cover.protection}
  })
  return {cover,side,points}
}

export function shelterPlan(game,units,x,z,id){
  if(!Number.isFinite(x+z)||!units.length||units.some(u=>u.retreating||u.type!=='musketeer'&&u.type!=='pikeman'))return null
  const cover=shelterAt(game.map,x,z,id)
  if(!cover)return null
  const mid=centre(units),cursor=coverSide(cover,x,z)
  const side=!cover.indoor&&Math.abs(cursor)>.38?Math.sign(cursor):Math.sign(coverSide(cover,mid.x,mid.z))||1
  return cover.indoor?interior(game,cover,side,units):line(game,cover,side,units)
}

export function leaveHouse(game,u){
  const {group,slot}=u.rangeCover,house=group.cover
  const files=Math.floor(house.d/1.16)
  const point=coverPoint(house,group.side*(house.w/2+1+Math.floor(slot.slot/files)*1.06),
    (slot.slot%files-(files-1)/2)*1.1)
  return game.nav.project(point.x,point.z)??slot
}

// A melee assault ends at the nearest outside face. Rectangular buildings
// have no single attack radius that works at the ends and along the sides.
export function wallDistance(house,u){
  return Math.hypot(Math.max(0,Math.abs(coverSide(house,u.x,u.z))-house.w/2),
    Math.max(0,Math.abs(coverAlong(house,u.x,u.z))-house.d/2))
}
