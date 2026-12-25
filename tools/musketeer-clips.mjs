// Packs a few clips of the CC0 Quaternius Universal Animation Library into the
// compact file the engine plays on the new musketeer. Only the joints the
// soldier is rigged with are kept; everything is stored as base64 typed arrays.
//   node tools/musketeer-clips.mjs <UAL1_Standard.glb> [<UAL1_Standard_RM.glb>] <out.json>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { Matrix4, Quaternion, Vector3 } from 'three';

const JOINTS = ['root', 'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head',
  'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r',
  'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r'];
// Engine name ← library clip. An entry may also be [clip, first frame, last frame, loop]:
// the range is inclusive and may run past the end of a looping clip.
const CLIPS = {
  idle: 'Idle_Loop', walk: 'Walk_Loop', jog: 'Jog_Fwd_Loop',
  // Right knee on the ground. Only the pelvis and the legs are used; this is the stretch
  // where they do not move at all.
  kneel: ['Fixing_Kneeling', 94, 108],
  // Falls on the back. The clip gets up again at its end, so it is cut where the body lies still.
  death: ['Death01', 0, 52, false],
  // Flinch. The clip jumps from its recovered frame to the flinch, so it starts on that frame.
  hit: ['Hit_Chest', 10, 20, false]
};
const T_SCALE = 16384, Q_SCALE = 32767;

function readGLB(path) {
  const b = readFileSync(path);
  if (b.readUInt32LE(0) !== 0x46546C67) throw new Error('not a GLB: ' + path);
  let off = 12, json = null, bin = null;
  while (off < b.length) {
    const len = b.readUInt32LE(off), type = b.readUInt32LE(off + 4), start = off + 8;
    if (type === 0x4E4F534A) json = JSON.parse(b.subarray(start, start + len).toString('utf8'));
    else if (type === 0x004E4942) bin = b.subarray(start, start + len);
    off += 8 + len;
  }
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const views = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
  function accessor(i) {
    const a = json.accessors[i];
    if (a.bufferView === undefined) return new Float32Array(a.count * comps[a.type]);
    const bv = json.bufferViews[a.bufferView], n = comps[a.type];
    const src = new views[a.componentType](bin.buffer, bin.byteOffset + (bv.byteOffset || 0) + (a.byteOffset || 0));
    const stride = (bv.byteStride || n * src.BYTES_PER_ELEMENT) / src.BYTES_PER_ELEMENT;
    const out = new Float32Array(a.count * n);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = src[k * stride + c];
    return out;
  }
  return { json, accessor };
}

function load(path) {
  const { json: J, accessor } = readGLB(path), N = J.nodes;
  const parent = new Array(N.length).fill(-1);
  N.forEach((n, i) => (n.children || []).forEach(c => parent[c] = i));
  const byName = new Map(N.map((n, i) => [n.name, i]));
  const keep = JOINTS.map(name => {
    if (!byName.has(name)) throw new Error('joint missing: ' + name);
    return byName.get(name);
  });
  const kept = new Set(keep);
  for (const j of keep) if (parent[j] >= 0 && !kept.has(parent[j]) && N[j].name !== 'root')
    throw new Error('joint outside the kept tree: ' + N[j].name);
  const local = i => ({
    t: N[i].translation || [0, 0, 0], q: N[i].rotation || [0, 0, 0, 1]
  });
  function clip(name) {
    const a = J.animations.find(x => x.name === name);
    if (!a) throw new Error('clip missing: ' + name);
    const times = accessor(a.samplers[0].input);
    const channels = new Map();
    for (const ch of a.channels) {
      const node = ch.target.node;
      if (!kept.has(node) || ch.target.path === 'scale') continue;
      const s = a.samplers[ch.sampler];
      const t = accessor(s.input), out = accessor(s.output);
      const entry = channels.get(node) || {};
      entry[ch.target.path] = { t, out, n: out.length / t.length };
      channels.set(node, entry);
    }
    return { name, times, channels, frames: times.length };
  }
  return { clip, local, keep, byName, json: J };
}

function sample(entry, time, into, offset) {
  const { t, out, n } = entry;
  let k = 0;
  while (k < t.length - 1 && t[k + 1] < time) k++;
  const b = Math.min(k + 1, t.length - 1), span = Math.max(1e-9, t[b] - t[k]);
  const u = Math.min(1, Math.max(0, (time - t[k]) / span));
  for (let c = 0; c < n; c++) into[offset + c] = out[k * n + c] + (out[b * n + c] - out[k * n + c]) * u;
}

function pack(clip, lib, range = null) {
  const { keep } = lib, joints = keep.length;
  // Source frames to keep, in playback order.
  const frames = [];
  for (let f = 0; f < (range ? range[1] - range[0] + 1 : clip.frames); f++) {
    frames.push(range ? (range[0] + f) % clip.frames : f);
  }
  const t = new Int16Array(frames.length * joints * 3), q = new Int16Array(frames.length * joints * 4);
  const row = new Float32Array(7), moving = new Set();
  const previous = new Float32Array(joints * 4);
  for (let j = 0; j < joints; j++) previous.set(lib.local(keep[j]).q, j * 4);
  for (let f = 0; f < frames.length; f++) {
    const time = clip.times[frames[f]];
    for (let j = 0; j < joints; j++) {
      const ch = clip.channels.get(keep[j]) || {}, rest = lib.local(keep[j]);
      const tt = ch.translation || { out: new Float32Array(rest.t), t: clip.times, n: 3 };
      const rr = ch.rotation || { out: new Float32Array(rest.q), t: clip.times, n: 4 };
      sample(tt, time, row, 0); sample(rr, time, row, 3);
      const restT = rest.t, restQ = rest.q;
      for (let c = 0; c < 3; c++) if (Math.abs(row[c] - restT[c]) > 1e-4) moving.add(j);
      let dot = 0;
      for (let c = 0; c < 4; c++) dot += row[3 + c] * previous[j * 4 + c];
      const sign = dot < 0 ? -1 : 1;
      for (let c = 0; c < 4; c++) previous[j * 4 + c] = row[3 + c] * sign;
      for (let c = 0; c < 4; c++) {
        const v = row[3 + c] * sign;
        q[(f * joints + j) * 4 + c] = Math.max(-Q_SCALE, Math.min(Q_SCALE, Math.round(v * Q_SCALE)));
      }
      for (let c = 0; c < 3; c++) {
        const v = Math.abs(row[c] - restT[c]) < 1e-5 ? restT[c] : row[c];
        t[(f * joints + j) * 3 + c] = Math.max(-32768, Math.min(32767, Math.round(v * T_SCALE)));
      }
    }
  }
  return { t, q, moving: [...moving].map(j => JOINTS[j]) };
}

// Forward kinematics of one frame, to report what the engine will show.
function pose(world, t, q, joints, parents, frame) {
  const m = new Matrix4(), p = new Quaternion(), s = new Vector3(1, 1, 1), r = new Vector3();
  for (let j = 0; j < joints; j++) {
    const base = (frame * joints + j);
    m.compose(r.set(t[base * 3] / T_SCALE, t[base * 3 + 1] / T_SCALE, t[base * 3 + 2] / T_SCALE),
      p.set(q[base * 4] / Q_SCALE, q[base * 4 + 1] / Q_SCALE, q[base * 4 + 2] / Q_SCALE, q[base * 4 + 3] / Q_SCALE).normalize(), s);
    world[j] = parents[j] < 0 ? m.clone() : world[parents[j]].clone().multiply(m);
  }
}

const [inPlace, withMotion, out] = process.argv.slice(2);
if (!inPlace || !out) { console.error('usage: node tools/musketeer-clips.mjs <UAL1_Standard.glb> [<RM.glb>] <out.json>'); process.exit(2); }
const lib = load(inPlace), motion = withMotion ? load(withMotion) : null;
// Rest transform of every kept joint, and parents by name so the file does
// not depend on node order in the GLB.
const restT = [], restQ = [], parents = [];
const N = lib.json.nodes, parentOf = new Array(N.length).fill(-1);
N.forEach((n, i) => (n.children || []).forEach(c => parentOf[c] = i));
for (let j = 0; j < JOINTS.length; j++) {
  const { t, q } = lib.local(lib.keep[j]);
  restT.push(...t); restQ.push(...q);
  const p = parentOf[lib.keep[j]];
  parents.push(JOINTS.includes(N[p]?.name) ? JOINTS.indexOf(N[p].name) : -1);
}
const b64 = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
const doc = { v: 1, fps: 30, joints: JOINTS, parent: parents,
  restT: b64(new Int16Array(restT.map(v => Math.round(v * T_SCALE)))),
  restQ: b64(new Int16Array(restQ.map(v => Math.round(v * Q_SCALE)))) };
const clips = {};
const world = [];
for (const [name, spec] of Object.entries(CLIPS)) {
  const [source, from = 0, to = null, loop = true] = typeof spec === 'string' ? [spec] : spec;
  const clip = lib.clip(source), count = to === null ? clip.frames : to - from + 1;
  const { t, q, moving } = pack(clip, lib, to === null ? null : [from, to]);
  let speed = 0;
  if (motion && loop) {
    const rm = motion.clip(source), root = rm.channels.get(motion.byName.get('root'))?.translation;
    if (root) speed = (root.out[(rm.frames - 1) * 3 + 2] - root.out[2]) / rm.times[rm.frames - 1];
  }
  clips[name] = { frames: count, loop, speed, t: b64(t), q: b64(q) };
  let foot = [1e9, -1e9], pelvis = [1e9, -1e9];
  for (let f = 0; f < count; f++) {
    pose(world, t, q, JOINTS.length, parents, f);
    for (const j of [JOINTS.indexOf('foot_l'), JOINTS.indexOf('foot_r')]) {
      const y = world[j].elements[13];
      foot = [Math.min(foot[0], y), Math.max(foot[1], y)];
    }
    const y = world[JOINTS.indexOf('pelvis')].elements[13];
    pelvis = [Math.min(pelvis[0], y), Math.max(pelvis[1], y)];
  }
  console.log(name.padEnd(5), source.padEnd(14), 'frames', String(count).padStart(3),
    'duration', ((count - 1) / doc.fps).toFixed(2), 'speed', speed.toFixed(2), 'm/s', loop ? 'loop' : 'once',
    '| foot y', foot.map(x => x.toFixed(3)).join('-'), '| pelvis y', pelvis.map(x => x.toFixed(3)).join('-'),
    '| moving joints:', moving.join(' ') || 'none');
}
doc.clips = clips;
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(doc) + '\n');
const bytes = readFileSync(out).length;
console.log('written', out, (bytes / 1024).toFixed(1), 'KB', 'joints', JOINTS.length, 'parents', parents.join(','));
