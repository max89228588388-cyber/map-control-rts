// Make a single offline page from the verified, static Sites client.
// Both wrappers use this same document. Never include the server or site credentials.
import {readFileSync,writeFileSync,readdirSync,mkdirSync} from 'node:fs'
import {resolve,join,extname} from 'node:path'
import assert from 'node:assert/strict'
import {gzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'

const source=resolve(process.argv[2]??'dist')
const out=resolve('output/desktop-release/stage')
mkdirSync(out,{recursive:true})
const files=readdirSync(join(source,'assets'))
const read=name=>readFileSync(join(source,'assets',name))
const types={'.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.bin':'application/octet-stream','.mp3':'audio/mpeg','.flac':'audio/flac'}
const used=new Set()
function data(name){
  assert(files.includes(name),name)
  const mime=types[extname(name)]
  assert(mime,name)
  used.add(name)
  return 'data:'+mime+';base64,'+read(name).toString('base64')
}
let html=readFileSync(join(source,'index.html'),'utf8')
assert(html.includes('Контроль карты')&&html.includes('Бой с ботом')&&html.includes('Three.js'))
html=html.replace(/<link rel="preload"[^>]+>/g,'')
html=html.replace(/<link rel="stylesheet"[^>]*href="\.\/assets\/([\w-]+\.css)"[^>]*>/g,(_,name)=>{
  used.add(name)
  const css=read(name).toString().replace(/url\(\.\/([\w.-]+)\)/g,(_,file)=>'url('+data(file)+')')
  return '<style>'+css+'</style>'
})
html=html.replace(/<script type="module"[^>]*src="\.\/assets\/([\w-]+\.js)"[^>]*><\/script>/g,(_,name)=>{
  used.add(name)
  const js=read(name).toString().replace(/new URL\("([\w.-]+)",import\.meta\.url\)/g,(_,file)=>'new URL("'+data(file)+'",import.meta.url)')
  return '<script type="module">'+js.replaceAll('</script','<\\/script')+'</script>'
})
assert.deepEqual(files.filter(x=>!used.has(x)),[])
assert(!html.includes('./assets/')&&!html.includes('name="venets-profiles"'))
// The Mac uses an immersive window. Leave a way to quit without the keyboard.
html=html.replace('</body>',String.raw`
<script>
if(window.webkit?.messageHandlers?.venets){
  const front=document.getElementById('front')
  function addQuit(){
    const controls=front.querySelector('.toplinks')
    if(!controls||controls.querySelector('[data-do=quitApp]'))return
    const button=document.createElement('button')
    button.dataset.do='quitApp'
    button.title='Выйти из игры · ⌘Q'
    button.setAttribute('aria-label','Выйти из игры')
    button.style.fontSize='25px'
    button.textContent='×'
    controls.append(button)
  }
  new MutationObserver(addQuit).observe(front,{childList:true})
  addQuit()
}
</script>
</body>`)
writeFileSync(join(out,'index.html'),html)
writeFileSync(join(out,'game.gz'),gzipSync(html,{level:7}))
console.log('Embedded assets',used.size,'Offline page SHA-256',createHash('sha256').update(html).digest('hex'))
