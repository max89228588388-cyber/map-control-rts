import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

const scripts=new URL('../.agents/skills/venets-units/scripts/',import.meta.url)
function check(file,...args){
  execFileSync(process.execPath,[fileURLToPath(new URL(file,scripts)),...args],{stdio:'inherit'})
}
check('check-poses.mjs')
for(const kind of ['musketeer','jaeger','grenadier','veteran']){
  console.log('\n',kind)
  check('check-ground.mjs',kind)
}
