// Half-metre navigation lattice. The terrain is sampled once per campaign map.
// Buildings, mines and standing trees only invalidate the obstacle overlay.
const S = 2
const D = Math.SQRT2
const sq = n => n * n

export class Navigation {
  constructor(map) {
    const w = this.w = Math.round(map.width * S)
    const h = this.h = Math.round(map.height * S)
    const n = w * h
    this.rev = 0
    this.terrain = new Uint8Array(n)
    this.occupied = new Uint8Array(n)
    this.region = new Int32Array(n)
    this.previous = new Int32Array(n)
    this.g = new Float64Array(n)
    this.f = new Float64Array(n)
    this.index = new Int32Array(n)
    this.heap = new Int32Array(n + 1)
    this.directions = [-w, 1, w, -1, -w + 1, w + 1, w - 1, -w - 1]
    // Keep unit centres inside the banks, even during crowd separation.
    for (let z = 0; z < h; z++) for (let x = 0; x < w; x++) {
      if (x && z && x < w - 1 && z < h - 1 && !map.blocked((x + .5) / S, (z + .5) / S)) continue
      const i = x + w * z
      this.terrain[i] = 1
      if (x) this.terrain[i - 1] = 1
      if (x < w - 1) this.terrain[i + 1] = 1
      if (z) this.terrain[i - w] = 1
      if (z < h - 1) this.terrain[i + w] = 1
    }
  }

  rebuild(buildings, nodes, overlay) {
    this.rev++
    this.occupied.set(this.terrain)
    for (const b of buildings) this.mark(b)
    for (const b of nodes) this.mark(b)
    overlay?.()
    this.labelRegions()
  }

  // Share only the scratch space of synchronous A* searches. The two
  // overlays have independent walkability and connected components.
  overlay(){
    return Object.assign(Object.create(Navigation.prototype),this,{
      occupied:this.occupied.slice(),region:new Int32Array(this.region.length)
    })
  }
  forRiders(trees,canopyRadius){
    const {w,occupied}=this
    const nav=Object.assign(Object.create(Navigation.prototype),this,{
      occupied:new Uint8Array(occupied.length),region:new Int32Array(occupied.length)
    })
    for(const tree of trees)if(tree.type==='wood')nav.mark(tree,canopyRadius)
    const canopy=nav.occupied
    nav.occupied=occupied.slice()
    // Erode the union of crowns by a metre. A road or a clearing stays
    // passable, but gaps between trunks in the interior do not.
    for(let i=0;i<canopy.length;i++)if(canopy[i]&&canopy[i-S]&&canopy[i+S]&&canopy[i-w*S]&&canopy[i+w*S])
      nav.occupied[i]=1
    // Isolated holes among the trees are not reachable from either camp.
    const main=nav.labelRegions()
    for(let i=0;i<nav.region.length;i++)if(nav.region[i]&&nav.region[i]!==main){
      nav.region[i]=0
      nav.occupied[i]=1
    }
    return nav
  }

  labelRegions() {
    // Label connected regions to reject unreachable orders without exhaustive A*.
    const {region, occupied, heap} = this
    region.fill(0)
    let c = 0,largest=0,main=0
    for (let start = 0; start < occupied.length; start++) {
      if (occupied[start] || region[start]) continue
      region[start] = ++c
      heap[0] = start
      let tail=1
      for (let head = 0; head < tail; head++) {
        const i = heap[head]
        for (let d = 0; d < 4; d++) {
          const j = i + this.directions[d]
          if (!occupied[j] && !region[j]) {
            region[j] = c
            heap[tail++] = j
          }
        }
      }
      if(tail>largest){largest=tail;main=c}
    }
    return main
  }

  mark(b,radius=b.radius+.44) {
    const x = b.x * S - .5, z = b.z * S - .5, r = radius * S
    for (let j = Math.max(0, Math.ceil(z - r)); j <= Math.min(this.h - 1, z + r); j++)
      for (let i = Math.max(0, Math.ceil(x - r)); i <= Math.min(this.w - 1, x + r); i++)
        if (sq(i - x) + sq(j - z) < r * r) this.occupied[j * this.w + i] = 1
  }

  cell(x, z) {
    if (x < 0 || z < 0 || x * S >= this.w || z * S >= this.h) return -1
    return Math.floor(x * S) + Math.floor(z * S) * this.w
  }
  free(x, z) { return !!this.region[this.cell(x, z)] }
  point(i) { return {x:(i % this.w + .5) / S, z:(Math.floor(i / this.w) + .5) / S} }

  // Find a reachable place at a clicked position, or on its nearest edge.
  project(x, z, from = null, limit = Infinity) {
    const {w, h, region} = this
    const component = from && region[this.cell(from.x, from.z)]
    const valid = i => component ? region[i] === component : region[i] > 0
    if (valid(this.cell(x,z))) return {x,z}
    const sx = Math.max(0, Math.min(w - 1, Math.floor(x * S)))
    const sz = Math.max(0, Math.min(h - 1, Math.floor(z * S)))
    let best = -1, dist = limit * limit, score = Infinity
    const consider = (a,b) => {
      if (a < 0 || a >= w || b < 0 || b >= h || !valid(b * w + a)) return
      const ax = (a + .5) / S, az = (b + .5) / S
      const d = sq(ax - x) + sq(az - z)
      if (d > limit * limit) return
      const s = d + (from ? .04 * Math.hypot(ax - from.x, az - from.z) : 0)
      if (s < score) { best = b * w + a; dist = d; score = s }
    }
    consider(sx, sz)
    for (let k = 1; k <= Math.max(w,h) && k <= Math.sqrt(dist) * S + 1; k++) {
      for (let i = -k; i <= k; i++) {
        consider(sx + i, sz + k)
        consider(sx + i, sz - k)
        if (Math.abs(i) < k) {
          consider(sx + k, sz + i)
          consider(sx - k, sz + i)
        }
      }
    }
    return best === -1 ? null : this.point(best)
  }

  // Traverse crossed cells rather than sampling at waypoints. Do not cut
  // diagonally between obstacles when a line passes through a grid vertex.
  line(ax, az, bx, bz) {
    const {w, occupied} = this
    let i = this.cell(ax,az)
    const end = this.cell(bx,bz)
    if (i < 0 || end < 0 || occupied[i] || occupied[end]) return false
    const dx = (bx - ax) * S, dz = (bz - az) * S
    const stepX = dx > 0 ? 1 : -1, stepZ = dz > 0 ? w : -w
    const incX = dx ? Math.abs(1 / dx) : Infinity
    const incZ = dz ? Math.abs(1 / dz) : Infinity
    let tx = dx ? (Math.floor(ax * S) + (dx > 0 ? 1 : 0) - ax * S) / dx : Infinity
    let tz = dz ? (Math.floor(az * S) + (dz > 0 ? 1 : 0) - az * S) / dz : Infinity
    while (i !== end) {
      if (i % w === end % w) { i += stepZ; tz += incZ }
      else if (Math.floor(i / w) === Math.floor(end / w)) { i += stepX; tx += incX }
      else if (tx < tz - 1e-8) { i += stepX; tx += incX }
      else if (tz < tx - 1e-8) { i += stepZ; tz += incZ }
      else {
        if (occupied[i + stepX] || occupied[i + stepZ]) return false
        i += stepX + stepZ
        tx += incX
        tz += incZ
      }
      if (occupied[i]) return false
    }
    return true
  }

  push(i) {
    const {heap, index, f} = this
    let j = index[i] || ++this.count
    while (j > 1 && f[i] < f[heap[j >> 1]]) {
      heap[j] = heap[j >> 1]
      index[heap[j]] = j
      j >>= 1
    }
    heap[j] = i
    index[i] = j
  }
  pop() {
    const {heap,index,f} = this
    const out = heap[1], end = heap[this.count--]
    if (this.count) {
      let j = 1
      while (j * 2 <= this.count) {
        let k = j * 2
        if (k < this.count && f[heap[k+1]] < f[heap[k]]) k++
        if (f[end] <= f[heap[k]]) break
        heap[j] = heap[k]
        index[heap[j]] = j
        j = k
      }
      heap[j] = end
      index[end] = j
    }
    index[out] = -1
    return out
  }

  path(from, x, z, reach = 0) {
    if(from.towing&&this.tracks?.haul&&!reach)return this.tracks.haul(this,from,{x,z})
    const plain=this.shortest(from,x,z,reach)
    if(!this.tracks||!plain?.length||reach||!from.support)return plain
    return this.tracks.choose(this,from,plain)??plain
  }

  shortest(from, x, z, reach = 0) {
    const {w, occupied, g, f, previous, index, directions} = this
    const start = this.cell(from.x, from.z)
    if (start < 0 || occupied[start]) return null
    let dest
    if (reach) {
      const d = Math.hypot(from.x - x, from.z - z)
      if (d <= reach) return []
      const r = (reach - .08) / d
      dest = {x:x + (from.x - x) * r, z:z + (from.z - z) * r}
      if (this.line(from.x, from.z, dest.x, dest.z)) return [dest]
      if (!this.project(x,z,from,reach)) return null
    } else {
      dest = this.project(x,z,from)
      if (!dest) return null
      if (this.line(from.x,from.z,dest.x,dest.z)) return [dest]
      x = dest.x
      z = dest.z
    }
    const goal = this.cell(x,z)
    const gx = x * S - .5, gz = z * S - .5
    const r2 = sq(reach * S)
    this.count = 0
    index.fill(0)
    g[start] = f[start] = 0
    this.push(start)
    while (this.count) {
      const i = this.pop()
      if (reach ? sq(i % w - gx) + sq(Math.floor(i / w) - gz) <= r2 : i === goal) {
        const reverse = [reach ? this.point(i) : dest]
        for (let j = i; j !== start; ) {
          j = previous[j]
          if (j !== start) reverse.push(this.point(j))
        }
        const smooth = []
        let last = from
        for (let k = reverse.length - 1; k >= 0; k--) {
          while (k > 0 && this.line(last.x,last.z,reverse[k-1].x,reverse[k-1].z)) k--
          last = reverse[k]
          smooth.push(last)
        }
        return smooth
      }
      for (let d = 0; d < 8; d++) {
        const j = i + directions[d]
        if (occupied[j] || index[j] < 0) continue
        if (d >= 4 && (occupied[i + directions[d-4]] || occupied[i + directions[(d-3) % 4]])) continue
        const cost = g[i] + (d < 4 ? 1 : D)
        if (index[j] && cost >= g[j]) continue
        const dx = Math.abs(j % w - gx), dz = Math.abs(Math.floor(j / w) - gz)
        g[j] = cost
        // A modest weighted octile heuristic keeps simultaneous long marches
        // responsive. The output path is straightened before units follow it.
        f[j] = cost + 1.24 * (Math.max(dx,dz) + .414 * Math.min(dx,dz))
        previous[j] = i
        this.push(j)
      }
    }
    return null
  }
}
