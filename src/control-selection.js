// The cross can be well above a prone soldier at a low camera angle.
// Count either point, once, using the very same pins as a single click.
export function rescueBox(view,drag,team){
  const inside=p=>!p.behind&&(p.x-drag.x)*(p.x-drag.x-drag.dx)<=0&&
    (p.y-drag.y)*(p.y-drag.y-drag.dy)<=0
  return (view.patientPins??[]).filter(pin=>{
    const w=pin.target
    return w.hp>0&&w.team===team&&(inside(pin)||inside(view.project(w.x,w.z,view.map.groundY(w.x,w.z)+.32)))
  })
}

// A squad can move between clicks, so compare the company, not the soldier.
// The camera test matches the battlefield badges, including the visible flank
// of a formation whose centre has already left the screen.
export function squadClick(game,view,hit,previous,tap,event){
  const {timeStamp:time,clientX:x,clientY:y,shiftKey}=event
  const key=hit.rangeSquad,side=game.playerTeam??0
  const group=game.squadSelection([hit.id])
  const company=game.companies?.get(key)
  if(group.length&&company&&tap?.key===key&&time-tap.time<380&&Math.hypot(x-tap.x,y-tap.y)<=12){
    const ids=shiftKey?previous.slice():[]
    for(const squad of game.army(side,true)){
      const u=squad[0]
      // Several different jobs share a base model (rider, wagon, musketeer).
      if(u.type!==hit.type||!!u.heavy!==!!hit.heavy||game.companies.get(u.rangeSquad)?.role!==company.role)continue
      if(u.rangeSquad===key||squad.some(m=>view.sees(m.x,m.z)))ids.push(u.id)
    }
    return {ids:game.squadSelection(ids),tap:null}
  }
  const ids=!shiftKey?group:previous.includes(hit.id)?previous.filter(id=>!group.includes(id)):previous.concat(group)
  return {ids,tap:group.length&&company?{key,time,x,y}:null}
}
