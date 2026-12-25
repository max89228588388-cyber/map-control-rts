import {makeMap} from './map.js'
const mapCache=new Map()
export function atlas(i) {
  if(mapCache.has(i))return mapCache.get(i)
  const map=makeMap(i)
  const bank=side=>Array.from({length:71},(_,j)=>{
    const y=2*j
    return (map.river(y)+side*map.halfWidth(y)).toFixed(1)+','+y
  })
  const pos=p=>' transform="translate('+p.x.toFixed(1)+' '+p.z.toFixed(1)+')"'
  const terrain=map.nodes.filter((p,j)=>p.type==='wood'&&j%3===0).map(p=>'<path'+pos(p)+' d="M-1.6 1.7L0-2.7 1.6 1.7Z" fill="#284838" opacity=".6"/>').join('')
  const towns=map.buildings.filter(b=>b.type==='hall'||b.type==='tower').map(b=>{
    const hall=b.type==='hall'
    return '<g'+pos(b)+' fill="'+(b.team?'#a03328':'#265da1')+'" stroke="#fff0b8" stroke-width=".92">'+(hall?'<path d="M-6 6V-2L0-8 6-2V6H1.5V1H-1.5V6Z"/>':'<path d="M-2.7 4V-1L-3.5-2V-4H-1.4V-2.5H1.4V-4H3.5V-2L2.7-1V4Z"/>')+'</g>'
  }).join('')
  const bridges=map.bridges.map(b=>'<g'+pos(b)+'><path d="M-'+b.half+' 0H'+b.half+'" stroke="#392718" stroke-width="5"/><path d="M-'+b.half+' 0H'+b.half+'" stroke="#ecc17c" stroke-width="3.6" '+(b.ford?'stroke-dasharray="2,1.8"':'')+'/></g>').join('')
  const r=map.route
  const trail=r?'<path d="M'+r.x+' '+r.z+' L'+r.x2+' '+r.z2+'" stroke="#ffed9b" stroke-dasharray="3,2" stroke-width="2"/><circle cx="'+r.cx+'" cy="'+r.cz+'" r="7" stroke="#ffe293" fill="none" stroke-width="1.6"/>':''
  const sites=map.nodes.filter(n=>n.type!=='wood').map(n=>'<circle'+pos(n)+' r="1.68" stroke="#382714" stroke-width=".34" fill="'+({gold:'#ffce42',stone:'#dadbda',food:'#b64232'})[n.type]+'"/>').join('')
  const land=['#b6a266','#73958a','#998999','#a5c86c','#daa458','#d8e6e9'][i]
  const svg='<figure class="wk-map"><svg role="img" aria-label="Переправы и укрепления. Север вверху." viewBox="0 0 160 140" xmlns="http://www.w3.org/2000/svg"><defs><radialGradient id="wk-land"><stop stop-color="'+land+'"/><stop offset="1" stop-color="#667454"/></radialGradient></defs>'+
    '<rect width="160" height="140" fill="url(#wk-land)"/>'+terrain+
    map.roads.map(road=>'<polyline points="'+road.map(p=>p.join(',')).join(' ')+'" fill="none" stroke="#dac392" stroke-width="1.5"/>').join('')+
    '<polygon points="'+bank(-1).concat(bank(1).reverse()).join(' ')+'" fill="#335b70" stroke="#d7cc9f" stroke-width=".85"/>'+bridges+sites+trail+towns+
    '<path d="M8 16L11 5 14 16 11 14Z" fill="#ffefb9" stroke="#514332" stroke-width=".6"/><path d="M11 5V14L14 16Z" fill="#59462d"/></svg>'+
    '<figcaption><span>Ваш город</span><span>'+(i<3?'Силы Ральда':'Мирная глава')+'</span></figcaption></figure>'
  mapCache.set(i,svg)
  return svg
}
