import {icon} from './emblems.js'
import {mac} from './mac.js'

export const altKeyLabel=mac?'⌥':'Alt'
export const screenShortcut=mac?'⌥ Return':'Alt+Enter'
const active=()=>mac?document.documentElement.hasAttribute('data-immersive'):!!(document.fullscreenElement||document.webkitFullscreenElement)
export function screenButton(withText=false){
  const full=active(),label=full?'Выйти из полноэкранного режима':'На весь экран'
  return '<button data-do="screen" title="'+label+' · '+screenShortcut+'" aria-label="'+label+'"'+(withText?' class="btn"':'')+'>'+
    icon(full?'windowed':'fullscreen')+(withText?'<span>'+label+'</span>':'')+'</button>'
}
export async function toggleScreen(){
  if(mac)return mac('screen')
  const root=document.documentElement
  try{
    if(active())await (document.exitFullscreen??document.webkitExitFullscreen).call(document)
    else if(root.requestFullscreen)await root.requestFullscreen({navigationUI:'hide'})
    else await root.webkitRequestFullscreen()
  }catch{
    const hint=document.createElement('div')
    hint.className='screenHint metal'
    hint.setAttribute('role','status')
    hint.textContent='Браузер не разрешил переключить экран. Используйте полноэкранный режим в меню браузера.'
    document.body.append(hint)
    setTimeout(()=>hint.remove(),4500)
  }
}
// Native Esc and browser controls can also change the fullscreen state.
export function refreshScreenButtons(){
  for(const b of document.querySelectorAll('button[data-do="screen"]'))
    b.outerHTML=screenButton(b.classList.contains('btn'))
}
