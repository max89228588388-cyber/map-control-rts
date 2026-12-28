import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three/webgpu'
import {loadCharacters} from '../src/characters.js'

test('gunner faces follow identity across duties, distance changes and casualties',async()=>{
  const scene=new Scene(),model=await loadCharacters(scene,true)
  const men=[1,2,3].map(id=>({id,team:0,type:'gunner',angle:0,x:id,z:0,anim:'idle',crewRole:id-1}))
  const frame=(actors,scale)=>{
    model.sync(actors,1,.016,()=>0,scale)
    const heads=[]
    scene.traverse(mesh=>{
      if(!mesh.isInstancedMesh||!mesh.count)return
      assert.ok(mesh.instanceMatrix.array.every(Number.isFinite))
      for(const attr of Object.values(mesh.geometry.attributes))assert.ok(attr.array.every(Number.isFinite))
      if(mesh.name.includes(':head'))heads.push([mesh.name,mesh.count])
    })
    return heads
  }
  try{
    assert.deepEqual(frame(men,30),[0,1,2].map(i=>['near:head'+i+':gunner:0',1]))
    assert.deepEqual(frame(men,12),[['far:head:gunner:0',3]])
    men[1].crewRole=0
    assert.deepEqual(frame([men[1]],30),[['near:head2:gunner:0',1]])
  }finally{model.dispose()}
})

test('an unreachable rammer never stretches a gunner’s forearms, including at low detail',async()=>{
  const scene=new Scene(),model=await loadCharacters(scene,true)
  const man={id:501,team:0,type:'gunner',angle:0,x:0,z:0,anim:'idle',crewRole:0,crewPhase:'clean',crewAction:1}
  try{
    for(const scale of [12,30]){
      for(const reach of [.2,1,2.3,4]){
        man.crewGrip=[{x:.8,y:1.2,z:reach},{x:.3,y:1,z:reach+.32}]
        model.sync([man],reach,.016,()=>0,scale)
        let checked=0
        scene.traverse(mesh=>{
          if(!mesh.name.includes(':lower:gunner:')||!mesh.count)return
          const a=mesh.instanceMatrix.array
          for(let i=0;i<mesh.count;i++){
            const j=16*i+4
            assert.ok(Math.hypot(a[j],a[j+1],a[j+2])<1.12)
            checked++
          }
        })
        assert.equal(checked,2)
      }
    }
  }finally{model.dispose()}
})
