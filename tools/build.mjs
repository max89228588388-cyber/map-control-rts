import {build} from 'vite'
import {readFile,writeFile,readdir} from 'node:fs/promises'
import assert from 'node:assert/strict'

await build()
const files=await readdir('dist/assets')
const html=await readFile('dist/index.html','utf8')
const license=await readFile('node_modules/three/LICENSE','utf8')
const valley=files.find(x=>x.startsWith('valley-'))
assert.ok(valley,'Не найден фон главного меню')
const voices=await readFile('src/field-voices.js','utf8')
const expected=new Set([...voices.matchAll(/voices\/([\w-]+)\.mp3/g)].map(m=>m[1]))
const recordings=files.filter(x=>x.endsWith('.mp3')).map(x=>x.replace(/-[\w-]{8}\.mp3$/,''))
assert.deepEqual(new Set(recordings),expected)
const head='<link rel="preload" as="image" href="./assets/'+valley+'">'
await writeFile('dist/index.html',html.replace('</head>',head+'</head>')+'\n<!-- Three.js\n'+license+'-->')
console.log('Реплик в сборке',recordings.length)
