import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {build} from 'vite'
const duel=process.argv.includes('--duel')
const folder='output/Контроль карты'
const outDir=duel?'output/control/web':'output/web-bundle'
await build({build:{outDir,assetsInlineLimit:100000000,modulePreload:false}})
const read=name=>readFileSync(join(outDir,name),'utf8')
let html=read('index.html')
html=html.replace(/<link [^>]*href="([^"]+\.css)"[^>]*>/g,(_,p)=>'<style>'+read(p)+'</style>')
html=html.replace(/<script [^>]*src="([^"]+\.js)"[^>]*><\/script>/g,(_,p)=>'<script type="module">'+read(p).replaceAll('</script','<\\/script')+'</script>')
if(html.length<13000000||html.includes('="./assets/'))throw Error('Missing inline assets')
mkdirSync(duel?folder:'dist',{recursive:true})
const license=readFileSync('node_modules/three/LICENSE','utf8')
writeFileSync(duel?join(folder,'Контроль карты.html'):'dist/index.html',html+'\n<!-- Three.js\n'+license+'-->')
console.log('Portable HTML',Math.round(html.length/1024/1024*10)/10,'MiB')
if(duel){
  // Ship an independent LAN host. No source tree or node_modules on the second computer.
  await build({configFile:false,build:{ssr:'tools/duel-server.mjs',target:'node22',outDir:folder,
    emptyOutDir:false,rollupOptions:{output:{entryFileNames:'server.mjs'}}}})
  writeFileSync(join(folder,'Сетевая игра.command'),[
    '#!/bin/zsh','cd "$(dirname "$0")" || exit 1',
    'export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"',
    'exec node server.mjs',''
  ].join('\n'),{mode:0o755})
  writeFileSync(join(folder,'Сетевая игра.cmd'),'@echo off\r\ncd /d "%~dp0"\r\nnode server.mjs\r\npause\r\n')
  writeFileSync(join(folder,'Как играть.txt'),readFileSync('docs/control.md'))
}
