export const adjutantText={
  camp:'Наш штаб атакован!',
  'lost-supply':'Уничтожен отряд снабжения!',
  'lost-medic':'Уничтожен отряд санитаров!',
  'lost-evac':'Уничтожен отряд эвакуации!',
  'last-supply':'Не осталось ни одного отряда снабжения!',
  'last-medic':'Не осталось ни одного отряда санитаров!',
  'last-evac':'Не осталось ни одного отряда эвакуации!'
}

const hasService=(g,team,role)=>g.units.some(u=>u.team===team&&u.support===role&&u.hp>0)
const lossKey=(g,team,role)=>(hasService(g,team,role)?'lost-':'last-')+role

// Dispatches are private to their side, and survive the removal of the cart.
// A wagon in the recruitment queue is not yet available in the field.
export function reportCart(g,cart){
  const {support:role,team}=cart
  if(!Object.hasOwn(adjutantText,'lost-'+role))return
  const cue=lossKey(g,team,role)
  g.events.push({type:'dispatch',team,text:adjutantText[cue],alarm:true,adjutant:role})
}

export function reportCamp(g,camp){
  // Keep the existing visual reminders during a siege. Speak once per attack.
  const fresh=g.time-(camp.lastAlarmHit??-Infinity)>12
  camp.lastAlarmHit=g.time
  if(fresh){
    g.events.push({type:'dispatch',team:camp.team,text:adjutantText.camp,alarm:true,adjutant:'camp'})
    camp.alarmAt=g.time
  }else if(g.time-camp.alarmAt>12){
    g.notice(camp.team,adjutantText.camp,true)
    camp.alarmAt=g.time
  }
}

// Recheck when the voice channel is free. A replacement may have arrived.
export function adjutantCue(g,team,topic){
  if(topic==='camp')return g.camps[team].hp>0?'camp':null
  return lossKey(g,team,topic)
}
