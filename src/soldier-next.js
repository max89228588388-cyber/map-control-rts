// The next soldiers: the meshes of tools/*-blender.py, their baked atlases and the
// Universal Animation Library clips, drawn as instanced rigid parts. The musketeer
// and the pikener share the skeleton and the pose engine; each carries its own
// model, atlas, regiment colours and prop.
import {
  BufferAttribute, BufferGeometry, BoxGeometry, Color, CylinderGeometry, DynamicDrawUsage, Euler, Group, InstancedMesh, LatheGeometry, Matrix4,
  MeshStandardNodeMaterial, SRGBColorSpace, TextureLoader, Vector2, Vector3
} from 'three/webgpu';
import {attribute, mix, normalMap, smoothstep, step, texture, uv as texcoord, vec3} from 'three/tsl';
import grenadierG11 from '../art/g11-next.json';
import rangerE23 from '../art/e23-next.json';
import m12Model from '../art/m12-codex.json';
import musketeerUV from '../art/musketeer-painted-uv.json';
import musketeerModel from '../art/musketeer-next.json';
import jerkinModel from '../art/jerkin-next.json';
import jerkinUV from '../art/jerkin-painted-uv.json';
import grenadierUV from '../art/grenadier-painted-uv.json';
import grenadierModel from '../art/grenadier-next.json';
import jaegerModel from '../art/jaeger-next.json';
import musketeerMotion from '../art/musketeer-next-clips.json';
import jaegerUV from '../art/jaeger-painted-uv.json';
import veteranUV from '../art/veteran-painted-uv.json';
import veteranModel from '../art/veteran-next.json';
import pikenerMotion from '../art/pikener-next-clips.json';
import {createSkeleton, unpack} from './skeleton.js';
import {MUZZLE, RIFLE_MUZZLE, PIKE_TIP, makePoseOutput, makePoseState, poseSoldier, woodPhase} from './soldier-poses.js';
import {choppingAxe} from './ranger-axe.js';
import {fitUniform} from './infantry-fit.js';
import {occupiedStance} from './combat-range.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const DETAIL_UV={musketeer:musketeerUV,jaeger:jaegerUV,veteran:veteranUV,grenadier:grenadierUV,jerkin:jerkinUV};
// Coat and facings are grey in the atlas and take the regiment colour here.
// The grey of the atlas is the lightest channel of the first regiment, so that
// regiment comes out exactly as sculpted. The musketeer's blue and ochre follow
// the approved 1640s reference.
const REGIMENTS={
  g11:[[0x2d4586,0xc7953b],[0x8b4639,0x38475a]],
  e23:[[0x42669b,0x35442b],[0x8b4639,0x35442b]],
  m12:[[0x2d4586,0xc7953b],[0x8b4639,0x38475a]],
  musketeer:[[0x354f94,0xc7953b],[0x8b4639,0x38475a]],
  // The jerkin musketeer wears the regiment colour on his sleeves and cuffs; the buff leather
  // keeps its own colour in both armies.
  jerkin:[[0x2c4aa0,0xd6bd93],[0x8b4639,0x38475a]],
  grenadier:[[0x293f78,0xd4922b],[0x8b4639,0x38475a]],
  jaeger:[[0x35442b,0x42669b],[0x35442b,0x8b4639]],
  veteran:[[0x303955,0xc79240],[0x8b4639,0x38475a]]
};
const SKIRTS=['skirt_fl','skirt_fr','skirt_bl','skirt_br'];
// Static asset URLs so the bundler copies every atlas next to the code.
const ASSETS={
  g11:{model:grenadierG11,clips:musketeerMotion,prop:'musket',tip:MUZZLE,
    maps:{albedo:new URL('../art/g11-next-albedo.webp',import.meta.url),
      normal:new URL('../art/g11-next-normal.webp',import.meta.url),
      orm:new URL('../art/g11-next-orm.webp',import.meta.url)}},
  e23:{model:rangerE23,clips:musketeerMotion,prop:'musket',tip:RIFLE_MUZZLE,
    maps:{albedo:new URL('../art/e23-next-albedo.webp',import.meta.url),
      normal:new URL('../art/e23-next-normal.webp',import.meta.url),
      orm:new URL('../art/e23-next-orm.webp',import.meta.url)}},
  m12:{model:m12Model,clips:musketeerMotion,prop:'musket',tip:MUZZLE,
    maps:{albedo:new URL('../art/m12-codex-albedo.webp',import.meta.url),
      normal:new URL('../art/m12-codex-normal.webp',import.meta.url),
      orm:new URL('../art/m12-codex-orm.webp',import.meta.url)}},
  musketeer:{model:musketeerModel,clips:musketeerMotion,prop:'musket',tip:MUZZLE,
    maps:{albedo:new URL('../art/musketeer-next-albedo.webp',import.meta.url),
      normal:new URL('../art/musketeer-next-normal.webp',import.meta.url),
      orm:new URL('../art/musketeer-next-orm.webp',import.meta.url)}},
  jerkin:{model:jerkinModel,clips:musketeerMotion,prop:'musket',tip:MUZZLE,
    maps:{albedo:new URL('../art/jerkin-next-albedo.webp',import.meta.url),
      normal:new URL('../art/jerkin-next-normal.webp',import.meta.url),
      orm:new URL('../art/jerkin-next-orm.webp',import.meta.url)}},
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
  g11:ASSETS.g11.maps,e23:ASSETS.e23.maps,
  m12:{
    albedo:new URL('../art/m12-codex-painted-albedo.webp',import.meta.url),
    normal:new URL('../art/m12-codex-painted-normal.webp',import.meta.url),
    orm:new URL('../art/m12-codex-painted-orm.webp',import.meta.url)
  },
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
  jerkin:{
    albedo:new URL('../art/jerkin-painted-albedo.webp',import.meta.url),
    normal:new URL('../art/jerkin-painted-normal.webp',import.meta.url),
    orm:new URL('../art/jerkin-painted-orm.webp',import.meta.url)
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
  fitUniform(kind,part,position,normal)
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

export async function loadSoldierNext(scene, kind='musketeer',capacity=24,field=false,onOriginalLoaded) {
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
  // The cuirass is shared with riders. Keep their saddle fit intact
  // and reduce the depth of the plate and yoke only on foot soldiers.
  for(const part of ridingKit)if(part.name==='plate_breast'||part.name==='yoke'){
    part.mountedPivot=part.pivot
    part.pivot=part.pivot.clone().scale(new Vector3(.95,1,.91))
  }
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
          const map=loader.load(url.href,onOriginalLoaded);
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
  const musketeer=kind==='musketeer'||kind==='jerkin'||kind==='m12'
  if(musketeer||kind==='grenadier'||kind==='g11'){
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
  const spade=musketeer&&[
    tool('ash shaft',new CylinderGeometry(.026,.022,1.05,9).translate(0,.39,0),0xbc8746,.06),
    tool('spade',new LatheGeometry([[0,.78],[.042,.79],[.052,.85],[.139,.87],[.148,1.02],[.116,1.112],[0,1.15]]
      .map(p=>new Vector2(...p)),12).scale(1,1,.21),0x65717c,.48),
    tool('blade edge',new CylinderGeometry(.127,.144,.045,12).scale(1,1,.205).translate(0,1.09,0),0xb9bfc4,.56)
  ]
  const mallet=spade&&[
    tool('hammer shaft',new CylinderGeometry(.024,.021,.65,8).translate(0,.19,0),0x94633e,.06),
    tool('hammer head',new BoxGeometry(.105,.134,.255).translate(0,.47,0),0x535558,.51)
  ]
  const ranger=kind==='jaeger'||kind==='e23'
  const axe=ranger&&choppingAxe(tool)
  const maul=ranger&&[
    tool('maul haft',new CylinderGeometry(.026,.022,.67,8).translate(0,.19,0),0xab7542,.01),
    tool('oak maul',new CylinderGeometry(.096,.096,.27,9).rotateX(Math.PI/2).translate(0,.45,0),0x75472a,.02),
    tool('maul bands',mergeGeometries([-.095,.095].map(z=>new CylinderGeometry(.099,.099,.025,9).rotateX(Math.PI/2).translate(0,.45,z))),0x363c43,.47)
  ]
  const pole=[
    tool('pry pole',new CylinderGeometry(.041,.056,1.48,8).translate(0,-.16,0),0x91613c,.03),
    tool('cut point',new CylinderGeometry(.002,.042,.23,8).translate(0,.695,0),0xedcb8a,.01)
  ]
  const bundle=ranger&&[
    tool('bound poles',mergeGeometries([-.09,0,.09].map((x,i)=>new CylinderGeometry(.04,.05,1.67,8)
      .rotateZ(-x*.39).translate(x,i===1?.055:0,i===1?-.065:0))),0x916746,.01),
    tool('hewn points',mergeGeometries([-.09,0,.09].map((x,i)=>new CylinderGeometry(.001,.04,.24,7)
      .rotateZ(-x*.39).translate(x*1.37,.954+(i===1?.055:0),i===1?-.065:0))),0xf4d296,.01),
    tool('bindings',mergeGeometries([-.24,-.2,.27,.31].map(y=>new CylinderGeometry(.15,.15,.031,10)
      .scale(1,1,.62).translate(0,y,-.025))),0x56351e,.01)
  ]
  const kitTools=[...spade||[],...mallet||[],...axe||[],...maul||[],...pole,...bundle||[]]
  for(const m of kitTools)m.castShadow=true
  const chips=ranger&&tool('wood chips',mergeGeometries([
    new BoxGeometry(.072,.016,.023).rotateY(.6),
    new BoxGeometry(.022,.045,.016).translate(.083,.034,.047),
    new BoxGeometry(.036,.014,.019).translate(-.03,.088,.075)
  ]),0xffd58b,.01)
  const lash=new Matrix4().makeRotationZ(-.31).setPosition(-.045,1.22,-.268)
  const states=new Map(), output=makePoseOutput(skeleton.n), root=new Matrix4(), local=new Matrix4(), aim=new Matrix4();
  // The morion, gorget and breastplate use the same bind pose as the
  // musketeer. Send the animated spine and head to the existing pike rig.
  const armourPoses=[]
  const euler=new Euler(), muzzle=new Vector3(), tilt=new Matrix4(), options={model:kind,ground:null,kneel:false,hitAt:undefined,hang};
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
    armourPoses,
    attach(target){if(group.parent!==target)target.add(group)},
    muzzleFor(id){return states.get(id)?.muzzle},
    barrelFor(id){return states.get(id)?.barrel},
    // hits: Map of the game time a round last struck each soldier, for the flinch.
    sync(units,time,dt,groundY,hits,armour=[]) {
      frame++;
      armourPoses.length=0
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
        const slot=unit.team+(unit.painted===false?2:0);
        if(unit.heavy){
          const kit=st.kit??={team:unit.team,pose:Array.from({length:5},()=>new Matrix4())}
          for(let j=2;j<=6;j++)kit.pose[j-2].multiplyMatrices(root,output.world[j]).multiply(skeleton.inverse[j])
          armourPoses.push(kit)
        }
        const work=unit.anim==='dig'?spade:unit.anim==='install'?mallet:unit.anim==='chop'?axe:
          unit.anim==='stakes'?(unit.planting?pole:maul):unit.anim==='dismantle'?pole:null
        if(bundle&&unit.bundle&&unit.hp>0&&unit.anim!=='stakes'){
          const back=skeleton.index.spine_03
          local.multiplyMatrices(root,output.world[back]).multiply(skeleton.inverse[back]).multiply(lash)
          for(const m of bundle)m.setMatrixAt(m.count++,local)
        }
        for(const piece of pieces){
          if(unit.heavy&&['head','tunic','neck'].includes(piece.name))continue
          if(piece.name==='grenade'&&!output.grenadeVisible)continue
          if(piece.name==='hatchet'&&unit.anim==='chop')continue
          if(piece===prop&&(work||unit.station!=null&&unit.task!=='move'&&unit.hp>0))continue
          const mesh=piece.meshes[slot]??(piece.meshes[slot]=pool(piece,slot));
          if(piece===prop)local.copy(output.musket);
          else if(piece.name==='grenade')local.copy(output.grenade);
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
        if(work)for(const m of work)m.setMatrixAt(m.count++,aim)
        if(chips&&unit.anim==='chop'){
          // Release splinters at the axe's contact frame, in character space.
          const t=((woodPhase(st.seed,time,.74)+.17)%1)/.74
          const y=.64+1.43*t-4.9*t*t
          if(y>0){
            local.makeRotationFromEuler(euler.set(t*9,st.seed*5,t*15))
            local.setPosition(.04+(st.seed-.5)*2.7*t,y,.94-t*.89)
            chips.setMatrixAt(chips.count++,local.premultiply(root))
          }
        }
        st.muzzle.copy(muzzle.set(...asset.tip).applyMatrix4(aim));
        st.barrel.setFromMatrixColumn(aim,1).normalize()
        if(rod&&output.rod>0)rod.setMatrixAt(rod.count++,local.multiplyMatrices(root,output.ramrod))
        if(paper&&output.paper>0){
          local.multiplyMatrices(root,output.cartridge).scale(muzzle.setScalar(output.paper))
          paper.setMatrixAt(paper.count++,local)
        }
        if(blades&&unit.bayonet&&!work)blades.setMatrixAt(blades.count++,aim)
      }
      // Reiters share the pikemen's meshes, painted textures and draw calls.
      // Do not instance the infantry weapon, skirt or legs on horseback.
      for(const kit of armour)for(const piece of ridingKit){
        if(kit.pose&&piece.name==='hips')continue
        const mesh=piece.meshes[kit.team]??(piece.meshes[kit.team]=pool(piece,kit.team))
        if(mesh.count>=capacity)continue
        const transform=kit.pose?local.multiplyMatrices(kit.pose[piece.joint-2],piece.pivot):
          piece.name==='head'?kit.head:local.multiplyMatrices(kit.chest,piece.mountedPivot??piece.pivot)
        mesh.setMatrixAt(mesh.count++,transform)
      }
      for(const [id,st] of states)if(st.last!==frame)states.delete(id);
      for(const mesh of meshes)if(mesh.count){mesh.visible=true;mesh.instanceMatrix.needsUpdate=true}
    },
    dispose() {
      group.removeFromParent();
      for(const mesh of [blades,rod,paper,chips,...kitTools])if(mesh){mesh.geometry.dispose();mesh.material.dispose()}
      for(const piece of pieces)piece.geometry.dispose();
      for(const mesh of meshes)mesh.dispose();
      for(const material of materials)material?.dispose();
      for(const map of Object.values(maps))map.dispose();
      states.clear();
    }
  };
}
