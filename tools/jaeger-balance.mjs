// node tools/jaeger-balance.mjs [pairs per distance]
// Flat terrain, full companies, no ambush. Repeat with reversed sides so
// the order in which the simulation updates soldiers favours neither role.
import {advance,deploy,fortRange} from './fort-balance.mjs'

const pairs=Number(process.argv[2]??5)
if(!Number.isInteger(pairs)||pairs<1)throw Error('Expected a positive number of pairs')
const losses=group=>group.reduce((n,u)=>n+u.maxHp-Math.max(0,u.hp),0)
const fighting=group=>group.some(u=>u.hp>0&&!u.retreating)
const results=[]
for(const gap of [18,21,29,34]){
  let rifles=0,muskets=0,rifleWins=0,musketWins=0
  for(let seed=0;seed<pairs;seed++)for(const side of [0,1]){
    const g=fortRange(1127+seed*277)
    const teams=[0,1].map(t=>deploy(g,t===side?'jaeger':'musketeer',t,82,65+t*gap,t*Math.PI))
    const j=teams[side],m=teams[1-side]
    g.autoTeams=[true,true]
    // Include approach and bullet flight but stop before the second musket shot.
    advance(g,7)
    rifles+=losses(m)
    muskets+=losses(j)
    while(g.time<120&&fighting(j)&&fighting(m))advance(g,.5)
    if(!fighting(j)&&fighting(m))musketWins++
    if(!fighting(m)&&fighting(j))rifleWins++
  }
  const battles=2*pairs
  results.push({gap,battles,rifleOpening:Math.round(rifles/battles),musketOpening:Math.round(muskets/battles),
    rifleWins,musketWins,unresolved:battles-rifleWins-musketWins})
}
console.table(results)
