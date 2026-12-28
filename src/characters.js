import {headdress,uniform as ridingCoat,sidearm,ridingMaterials} from './cavalry-model.js'
import {CAVALRY} from './control-rules.js'
import {addUV} from './cavalry-atlas.js'
import {waitingMotion,shinPitch,shoePitch} from './wounded-poses.js'
import {gunnerPart} from './gunner-model.js'
import {initialGait,advanceGait,runningStep} from './infantry-gait.js'
// Characters are sculpted here in metres. +Z is forward. Each section of the
// rig shares one instance buffer across every visible character wearing it.
import {
  BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Euler, Float32BufferAttribute,
  Group, InstancedMesh, Matrix4, MeshStandardNodeMaterial, Quaternion, Vector3,
  DataTexture, RepeatWrapping, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, TextureLoader
} from 'three/webgpu';
import {attribute, positionLocal, sin as shaderSin, vec3, uniform, texture} from 'three/tsl';

const { sin, cos, PI, sqrt, abs, atan2, exp, max, min } = Math;
const tau = PI * 2;
const colours = [
  { cloth: 0x1856ca, fold: 0x122e65, trim: 0xf3bd49, light: 0x428cff },
  { cloth: 0xc62133, fold: 0x620f21, trim: 0xffecc9, light: 0xff4940 }
];
const gilt = 0xd59d46, brass = 0x91622e, silver = 0xdde8ef, iron = 0x687987,
  mail = 0x344354, steel = 0xa2b4c3, hide = 0x633822, tan = 0xa26737, brown = 0x37221c,
  skin = 0xd6956e, hair = 0x5a321e, linen = 0xe6cf9d, wood = 0x945431;

// Shared pigment grain, weathering and woven linen. The UV coordinates
// are derived from bind-space vertices, so marks travel with the limb.
function makeMaterial(clock,worn=false) {
  const n = worn?512:256, bytes = new Uint8Array(n*n*4);
  const normals=worn?new Uint8Array(n*n*4):null;
  let seed = 133;
  for (let i=0;i<n*n;++i) {
    const x = (i%n)/n*tau, y = Math.floor(i/n)/n*tau;
    seed = Math.imul(seed,1664525)+1013904223>>>0;
    const grain = 36*(seed/4294967296-.5);
    const weave = 12*(sin(x*68+cos(y*7)) + sin(y*72+cos(x*4)))+6*sin(99*x+94*y);
    const wear = 13*cos(x*4+y*2+sin(x*9-y*5))+7*sin(y*13+2*cos(x*11));
    const broad=sin(x*7+y*11+sin(y*6)*1.9)*sin(x*11-y*4)
    const ribs=(i%n)%6, warp=(Math.floor(i/n))%6;
    const c=worn?min(255,max(106,219+grain*.74+weave*.64+wear*1.4+broad*20+(ribs<2?-7:2)+(warp<2?-5:1))):min(255,215+grain+weave+wear);
    bytes.set([c,c,c,255],i*4);
    if(normals)normals.set([128+10*sin(ribs*tau/6),128+12*sin(warp*tau/6),252,255],i*4);
  }
  const grain = new DataTexture(bytes,n,n);
  grain.wrapS=grain.wrapT=RepeatWrapping;
  grain.minFilter=LinearMipmapLinearFilter;
  grain.magFilter=LinearFilter;
  grain.anisotropy=4;
  grain.generateMipmaps=true;
  grain.needsUpdate=true;
  const m = new MeshStandardNodeMaterial({map:grain,color:new Color().setScalar(worn?1.02:1.16),vertexColors:true,side:DoubleSide});
  if(normals){
    const normal=new DataTexture(normals,n,n);
    normal.wrapS=normal.wrapT=RepeatWrapping;
    normal.minFilter=LinearMipmapLinearFilter;
    normal.magFilter=LinearFilter;
    normal.generateMipmaps=true;
    normal.needsUpdate=true;
    m.normalMap=normal;
    m.normalScale.set(.56,.56);
  }
  const surface=attribute('clothSurface','vec3');
  m.roughnessNode=surface.x;
  m.metalnessNode=surface.y;
  const ripple = shaderSin(positionLocal.y.mul(9).sub(clock.mul(5.2)).add(positionLocal.x.mul(4.3)))
    .mul(surface.z);
  m.positionNode=positionLocal.add(vec3(ripple.mul(.78),ripple.mul(.17),ripple));
  return m;
}
async function loadCavalryMaterial(){
  const loader=new TextureLoader()
  const maps=await Promise.all([
    new URL('../art/cavalry-painted-albedo.webp',import.meta.url),
    new URL('../art/cavalry-painted-normal.webp',import.meta.url),
    new URL('../art/cavalry-painted-orm.webp',import.meta.url)
  ].map(url=>loader.loadAsync(url.href)))
  const [map,normalMap,orm]=maps
  for(const texture of maps)texture.anisotropy=8
  map.colorSpace=SRGBColorSpace
  const material=new MeshStandardNodeMaterial({
    map,normalMap,aoMap:orm,roughnessMap:orm,metalnessMap:orm,
    roughness:1,metalness:1,vertexColors:true,side:DoubleSide
  })
  // A little bounced light keeps the livery legible beneath the forest canopy.
  material.emissiveNode=texture(map).rgb.mul(attribute('color','vec3')).mul(.075)
  material.normalScale.set(.64,.64)
  material.addEventListener('dispose',()=>maps.forEach(tex=>tex.dispose()))
  return material
}
const metallic = new Set([gilt,brass,silver,steel,iron,mail]);
const leather = new Set([brown,hide,tan,0x87462c,0x79422b,0x58402d]);
const cavalrySurfaces=new Map([
  ...ridingMaterials,[brass,'gold'],[gilt,'gold'],[silver,'steel'],[steel,'steel'],
  [iron,'steel'],[mail,'steel'],[skin,'skin'],[0xc7825c,'skin'],[0xd99872,'skin'],
  [hair,'mane'],[hide,'leather'],[brown,'leather'],[tan,'leather'],[0x6a4830,'leather'],
  [0x261d1a,'leather'],[0x2c2622,'leather'],[0x43332a,'mane'],[0x46332a,'mane'],
  [0xffe9a1,'gold'],[0xe2a035,'gold'],[0xdac6a0,'gold']
])
const fullColour=new Set(['blue','red','blueBraid','redBraid','hussar','cuirassier'])
const clampUV=x=>min(1,max(0,x))
class Sculpt {
  constructor(team, low, paint=null) {
    this.paint = paint;
    this.team = team;
    this.c = colours[team];
    this.low = low;
    this.p = []; this.i = []; this.rgb = []; this.surface = []; this.uv = [];
    this.col = new Color();
  }
  swatch(col){
    if(col===this.coat||col===this.muzzle||col===linen)return 'coat'
    if(col===this.mane)return 'mane'
    return cavalrySurfaces.get(col)??(col===this.c.trim?'gold':'wool')
  }
  vertex(colour, x, y, z, k = 1, tile, u, v) {
    this.p.push(x, y, z);
    if(this.paint){
      addUV(this.uv,tile,u,v)
      if(fullColour.has(tile))colour=0xffffff
      else k*=tile==='fur'||tile==='mane'?1.92:tile==='steel'||tile==='gold'?1.67:1.45
    }else{
      this.uv.push(x*2.7+z*.91,y*2.46+z*1.1);
      if (metallic.has(colour)) this.surface.push(colour===mail?.61:.345,colour===gilt?.36:.445,0);
      else this.surface.push(leather.has(colour)?.58:.849,0,0);
    }
    this.col.setHex(colour);
    this.rgb.push(this.col.r * k, this.col.g * k, this.col.b * k);
    return this.p.length / 3 - 1;
  }
  // Loft elliptical contours. Each row gives y, radii, z, x and occlusion.
  body(col, rings, sides = 10, folds = 0, warp = null, tile = null) {
    if(this.paint)tile??=this.swatch(col)
    const n = this.low ? max(4, Math.floor(sides * .58)) : sides;
    const start = this.p.length / 3;
    for (let j = 0; j < rings.length; ++j) {
      const [y, w, d = w, cz = 0, cx = 0, occlusion = 1] = rings[j];
      for (let i = 0; i < n; ++i) {
        const a = i / n * tau;
        const f = folds * (cos(7 * a + y * 4) + .55 * sin(a * 5 + y * 2));
        const p = [cx + sin(a) * w * (1 + f), y, cz + cos(a) * d * (1 + f),
          occlusion * (1 + .82 * f + .025 * cos(a * 3.2))];
        if (warp) warp(p, a, j);
        if(!this.paint){this.vertex(col,...p); continue}
        // Fold the swatch back along the hidden side of the ring. A face
        // or an embossed breastplate needs the full width across the front.
        let u=abs(1-2*i/n),v=1-j/(rings.length-1)
        if(tile==='breastplate')u=.5+.5*sin(a)
        if(tile==='hussar'||tile==='cuirassier'){
          u=clampUV(.5+p[0]/.192)
          v=clampUV((.19-y)/.17)
        }
        this.vertex(col,...p,tile,u,v)
      }
    }
    this.close(start, n, rings.length);
  }
  close(base, n, rows) {
    for (let j = 1; j < rows; ++j)
      for (let i = 0; i < n; ++i) {
        const a = base + (j - 1) * n + i, b = base + (j - 1) * n + (i + 1) % n;
        this.i.push(a, b, a + n, a + n, b, b + n);
      }
    const end = base + (rows - 1) * n;
    for (let j = 1; j < n - 1; ++j)
      this.i.push(base, base + j + 1, base + j, end, end + j, end + j + 1);
  }
  // Swept irregular cross-sections, e.g. manes, bridles and branches.
  tube(col, points, sides = 6, tile = null) {
    if(this.paint)tile??=this.swatch(col)
    const base = this.p.length / 3;
    const n = this.low ? max(3, Math.floor(sides * .6)) : sides;
    const d = new Vector3(), side = new Vector3(1, 0, 0), front = new Vector3();
    points.forEach(([x, y, z, w, h = w, shade = 1], j) => {
      const a = points[max(0, j - 1)], b = points[min(points.length - 1, j + 1)];
      d.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      if (abs(d.dot(side)) > .96) side.set(0, 1, 0);
      if (abs(d.dot(side)) > .96) side.set(0, 0, 1);
      front.crossVectors(side, d).normalize();
      side.crossVectors(d, front);
      for (let i = 0; i < n; ++i) {
        const u = sin(tau * i / n) * w, v = cos(tau * i / n) * h;
        // Brush coat hair along the spine. Tail and mane strands run from
        // root to tip. Mirror the pattern at the seam of each closed tube.
        const around=abs(1-2*i/n),along=j/(points.length-1)
        this.vertex(col, x + side.x * u + front.x * v, y + side.y * u + front.y * v,
          z + side.z * u + front.z * v, shade, tile,
          tile==='coat'?along:around,tile==='coat'?around:along);
      }
    });
    this.close(base, n, points.length);
  }
  patch(col, corners, tile = null) {
    const k = this.p.length / 3;
    if(this.paint)tile??=this.swatch(col)
    for (const [x,y,z,shade,u=.5,v=.5] of corners)this.vertex(col,x,y,z,shade,tile,u,v);
    for (let i = 2; i < corners.length; ++i) this.i.push(k, k + i - 1, k + i);
  }
  band(col, y, w, d, h, z = 0, x = 0) {
    this.body(col, [[y, w, d, z, x, .65], [y + h, w, d, z, x, 1.15]], 12);
  }
  stud(col, x, y, z, w, h = w, d = w) {
    this.body(col, [[y - h, .55*w, .48*d, z, x, .65], [y, w, d, z, x],
      [y + h, .45*w, .52*d, z, x, 1.1]], 7);
  }
  badge(point, size) {
    if (this.team) {
      for (const y of [-.35, .39]) for (const side of [-1, 1]) {
        const p = (a,b) => point(a * size * side, b * size);
        this.patch(this.c.trim,[p(0,y),p(.85,y-.51),p(.85,y-.18),p(0,y+.34)]);
      }
    } else {
      const pt = i => {
        const a = i * PI / 8, k = i % 2 ? .27 : i % 4 ? .64 : 1;
        return point(cos(a) * size * k, sin(a) * size * k);
      };
      for (let i = 0; i < 16; ++i)
        this.patch(i % 2 ? 0xffe9a1 : 0xe2a035, [point(0, 0), pt(i), pt(i + 1)]);
    }
  }
  finish(piece,role) {
    const g = new BufferGeometry();
    if (piece==='cape' || (piece==='prop' && role==='rider'))
      for (let i=0;i<this.p.length;i+=3)
        this.surface[i+2]=piece==='cape'?.074*this.p[i+1]**2:.158*max(0,-this.p[i]-.033);
    g.setAttribute('position', new Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.rgb, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    if(!this.paint)g.setAttribute('clothSurface',new Float32BufferAttribute(this.surface,3));
    g.setIndex(this.i);
    g.computeVertexNormals();
    return g;
  }
}

function sculptHead(s, role, bare=false) {
  const { low, c } = s;
  const soldier = role === 'guard' || role === 'rider';
  s.body(skin, [
    [-.02,.067,.067,0,0,.52], [.031,.07,.07,.012,0,.65],
    [.044,.06,.076,.044,0,.73], [.094,.086,.093,.028],
    [.15,.093,.108,.013,0,.82], [.217,.092,.102,.008,0,.72], [.256,.051,.056]
  ],s.paint?20:12,0,null,s.paint);
  if (!low) {
    for (const a of [-1,1]) {
      s.stud(0xc7825c,.091*a,.12,.01,.016,.027,.014);
      if(s.paint)continue // the mounted portrait already carries eyes and brows
      s.stud(0x291e1a,.038*a,.135,.115,.014,.006,.003);
      s.tube(brown, [[.016*a,.152,.122,.007],[.046*a,.153,.115,.008],[.072*a,.147,.097,.003]],4);
    }
    s.body(0xd99872,[[.096,.016,.019,.126,0,.72],[.111,.017,.021,.126],[.153,.008,.015,.11]],6);
    if(!s.paint||s.paint==='hussar'){
      s.body(hair, [[.014,.038,.045,.072,0,.62],[.043,.071,.061,.071],
        [.075,.084,.063,.061,0,.84],[.096,.088,.05,.05]],11,.055);
      s.tube(hair, [[-.069,.067,.108,.01],[-.038,.086,.124,.013],[0,.089,.129,.011],[.04,.086,.124,.013],[.069,.069,.104,.01]]);
    }
  }
  if(bare){
    s.body(hair,[[.063,.087,.061,-.048],[.132,.109,.09,-.028],[.213,.101,.104,-.019],[.243,.058,.067,-.013]],16,.03,
      (p,a)=>{if(cos(a)>.35)p[2]-=.052});
    return;
  }
  if (soldier) {
    if(!low) for(let j=0;j<12;j++){
      const a=j*tau/12
      s.stud(brass,.151*sin(a),.136+.041*cos(a),.166*cos(a)-.007,.0085)
    }
    // Layered coif and fluted sallet with a shadowed eye opening.
    s.body(mail, [[-.009,.128,.124,-.012,0,.56],[.033,.118,.123,-.008],[.128,.111,.111,-.009]],14,.025,
      (p,a,j) => {if (cos(a) > .3 && j > 0) p[2] -= .046;});
    s.body(steel, [[.106,.151,.166,-.009,0,.48],[.139,.148,.158,-.005,0,1.3],
      [.161,.126,.142],[.217,.118,.134,0,0,.79],[.257,.092,.11],[.292,.05,.058],[.31,.016,.021]],16,.014,
      (p,a,j) => { if (j < 3) p[1] += .041*cos(a); });
    s.body(gilt, [[.124,.153,.165,-.007,0,.62],[.137,.152,.164,-.006]],16,0,(p,a) => {p[1] += .041*cos(a);});
    s.tube(iron,[[0,.079,.153,.013],[0,.169,.158,.017],[0,.199,.134,.015],[0,.275,.093,.012],[0,.315,0,.011],[0,.261,-.11,.009]]);
    if (!low) {
      s.tube(silver,[[0,.085,.164,.004],[0,.166,.171,.005],[0,.204,.143,.005],[0,.279,.101,.006],[0,.322,0,.005]]);
      for (const a of [-1,1])
        s.tube(iron,[[.064*a,.04,.109,.019],[.097*a,.092,.08,.026],[.107*a,.157,.067,.016]]);
    }
    if (role === 'rider') {
      s.band(gilt,.286,.041,.046,.054);
      s.tube(c.cloth,[[0,.328,0,.027],[0,.412,-.037,.053,.065],[0,.431,-.184,.062,.083],[0,.369,-.296,.048,.077],[0,.241,-.38,.009,.012]],10);
      if (!low) s.tube(c.light,[[0,.348,.016,.01],[0,.465,-.024,.012],[0,.507,-.176,.012],[0,.451,-.286,.011],[0,.376,-.359,.004]]);
    }
  } else if (role === 'archer') {
    // The cowl is open at the face, gathered into a trailing liripipe behind.
    s.body(c.cloth,[[-.034,.159,.166,-.019,0,.68],[.018,.144,.139,-.016]],14,.045);
    s.body(c.cloth,[[.178,.127,.158],[.218,.133,.154],[.262,.113,.126,-.019],
      [.295,.086,.093,-.061],[.318,.023,.02,-.105]],16,.035,
      (p,a,j) => {if (j<2) p[1]+=.019*cos(a);});
    const side = (t,h) => {
      const a = .765+(tau-1.53)*t;
      return [(.141-.014*h)*sin(a), .005+.181*h, (.164+.01*h)*cos(a)-.014+.018*h, .74+.176*h+.07*sin(a*7)];
    };
    const n = low?7:15;
    for (let j=0;j<n;++j)
      s.patch(c.cloth,[side(j/n,0),side((j+1)/n,0),side((j+1)/n,1),side(j/n,1)]);
    for (const a of [-1,1]) s.tube(c.fold,[[a*.073,.008,.102,.016],[a*.092,.069,.118,.016],
      [a*.095,.156,.121,.015],[a*.092,.193,.114,.013],[a*.068,.197,.144,.011],[0,.197,.16,.009]]);
    s.tube(c.fold,[[0,.265,-.067,.05],[0,.272,-.159,.062],[0,.21,-.217,.032],[0,.116,-.224,.01]]);
  } else {
    s.body(hair,[[.012,.087,.078,-.042],[.083,.112,.097,-.027],[.196,.107,.116,-.014]],14,.06);
    // Stitched felt travelling hat, with a bright turned-up brim and ribbon.
    s.body(0xc89448, [[.16,.228,.221,-.018,0,.59],[.178,.228,.223,-.018],
      [.215,.144,.139],[.272,.124,.129],[.312,.082,.099,-.003],[.335,.027,.032,-.011]],18,.018,
        (p,a,j) => {if (j < 2) p[1] += .016*sin(a*2+.45)+.036*cos(a);});
    s.body(c.cloth,[[.21,.154,.15],[.256,.14,.146]],16);
    if (!low){
      s.band(gilt,.248,.142,.149,.009)
      for(let i=0;i<19;i++){
        const a=tau*i/19
        s.stud(linen,.211*sin(a),.188+.016*sin(a*2+.45)+.036*cos(a),.206*cos(a)-.018,.007,.004,.007)
      }
    }
  }
}

function sculptSkirt(s,role) {
  const {c}=s;
  const wave = (p,a) => {p[1]+=.013*cos(3*a);};
  s.body(role==='guard'?mail:c.fold,[[-.207,.235,.215,.01,0,.46],[-.167,.233,.208,.007,0,.79],[.026,.196,.152]],16,.032,wave);
  s.body(c.cloth,[[-.153,.249,.225,.009,0,.85],[-.07,.229,.191],[.042,.19,.16],[.09,.161,.132]],18,.044,wave);
  if (!s.low)
    s.body(c.trim,[[-.143,.256,.231,.009],[-.121,.252,.225,.009]],18,.041,wave);
  if (role==='worker') {
    s.body(0x71412a,[[-.215,.127,.045,.211,0,.51],[-.147,.143,.049,.204],[.044,.126,.049,.147]],9,.025);
  }
}
function sculptChest(s, role) {
  const { c, low } = s, worker = role === 'worker', archer = role === 'archer';
  const armored = !worker && !archer;
  s.body(c.cloth,[[-.05,.188,.161,0,0,.57],[.077,.161,.136],[.146,.174,.149],
    [.251,.188,.153,.007],[.376,.23,.166,.01],[.46,.236,.153,0,0,.84],
    [.527,.19,.124,0,0,.75],[.563,.108,.11,0,0,.64]],16,.031);
  if (armored) {
    s.body(iron,[[.444,.244,.161],[.48,.252,.166,0,0,1.4],[.555,.194,.151,0,0,.72],[.58,.13,.117]],16);
    s.body(steel,[[.456,.246,.17],[.478,.248,.173],[.531,.212,.162],[.579,.132,.122]],16);
    s.band(gilt,.56,.166,.15,.014);
    s.badge((x,y) => [x,.315+y,.19+y*.08-x*x],.101);
    if(!low) for(const side of [-1,1]){
      s.tube(c.trim,[[side*.118,.14,.118,.008],[side*.151,.31,.131,.009],[side*.184,.43,.115,.008]],5)
      for(let j=0;j<4;j++)s.stud(brass,side*.116,.494,.137-j*.063,.011)
    }
  } else {
    s.body(worker ? linen : c.fold,[[.459,.254,.186],[.49,.246,.18],[.547,.143,.126],[.575,.098,.109]],16,.021);
    s.body(c.cloth,[[.485,.254,.19],[.519,.251,.183],[.558,.181,.159],[.578,.122,.136]],16,.023,
      (p,a) => {p[1]-=.024*abs(cos(a));});
  }
  s.band(brown,.06,.193,.162,.076);
  s.band(hide,.072,.195,.164,.052);
  s.stud(gilt,0,.096,.168,.044,.035,.01);
  if (!low) {
    s.stud(brown,0,.096,.176,.027,.019,.008);
    for (let i=0;i<5;i++) {
      const a = .66 + i*1.05;
      s.stud(gilt,.195*sin(a),.101,.164*cos(a),.009);
    }
  }
  s.body(hide,[[-.044,.059,.046,-.024,.2,.57],[-.012,.066,.059,-.023,.2],
    [.076,.062,.05,-.023,.194],[.098,.041,.035,-.019,.18]],8);
  if (worker || archer) {
    for (const a of worker ? [-1,1] : [1]) {
      const below = worker ? a*.113 : -.127;
      const pts = [[below,.112,.144,.022],[a*(worker?.103:.064),.267,.177,.024],[a*.12,.391,.172,.025],[a*.152,.52,.162,.026],[a*.146,.583,.024,.024],
        [a*.147,.513,-.099,.028],[a*.112,.317,-.145,.027],[below,.106,-.124,.023]];
      s.tube(hide,pts);
      if (!low) s.stud(gilt,.12*a,.408,.182,.014);
    }
    if (worker) {
      s.body(0x815133,[[.126,.122,.032,.141],[.181,.119,.039,.135],[.337,.128,.034,.156]],12,.019);
      // A leather satchel and rolled blanket read even at the strategic zoom.
      s.body(hide,[[.11,.155,.066,-.19,0,.54],[.156,.171,.088,-.192],[.341,.156,.078,-.18],[.379,.129,.059,-.179]],10);
      s.tube(c.fold,[[-.184,.392,-.201,.055],[-.151,.391,-.199,.078],[.146,.395,-.198,.078],[.185,.395,-.198,.06]],9);
      if (!low) for (const a of [-1,1])
        s.tube(tan,[[a*.093,.395,-.198,.083],[a*.12,.395,-.198,.083]],9);
    } else {
      s.tube(hide,[[.128,.053,-.156,.061],[.084,.178,-.192,.076],[-.156,.543,-.184,.089]],10);
      s.tube(gilt,[[-.137,.512,-.185,.091],[-.159,.545,-.184,.094]],10);
      for (let i=0;i<(low ? 3 : 7);++i) {
        const x = -.16+sin(i*2.7)*.053, z = -.192+cos(i*2.7)*.045, h = .696+.05*sin(i*1.2);
        s.tube(wood,[[x,.512,z,.009],[x-.107,h,z,.008]],4);
        s.tube(i%3 ? linen : c.light,[[x-.069,h-.082,z,.009],[x-.104,h-.022,z,.022],[x-.113,h,z,.019]],4);
      }
    }
  }
}

function sculptCape(s, role) {
  const length = role === 'archer' ? .42 : role === 'rider' ? .78 : .89;
  function point(u,v,offset = 0) {
    const ripple = sin(u*10+v*1.3);
    return [u*(.21+v*.083),-length*v + .065*u*u*v, -.079 - .19*v - .04*sin(v*PI) + .069*u*u + .016*ripple + offset, .86+.16*ripple];
  }
  const n = s.low ? 6 : 16;
  const steps = s.low ? [0,.5,.92,1] : [0,.17,.4,.7,.9,.946,1];
  for (let j = 1; j < steps.length; ++j) for (let i=0;i<n;++i) {
    const l=2*i/n-1,r=l+2/n,a=steps[j-1],b=steps[j];
    const colour = j === steps.length-1 ? s.c.trim : i===0 || i===n-1 ? s.c.fold : s.c.cloth;
    s.patch(colour,[point(l,a),point(r,a),point(r,b),point(l,b)]);
  }
  if (role !== 'archer')
    s.badge((x,y) => point(x/.25,.49-y/length,-.045), .15);
}

function sculptLeg(s, piece, armored) {
  if (piece === 'thigh') {
    s.body(armored ? mail : 0x6a4830, [
      [-.455,.072,.077,0,0,.71],[-.356,.084,.093,.003],[-.217,.108,.107,.005],
      [-.086,.108,.123,-.008,0,.81],[.037,.09,.102,-.007,0,.6]
    ],10,.03);
    if (armored) {
      s.body(iron,[[-.38,.096,.103],[-.34,.1,.108],[-.147,.118,.123]],10);
      s.band(brass,-.355,.105,.111,.019);
    }
  } else if (piece === 'shin') {
    s.body(armored ? iron : hide,[[-.458,.069,.083,0,0,.63],[-.36,.063,.071],
      [-.265,.07,.084,-.014],[-.156,.084,.098,-.021],[-.079,.078,.084,-.007],[.012,.07,.082]],10,.021);
    s.band(armored ? steel : brown,-.131,.091,.103,.071,-.014);
    if (armored) {
      s.body(steel,[[-.08,.088,.09,.008,0,.63],[.001,.099,.107,.009],[.074,.089,.092,.008]],10);
      if (!s.low) s.band(gilt,-.073,.089,.095,.013,.008);
    }
    if (!s.low) s.band(brown,-.39,.071,.089,.03);
  } else {
    s.body(brown,[[-.092,.078,.157,.058,0,.39],[-.062,.081,.159,.059],
      [-.022,.076,.148,.053],[.035,.068,.092,.007],[.061,.064,.077]],10);
    if (armored) s.body(iron,[[-.056,.081,.115,.104,0,.59],[-.026,.082,.114,.11],
      [.006,.067,.088,.072]],10);
  }
}

function sculptArm(s, piece, role) {
  const worker = role === 'worker', plate = role === 'guard' || role === 'rider';
  if (piece === 'upper') {
    s.body(worker ? linen : plate ? mail : s.c.cloth,[[-.344,.059,.058,0,0,.64],[-.255,.072,.071],
      [-.193,.082,.08],[-.104,.088,.086],[.011,.092,.095],[.068,.064,.061,0,0,.7]],10,.045);
    if (plate) {
      s.body(steel,[[-.182,.096,.096,0,0,.61],[-.105,.112,.112],[-.078,.12,.12],
        [.012,.125,.125],[.077,.091,.096],[.091,.055,.064]],12,.017);
      s.band(gilt,-.122,.113,.113,.023);
      if (!s.low) {
        s.band(brass,-.182,.097,.097,.018);
        s.band(silver,-.066,.123,.123,.015);
      }
    } else {
      s.band(worker ? 0xf0dbaf : hide,-.291,.08,.08,.072);
    }
  } else if (piece === 'lower') {
    s.body(worker ? skin : plate ? steel : hide,[[-.31,.044,.05],[-.25,.049,.051],
      [-.131,.064,.064],[-.059,.064,.066],[.027,.058,.061,0,0,.61]],10);
    if (plate) s.band(iron,-.071,.074,.074,.077);
    s.band(worker ? hide : plate ? gilt : tan,-.269,.056,.059,.035);
  } else {
    s.body(worker ? skin : brown,[[-.081,.04,.05,-.002,0,.56],[-.037,.061,.071],
      [.035,.06,.066],[.069,.043,.053]],8);
    if (!s.low) s.stud(worker ? skin : hide,.036,.015,.045,.028,.044,.026);
  }
}

// Convex heater shield, gold lip, recessed field and faction badge.
function sculptShield(s) {
  s.tube(hide,[[0,-.139,.147,.019],[0,-.071,.009,.032],[0,.082,.009,.032],[0,.143,.147,.019]]);
  const n = s.low ? 8 : 14;
  function edge(u, v, inset) {
    const k = .99 - inset;
    const x = u * .307 * k * (1 - .25 * v**3);
    return [x, (.392 - .075 * abs(u) - v*(.84-.35*u*u)) * k,
      .16 - .99*x*x - .012*v + inset*.105];
  }
  const fill = (col,inset) => {
    for (let j = 0;j<4;++j) for (let i=0;i<n;++i) {
      const l = 2*i/n - 1, r = l + 2/n;
      s.patch(col,[edge(l,j/4,inset),edge(l,(j+1)/4,inset),edge(r,(j+1)/4,inset),edge(r,j/4,inset)]);
    }
  };
  fill(gilt,0); fill(s.c.cloth,.085);
  s.badge((x,y) => [x,y+.032,.186-.91*x*x],.211);
  if (!s.low) {
    for (let j=0;j<=4;++j) for (const a of [-1,1]) {
      const [x,y,z] = edge(a,j/4,.049);
      s.stud(silver,x,y,z+.004,.012);
    }
    s.stud(gilt,0,.032,.186,.049,.049,.022);
    s.stud(silver,0,.032,.205,.024,.024,.017);
  }
}

function sculptProp(s, role) {
  if (role === 'worker') {
    s.body(wood,[[-.237,.025],[.375,.021]],7);
    s.tube(0x87512c,[[-.166,.344,0,.072],[-.126,.344,0,.084],[.104,.344,0,.084],[.152,.344,0,.069]],8);
    for (const a of [-1,1])
      s.tube(iron,[[a*.097,.344,0,.086],[a*.133,.344,0,.086]],8);
  } else if (role === 'archer') {
    const curve = [[0,-.799,-.247,.01],[0,-.692,-.242,.015],[0,-.487,-.097,.018],
      [0,-.258,-.019,.021],[0,0,0,.018],[0,.258,-.019,.021],[0,.487,-.097,.018],
      [0,.692,-.242,.015],[0,.799,-.247,.01]];
    s.tube(wood,curve,7);
    s.band(hide,-.121,.026,.025,.242);
    for (const a of [-1,1]) s.band(gilt,.103*a-.01,.029,.028,.025);
  } else if (role === 'guard') {
    s.body(hide,[[-.189,.022],[.11,.023]],8);
    s.stud(gilt,0,-.191,0,.039,.037,.039);
    s.tube(gilt,[[-.143,.084,0,.016],[-.077,.118,0,.021],[0,.125,0,.032],[.074,.119,0,.022],[.144,.084,0,.016]],7);
    s.body(silver,[[.128,.054,.017],[.208,.049,.016],[.773,.031,.013],[.906,.001,.001]],4);
    s.patch(iron,[[0,.163,.019],[.017,.19,.015],[0,.754,.015],[-.018,.19,.015]]);
  } else {
    s.body(wood,[[-.675,.027],[-.076,.038],[.153,.038],[.3,.056],[.506,.036],[2.12,.019]],8);
    s.body(gilt,[[.196,.08],[.219,.079],[.289,.056]],10);
    s.body(silver,[[2.04,.026,.021],[2.12,.067,.037],[2.373,.003,.001]],6);
    s.band(gilt,2.046,.044,.032,.04);
    // Forked guidon.
    for (const a of [-1,1]) {
      s.patch(s.c.cloth,[[0,1.82,.006],[0,1.82+.151*a,0],[-.38,1.83+a*.116,-.113],[-.36,1.83,-.116]]);
      s.patch(s.c.cloth,[[-.36,1.83,-.116],[-.38,1.83+a*.116,-.113],[-.65,1.75+a*.119,-.083]]);
    }
    s.badge((x,y) => [x-.168,y+1.822,.30*(x-.168)+.009],.113);
  }
}

function sculptHorse(s, piece, style) {
  const { c, low } = s;
  const bay = s.team === 0;
  const coat = style==='cuirassier'?0x3d302d:style==='reiter'?0x885335:bay?0x874325:0xb9a797, muzzle = bay ? 0x4c3025 : 0x68594d;
  const mane = bay ? 0x2d1f1b : 0x453531;
  if(s.paint)Object.assign(s,{coat,muzzle,mane})
  if (piece === 'barrel') {
    // Back, shoulder girdle, deep barrel and rounded haunches.
    s.tube(coat,[
      [0,.063,-1.03,.095,.123,.68],[0,.055,-.961,.239,.242,.81],
      [0,.047,-.84,.313,.337],[0,.027,-.651,.348,.383],
      [0,.003,-.45,.318,.365],[0,-.041,-.242,.316,.373],
      [0,-.066,.007,.36,.404],[0,-.045,.289,.369,.412],
      [0,.012,.494,.346,.413],[0,.016,.661,.324,.361],
      [0,.013,.786,.222,.266],[0,.023,.852,.075,.102]
    ],16);
    for (const a of [-1,1]) {
      s.tube(coat,[[.217*a,-.352,.492,.109,.114,.73],[.213*a,-.184,.535,.146,.204],
        [.189*a,.033,.576,.156,.208],[.154*a,.24,.566,.142,.152]],10);
      s.tube(coat,[[.195*a,-.352,-.64,.123,.161,.63],[.191*a,-.189,-.696,.173,.241],
        [.17*a,.051,-.71,.19,.227],[.122*a,.269,-.625,.163,.189]],12);
      if(style==='remount')continue
      // Caparison cut over the flanks, hem follows the stride.
      const cloth = (u,v,offset=0) => {
        const x = .397 + .011*cos(u*21+v*1.1) - .25*(1-v)**10 + .017*sin(PI*u)-.039*(1-u)**6;
        return [(x+offset)*a, .409 - v*((style?.61:.799)+.137*sin(PI*u)-.062*cos(u*4*PI))-.013*(1-u)**6,
          -.907 + u*1.481 + v*(.087-.254*u) + .061*(1-v)**2, .92+.082*sin(u*30+v),u,v];
      };
      const n = low ? 6 : 14;
      const levels = [0,.076,.24,.55,.88,.954,1];
      const ridge = u => [0,.452-.044*(1-u)**6,cloth(u,0)[2],1,u,1];
      for (let i=0;i<n;++i) {
        const l=i/n,r=(i+1)/n;
        const quad=[cloth(l,0),ridge(l),ridge(r),cloth(r,0)];
        s.patch(!i?c.trim:c.fold,a===1?quad:quad.reverse());
      }
      for (let i=0;i<n;++i) for (let j=1;j<levels.length;++j) {
        const l = i/n, r = l+1/n, u = levels[j-1], v = levels[j];
        const col = j===6 ? c.trim : j===5 || !i || i===n-1 ? c.fold : c.cloth;
        const quad = [cloth(l,u),cloth(r,u),cloth(r,v),cloth(l,v)];
        s.patch(col,a===-1?quad.reverse():quad,s.team?'red':'blue');
      }
      s.badge((x,y) => cloth(.215+x/1.26,(s.paint?.46:.58)-y/.87,.035),s.paint?.135:.176);
      if (!low) {
        s.tube(hide,[[a*.204,.355,-.213,.043],[a*.375,.142,-.16,.037],[a*.436,-.12,-.081,.034],[a*.46,-.176,-.032,.033]]);
        s.tube(gilt,[[a*.402,-.19,-.008,.016],[a*.413,-.272,.011,.016],[a*.509,-.274,.011,.016],[a*.523,-.135,-.013,.016],[a*.46,-.166,-.032,.016]]);
      }
      s.tube(hide,[[.012*a,-.074,.914,.036],[.237*a,-.019,.854,.043],[.39*a,.043,.702,.046],[.424*a,.091,.463,.041],[.349*a,.224,.267,.04]]);
      s.tube(c.cloth,[[.012*a,-.096,.885,.079],[.201*a,-.041,.846,.083],[.352*a,.016,.715,.074],[.391*a,.084,.524,.071],[.312*a,.217,.34,.068]],6,s.team?'redBraid':'blueBraid');
    }
    if(style==='remount')return
    s.stud(gilt,0,-.083,.954,.094,.1,.041);
    s.stud(c.cloth,0,-.083,.989,.048,.052,.026);
    s.body(c.fold,[[.19,.342,.473,-.083,0,.7],[.33,.291,.447,-.088],[.386,.226,.399,-.083]],14);
    s.tube(hide,[[0,.451,-.413,.219,.069],[0,.418,-.356,.256,.11],[0,.371,-.168,.238,.063],
      [0,.375,.073,.236,.065],[0,.43,.183,.212,.08],[0,.472,.2,.173,.066]],12);
    if (!low) s.tube(gilt,[[0,.492,-.401,.221,.038],[0,.476,-.362,.226,.04]],10);
  } else if (piece === 'neck') {
    s.tube(coat,[[0,-.129,-.128,.237,.259],[0,.044,-.061,.274,.32],
      [0,.242,.06,.237,.287],[0,.451,.202,.193,.259],[0,.591,.336,.152,.227],
      [0,.645,.488,.134,.18],[0,.595,.573,.118,.145]],14);
    s.tube(mane,[[0,.124,-.346,.028,.03],[0,.248,-.285,.085,.077],[0,.476,-.139,.101,.092],
      [0,.654,.044,.087,.082],[0,.758,.218,.087,.087],[0,.798,.394,.071,.074],[0,.757,.513,.05,.052]],10);
    if (!low) for (let i=0; i<10; ++i) {
      const t = i/10, y = .323+.482*sin(t*1.63), z = -.242+.739*t;
      s.tube(i%3 ? mane : 0x43332a,[[0,y,z,.048],[-.096,y-.084,z-.025,.056,.067],
        [-.17+.067*t,y-.194,z-.04,.038],[-.211+.063*t,y-.261,z-.029,.009]],6);
    }
    // A long wedge-shaped bridge leads into the broad muzzle.
    s.tube(coat,[[0,.634,.344,.102,.136],[0,.598,.438,.164,.194],
      [0,.557,.558,.17,.227],[0,.506,.663,.143,.184],
      [0,.414,.746,.127,.144],[0,.308,.864,.11,.122],[0,.262,.931,.103,.096]],14);
    s.tube(muzzle,[[0,.325,.85,.118,.114],[0,.271,.932,.123,.128],
      [0,.228,.994,.106,.114],[0,.212,1.027,.073,.08]],10);
    for (const a of [-1,1]) {
      s.tube(coat,[[.078*a,.716,.487,.043],[.103*a,.803,.486,.054,.049],
        [.122*a,.879,.49,.032,.038],[.129*a,.936,.498,.003]],7);
      s.stud(0x261d1a,.148*a,.591,.665,.023,.028,.033);
      s.stud(0x261d1a,.087*a,.284,.996,.023,.021,.027);
      s.tube(hide,[[a*.086,.779,.453,.023],[a*.16,.608,.514,.025],
        [a*.176,.495,.593,.023],[a*.127,.251,.868,.019]]);
      s.tube(hide,[[a*.081,.735,.632,.019],[a*.158,.642,.582,.023],[a*.167,.547,.527,.021]]);
      s.stud(gilt,.17*a,.542,.544,.033);
      s.stud(gilt,.129*a,.259,.861,.031);
      if (!low) s.stud(0xdac6a0,.165*a,.6,.678,.006);
    }
    s.tube(hide,[[-.128,.282,.851,.024],[-.113,.354,.905,.025],[0,.419,.963,.024],[.113,.354,.905,.025],[.128,.282,.851,.024]]);
    s.tube(linen,[[0,.727,.632,.048],[0,.612,.781,.029],[0,.408,.937,.01]]);
    s.tube(mane,[[0,.795,.424,.066],[0,.795,.596,.059],[.028,.727,.679,.033],[.04,.659,.733,.006]]);
  } else if (piece === 'tail') {
    s.tube(mane,[[0,.021,.017,.068],[0,-.061,-.171,.089,.092],
      [0,-.306,-.227,.113],[0,-.66,-.274,.101],[.041,-.87,-.295,.064],[.063,-.98,-.31,.011]],10);
    if (!low) for (const a of [-1,1])
      s.tube(0x46332a,[[0,0,0,.041],[.079*a,-.235,-.188,.044],[.108*a,-.548,-.249,.026],[.09*a,-.882,-.323,.007]]);
  } else if (piece === 'upperF') {
    s.body(coat,[[-.562,.067,.077,0,0,.75],[-.427,.081,.099],[-.197,.121,.137,-.047],[0,.136,.152,-.019],[.134,.129,.15]],10);
  } else if (piece === 'upperB') {
    s.body(coat,[[-.574,.074,.089],[-.432,.087,.103,.043],[-.231,.129,.158,.138],
      [-.052,.168,.201,.041],[.157,.159,.179]],10);
  } else if (piece === 'cannon') {
    s.body(muzzle,[[-.506,.065,.081],[-.453,.06,.073],[-.219,.053,.063],[-.09,.061,.071],[0,.082,.084],[.074,.068,.07]],9);
    s.band(linen,-.437,.067,.075,.119);
  } else if (piece === 'hoof') {
    s.body(0x2c2622,[[-.137,.096,.128,.052,0,.58],[-.11,.1,.126,.048],[-.039,.078,.099,.026],[.026,.061,.083]],9);
  }
}

function crewPart(s,piece){
  const vest=0x87462c,edge=0x512b21,blue=0x304569,cloth=0x393535
  if(piece==='head'){
    sculptHead(s,'archer',true)
    // Soft russet cap slumped to one side, with a rolled brim.
    s.body(0x993f26,[[.186,.104,.113],[.211,.146,.132,0,-.018],
      [.242,.159,.139,-.009,-.031],[.272,.143,.119,-.014,-.018],[.301,.092,.084,-.016,.018],[.312,.04,.047,-.016,.036]],
      18,.046,(v,a)=>{v[1]+=.019*sin(a)})
    s.body(0x74331f,[[.173,.103,.111],[.184,.121,.126],[.208,.122,.125],[.216,.109,.116]],
      16,.018,(v,a)=>{v[1]+=.021*sin(a)})
    s.body(0x452d22,[[-.011,.036,.038,.074],[.021,.069,.059,.068],[.056,.083,.065,.061],[.081,.086,.046,.051]],14,.07)
    return
  }
  if(piece==='chest'){
    s.body(vest,[[-.018,.181,.147],[.092,.17,.145],[.25,.19,.155],[.381,.228,.164],
      [.46,.231,.149],[.515,.178,.113],[.548,.105,.094]],16,.022)
    s.body(linen,[[.5,.108,.106],[.562,.102,.097],[.587,.081,.078]],12)
    for(const d of [-1,1]){
      s.tube(edge,[[0,.371,.166,.009],[d*.091,.515,.104,.012],[d*.105,.541,.031,.013]],6)
      s.tube(linen,[[0,.39,.165,.007],[d*.069,.517,.115,.009],[d*.085,.555,.063,.008]],6)
      if(!s.low)s.tube(0xb27144,[[d*.119,0,.111,.004],[d*.129,.253,.119,.005],[d*.179,.458,.103,.006]],5)
    }
    s.tube(edge,[[0,0,.15,.007],[0,.26,.16,.007],[0,.38,.168,.007]],5)
    for(let i=0;i<5;i++){
      const y=.038+i*.081,z=.15+i*.004
      s.tube(0xb67d49,[[-.05,y,z,.006],[0,y,z+.007,.008],[.05,y,z,.006]],5)
      s.stud(brass,0,y,z+.012,.014,.014,.009)
    }
  }else if(piece==='skirt'){
    s.body(vest,[[-.132,.251,.205,.018],[-.113,.249,.204,.017],[.012,.208,.166,.009],[.045,.177,.149]],16,.033,
      (v,a,j)=>{if(j<2)v[1]+=.04*Math.max(0,cos(a))**22})
    s.band(edge,.038,.184,.154,.011)
  }else if(piece==='upper'){
    s.body(blue,[[-.332,.072,.073],[-.28,.101,.101],[-.249,.088,.093],[-.21,.104,.102],
      [-.107,.087,.086],[.004,.096,.097],[.058,.064,.066]],12,.065)
    s.band(0x233351,-.305,.094,.096,.054)
  }else if(piece==='lower'){
    s.body(skin,[[-.31,.043,.049],[-.22,.05,.055],[-.091,.068,.067],[.027,.059,.062]],10)
  }else if(piece==='thigh'){
    s.body(cloth,[[-.469,.073,.078],[-.421,.091,.096],[-.392,.087,.094],[-.359,.106,.11],
      [-.208,.112,.115],[-.103,.096,.104],[-.052,.079,.09],[.023,.059,.071]],12,.057)
    s.band(edge,-.437,.091,.096,.029)
  }else if(piece==='shin'){
    s.body(0x33394b,[[-.454,.057,.065],[-.357,.055,.062],[-.17,.079,.082,-.014],[.018,.069,.077]],10,.018)
  }else if(piece==='shoe'){
    sculptLeg(s,piece,false)
    s.band(0x31221a,-.079,.082,.162,.026,.057)
    if(!s.low)for(const d of [-1,1])s.tube(tan,[[d*.054,.017,.084,.006],[0,.038,.107,.007],[-d*.051,.004,.138,.005]],5)
  }else sculptArm(s,piece,'worker')
}

function rigBuilder(batch, low, withCrew, painted) {
  function make(role, team,style=null) {
    const parts = {};
    function add(name, cut, colour, build) {
      // Wagons reuse horse parts. Give painted tack a separate batch from
      // campaign riders and foot soldiers sharing the same limb meshes.
      const paint=painted&&role==='rider'&&(style||(cut==='horse'||name==='rein'?'horse':null))
      const key=[low?'far':'near',name,cut,colour]
      if(paint)key.push('cavalry')
      parts[name] = batch(key.join(':'), () => {
        const s = new Sculpt(colour, low, paint);
        build(s);
        return s.finish(name,role);
      });
    }
    const rider = role === 'rider', armor = rider || role === 'guard';
    if(style){
      const light=style==='hussar',plate=style==='cuirassier'
      for(const piece of ['barrel','neck','tail','upperF','upperB','cannon','hoof']){
        const shared=piece==='hoof'||piece==='tail'||(style==='hussar'||style==='remount')&&piece!=='barrel'
        add(piece,shared?'horse':style,piece==='hoof'?0:team,s=>sculptHorse(s,piece,style))
      }
      add('rein','strap',0,s=>s.body(hide,[[-1,.012],[0,.012]],5))
      if(style==='remount')return parts
      if(style!=='reiter'){
        add('head',style,team,s=>{sculptHead(s,role,true);headdress(s,style)})
        add('chest',style,team,s=>ridingCoat(s,style))
      }
      add('weapon',style,0,s=>sidearm(s,style))
      for(const piece of ['thigh','shin','shoe'])
        add(piece,plate?'steel':'leather',0,s=>sculptLeg(s,piece,plate))
      for(const piece of ['upper','lower','hand'])
        add(piece,plate?'plate':light?'dolman':'coat',plate?0:team,s=>{
          sculptArm(s,piece,plate?'rider':'archer')
          if(light&&piece==='upper')s.band(gilt,-.241,.076,.078,.023)
        })
      return parts
    }
    if(role==='worker'&&!team&&!low){
      add('quill','scribe',0,s=>{
        s.tube(wood,[[0,-.119,.04,.008],[.024,.28,-.12,.011]],5)
        s.tube(0xffefbc,[[.012,.03,-.022,.008],[.03,.22,-.094,.055,.015],[.08,.38,-.16,.007]],6)
      })
      add('ledger','scribe',0,s=>{
        s.body(0x833927,[[-.055,.245,.173],[.055,.245,.173]],8)
        s.body(linen,[[-.04,.249,.174],[.04,.249,.174]],8)
        s.band(brass,.053,.248,.179,.01)
      })
      add('bundle','miller',0,s=>{
        s.body(0xcea767,[[-.26,.19,.15,0,0,.62],[-.21,.233,.21],[.06,.252,.18],[.2,.063,.058],[.29,.115,.1]],12,.054)
        s.band(hide,.173,.1,.092,.032)
      })
    }
    if(!low&&(role==='gunner'||role==='worker'&&!team)){
      add('mallet','smith',0,s=>{
        s.tube(wood,[[0,-.155,0,.027],[0,.381,0,.026]],6)
        s.tube(iron,[[0,.337,-.133,.075],[0,.337,.13,.076]],8)
        s.tube(steel,[[0,.337,.122,.075],[0,.337,.14,.077]],8)
      })
    }
    if(role==='gunner')parts.gunner=true
    if(role==='gunner'&&!low){
      for(const piece of ['chest','skirt','thigh','shin','shoe','upper','lower'])
        add(piece,role,0,s=>gunnerPart(s,piece))
      for(let i=0;i<3;i++)add('head'+i,role,0,s=>gunnerPart(s,'head',i))
      parts.shoulderY=.445;
      for(const d of [-1,1])add(d>0?'leftHand':'hand',role,0,s=>gunnerPart(s,'hand',d))
      return parts
    }
    if(role==='gunner'){
      for(const piece of ['head','chest','skirt','thigh','shin','shoe','upper','lower','hand'])
        add(piece,role,team,s=>crewPart(s,piece));
      return parts;
    }
    const dress=role;
    add('head',dress,team,s => sculptHead(s,dress));
    add('chest',dress,team,s => sculptChest(s,dress));
    if (!rider) add('skirt',dress,team,s => sculptSkirt(s,dress));
    if (role !== 'worker') add('cape',dress,team,s => sculptCape(s,dress));
    for (const piece of ['thigh','shin','shoe'])
      add(piece,armor?'steel':'leather',0,s => sculptLeg(s,piece,armor));
    for (const piece of ['upper','lower','hand'])
      add(piece,armor?'plate':dress,(dress==='archer' && piece==='upper')?team:0,s => {
        sculptArm(s,piece,dress);
      });
    if (armor) add('shield','heater',team,sculptShield);
    add('prop',role,rider?team:0,s => sculptProp(s,role));
    if (role === 'archer') {
      add('string','cord',0,s => s.body(linen,[[-1,.004],[0,.004]],4));
      add('arrow','shaft',0,s => {
        s.tube(tan,[[0,0,-.074,.008],[0,0,.81,.008]],5);
        s.tube(steel,[[0,0,.79,.023],[0,0,.86,.001]],5);
        s.tube(linen,[[0,0,-.056,.016],[0,0,.058,.01]],5);
      });
    }
    if (rider) {
      for (const piece of ['barrel','neck','tail','upperF','upperB','cannon','hoof'])
        add(piece,'horse',piece==='hoof'?0:team,s => sculptHorse(s,piece));
      add('rein','strap',0,s => s.body(hide,[[-1,.012],[0,.012]],5));
    }
    return parts;
  }
  const rigs = [{},{}];
  for (const team of [0,1]) for (const role of ['worker','guard','archer','rider',...(withCrew?['gunner']:[])])
    rigs[team][role] = make(role,team);
  if(withCrew)for(const team of [0,1])for(const style of ['hussar','reiter','cuirassier','remount'])
    rigs[team][style]=make('rider',team,style)
  for(const team of rigs)for(const rig of Object.values(team)){
    // Gunners already have two sculpted hands. Distant mittens have no thumb.
    if(rig.leftHand||!rig.hand)continue;
    const right=rig.hand.mesh;
    if(low)continue;
    rig.leftHand=batch(right.name.replace(':hand:',':leftHand:'),()=>{
      const g=right.geometry.clone().scale(-1,1,1);
      // Mirror in geometry space so the instance always has a positive scale.
      const index=g.index.array;
      for(let i=0;i<index.length;i+=3){
        const a=index[i];index[i]=index[i+1];index[i+1]=a;
      }
      return g;
    });
  }
  return rigs;
}

// Transient animation arena, rewound for every character. Matrices are copied
// directly into the instance streams before the next character is evaluated.
const matrices = [], vectors = [];
let im = 0, iv = 0;
function mat() { return matrices[im++] ?? (matrices[im-1] = new Matrix4()); }
function v(x=0,y=0,z=0) { return (vectors[iv++] ?? (vectors[iv-1] = new Vector3())).set(x,y,z); }
const rotation = new Euler(), q = new Quaternion(), down = new Vector3(0,-1,0);
function at(parent,x=0,y=0,z=0,pitch=0,yaw=0,roll=0,scale=1) {
  const local = mat().makeRotationFromEuler(rotation.set(pitch,yaw,roll,'YXZ'));
  if (scale !== 1) local.scale(v(scale,scale,scale));
  local.setPosition(x,y,z);
  return parent ? local.premultiply(parent) : local;
}
function put(batch,m) {
  const mesh = batch.mesh;
  if (mesh.count === mesh.instanceMatrix.count) batch.grow();
  batch.mesh.setMatrixAt(batch.mesh.count++,m);
  return m;
}
function span(parent, part, a, b, length = 1) {
  const direction = v().subVectors(b,a);
  const d = max(.00001,direction.length());
  q.setFromUnitVectors(down,direction.multiplyScalar(1/d));
  return put(part,mat().compose(a,q,v(1,d/length,1)).premultiply(parent));
}
// Closed-form two-link IK. Project the pole onto the plane perpendicular to
// the chain and solve the inner triangle there. A tiny stretch is allowed on
// very uneven ground to keep planted feet in contact.
function joint(parent, first, second, base, target, pole, a, b, restA=a, restB=b) {
  const direction = v().subVectors(target,base);
  const d = max(.00001,direction.length());
  direction.multiplyScalar(1/d);
  pole.addScaledVector(direction,-direction.dot(pole)).normalize();
  const along = min(a, max(-a, (a*a-b*b+d*d)/(2*d)));
  const pivot = v().copy(base).addScaledVector(direction,along)
    .addScaledVector(pole,sqrt(max(0,a*a-along*along)));
  span(parent,first,base,pivot,restA);
  span(parent,second,pivot,target,restB);
  return pivot;
}
function smooth(x) { return x<=0 ? 0 : x>=1 ? 1 : x*x*(3-2*x); }
function makeState(u) {
  const seed = u.review ? 1.31 : (u.id * .6180339887498949 % 1) * tau;
  return {x:u.x,z:u.z,yaw:u.angle||0,seed,phase:seed/tau,pace:0,work:0,pressure:0,
    attack:0,last:0,resume:0,scale:1 + .035*sin(seed*4+1),...(u.type==='gunner'?initialGait(u):{run:0})};
}

// The front and rear feet land in diagonal pairs. The swing phase is longer
// than the stance phase, and the contacting foot moves backwards at exactly
// the rate the body advances.
function step(phase, pace, mounted) {
  const p = phase - Math.floor(phase);
  const stance = mounted ? .38 : .365;
  const length = mounted ? 1.21 : .824;
  const t = max(0,(p-stance)/(1-stance));
  const z = p < stance ? .5-p/stance : smooth(t)-.5;
  return v(z*length*pace,sin(PI*t)*(mounted?.29:.186)*pace,.48*sin(t*tau)*pace);
}
function poseMount(rig, root, st, time, terrain) {
  const pace = st.pace, swing = sin(st.phase*tau), breath = sin(time*2.7+st.seed);
  const bob = .044*pace*cos(st.phase*tau*2) + .008*breath;
  const y = 1.252 + bob - .046*pace;
  const body = put(rig.barrel,at(root,0,y,0,.034*swing*pace,0,.043*swing*pace));
  const sway = .028*sin(time*1.83+st.seed);
  const neckPitch = .073*pace*sin(st.phase*tau+.4)+.051*breath+.042;
  const neckYaw = sway+.028*sin(time*.89);
  const neck = put(rig.neck,at(body,0,.192,.502,neckPitch,neckYaw));
  put(rig.tail,at(body,0,.174,-.951,.39*pace+.102*sin(time*2.16+st.seed),.17*breath,.16*sin(time*3+st.seed)));

  for (const side of [-1,1]) for (const pair of [-1,1]) {
    const fore = pair===1;
    const stride = step(st.phase + (pair*side>0 ? .5 : 0) + (fore?.04:0),pace,true);
    const x = side*.219, z = (fore?.573:-.719) + stride.x + side*.044*(1-pace);
    const yFoot = .137 + stride.y + terrain(x,z);
    const base = v(side*.2,y-.102,fore?.51:-.647);
    const foot = v(x,yFoot,z);
    joint(root,fore?rig.upperF:rig.upperB,rig.cannon,base,foot,
      v(side*.04,0,fore?1:-1),.581,.51,.55,.49);
    put(rig.hoof,at(root,x,yFoot,z,.64*stride.z,side*.039));
    const bit = v(.129*side,.259,.861).applyMatrix4(neck);
    const grip = v(.208*side,.416,.171).applyMatrix4(body);
    const slack = v().lerpVectors(bit,grip,.47);
    slack.y -= .091 + .049*pace*swing;
    slack.addScaledVector(v(cos(st.yaw),0,-sin(st.yaw)),side*.193);
    span(identity,rig.rein,bit,slack);
    span(identity,rig.rein,slack,grip);
  }
  return y + .476 + pace*.052*(1+sin(st.phase*tau*2-.45));
}
const identity = new Matrix4();

function poseLegs(rig,root,st,hipY,mounted,terrain,unit) {
  for (const side of [-1,1]) {
    const phase=(st.phase+(side>0?.5:0))%1
    const stride = step(phase,st.pace,false);
    if(st.run){
      const foot=v()
      runningStep(st,phase,foot)
      foot.y-=.104
      stride.lerp(foot,st.run)
    }
    const hip = v(side*(mounted?.141:.103),hipY,mounted?-.092:0);
    const x = side*(mounted?.456:.148-.038*st.pace);
    const z = mounted ? -.032 : stride.x + side*.078*(1-st.pace);
    const y = mounted ? hipY-.642 : .092 + stride.y + terrain(x,z);
    const ankle = v(x,y,z);
    if(unit.riding)ankle.set(side*.157,-.46,.43)
    if(unit.treating)ankle.set(side*.177,.092,side>0?.32:-.35)
    joint(root,rig.thigh,rig.shin,hip,ankle,v(side*(mounted?.57:.125),0,1),.43,.433);
    put(rig.shoe,at(root,x,y,z,mounted?.079:stride.z*.61,side*(mounted?.174:.115)));
  }
}

function poseArm(rig,chest,side,x,y,z,rotX=0,rotY=0,rotZ=0,poleY=-.53,poleX=.41*side,poleZ=-.89) {
  const shoulder = v(side*.218,rig.shoulderY??.464,0), hand = v(x,y,z);
  // During a hand-off, the rammer can be farther away than a full arm.
  // Reach toward it without scaling the sleeves or detaching the hand.
  if(rig.gunner){
    const reach=hand.distanceTo(shoulder)
    if(reach>.649)hand.lerp(shoulder,1-.649/reach)
  }
  const elbow=joint(chest,rig.upper,rig.lower,shoulder,hand,v(poleX,poleY,poleZ),.333,.318,.316,.302);
  // The knuckles follow the sleeve. The prop retains its own rotation at
  // the grip, including the bowstring, shield, axe and sword swing.
  q.setFromUnitVectors(down,v().subVectors(hand,elbow).normalize());
  put(side>0&&rig.leftHand?rig.leftHand:rig.hand,
    mat().makeRotationFromQuaternion(q).setPosition(hand).premultiply(chest));
  return at(chest,hand.x,hand.y,hand.z,rotX,rotY,rotZ);
}
function poseBow(rig,chest,sway,walk,aim,draw) {
  const x = .344+.427*aim, y = .022+.527*aim+.057*walk, z = .194+.046*aim+sway*.114;
  const pitch = .32-.389*aim, yaw = 1.497*aim, roll = -.47+.442*aim;
  const grip = poseArm(rig,chest,1,x,y,z,pitch,yaw,roll,.04);
  put(rig.prop,grip);
  const reach = draw*.51;
  const stringTip = v(0,0,-.247-reach);
  for (const a of [-1,1]) span(grip,rig.string,v(0,.799*a,-.247),stringTip);
  const nock = stringTip.applyMatrix4(at(null,x,y,z,pitch,yaw,roll));
  const blend = smooth(aim*2);
  const handX = -.324*(1-blend)+min(nock.x,.279)*blend;
  poseArm(rig,chest,-1,handX, nock.y*blend+.03*(1-blend),
    (.158-sway*.17)*(1-blend)+nock.z*blend,0,0,0,.48*blend-.1);
  if (draw>.17) put(rig.arrow,at(grip,0,.024,-.247-reach));
}

// Crew and dismounted casualties use the jointed rig. Lower the hips while
// the knees fold, then rest on the same terrain plane as the infantry.
function restingCrew(unit,rig,st,time,groundY,baseHeight,low){
  const t=smooth((time-unit.rangeDeadAt)/.96)
  const {pose,back,nod,look,gesture}=waitingMotion(unit.id,time)
  const root=at(null,0,0,0,0,st.yaw,0,st.scale)
  const x=unit.x,z=unit.z
  const normal=v(groundY(x-.5,z)-groundY(x+.5,z),1,groundY(x,z-.5)-groundY(x,z+.5)).normalize()
  q.setFromUnitVectors(v(0,1,0),normal)
  root.premultiply(mat().makeRotationFromQuaternion(q)).setPosition(x,baseHeight,z)
  const y=.914+(pose.seat-.914)*t,seat=at(root,0,y,-.47*t)
  const chest=at(at(seat,0,0,0,back*t),0,0,0,0,pose.roll*t)
  put(rig.chest,chest)
  put(rig.skirt,at(seat,0,0,0,pose.hip*t))
  put(low?rig.head:rig['head'+Math.abs(unit.id%3)],at(chest,0,.557,.007,nod*t,look*t))
  for(const d of [-1,1]){
    const [bend,out,wx,wy,wz,px,py,pz]=d>0?pose.left:pose.right
    const a=-(Math.PI/2+bend)*t
    const thigh=put(rig.thigh,at(seat,.103*d,0,0,a,d*out))
    const shin=put(rig.shin,at(thigh,0,-.43,0,shinPitch(y-.43*cos(a),.433)-a))
    const ankle=v(0,-.433,0).applyMatrix4(shin)
    put(rig.shoe,at(root,0,0,0,shoePitch(bend)*t,d*(out+.09)).setPosition(ankle))
    poseArm(rig,chest,d,.30*d*(1-t)+wx*t,-.11*(1-t)+wy*t,.12*(1-t)+(wz+(d<0?gesture:0))*t,0,0,0,py,px,pz)
  }
}

function pose(unit,rig,st,time,dt,groundY,low,driver,armour) {
  im=iv=0;
  const role = unit.type;
  const crew=role==='gunner';
  const mount = role === 'rider', worker = role === 'worker'||unit.inside==='driver', bow = role === 'archer';
  const baseHeight = unit.floor??groundY(unit.x,unit.z);
  if(unit.inside){st.scale=unit.size;st.yaw=unit.angle}
  const distance = Math.hypot(unit.x-st.x,unit.z-st.z);
  // A sabre swing or pistol shot owns the rider's upper body. Keep the
  // horse striding between position updates during a running attack.
  if(mount&&distance>.02)st.rideAt=time
  const moving=unit.anim==='walk'||mount&&unit.anim==='attack'&&time-st.rideAt<.14;
  const advance = min(.12,max(0,dt));
  const blend = 1-exp(-advance*13);
  st.yaw += atan2(sin(unit.angle-st.yaw),cos(unit.angle-st.yaw))*(1-exp(-advance*18));
  st.pace += ((moving?1:0)-st.pace)*blend;
  st.work += ((unit.anim==='work'?1:0)-st.work)*blend;
  st.pressure += ((unit.anim==='attack'?1:0)-st.pressure)*blend;
  if(crew)advanceGait(st,unit,dt,distance/st.scale,1.3)
  else if(unit.review&&mount){
    // The two studio horses gallop in place, even after a camera turn.
    st.phase=(time*(unit.running?1.92:.88))%1
    st.yaw=unit.angle
  }else if (distance > 0) {
    st.phase = (st.phase + min(distance,1.3)/st.scale/(mount?3.184:2.258))%1;
    st.x=unit.x; st.z=unit.z;
  }
  const fallen=Number.isFinite(unit.rangeDeadAt);
  if(crew&&fallen&&unit.wounded)return restingCrew(unit,rig,st,time,groundY,baseHeight,low)
  const fall=fallen?smooth((time-unit.rangeDeadAt)/.46):0;
  const side=unit.id%2===0?1:-1;
  const root = at(null,unit.x,baseHeight+.29*fall,unit.z,fall*(unit.id%3===0?-1.32:1.47),st.yaw,side*fall*.24,st.scale);
  if(fallen){st.pace=0;st.work=0;st.pressure=0;}
  const ca=cos(st.yaw)*st.scale, sa=sin(st.yaw)*st.scale;
  function terrain(x,z) {
    if (low || unit.inside || fallen) return 0;
    return min(.23,max(-.23,(groundY(unit.x + ca*x+sa*z,unit.z-sa*x+ca*z)-baseHeight)/st.scale));
  }
  // The right foot lands at phase zero. The opposite arm leads the weight
  // transfer and the shoulder girdle counter-rotates against the pelvis.
  const sway = st.pace*cos((st.phase+.05)*tau), breath = fallen?0:sin(time*2.91+st.seed);
  const cycle = attackCycle(unit,st,time);
  const effort = max(st.work,st.pressure);
  const wind = cycle.x, impact = cycle.y;
  const crouch = mount?0:st.work*.092 + .085*impact;
  let hipY = mount ? poseMount(rig,root,st,time,terrain) : .914 + .005*breath - crouch -
    st.pace*(.044+.024*cos(st.phase*2*tau));
  if(st.run)hipY+=(.839+.034*st.bounce-hipY)*st.run
  if(unit.riding)hipY=0
  if(unit.treating)hipY=.617+.014*sin(time*5+st.seed)
  if(unit.inside==='horse')return
  if(unit.inside==='driver')rig=driver
  poseLegs(rig,root,st,hipY,mount,terrain,unit);
  const pitch = (unit.treating?.60:0) + .046 + st.pace*.119 + st.work*.275 + (worker?.46:.193)*impact - .104*wind + .012*breath+(crew ? (unit.crewPhase==='work' ? .18+.32*(unit.crewAction??0) : unit.crewPhase==='push' ? .16 : unit.crewGrip?.length ? .11*(unit.crewAction??0) : 0) : 0);
  const yaw = -.114*sway+(fallen?0:.046*sin(time*1.67+st.seed)) + (bow ? -1.452*st.pressure : .345*(impact-wind));
  const chest=at(root,-.019*sway,hipY,mount?-.098:0,pitch,yaw,.044*sway);
  if(rig.chest)put(rig.chest,chest)
  if (!mount)
    put(rig.skirt,at(root,-.019*sway,hipY,0,-.128*st.pace-.114*crouch,yaw*.56+.135*sway,.03*sway));
  const head=crew&&!low ? rig['head'+Math.abs(unit.id%3)] : rig.head;
  const neck=at(chest,0,crew ? .557 : .573,.007,-.57*pitch+.021*breath,
    -.83*yaw + (fallen?0:.147*sin(time*1.81+st.seed)*(1-effort)),fallen?0:.025*sin(time*1.62+st.seed));
  if(mount&&unit.variant==='reiter'){
    // Seat the pikeman's original breastplate and morion on the riding pose.
    // The bind pose places the neck joint 1.57 m above the ground.
    const kit=st.kit??={team:unit.team,chest:new Matrix4(),head:new Matrix4()}
    kit.chest.copy(chest).scale(v(1.14,1.035,1.08)).multiply(mat().makeTranslation(0,-1.015,0))
    kit.head.copy(neck).scale(v(1.13,1.13,1.13))
    armour.push(kit)
  }else put(head,neck)
  if (!worker&&!crew&&!rig.weapon) put(rig.cape,at(chest,0,.543,-.116,.105+.266*st.pace+.059*sin(time*5.2+st.seed)-pitch*.43,
    .086*sin(time*3.5+st.seed),-.117*sway));
  if (worker&&unit.inside){
    const t=time+st.seed
    if(unit.inside==='medic'){
      for(const d of [-1,1]){
        const wrap=sin(t*5+d*.89)
        if(unit.treating)poseArm(rig,chest,d,d*(.125+.062*wrap),-.082+.04*wrap,.29+.085*wrap)
        else if(unit.riding)poseArm(rig,chest,d,d*.15,.09,.356)
        else poseArm(rig,chest,d,d*.28,-.12,.095+.24*d*sway)
      }
    }else if(unit.inside==='driver'){
      for(const d of [-1,1])poseArm(rig,chest,d,.21*d,-.066,.294)
    }else if(unit.inside==='scribe'){
      const hand=poseArm(rig,chest,-1,-.114+.091*sin(t*4.4),.15+.016*sin(t*13),.445+.033*sin(t*8))
      put(rig.quill,hand)
      poseArm(rig,chest,1,.235,.141,.477)
    }else if(unit.inside==='carry'||unit.inside==='grain'){
      const y=unit.inside==='grain'?.26:.18
      for(const d of [-1,1])poseArm(rig,chest,d,.229*d,y,.35)
      put(unit.inside==='grain'?rig.bundle:rig.ledger,at(chest,0,y,.362,.1))
    }else if(unit.inside==='saw'){
      for(const d of [-1,1])poseArm(rig,chest,d,.16*d,.11+.066*sin(time*5),.44+.18*sin(time*5))
    }else if(unit.inside==='smith'){
      const arm=poseArm(rig,chest,-1,-.22,.13+.37*wind,.44+.05*impact,.63-1.13*wind+.89*impact)
      put(rig.mallet,arm)
      poseArm(rig,chest,1,.2,.11,.44)
    }else for(const d of [-1,1])poseArm(rig,chest,d,d*.296,.01+.06*st.pace,.157+d*.205*sway)
  }else if(crew){
    const action=unit.crewAction??0,push=unit.crewPhase==='push',shielding=unit.crewPhase==='brace';
    const inv=unit.crewGrip?.length?mat().copy(chest).invert():null;
    for(const d of [-1,1]){
      const p=inv&&unit.crewGrip[d===-1?0:1];
      if(p){
        const grip=v(p.x,p.y,p.z).applyMatrix4(inv);
        poseArm(rig,chest,d,grip.x,grip.y,grip.z,.71,-d*.16,d*.25);
        continue;
      }
      const role=unit.crewRole??0, pulse=(.5+.5*sin(time*5.9+role*.8))*action;
      if(unit.crewPhase==='march')poseArm(rig,chest,d,d*.285,-.137+.055*st.pace,.066+.30*d*sway)
      else if(unit.crewPhase==='work'&&unit.crewRole===2&&rig.mallet&&d<0&&unit.anim!=='walk'){
        const arm=poseArm(rig,chest,d,-.174,.31-.39*action,.27+.135*action,.31+1.36*action)
        put(rig.mallet,arm)
      }else if(unit.crewPhase==='work')poseArm(rig,chest,d,d*.19,.09-.24*pulse,.36+.12*pulse,.4)
      else if(push)poseArm(rig,chest,d,d*.205,.16,.48,.48,d*.08,-d*.15);
      else if(shielding)poseArm(rig,chest,d,d*.16,.35,.26,.40,d*.12,-d*.38);
      else poseArm(rig,chest,d,d*(.285-.115*action),-.153+.393*action+.06*pulse,
        .057+.353*action+.1*pulse,.07+.66*action,d*.12,-d*.09);
    }
  }else if(rig.weapon){
    const pistol=unit.variant==='reiter'
    const shot=time-(unit.rangeLastShot??-Infinity)
    const lift=pistol?smooth((unit.windup>0?.32-unit.windup:shot<.29?.32:0)/.205):0
    const kick=pistol&&shot<.3?sin(PI*shot/.3):0
    const reload=unit.attackRecovery??CAVALRY.reiter.stats.attackRecovery
    const load=pistol&&shot<reload?smooth((shot-.42)/.5)*smooth((reload-shot)/.53):0
    const close=unit.rangeDaggerTarget?max(0,1-(time-(unit.rangeDaggerAt??-Infinity))/.35):0
    poseArm(rig,chest,1,.103-.18*load,.119+.121*load+.032*st.pace,.334+.027*sway+.056*load)
    if(pistol){
      const hand=poseArm(rig,chest,-1,-.344+.171*load-.035*lift,
        .182+.29*lift+.059*load+.085*kick+.033*sway+.15*close,.254+.313*lift+.126*load-.09*kick+.225*close,
        -.72*(1-lift)-pitch-.275*kick-.46*load,.34*load-yaw,.081)
      put(rig.weapon,hand)
      st.tip??=new Vector3()
      st.direction??=new Vector3()
      st.tip.set(0,.092,.58).applyMatrix4(hand)
      st.direction.set(0,0,1).transformDirection(hand)
    }else{
      const hand=poseArm(rig,chest,-1,-.397-.115*wind+.062*impact,
        .181+.086*st.pace+.382*wind+.127*st.pressure-.182*impact,
        .259+.212*impact-.204*wind+.033*sway,
        .397+.74*st.pace-.83*wind+1.46*impact,-.227-yaw+.492*impact,.19+.361*wind)
      put(rig.weapon,hand)
    }
  }else if (bow) {
    poseBow(rig,chest,sway,st.pace,st.pressure,wind);
  } else if (worker) {
    const right = poseArm(rig,chest,-1,-.326+.153*effort,.009+.088*st.pace+.282*effort+.43*wind-.102*impact,
      .154-.193*sway+.214*effort+.213*impact,.63-.935*wind+.844*impact,-.118,-.127+.18*wind);
    put(rig.prop,right);
    poseArm(rig,chest,1,.313-.14*effort,.022+.296*effort+.136*wind,.135+.202*sway+.236*effort+.121*impact);
  } else {
    const guard = poseArm(rig,chest,1,mount?.408:.325,.187+.084*st.pressure+.049*st.pace,
      (mount?.232:.292)+.071*st.pressure+.054*sway,-.129,mount?1.17:.51-.214*st.pressure,.047);
    put(rig.shield,guard);
    const raised = mount ?
      poseArm(rig,chest,-1,-.398-.052*st.pressure,.202+.083*st.pace+.139*wind,
        .208+.206*impact,.351+.64*st.pressure+.339*impact-.164*wind,-.13-yaw,.069)
      : poseArm(rig,chest,-1,-.355-.061*wind+.122*impact,
        .078+.083*st.pace+.165*st.pressure+.375*wind+.095*impact,
        .287-.115*sway+.063*st.pressure-.275*wind+.229*impact,
        .574-.944*wind+.938*impact,-.156+.43*impact,.198+.25*wind-.213*impact,.27*wind-.47);
    put(rig.prop,raised);
  }
}

function attackCycle(unit,st,time) {
  if (unit.anim === 'work') {
    const t = unit.task==='gather' && Number.isFinite(unit.work)
      ? unit.work/.9 : time*1.14+st.seed;
    const f = t - Math.floor(t);
    const lift = smooth((f-.263)/.53);
    const drop = smooth((f-.765)/.235);
    return v(st.work*lift*(1-drop),st.work*max(drop,1-smooth(f/.39)),0);
  }
  if (unit.anim !== 'attack'||unit.rangeDaggerTarget) return v();
  const bow = unit.type==='archer';
  if (!Number.isFinite(unit.windup)) {
    const f = (time*.81 + st.seed)%1;
    return v(smooth(f/.5)*(1-smooth((f-.51)/.2)),smooth((f-.50)/.2)*(1-smooth((f-.72)/.28)));
  }
  const prep = bow?.44:.32;
  if (unit.windup>0) {
    const raised = smooth((prep-unit.windup)/(bow?.33:.191));
    const contact = 1-smooth(unit.windup/(bow?.022:.118));
    return v(raised*(1-contact),bow?0:contact);
  }
  const recovery = (unit.attackRecovery??{worker:1.03,guard:.94,archer:1.11,rider:.96,gunner:1}[unit.type]) - unit.cd;
  return bow ? v(1-smooth(recovery/.052)) : v(0,1-smooth((recovery-.062)/.325));
}

// The headless simulation has no image decoder. Both playable range modes
// use the painted atlas, including their horse teams and the texture studio.
export async function loadCharacters(scene,withCrew=false,painted=withCrew&&typeof document!=='undefined') {
  const cavalry=painted?await loadCavalryMaterial():null
  const group = new Group();
  group.name = 'Retinues';
  scene.add(group);
  const clock = uniform(0);
  const material = makeMaterial(clock);
  const worn = withCrew?makeMaterial(clock,true):material;
  const batches = new Map(), states = new Map();
  function batch(name,build) {
    if (batches.has(name)) return batches.get(name);
    const g = build();
    const surface=name.endsWith(':cavalry')?cavalry:name.includes(':gunner:')?worn:material
    function pool(capacity) {
      const mesh = new InstancedMesh(g, surface, capacity);
      mesh.name = name;
      mesh.count=0; mesh.visible=false;
      mesh.frustumCulled=false; mesh.castShadow=true; mesh.receiveShadow=true;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      group.add(mesh);
      return mesh;
    }
    const b = {
      mesh:pool(48),
      grow() {
        const old = this.mesh;
        this.mesh=pool(old.count*2);
        this.mesh.count=old.count;
        this.mesh.instanceMatrix.array.set(old.instanceMatrix.array);
        old.removeFromParent();
        old.dispose();
      }
    };
    batches.set(name,b);
    return b;
  }
  const rigs = rigBuilder(batch,false,withCrew,painted), distant = rigBuilder(batch,true,withCrew,painted);
  let frame=0, low=false;
  const armour=[],originals=[]
  return {
    armour,
    attach(target){if(group.parent!==target)target.add(group)},
    muzzleFor:id=>states.get(id)?.tip,
    barrelFor:id=>states.get(id)?.direction,
    sync(units,time,dt,groundY,pixelsPerMetre=30) {
      frame++;
      clock.value=time;
      armour.length=0
      low = pixelsPerMetre < (low?19:16);
      for (const b of batches.values()) if (b.mesh.visible) {
        b.mesh.count=0;
        b.mesh.visible=false;
      }
      for (const unit of units) {
        let st=states.get(unit.id);
        if (!st) {
          st=makeState(unit);
          states.set(unit.id,st);
        }
        st.last=frame;
        const style=unit.type==='rider'&&unit.variant?unit.variant:unit.type
        let models=low&&!unit.inside?distant:rigs
        // Only a texture comparison needs the old grain material and UVs.
        if(unit.review&&unit.type==='rider'&&unit.painted===false)
          models=originals[Number(low)]??=rigBuilder(batch,low,true,false)
        const rig=models[unit.team][style];
        pose(unit,rig,st,time,dt,groundY,low,rigs[0].worker,armour);
      }
      for (const [id,st] of states) if (st.last!==frame) states.delete(id);
      for (const {mesh} of batches.values()) if (mesh.count) {
        mesh.visible=true;
        mesh.instanceMatrix.needsUpdate=true;
      }
    },
    dispose() {
      group.removeFromParent();
      for (const {mesh} of batches.values()) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      cavalry?.dispose()
      material.map.dispose(); material.dispose();
      if(worn!==material){worn.map.dispose();worn.normalMap?.dispose();worn.dispose();}
      batches.clear(); states.clear();
    }
  };
}
