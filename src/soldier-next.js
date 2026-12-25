// The next soldiers: the meshes of tools/*-blender.py, their baked atlases and the
// Universal Animation Library clips, drawn as instanced rigid parts. The musketeer
// and the pikener share the skeleton and the pose engine; each carries its own
// model, atlas, regiment colours and prop.
import {
  BufferAttribute, BufferGeometry, Color, CylinderGeometry, DynamicDrawUsage, Euler, Group, InstancedMesh, LatheGeometry, Matrix4,
  MeshStandardNodeMaterial, SRGBColorSpace, TextureLoader, Vector2, Vector3
} from 'three/webgpu';
import {attribute, mix, normalMap, smoothstep, step, texture, uv as texcoord, vec3} from 'three/tsl';
import musketeerUV from '../art/musketeer-painted-uv.json';
import musketeerModel from '../art/musketeer-next.json';
import grenadierUV from '../art/grenadier-painted-uv.json';
import grenadierModel from '../art/grenadier-next.json';
import jaegerModel from '../art/jaeger-next.json';
import musketeerMotion from '../art/musketeer-next-clips.json';
import jaegerUV from '../art/jaeger-painted-uv.json';
import veteranUV from '../art/veteran-painted-uv.json';
import veteranModel from '../art/veteran-next.json';
import pikenerMotion from '../art/pikener-next-clips.json';
import {createSkeleton, HAND_FRAME, unpack} from './skeleton.js';
import {FIST, MUZZLE, PIKE_TIP, makePoseOutput, makePoseState, poseSoldier} from './soldier-poses.js';
import {occupiedStance} from './combat-range.js';

const DETAIL_UV={musketeer:musketeerUV,jaeger:jaegerUV,veteran:veteranUV,grenadier:grenadierUV};
// Coat and facings are grey in the atlas and take the regiment colour here.
// The grey of the atlas is the lightest channel of the first regiment, so that
// regiment comes out exactly as sculpted. The musketeer's blue and ochre follow
// the approved 1640s reference.
const REGIMENTS={
  musketeer:[[0x354f94,0xc7953b],[0x8b4639,0x38475a]],
  grenadier:[[0x293f78,0xd4922b],[0x8b4639,0x38475a]],
  jaeger:[[0x35442b,0x42669b],[0x35442b,0x8b4639]],
  veteran:[[0x303955,0xc79240],[0x8b4639,0x38475a]]
};
const SKIRTS=['skirt_fl','skirt_fr','skirt_bl','skirt_br'];
// Static asset URLs so the bundler copies every atlas next to the code.
const ASSETS={
  musketeer:{model:musketeerModel,clips:musketeerMotion,prop:'musket',tip:MUZZLE,
    maps:{albedo:new URL('../art/musketeer-next-albedo.webp',import.meta.url),
      normal:new URL('../art/musketeer-next-normal.webp',import.meta.url),
      orm:new URL('../art/musketeer-next-orm.webp',import.meta.url)}},
  grenadier:{model:grenadierModel,clips:musketeerMotion,prop:'musket',tip:MUZZLE,
    maps:{albedo:new URL('../art/grenadier-next-albedo.webp',import.meta.url),
      normal:new URL('../art/grenadier-next-normal.webp',import.meta.url),
      orm:new URL('../art/grenadier-next-orm.webp',import.meta.url)}},
  jaeger:{model:jaegerModel,clips:musketeerMotion,prop:'musket',tip:MUZZLE,
    maps:{albedo:new URL('../art/jaeger-next-albedo.webp',import.meta.url),
      normal:new URL('../art/jaeger-next-normal.webp',import.meta.url),
      orm:new URL('../art/jaeger-next-orm.webp',import.meta.url)}},
  veteran:{model:veteranModel,clips:pikenerMotion,prop:'pike',tip:PIKE_TIP,
    maps:{albedo:new URL('../art/veteran-next-albedo.webp',import.meta.url),
      normal:new URL('../art/veteran-next-normal.webp',import.meta.url),
      orm:new URL('../art/veteran-next-orm.webp',import.meta.url)}}
};

const PAINTED={
  jaeger:{
    albedo:new URL('../art/jaeger-painted-albedo.webp',import.meta.url),
    normal:new URL('../art/jaeger-painted-normal.webp',import.meta.url),
    orm:new URL('../art/jaeger-painted-orm.webp',import.meta.url)
  },
  veteran:{
    albedo:new URL('../art/veteran-painted-albedo.webp',import.meta.url),
    normal:new URL('../art/veteran-painted-normal.webp',import.meta.url),
    orm:new URL('../art/veteran-painted-orm.webp',import.meta.url)
  },
  musketeer:{
    albedo:new URL('../art/musketeer-painted-albedo.webp',import.meta.url),
    normal:new URL('../art/musketeer-painted-normal.webp',import.meta.url),
    orm:new URL('../art/musketeer-painted-orm.webp',import.meta.url)
  },
  grenadier:{
    albedo:new URL('../art/grenadier-painted-albedo.webp',import.meta.url),
    normal:new URL('../art/grenadier-painted-normal.webp',import.meta.url),
    orm:new URL('../art/grenadier-painted-orm.webp',import.meta.url)
  }
};

function regiment(index, maps, kind, painted=false, field=false) {
  const dye=slot=>{
    const grey=Math.max(...['r','g','b'].map(c=>new Color(REGIMENTS[kind][0][slot])[c])), colour=new Color(REGIMENTS[kind][index][slot]);
    return vec3(colour.r/grey,colour.g/grey,colour.b/grey);
  };
  const colorUV=painted&&DETAIL_UV[kind]?texcoord(1):texcoord();
  const kindAttr=attribute('tint','float'), cloth=texture(maps.albedo,colorUV), surface=texture(maps.orm,texcoord());
  const m=new MeshStandardNodeMaterial();
  m.colorNode=cloth.rgb.mul(mix(mix(vec3(1,1,1),dye(0),step(.5,kindAttr).mul(step(kindAttr,1.5))),dye(1),step(1.5,kindAttr)));
  // Keep warm embroidery independent of the regiment dye.
  if(painted)m.colorNode=mix(m.colorNode,cloth.rgb,smoothstep(.035,.32,cloth.r.sub(cloth.b)));
  if(field){
    // Jaegers wear green in both armies. Only the facings identify the side.
    const teamCloth=kind==='jaeger'?step(1.5,kindAttr):step(.5,kindAttr).mul(step(kindAttr,1.5));
    const tint=index===0?vec3(.84,1.36,1.91):vec3(1.65,.94,.77);
    m.colorNode=m.colorNode.mul(mix(vec3(1.21,1.18,1.14),tint,teamCloth));
    m.emissiveNode=teamCloth.mul(index===0?vec3(.003,.016,.053):vec3(.061,.007,.004));
  }
  m.roughnessNode=surface.g;
  m.metalnessNode=surface.b;
  m.aoNode=surface.r;
  m.normalNode=normalMap(texture(maps.normal,texcoord()));
  return m;
}

function geometry(part,kind) {
  const count=part.count, p=unpack(part.p,Int16Array), n=unpack(part.n,Int8Array), texels=unpack(part.uv,Uint16Array),
    tints=unpack(part.tint,Uint8Array), index=unpack(part.i,Uint16Array);
  const g=new BufferGeometry(), position=new Float32Array(count*3), normal=new Float32Array(count*3),
    uv=new Float32Array(count*2), tint=new Float32Array(count);
  for(let i=0;i<count;i++){
    for(let c=0;c<3;c++){position[i*3+c]=p[i*3+c]/8192;normal[i*3+c]=n[i*3+c]/127}
    uv[i*2]=texels[i*2]/65535;uv[i*2+1]=texels[i*2+1]/65535;tint[i]=tints[i];
  }
  g.setAttribute('position',new BufferAttribute(position,3));
  g.setAttribute('normal',new BufferAttribute(normal,3));
  g.setAttribute('uv',new BufferAttribute(uv,2));
  if(DETAIL_UV[kind]){
    const extra=DETAIL_UV[kind][part.name];
    g.setAttribute('uv1',extra?new BufferAttribute(unpack(extra,Uint16Array),2,true):g.getAttribute('uv'));
  }
  g.setAttribute('tint',new BufferAttribute(tint,1));
  g.setIndex(new BufferAttribute(index,1));
  if(part.relaxed){
    // The open hand has the same topology and UVs. Store deltas so each
    // soldier in an instanced squad can close his fingers independently.
    const open=Float32Array.from(unpack(part.relaxed,Int16Array),v=>v/8192);
    const shape=new BufferGeometry();
    shape.setAttribute('position',new BufferAttribute(open,3));
    shape.setIndex(g.index);
    shape.computeVertexNormals();
    const normals=shape.attributes.normal.array;
    for(let i=0;i<open.length;i++){
      open[i]-=position[i];
      normals[i]-=normal[i];
    }
    g.morphTargetsRelative=true;
    g.morphAttributes.position=[shape.attributes.position];
    g.morphAttributes.normal=[shape.attributes.normal];
  }
  g.computeBoundingSphere();
  return g;
}

export async function loadSoldierNext(scene, kind='musketeer',capacity=24,field=false) {
  const asset=ASSETS[kind], skeleton=createSkeleton(asset.clips), group=new Group();
  group.name='Next'+kind[0].toUpperCase()+kind.slice(1)+'s';
  scene.add(group);
  const loader=new TextureLoader(), meshes=[];
  const maps={};
  for(const name of ['albedo','normal','orm']){
    const map=await loader.loadAsync(PAINTED[kind][name].href);
    map.anisotropy=8;
    if(name==='albedo')map.colorSpace=SRGBColorSpace;
    maps[name]=map;
  }
  const materials=REGIMENTS[kind].map((_,team)=>regiment(team,maps,kind,true,field));
  // Vertices are stored relative to the piece pivot in the bind pose; the skin
  // matrix of the piece's joint carries them into the posed body.
  const pieces=asset.model.parts.map(part=>({name:part.name, joint:part.joint, panel:SKIRTS.indexOf(part.name), meshes:[],
    pivot:new Matrix4().makeTranslation(...part.pivot), geometry:geometry(part,kind)}));
  const ridingKit=kind==='veteran'?pieces.filter(p=>['head','neck','yoke','plate_breast','doublet','hips'].includes(p.name)):[]
  const prop=pieces.find(piece=>piece.name===asset.prop);
  prop.joint=-1;
  // The scabbard hangs from its pivot towards its farthest vertex; the pose swings it there.
  const hanger=pieces.find(piece=>piece.name==='hanger'), hang=hanger?{at:new Vector3(...asset.model.parts.find(part=>part.name==='hanger').pivot)}:null;
  if(hang){
    const position=hanger.geometry.getAttribute('position'), probe=new Vector3();
    hang.length=0;
    for(let i=0;i<position.count;i++){
      probe.fromBufferAttribute(position,i);
      if(probe.lengthSq()>hang.length**2){hang.length=probe.length();hang.dir=probe.clone().normalize()}
    }
  }
  // The comparison uses the same rig and vertex buffers. Only the comparison needs the original maps.
  function pool(piece, team) {
    if(team>=2&&!materials[team]){
      if(!maps.original_albedo){
        for(const [name,url] of Object.entries(asset.maps)){
          const map=loader.load(url.href);
          map.anisotropy=8;
          if(name==='albedo')map.colorSpace=SRGBColorSpace;
          maps['original_'+name]=map;
        }
      }
      materials[team]=regiment(team-2,{albedo:maps.original_albedo,normal:maps.original_normal,orm:maps.original_orm},kind);
    }
    const mesh=new InstancedMesh(piece.geometry,materials[team],capacity);
    if(piece.geometry.morphAttributes.position){
      // Allocate at full capacity, before resetting the visible count.
      mesh.morphTargetInfluences=[0];
      mesh.setMorphAt(0,mesh);
    }
    mesh.name='next:'+piece.name+':'+team;
    mesh.count=0;mesh.visible=false;mesh.frustumCulled=false;
    mesh.castShadow=true;mesh.receiveShadow=true;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    group.add(mesh);meshes.push(mesh);
    return mesh;
  }
  // Socket and four-sided blade share the firelock's transform, including
  // the lean on a slope, the lunge, and the dropped weapon after a casualty.
  let blades
  if(kind==='musketeer'||kind==='grenadier'){
    const points=[[.014,-.054],[.024,-.05],[.024,.012],[.016,.018],[.018,.064],[.031,.094],[.013,.32],[0,.44]]
    const blade=new LatheGeometry(points.map(p=>new Vector2(...p)),4)
    blade.computeVertexNormals()
    blade.translate(...MUZZLE)
    blades=new InstancedMesh(blade,new MeshStandardNodeMaterial({color:0xedf6ff,roughness:.33,metalness:.48,flatShading:true}),capacity)
    blades.count=0;blades.visible=false;blades.frustumCulled=false;blades.castShadow=true
    blades.instanceMatrix.setUsage(DynamicDrawUsage)
    meshes.push(blades);group.add(blades)
  }
  function tool(name,geometry,color,metalness){
    const mesh=new InstancedMesh(geometry,new MeshStandardNodeMaterial({color,metalness,roughness:.51}),capacity)
    mesh.name=name
    mesh.count=0;mesh.visible=false;mesh.frustumCulled=false
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    group.add(mesh);meshes.push(mesh)
    return mesh
  }
  const rod=asset.prop==='musket'&&tool('ramrod',new LatheGeometry([
    [0,0],[.009,0],[.009,.89],[.016,.90],[.016,.98],[0,1]
  ].map(p=>new Vector2(...p)),7),0xa48961,.38)
  const paper=rod&&tool('cartridge',new CylinderGeometry(.014,.019,.115,7),0xf1ddaf,.03)
  const states=new Map(), output=makePoseOutput(skeleton.n), root=new Matrix4(), local=new Matrix4(), aim=new Matrix4();
  const euler=new Euler(), muzzle=new Vector3(), tilt=new Matrix4(), options={ground:null,kneel:false,hitAt:undefined,hang};
  let frame=0;
  return {
    // Prime every material and shadow variant while the loading screen is
    // still up. The first sync clears these counts before posing real units.
    prime(){
      for(const piece of pieces)for(const team of [0,1]){
        piece.meshes[team]??=pool(piece,team);
      }
      const hidden=new Matrix4().makeTranslation(0,-1000,0);
      for(const mesh of meshes){
        mesh.visible=true;mesh.count=1;mesh.setMatrixAt(0,hidden);mesh.instanceMatrix.needsUpdate=true;
      }
    },
    attach(target){if(group.parent!==target)target.add(group)},
    palmFor(id){return states.get(id)?.palm},
    muzzleFor(id){return states.get(id)?.muzzle},
    barrelFor(id){return states.get(id)?.barrel},
    // hits: Map of the game time a round last struck each soldier, for the flinch.
    sync(units,time,dt,groundY,hits,armour=[]) {
      frame++;
      for(const mesh of meshes)if(mesh.visible){mesh.count=0;mesh.visible=false}
      options.ground=groundY;
      let count=0;
      for(const unit of units){
        if(count===capacity)break;
        count++;
        let st=states.get(unit.id);
        if(!st){st=makePoseState(unit);st.muzzle=new Vector3();st.barrel=new Vector3();states.set(unit.id,st)}
        st.last=frame;
        options.kneel=occupiedStance(unit)==='kneel';
        options.hitAt=hits?.get(unit.id);
        poseSoldier(skeleton,st,unit,time,dt,output,options);
        root.makeRotationFromEuler(euler.set(0,st.yaw+output.body,0,'YXZ'));
        // A fallen body takes the slope of the ground it lies on.
        if(output.tilt.w<.99999)root.premultiply(tilt.makeRotationFromQuaternion(output.tilt));
        root.setPosition(unit.x,groundY(unit.x,unit.z)+output.lift,unit.z);
        if(unit.grenadeThrow&&time<unit.grenadeThrow.release){
          const hand=skeleton.index.hand_l;
          local.multiplyMatrices(output.world[hand],skeleton.inverse[hand]).multiply(HAND_FRAME[1]);
          local.copyPosition(output.world[hand]);
          st.palm??=new Vector3();
          st.palm.fromArray(FIST).applyMatrix4(local).applyMatrix4(root);
        }else st.palm=null;
        const slot=unit.team+(unit.painted===false?2:0);
        for(const piece of pieces){
          const mesh=piece.meshes[slot]??(piece.meshes[slot]=pool(piece,slot));
          if(piece===prop)local.copy(output.musket);
          else if(piece===hanger)local.multiplyMatrices(output.world[piece.joint],skeleton.inverse[piece.joint]).multiply(output.hanger).multiply(piece.pivot);
          else if(piece.panel<0)local.multiplyMatrices(output.world[piece.joint],skeleton.inverse[piece.joint]).multiply(piece.pivot);
          else local.multiplyMatrices(output.world[piece.joint],skeleton.inverse[piece.joint])
            .multiply(output.skirt[piece.panel]).multiply(piece.pivot);
          mesh.setMatrixAt(mesh.count,local.premultiply(root));
          if(mesh.morphTexture){
            mesh.morphTargetInfluences[0]=output.openHand;
            mesh.setMorphAt(mesh.count,mesh);
            mesh.morphTexture.needsUpdate=true;
          }
          mesh.count++;mesh.visible=true;
        }
        aim.multiplyMatrices(root,output.musket);
        st.muzzle.copy(muzzle.set(...asset.tip).applyMatrix4(aim));
        st.barrel.setFromMatrixColumn(aim,1).normalize()
        if(rod&&output.rod>0)rod.setMatrixAt(rod.count++,local.multiplyMatrices(root,output.ramrod))
        if(paper&&output.paper>0){
          local.multiplyMatrices(root,output.cartridge).scale(muzzle.setScalar(output.paper))
          paper.setMatrixAt(paper.count++,local)
        }
        if(blades&&unit.bayonet)blades.setMatrixAt(blades.count++,aim)
      }
      // Reiters share the pikemen's meshes, painted textures and draw calls.
      // Do not instance the infantry weapon, skirt or legs on horseback.
      for(const kit of armour)for(const piece of ridingKit){
        const mesh=piece.meshes[kit.team]??(piece.meshes[kit.team]=pool(piece,kit.team))
        if(mesh.count>=capacity)continue
        mesh.setMatrixAt(mesh.count++,piece.name==='head'?kit.head:local.multiplyMatrices(kit.chest,piece.pivot))
      }
      for(const [id,st] of states)if(st.last!==frame)states.delete(id);
      for(const mesh of meshes)if(mesh.count){mesh.visible=true;mesh.instanceMatrix.needsUpdate=true}
    },
    dispose() {
      group.removeFromParent();
      for(const mesh of [blades,rod,paper])if(mesh){mesh.geometry.dispose();mesh.material.dispose()}
      for(const piece of pieces)piece.geometry.dispose();
      for(const mesh of meshes)mesh.dispose();
      for(const material of materials)material?.dispose();
      for(const map of Object.values(maps))map.dispose();
      states.clear();
    }
  };
}
