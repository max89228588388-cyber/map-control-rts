import {FieldAudio} from './field-audio.js'

// Recorded field effects and a procedural score share one Web Audio graph.
const RATE = 24000, TAU = Math.PI * 2;
const {sin, cos, exp, min, max, abs, floor, pow, sqrt, round} = Math;
const clip = (x,lo=0,hi=1) => max(lo,min(hi,x));
const pitch = steps => pow(2,steps/12);
function generator(seed) {
  return () => (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
}

function source(length,fn) {
  const values = new Float32Array(round(length*RATE));
  for (let i=0;i<values.length;i++) values[i]=fn(i/RATE,i);
  return values;
}

// Damped second-order modes of the resonant body, excited by a short impulse.
// The modes are inharmonic for wood, cast bronze, struck steel and membranes.
function ring(out,input,hz,decay,amount) {
  const phase=TAU*hz/RATE, radius=exp(-1/(RATE*decay));
  const a=2*radius*cos(phase), b=radius*radius;
  let m=0,n=0;
  for (let i=0;i<out.length;i++) {
    const y=input[i]+a*m-b*n;
    n=m; m=y;
    out[i]+=y*amount*sin(phase);
  }
}
function strike(duration,modes,contact=.003,grain=.04) {
  const random=generator(837);
  const knock=source(duration,(t,i)=>i===0?1:t>contact*8?0:(random()-.5)*exp(-t/contact)*.23);
  const body=new Float32Array(knock.length);
  for(const [hz,decay,amount] of modes)ring(body,knock,hz,decay,amount);
  for(let i=0;i<body.length;i++) body[i]+=grain*(random()-.5)*exp(-i/(RATE*contact*3));
  return body;
}

function pluck(midi) {
  const hz=440*pitch(midi-69);
  const rng=generator(midi*89267);
  const out=new Float32Array(RATE*3);
  // A pair of independently excited, slightly detuned lute courses. Models
  // travelling waves with a fractional delay and frequency-dependent losses.
  for(const detune of [-.0018,.0018]) {
    const delay=RATE/(hz*(1+detune))-.5;
    const period=floor(delay), frac=delay-period;
    const string=new Float32Array(out.length);
    let avg=0,prev=0;
    for(let i=0;i<period;i++) {
      const t=i/period;
      const triangle=t<.21?t/.21:(1-t)/.79;
      const y=triangle-.5+(rng()-.5)*.51;
      string[i]=y; avg+=y/period;
    }
    for(let i=0;i<period;i++)string[i]-=avg;
    const damp=exp(-1/(hz*.86));
    for(let i=0;i<string.length;i++) {
      if(i>=period) {
        const a=i-period;
        const delayed=string[a]*(1-frac)+(a>0?string[a-1]*frac:0);
        string[i]=(delayed+prev)*.5*damp;
        prev=delayed;
      }
      out[i]+=string[i];
    }
  }
  const tone=out.slice();
  ring(out,tone,106,.011,.003);
  ring(out,tone,224,.014,.003);
  ring(out,tone,446,.01,.004);
  ring(out,tone,712,.016,.006);
  return out;
}

function ensemble(horn) {
  const hz=horn?146.832:195.998;
  const harmonics = horn
    ? [1,.93,.669,.355,.183,.081,.066,.038,.019]
    : [1,.415,.369,.156,.198,.119,.047,.09,.021,.054,.032,.011];
  const out=new Float32Array(RATE*3);
  const random=generator(horn?492:732);
  const voices=horn?2:4;
  const wave=new Float32Array(4096);
  for(let i=0;i<wave.length;i++)
    for(let j=0;j<harmonics.length;j++)
      wave[i]+=sin(TAU*i*(j+1)/wave.length)*harmonics[j];
  for(let n=0;n<voices;n++) {
    const seed=TAU*random();
    let phase=seed*wave.length/TAU;
    const inst=hz*(1+(n-(voices-1)/2)*(horn?.002:.0041));
    // Sample the slow vibrato and breath modulation at control rate.
    for(let i=0;i<out.length;i+=64) {
      const t=i/RATE;
      const vibrato=sin(t*(28+2*n)+seed)*.0027*(horn?.46:1)+sin(t*3.86+seed)*.0011;
      const step=wave.length*inst/RATE*(1+vibrato-(horn?.034:.006)*exp(-34*t));
      const amp=.94+.085*sin(t*3.31+seed)+.057*sin(t*5.7+seed);
      for(let j=i;j<min(i+64,out.length);j++) {
        phase+=step;
        const k=floor(phase);
        const a=wave[k&4095], b=wave[(k+1)&4095];
        out[j]+=(a+(b-a)*(phase-k))*amp+(random()-.5)*.056;
      }
    }
  }
  return out;
}

function wash(length,band,shape,seed=139) {
  const random=generator(seed);
  let dark=0,light=0;
  const a=1-exp(-TAU*band[0]/RATE), b=1-exp(-TAU*band[1]/RATE);
  return source(length,(t,i)=>{
    const x=random()*2-1;
    dark+=a*(x-dark); light+=b*(x-light);
    return (light-dark)*shape(t,i);
  });
}
function mix(to,from,level,offset=0) {
  const start=round(offset*RATE);
  for(let i=0;i<from.length && i+start<to.length;++i) to[i+start]+=from[i]*level;
  return to;
}

function synth(key) {
  if(typeof key==='number') return pluck(key);
  switch(key) {
    case 'viol': return ensemble(false);
    case 'horn': return ensemble(true);
    case 'musket-a':case 'musket-b':case 'musket-c':{
      const take=key==='musket-a'?0:key==='musket-b'?1:2
      const n=3273+113*take,out=new Float32Array(round(RATE*.94))
      const front=wash(.19,[420,10700],t=>min(1,t/.0011)*exp(-40*t),n)
      const pressure=wash(.36,[34,630],t=>min(1,t/.0035)*exp(-13*t),n+55)
      const snap=source(.17,t=>sin(TAU*((139+8*take)*t+.46*(1-exp(-47*t))))*min(1,t/.004)*exp(-25*t))
      mix(out,front,1.16);mix(out,pressure,2.13,.0035);mix(out,snap,.33,.005)
      const tail=wash(.68,[124,1850],t=>min(1,t/.013)*exp(-9*t),n+337)
      mix(out,tail,.42,.042+take*.007)
      for(const [offset,gain] of [[.093,.18],[.172,.113],[.249,.057]]){
        mix(out,pressure,gain,offset+take*.0049)
        mix(out,front,gain*.38,offset+.006)
      }
      return out
    }
    case 'round-wood':{
      const thunk=strike(.27,[[236,.028,.38],[571,.031,.19],[1297,.023,.25]],.0021,.28)
      return mix(thunk,wash(.21,[620,6540],t=>min(1,t/.0018)*exp(-32*t),606),.58)
    }
    case 'round-stone':{
      const chip=wash(.23,[1350,9150],t=>min(1,t/.001)*exp(-37*t),2612)
      return mix(chip,source(.14,t=>sin(TAU*(2680*t-2410*t*t))*exp(-34*t)*min(1,t/.002)),.19,.008)
    }
    case 'round-earth':{
      const dirt=wash(.31,[240,2910],t=>min(1,t/.004)*exp(-18*t),991)
      return mix(dirt,wash(.16,[33,410],t=>min(1,t/.004)*exp(-30*t),93),.74,.002)
    }
    case 'round-cloth':{
      const body=wash(.22,[75,910],t=>min(1,t/.0032)*exp(-29*t),804)
      return mix(body,wash(.14,[1250,4400],t=>exp(-64*t)*min(1,t/.002),1802),.26,.004)
    }
    case 'bell':return strike(3.9,[[194,.784,.391],[389,1.12,1],[461,.84,.326],[618,.47,.304],[769,.83,.316],[1126,.48,.233],[1687,.26,.136],[2956,.192,.117]],.004,.064);
    case 'token':return strike(.43,[[828,.071,.68],[1122,.078,.52],[2071,.058,.33],[3511,.102,.41],[5240,.038,.29]],.0026,.18);
    case 'steel':return strike(.71,[[292,.048,.55],[386,.07,.45],[851,.106,.23],[1585,.093,.44],[2401,.117,.59],[3581,.058,.49],[4568,.081,.27]],.007,.48);
    case 'wood':return strike(.41,[[154,.047,1],[318,.035,.61],[723,.044,.39],[965,.02,.46],[1961,.029,.22]],.009,.73);
    case 'peg':return strike(.176,[[462,.022,.79],[1143,.016,.55],[2287,.017,.32],[3357,.007,.123]],.002,.335);
    case 'wheel':return strike(.31,[[91,.064,1],[153,.039,.47],[341,.063,.22],[876,.046,.16]],.009,.8)
    case 'hoof':return strike(.24,[[126,.041,.75],[277,.023,.82],[391,.017,.19],[685,.019,.54],[1121,.009,.29]],.004,.39);
    case 'drum': {
      const membrane=strike(1.19,[[77,.183,1],[128,.144,.49],[163,.085,.38],[283,.073,.22],[432,.05,.106]],.008,.21);
      return mix(membrane,source(.85,t=>sin(TAU*(68*t-1.42*exp(-33*t)))*exp(-7.3*t)),1.42);
    }
    case 'stone':return mix(strike(.53,[[411,.064,.75],[856,.088,.59],[1262,.034,.37],[2453,.076,.31]],.008,.65),
      wash(.23,[164,3440],t=>exp(-21*t)),.61);
    case 'cloth':return wash(.292,[183,3524],t=>sin(Math.PI*t/.292)**2*exp(-5*t));
    case 'step': {
      const shoe=wash(.252,[117,1963],t=>min(1,t/.011)*exp(-24*t));
      return mix(shoe,source(.244,t=>sin(TAU*(78*t-.714*exp(-36*t)))*exp(-32*t)),.458);
    }
    case 'swish':return wash(.247,[442,5846],t=>sin(Math.PI*t/.247)**3);
    case 'crumble': {
      const rubble=wash(1.92,[38,349],t=>min(1,t*13)*exp(-1.78*t));
      const rng=generator(8729);
      for(let i=0;i<27;i++)mix(rubble,wash(.38,[160,1740],t=>exp(-13*t),i+10),.28,rng()*1.23);
      return rubble;
    }
    case 'bow': {
      const cord=source(.432,t=>sin(TAU*(114*t-.88*exp(-37*t)))*exp(-17*t)+
        .52*sin(TAU*280*t)*exp(-31*t)+.18*sin(TAU*893*t)*exp(-12*t));
      return mix(cord,wash(.29,[574,4700],t=>sin(Math.PI*t/.29)**3),.54,.016);
    }
    case 'lark':case 'thrush': {
      const thrush=key==='thrush';
      let phase=0;
      return source(.196,t=>{
        const f=thrush?1287+531*sin(17*t)+116*sin(t*86)
          :1776+1127*sin(13*t)+184*sin(t*89);
        phase+=f*TAU/RATE;
        return (.87*sin(phase)+.102*sin(phase*2))*sin(Math.PI*t/.196)**2;
      });
    }
    case 'whinny':case 'cry': {
      const horse=key==='whinny', duration=horse?1.18:.434;
      let phase=0;
      const voiced=source(duration,t=>{
        const p=t/duration;
        const f=horse?307+228*sin(p*3.82)+51*sin(t*46):92+62*sin(p*3.81)+12*sin(t*83);
        phase+=TAU*f/RATE;
        return (sin(phase)+.38*sin(2*phase)+.209*sin(3*phase)+.082*sin(6*phase))*
          min(1,p*9)*(1-p);
      });
      const base=voiced.slice();
      for(const f of (horse?[853,1260,2290]:[566,1034,2163])) ring(voiced,base,f,.0023,.038);
      return mix(voiced,wash(duration,[344,2156],t=>(1-t/duration)**2),.42);
    }
    default:throw new Error('Unknown sound '+key);
  }
}

// Diffuse outdoor reflections, a sparse first return followed by two
// decorrelated and progressively darker tails. No external impulse recording.
function impulse(ctx) {
  const n=round(ctx.sampleRate*1.68), buffer=ctx.createBuffer(2,n,ctx.sampleRate);
  const rng=generator(98277);
  for(let side=0;side<2;side++) {
    const data=buffer.getChannelData(side);
    let tone=0;
    for(let i=0;i<n;++i){
      const t=i/ctx.sampleRate;
      tone+=((rng()-.5)-tone)*(.52*exp(-2*t)+.143);
      if(t>.032)data[i]=tone*exp(-4.4*t)*.049;
    }
    for(const [j,delay] of [.029,.053,.079,.114,.157].entries())
      data[round((delay+rng()*.007)*ctx.sampleRate)]+=.33*exp(-j*.32);
  }
  return buffer;
}

// "Across the Ash Ford", original 6/8 theme. The inner voice alternates
// between an open fifth and a moving third. The second phrase answers the
// first an octave lower before the cadence. Values are MIDI note numbers.
const chords = [
  [38,45,50,53,57], [36,43,48,52,55], [41,48,53,57,60], [43,50,55,59,62],
  [38,45,50,53,57], [34,41,46,50,53], [36,43,48,52,55], [38,45,50,53,57],
  [41,48,53,57,60], [36,43,48,52,55], [43,50,55,59,62], [38,45,50,53,57],
  [34,41,46,50,53], [36,43,48,52,55], [33,40,45,49,52], [38,45,50,53,57]
];
const tune = [
  [[0,62,3],[3,65,2],[5,67,1]], [[0,64,5]], [[0,60,2],[2,62,1],[3,65,3]],
  [[0,67,4],[4,64,2]], [[0,62,4],[4,57,2]], [[0,58,3],[3,62,3]],
  [[0,60,2],[2,59,1],[3,55,3]], [[0,57,5]],
  [[0,65,2],[2,67,1],[3,69,3]], [[0,67,4],[4,64,2]], [[0,62,3],[3,59,3]],
  [[0,57,2],[2,60,1],[3,62,3]], [[0,65,4],[4,62,2]],
  [[0,64,2],[2,62,1],[3,60,3]], [[0,57,3],[3,61,3]], [[0,62,5]]
];
const arpeggios = [[1,3,4,2,-1,3],[2,-1,3,1,4,3],[1,2,-1,4,2,3],[1,-1,2,3,-1,-1]];
const military = new Set(['guard','rider','archer','worker','musketeer','pikeman','gunner','fieldgun']);

function follow(param,value,time,speed=.08) {
  param.setTargetAtTime(value,time,speed);
}

export class Sound {
  constructor() {
    this.settings={sound:true,volume:.64,music:.42};
    this.cache=new Map();
    this.battle=new FieldAudio(this);
    this.random=generator(932167);
    this.count=0;
    this.gates=new Map();
    this.tick=0;
    this.scoreAt=0;
    this.storm=0;
    this.busyUntil=0;
    this.nextBird=1.5;
    this.nextTown=6;
    this.nextBell=32;
    this.nextFoot=0;
    this.nextWork=0;
    this.pause=false;
    this.scene=null;
    // Warm up the long textures one by one while the campaign screen is idle.
    // The AudioContext is still created exclusively from a user gesture.
    this.raw=new Map();
    if(typeof globalThis.requestIdleCallback==='function'){
      const queue=['viol','horn',45,'bell','crumble','whinny'];
      const prepare=()=>{
        const key=queue.shift();
        if(!this.cache.has(key))this.raw.set(key,synth(key));
        if(queue.length)globalThis.requestIdleCallback(prepare,{timeout:350});
      };
      globalThis.requestIdleCallback(prepare,{timeout:350});
    }
  }

  unlock(prefs) {
    if(prefs) this.options(prefs);
    if(!this.ctx) {
      const Context=globalThis.AudioContext||globalThis.webkitAudioContext;
      if(!Context)return;
      try { this.ctx=new Context({latencyHint:'interactive'}); }
      catch { return; }
      this.init();
    }
    const ctx=this.ctx;
    if(ctx.state==='suspended' || ctx.state==='interrupted') return ctx.resume().catch(()=>{});
  }
  init() {
    const ctx=this.ctx;
    const gain=(amount,dest)=>{
      const g=ctx.createGain();
      g.gain.value=amount;
      g.connect(dest);
      return g;
    };
    const limiter=ctx.createDynamicsCompressor();
    limiter.threshold.value=-12;
    limiter.knee.value=6;
    limiter.ratio.value=12;
    limiter.attack.value=.002;
    limiter.release.value=.24;
    limiter.connect(ctx.destination);
    this.master=gain(0,limiter);
    const reverb=ctx.createConvolver();
    reverb.normalize=false;
    reverb.buffer=impulse(ctx);
    reverb.connect(this.master);
    const bus=wet=>{
      const g=gain(1,this.master);
      g.connect(gain(wet,reverb));
      return g;
    };
    this.ui=bus(.127);
    this.field=bus(.292);
    this.air=bus(.085);
    this.score=bus(.361);
    this.instruments=gain(1,this.score);
    this.options(this.settings);
    globalThis.document?.addEventListener('visibilitychange',()=>this.options());
    this.scoreAt=ctx.currentTime+.073;
  }

  options(prefs={}) {
    Object.assign(this.settings,prefs);
    if(!this.ctx) return;
    const {sound,volume,music}=this.settings, now=this.ctx.currentTime;
    follow(this.master.gain,sound&&!globalThis.document?.hidden?clip(volume):0,now,.026);
    follow(this.score.gain,clip(music),now,.042);
  }

  buffer(key) {
    if(this.cache.has(key)) return this.cache.get(key);
    const data=this.raw.get(key)??synth(key);
    this.raw.delete(key);
    let peak=.0001;
    const size=data.length;
    for(let i=0;i<size;i++) {
      data[i]*=min(1,i/24,(size-i)/min(size*.15,960));
      peak=max(peak,abs(data[i]));
    }
    const buffer=this.ctx.createBuffer(1,size,RATE);
    const values=buffer.getChannelData(0);
    for(let i=0;i<size;i++)values[i]=data[i]/peak;
    this.cache.set(key,buffer);
    return buffer;
  }

  // One short-lived voice per source, with an independent stereo bearing.
  voice(bus,key,at,level,pan=0,rate=1,hold=0,attack=0,loop=false,recording=null) {
    if(this.count>66 && !loop && bus!==this.ui)return;
    const ctx=this.ctx;
    const source=ctx.createBufferSource();
    source.buffer=recording??this.buffer(key);
    source.playbackRate.value=rate;
    const amp=ctx.createGain();
    const stereo=ctx.createStereoPanner();
    stereo.pan.value=clip(pan,-1,1);
    source.connect(amp);amp.connect(stereo);stereo.connect(bus);
    source.loop=loop;
    const start=max(at,ctx.currentTime);
    amp.gain.value=level;
    let end=0;
    if(hold>0) {
      const duration=min(hold,source.buffer.duration/rate-.003);
      const rise=min(attack,duration*.49);
      const release=min(.45,duration*.42);
      amp.gain.setValueAtTime(0,start);
      amp.gain.linearRampToValueAtTime(level,start+rise);
      amp.gain.setValueAtTime(level,start+duration-release);
      amp.gain.linearRampToValueAtTime(0,start+duration);
      end=start+duration+.01;
    }
    this.count++;
    source.onended=()=>{
      this.count--;
      source.disconnect();amp.disconnect();stereo.disconnect();
    };
    source.start(start);
    if(end)source.stop(end);
    return {source,gain:amp.gain,pan:stereo.pan};
  }

  gate(key,delay) {
    const t=this.ctx.currentTime;
    if((this.gates.get(key)||0)>t)return false;
    this.gates.set(key,t+delay);
    return true;
  }
  play(name,pan=0,volume=1) {
    if(!this.ctx||!this.settings.sound||!this.gate(name,.036))return;
    if(this.scene?.map?.range&&this.battle.command(name,volume,pan))return
    const now=this.ctx.currentTime;
    const note=(key,v,offset=0,rate=1,hold,attack)=>this.voice(this.ui,key,now+offset,v*volume,pan,rate,hold,attack);
    switch(name) {
      case 'click':
        note('peg',.236,0,1.43);note('cloth',.046,0,1.69);break;
      case 'select':
        note('peg',.194,0,.9);note('token',.077,.026,.81);break;
      case 'order':case 'attack':case 'hold':case 'retreat':
        note('wood',.179,0,1.37);note('peg',.145,.048,.883);break;
      case 'place':
        note('wood',.242,0,.82);note('step',.192,.042,.56);note('peg',.16,.116,.764);break;
      case 'pause':case 'resume':
        note('cloth',.102,0,.728);note(57,.101);break;
      case 'error':
        note('wood',.226,0,.62);note('peg',.157,.102,.492);break;
      case 'won':case 'lost': {
        const win=name==='won';
        const motif=win?[50,57,62,66,69,74]:[50,48,45,38];
        this.busyUntil=now+4;
        follow(this.instruments.gain,.08,now,.113);
        note('bell',.182,0,win?1.13:.568);
        motif.forEach((m,i)=>{
          const delay=(win?.231:.43)*i;
          note(m,.197,delay);
          if(i<4)note('horn',.094,delay,pitch(m-50),win?1.52:1.824,.092);
        });
        note('drum',.27,0,win?1:.71);
        break;
      }
    }
  }

  // Project world positions onto the camera's right vector, never absolute X.
  location(e,view) {
    if(!view||e.x==null||e.z==null)return [0,1];
    const x=e.x-view.x,z=e.z-view.z;
    const side=x*view.c-z*view.s, ahead=x*view.s+z*view.c;
    const pane=max(view.span*view.aspect*.55,9), depth=max(view.span*.72,12);
    const pan=side/pane,edge=max(abs(pan),abs(ahead/depth));
    const level=clip((1.42-edge)/.52)/sqrt(1+(x*x+z*z)/392);
    return [clip(pan,-1,1),level];
  }

  event(e,view,speed=1) {
    if(!this.ctx||!this.settings.sound)return;
    const now=this.ctx.currentTime;
    const kind=e.type;
    if(kind==='news'||kind==='fire'||kind==='feast'){
      const motif=kind==='fire'?[.68,.68,.68]:kind==='feast'?[.96,1.2,1.43,1.92]:[1.2,.96]
      motif.forEach((v,i)=>this.voice(this.ui,'bell',now+i*.21,.119,0,v))
      return
    }
    if(kind==='warn'||kind==='wave') {
      const wave=kind==='wave';
      const calls=wave?[38,45,50]:[50,45];
      calls.forEach((m,i)=>this.voice(this.ui,'horn',now+i*.411,.135,i%2?.164:-.134,pitch(m-50),i===calls.length-1?1.17:.485,.081));
      this.voice(this.ui,wave?'drum':'bell',now,.168,0,wave?.847:.66);
      this.storm=now+(wave?15:6);
      return;
    }
    if(e.team===1 && view?.sources && !view.visible(e))return;
    const [pan,volume]=this.location(e,view);
    const milestone=!e.team && ['build','train','upgrade'].includes(kind);
    if(volume<.025&&!milestone&&!(!e.team&&(kind==='bayonetFix'||kind==='bayonetOff')))return;
    if(view?.map?.range&&this.battle.event(e,view,pan,volume,speed))return;
    const amp=milestone?max(.45,volume):volume;
    const tone=.886+this.random()*.227;
    const noise=(key,g,offset=0,rate=1,dir=pan,hold=0,attack=0)=>
      this.voice(this.field,key,now+offset,amp*g,dir,rate*tone,hold,attack);
    if(kind==='pave'){
      if(!this.gate('pave',.12))return
      noise('stone',.23,0,.81);noise('step',.21,.097,.74);noise('peg',.17,.24,.68)
      if(e.completed)noise('bell',.15,.45,1.3)
    }else if(kind==='shot') {
      if(e.entityType==='fieldgun'){
        if(!this.gate('fieldgun-shot',.20))return
        noise('musket-c',.60,0,.66);noise('round-earth',.62,.065,.49);noise('crumble',.24,.155,.58)
        return
      }
      if(e.entityType==='musketeer'){
        const layer=(e.sourceId??e.targetId??0)%3;
        if(!this.gate('musket-'+e.team+'-'+layer,.09))return;
        noise(['musket-a','musket-b','musket-c'][layer],.47,layer*.013,.95+layer*.027,pan);
        return
      }
      if(!this.gate('shot',.061))return;
      noise('bow',.153,0,1.22);
      const target=this.location({x:e.targetX,z:e.targetZ},view);
      noise('swish',.128,.042,1.323,(pan+target[0])*.5);
    } else if(kind==='grenadeLand') {
      noise('round-earth',.32,0,1.18);noise('steel',.15,.025,1.28)
    } else if(kind==='grenadeImpact') {
      noise('musket-c',.63,0,.78);noise('round-earth',.76,.02,.68);noise('crumble',.46,.10,.93)
    } else if(kind==='gunImpact') {
      if(!this.gate('gunImpact',.10))return
      noise('round-earth',.60,0,.63);noise('crumble',.36,.052,.77);noise('stone',.14,.10,.85)
    } else if(kind==='roundImpact') {
      if(!this.gate('round-'+e.team+'-'+e.surface,.042))return;
      const kind=e.surface==='wood'?'round-wood':e.surface==='stone'?'round-stone':e.surface==='earth'?'round-earth':'round-cloth';
      noise(kind,kind==='round-cloth'?.29:.38,.007,.95+.1*this.random(),pan)
    } else if(kind==='dagger') {
      if(this.gate('dagger',.12)){noise('swish',.075,0,.91);noise('round-cloth',.22,.024,.97)}
    } else if(kind==='pike'||kind==='bayonet') {
      if(this.gate('pike',.08))noise('swish',.12,.014,.86)
    } else if(kind==='hit') {
      if(e.entityType==='musketeer'||e.entityType==='fieldgun')return;
      this.storm=now+8;
      if(!this.gate('hit',.045))return;
      const blunt=['tower','hall','archer'].includes(e.entityType);
      noise('wood',.25,0,blunt?1.29:.774);
      noise(blunt?'step':'round-cloth',blunt?.159:.21,.014,blunt?.81:.93);
      if(!blunt&&this.random()<.54)noise('swish',.096,0,1.418);
    } else if(kind==='death') {
      if(!military.has(e.entityType)) {
        noise('crumble',.436);noise('wood',.279,.122,.476);noise('stone',.246,.421,.582);
      } else if(this.gate('fall',.198)) {
        noise(e.entityType==='rider'?'whinny':'cry',.128,0,.918);
        noise('step',.208,.242,.566);noise('cloth',.098,.26,.76);
      }
    } else if(kind==='gather') {
      if(!this.gate('gather',.198))return;
      const key={stone:'stone',gold:'token',wood:'wood',food:'cloth'}[e.resource]||'cloth';
      noise(key,e.resource==='wood'?.254:.154,0,.926);
      if(e.resource==='wood'){noise('cloth',.121,.064,.89);noise('peg',.10,.09,.75)}
    } else if(milestone&&this.gate('milestone',.212)) {
      if(kind==='train'){
        noise(e.entityType==='rider'?'whinny':'cloth',.172);
        noise('token',.089,.092,.742);
      }else{
        noise('wood',.186);noise('stone',.099,.054);
        noise('bell',.152,.129,kind==='build'?1.133:1.517);
      }
    }
  }

  // Schedule a small lookahead on the sample clock. A slow render frame or
  // a hidden tab never emits an accumulated burst of overdue notes.
  music(now,game,paused) {
    if(!this.settings.music)return;
    const battle=!!game && !paused && now<this.storm;
    const chapter=game?.mission??0;
    const key=[0,2,-2,5,-3,3][chapter];
    const beat=battle?.247:game?.326:.364;
    if(this.scoreAt<now-.13)this.scoreAt=now+.018;
    while(this.scoreAt<now+.22){
      const step=this.tick%6;
      const bar=floor(this.tick/6), measure=bar%16;
      const cycle=floor(bar/16);
      const c=chords[measure];
      const at=this.scoreAt;
      const sparse=game&&!battle && (cycle%4===2||cycle%5===4);
      const note=(name,midi,level,offset,pan,duration,attack)=>{
        const open=name==='lute';
        const base=name==='horn'?50:55;
        this.voice(this.instruments,open?midi+key:name,at+offset,level,pan,
          open?1:pitch(midi+key-base),duration,attack);
      };
      if(step===0) {
        note('viol',c[0],.193,0,-.214,beat*6.79,.413);
        if(!sparse || measure%2===0)
          note('viol',c[1],.117,.076,.336,beat*6.45,.482);
        if((bar%4===0||battle)&&!sparse)
          note('horn',c[2],battle?.11:.069,.122,.136,beat*4.74,.312);
      }
      if(!sparse || measure%4===0) {
        const pattern=arpeggios[(cycle+measure+(battle?1:0))%4];
        const idx=pattern[step];
        if(idx!==-1)note('lute',c[idx],(step%3?.103:.172)*(battle?.665:1),
          .014*this.random(),-.34+.21*this.random(),0,0);
        if(!battle || cycle%2===0) {
          for(const [when,midi,length] of tune[measure]) {
            if(when!==step)continue;
            if(cycle%3===1)note('lute',midi,.241,.021,.264);
            else note('viol',midi,.137,.037,.27,beat*(length+.32),.125);
          }
        }
      }
      if(battle) {
        if(step===0||step===3||step===5)
          this.voice(this.instruments,'drum',at,step===0?.34:.209,step?.23:-.17,step===5?1.49:.894);
        if(step%3===0)note('horn',c[step===0?0:1],.141,.017,-.149,.557,.087);
        if(step===2 || step===4)this.voice(this.instruments,'peg',at,.072,.44,.434);
      } else if(!sparse && measure===15 && step===0) {
        this.voice(this.instruments,'drum',at,.164,0,.74);
      }
      this.tick++;
      this.scoreAt+=beat;
    }
  }

  surroundings(now,game,view) {
    // FieldAudio owns unit movement and occasional bird calls in battle.
    // Never start the campaign soundscape while field recordings load.
    if(game?.map?.range)return;
    const rng=this.random;
    if(now>=this.nextBird) {
      this.nextBird=now+3.4+rng()*8.65;
      if(now>this.storm) {
        const side=(rng()-.5)*1.842, type=rng()>.57?'lark':'thrush';
        const n=2+floor(rng()*4), rate=.78+rng()*.342;
        for(let i=0;i<n;++i)
          this.voice(this.air,type,now+i*.182+rng()*.038,.026+rng()*.028,
            side+i*.019,rate*(.91+rng()*.184));
      }
    }
    if(!game||this.pause||!view||game.rangeResult)return;

    if(now>=this.nextFoot || now>=this.nextWork) {
      let walker=null,work=null;
      let w=0,b=0;
      if(now>=this.nextFoot)for(const f of game.supply?.loads??[]){
        if(!f.travel||!f.path)continue
        const d=(f.x-view.x)**2+(f.z-view.z)**2
        if(d>625)continue
        const power=(f.cart?1.27:.64)/(1+d/140)
        if(power>w){walker=f;w=power}
      }
      for(const u of game.units) {
        const walk=u.anim==='walk' && now>=this.nextFoot;
        const build=u.anim==='work' && u.task!=='gather' && now>=this.nextWork;
        if(!walk&&!build)continue;
        if(u.team && view.sources && !view.visible(u))continue;
        const d=(u.x-view.x)**2+(u.z-view.z)**2;
        if(d>778)continue;
        const v=(.54+rng()*.648)/(1+d/204);
        if(walk&&v>w){w=v;walker=u;}
        if(build&&v>b){b=v;work=u;}
      }
      if(now>=this.nextFoot) {
        this.nextFoot=now+.18;
        if(walker) {
          const [p,g]=this.location(walker,view);
          const mounted=walker.type==='rider'||walker.cart;
          if(walker.cart){
            this.voice(this.field,'wheel',now+.07,g*.215,p,.86+rng()*.18)
            if(rng()<.5)this.voice(this.field,'peg',now+.158,g*.086,p,.7+rng()*.24)
          }
          this.nextFoot=now+(mounted?.247:.31)+.046*rng();
          this.voice(this.field,mounted?'hoof':'step',now,g*(mounted?.162:.102),p,.851+.23*rng());
          if(mounted)this.voice(this.field,'hoof',now+.094,g*.119,p,.943+.168*rng());
          if(rng()<.41)this.voice(this.field,'cloth',now+.02,g*.048,p,1.449);
        }
      }
      if(now>=this.nextWork) {
        this.nextWork=now+.252;
        if(work){
          this.nextWork=now+.709+.254*rng();
          const [p,g]=this.location(work,view);
          this.voice(this.field,'wood',now,g*.143,p,.846+rng()*.193);
          this.voice(this.field,'peg',now+.074,g*.088,p,.81);
        }
      }
    }
    if(now<this.nextTown)return;
    this.nextTown=now+3.74+rng()*4.65;
    for(const building of game.buildings){
      if(building.team||building.progress<1)continue;
      const [p,g]=this.location(building,view);
      if(g<.28)continue;
      if(now>=this.nextBell && building.type==='hall'){
        this.nextBell=now+39+rng()*36;
        this.voice(this.air,'bell',now,.093*g,p,.704);
        this.voice(this.air,'bell',now+1.452,.058*g,p,.704);
        break;
      }
      if(building.type==='stable' && rng()<.314) {
        this.voice(this.air,'whinny',now,g*.069,p,.913);
        break;
      }
      if(building.type==='farm'||building.type==='smithy'){
        for(let i=0;i<3;i++)
          this.voice(this.air,building.type==='farm'?'wood':'steel',now+.43*i,.063*g,p,.647+.073*rng());
        break;
      }
    }
  }

  frame(game,view,paused,speed=1) {
    if(!this.ctx)return;
    if(!this.settings.sound||this.ctx.state!=='running'){
      this.battle.leave()
      return
    }
    const now=this.ctx.currentTime;
    if(this.scene!==game){
      this.battle.leave()
      this.scene=game;
      this.storm=0;
      this.busyUntil=0;
      this.tick=game?(game.mission||0)*24:0;
      this.scoreAt=now+.102;
    }
    if(game?.map?.range)this.battle.frame(game,view,paused,speed)
    const dim=Boolean(game&&paused);
    if(this.pause!==dim){
      this.pause=dim;
      follow(this.field.gain,dim?.079:1,now,.082);
      follow(this.air.gain,dim?.302:1,now,.166);
    }
    const level=this.duck?.30:now<this.busyUntil?.08:dim?.388:game?.84:1;
    if(this.scoreLevel!==level){
      this.scoreLevel=level;
      follow(this.instruments.gain,level,now,.333);
    }
    this.music(now,game,paused);
    this.surroundings(now,game,view);
  }
}
