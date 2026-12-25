import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene, Matrix4, Vector3} from 'three/webgpu'
import {loadCharacters} from '../src/characters.js'

test('both hands follow their own sleeves at both levels of detail',async()=>{
  const scene=new Scene(), model=await loadCharacters(scene,true)
  function instances(pattern){
    const result=[]
    scene.traverse(mesh=>{
      if(!mesh.isInstancedMesh||!pattern.test(mesh.name))return
      for(let i=0;i<mesh.count;i++){
        const matrix=new Matrix4()
        mesh.getMatrixAt(i,matrix)
        result.push(matrix)
      }
    })
    return result
  }
  try{
    for(const [id,kind] of ['worker','guard','archer','rider','gunner'].entries()){
      const unit={id,team:0,x:0,z:0,angle:0,type:kind,cd:0}
      for(const scale of [32,12])for(const anim of ['idle','walk',kind==='worker'?'work':'attack']){
        unit.anim=anim
        unit.windup=anim==='attack'?.18:0
        if(anim==='walk')unit.z+=.2
        model.sync([unit],1,.1,()=>0,scale)
        const hands=instances(/:(hand|leftHand):/), sleeves=instances(/:lower:/)
        assert.equal(hands.length,2,kind)
        assert.equal(sleeves.length,2,kind)
        if(scale===32)assert.equal(instances(/:leftHand:/).length,1,kind)
        for(const hand of hands){
          const center=new Vector3().setFromMatrixPosition(hand)
          const fingers=new Vector3(0,-1,0).transformDirection(hand)
          const match=sleeves.findIndex(arm=>
            new Vector3(0,-.302,0).applyMatrix4(arm).distanceTo(center)<.001&&
            new Vector3(0,-1,0).transformDirection(arm).dot(fingers)>.95)
          assert.ok(match>=0,kind+' '+anim+' at scale '+scale)
          sleeves.splice(match,1)
        }
      }
    }
  }finally{model.dispose()}
})
