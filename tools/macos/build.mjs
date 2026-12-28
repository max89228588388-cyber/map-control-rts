import {execFileSync} from 'node:child_process'
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {star} from '../../src/emblems.js'

if(process.platform!=='darwin'||process.arch!=='arm64')throw Error('Для сборки нужен Mac с Apple Silicon и Node.js arm64')
const smoke=process.argv.includes('--smoke')
const run=(name,...args)=>execFileSync(name,args,{stdio:['ignore','pipe','inherit']})
const input=resolve('output/Контроль карты')
const out=resolve(smoke?'output/mac-check':'output')
mkdirSync(out,{recursive:true})
const name=smoke?'Пики и порох — проверка':'Пики и порох'
const stage=mkdtempSync(join(out,'.mac-'))
const app=join(stage,name+'.app'),contents=join(app,'Contents')
const resources=join(contents,'Resources'),bin=join(contents,'MacOS')
const node=process.execPath,license=join(dirname(node),'..','LICENSE')
if(!existsSync(license))throw Error('Для комплекта сетевой игры нужен официальный дистрибутив Node.js с LICENSE')

// Reuse the menu's two-tone North Star and the brass dial from the Windows icon.
function icon(){
  const set=join(stage,'Venets.iconset'),src=join(stage,'Compass.svg')
  mkdirSync(set)
  const dial=Array.from({length:48},(_,i)=>i%6===0?'':'<path transform="rotate('+(i*7.5)+')" d="M0-39V-'+(i%3?36.5:34)+'"/>').join('')
  const rose=star.slice(star.indexOf('>')+1,star.lastIndexOf('</svg>'))
  writeFileSync(src,`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="-60 -60 120 120">
  <defs>
    <linearGradient id="enamel" x2="0.34" y2="1"><stop stop-color="#315a77"/><stop offset="1" stop-color="#071323"/></linearGradient>
    <linearGradient id="rim" x2=".1" y2="1"><stop stop-color="#fff3c2"/><stop offset=".48" stop-color="#b68746"/><stop offset="1" stop-color="#71411b"/></linearGradient>
  </defs>
  <rect x="-49" y="-48" width="98" height="98" rx="22" fill="#000" opacity=".22"/>
  <rect x="-49" y="-49" width="98" height="98" rx="22" fill="url(#rim)"/>
  <rect x="-47.5" y="-47.5" width="95" height="95" rx="21" fill="url(#enamel)"/>
  <g fill="none" stroke="#c39455" stroke-width=".6"><circle r="41"/><circle r="32"/>${dial}</g>
  <g transform="scale(.94)">${rose}</g>
  <circle r="3.2" fill="url(#rim)" stroke="#9a5a2d" stroke-width=".8"/>
  </svg>`)
  for(const size of [16,32,128,256,512])for(const scale of [1,2]){
    const file=join(set,'icon_'+size+'x'+size+(scale===2?'@2x':'')+'.png')
    run('sips','-s','format','png','-z',String(size*scale),String(size*scale),src,'--out',file)
  }
  run('iconutil','-c','icns',set,'-o',join(resources,'Venets.icns'))
}

try{
  mkdirSync(bin,{recursive:true})
  mkdirSync(resources)
  const plist=readFileSync('tools/macos/Info.plist','utf8')
  const info=join(contents,'Info.plist')
  writeFileSync(info,smoke?plist.replace('ru.venetssevera.game','ru.venetssevera.game.smoke'):plist)
  run('plutil','-lint',info)
  icon()
  for(const file of ['Контроль карты.html','server.mjs','Как играть.txt'])copyFileSync(join(input,file),join(resources,file))
  copyFileSync(license,join(resources,'Node-LICENSE.txt'))
  copyFileSync(node,join(bin,'node'))
  const sources=['tools/macos/Game.swift','tools/macos/Duel.swift']
  if(smoke)sources.push('-D','SMOKE','tools/macos/Smoke.swift')
  run('swiftc','-target','arm64-apple-macosx14.0','-swift-version','5','-parse-as-library','-O',...sources,'-o',join(bin,'VenetsSevera'))
  run('codesign','--force','--sign','-',app)
  run('codesign','--verify','--deep','--strict',app)
  const dest=join(out,name+'.app'),previous=join(stage,'previous.app')
  if(existsSync(dest)){
    const id=run('plutil','-extract','CFBundleIdentifier','raw',join(dest,'Contents/Info.plist')).toString().trim()
    if(id!==(smoke?'ru.venetssevera.game.smoke':'ru.venetssevera.game'))throw Error('В папке другое приложение')
    renameSync(dest,previous)
  }
  try{renameSync(app,dest)}catch(err){
    if(existsSync(previous))renameSync(previous,dest)
    throw err
  }
  console.log('Готово',dest)
  if(smoke){
    const report=join(out,'smoke.txt')
    rmSync(report,{force:true})
    execFileSync('open',['-W','-n',dest,'--args',report],{timeout:100000})
    const log=readFileSync(report,'utf8')
    console.log(log)
    if(!log.endsWith('PASS\n'))throw Error('Проверка приложения не завершена')
  }else{
    const zip=join(stage,name+'.zip')
    run('ditto','-c','-k','--keepParent','--sequesterRsrc',dest,zip)
    renameSync(zip,join(out,name+'.zip'))
  }
}finally{
  rmSync(stage,{recursive:true,force:true})
}
