import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import {fitUniform} from '../src/infantry-fit.js'
import {unpack} from '../src/skeleton.js'

function read(name){
  const m=JSON.parse(readFileSync(new URL('../art/'+name+'.json',import.meta.url)))
  return part=>m.parts.find(p=>p.name===part)
}
const positions=p=>Float32Array.from(unpack(p.p,Int16Array),x=>x/8192)

test('the fitted tunic preserves the belt and neck, and the sleeve ends at the same wrist',()=>{
  for(const kind of ['musketeer','jaeger','grenadier','jerkin','veteran']){
    const part=read(kind+'-next')
    for(const name of ['upperarm_l','upperarm_r','lowerarm_l','lowerarm_r','hand_l','hand_r',...(kind==='veteran'?['pike']:['musket','tunic'])]){
      const p=part(name),before=positions(p),after=before.slice()
      const n=Float32Array.from(unpack(p.n,Int8Array),t=>t/127)
      fitUniform(kind,p,after,n)
      assert.ok(n.every(Number.isFinite),kind+' '+name)
      if(name==='tunic'){
        let adapted=0
        for(let i=0;i<before.length;i+=3){
          const y=before[i+1]+p.pivot[1]
          assert.equal(after[i+1],before[i+1])
          if(y<=1.052||y>=1.532){
            assert.equal(after[i],before[i])
            assert.equal(after[i+2],before[i+2])
          }else if(y>=1.27&&y<1.425){
            assert.ok(Math.abs(after[i])<=Math.abs(before[i])*.89)
            assert.ok(Math.abs(after[i+2])<=Math.abs(before[i+2])*.84)
            adapted++
          }
        }
        assert.ok(adapted>0,kind)
      }else if(name.includes('arm_')){
        const side=name.endsWith('l')?1:-1
        for(let i=0;i<before.length;i+=3){
          if(before[i]*side>=0)assert.equal(after[i],before[i])
          assert.ok(Math.abs(after[i+1])<=Math.abs(before[i+1]))
          assert.ok(Math.abs(after[i+2])<=Math.abs(before[i+2]))
        }
        if(name.startsWith('upper'))assert.notDeepEqual(after,before)
      }else assert.deepEqual(after,before)
    }
  }
})

test('M12, G11 and E23 have the tailored profile baked in and never apply the legacy cut twice',()=>{
  for(const kind of ['m12','g11','e23']){
    const part=read(kind==='m12'?'m12-codex':kind+'-next')
    for(const key of ['tunic','upperarm_l','upperarm_r']){
      const p=part(key),v=positions(p)
      fitUniform(kind,p,v,new Float32Array(v.length))
      assert.deepEqual(v,positions(p))
      if(key==='tunic'){
        const chest=v.filter((_,i)=>i%3===2&&v[i-1]+p.pivot[1]>1.26&&v[i-1]+p.pivot[1]<1.39)
        assert.ok(Math.max(...chest)-Math.min(...chest)<.315,kind)
      }else{
        const section=v.filter((_,i)=>i%3===1)
        assert.ok(Math.max(...section)-Math.min(...section)<.160,kind)
        const inward=key.endsWith('_l')?-1:1
        assert.ok(Math.max(...v.filter((_,i)=>i%3===0).map(t=>inward*t))<.035,kind)
      }
    }
  }
})
