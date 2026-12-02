import { makeRng } from './rng'
import { createEcology, type Ecology } from './ecology'
import { DEFAULT_SPEC, DEFAULT_TIME, type LevelSpec, type LevelTime } from './levels'
import type { ClueKind, GoalKind } from './goals'
import { createHeightField, heightAt, sampleTerrain, slopeAt, type HeightField, type Terrain } from './terrain'

export const MAP_SIZE = 3000 // metres, centred on the start (origin): the same window as the 3D world
export const MAP_SEGMENTS = 256 // ~11.7 m per cell

export interface Point {
  x: number
  z: number
}

/** The whole level for the map layer: coarse terrain, start and exit. */
export interface Valley {
  seed: string
  field: HeightField
  map: Terrain
  start: Point
  /** where the level ends (the goal position) */
  village: Point
  goal: Goal
  clues: Clue[]
  /** a waymarked hiking trail to the goal (level 1): world points every ~4 m, from the map edge to the goal */
  trail?: Point[]
  /** journal line at the start (level design), instead of the goal's own */
  intro?: string
  /** the level's clock */
  time: LevelTime
  /** the compass strip in 3D (false in level 1: you find his at the end) */
  compass: boolean
  /** degrees: the bearing his compass is set to (the goal's bearing from the start), on bearing levels */
  bezel?: number
  /** level 1: the ruin where he slept, a little off the GR (his stove, and the fire steel: a side quest) */
  ruin?: Point
  /** level 1: the search area marked on the missing-person notice; reading the notice draws it on the map. The house
   *  lies inside it, off its centre (a zone to search, not a pin) */
  searchArea?: { x: number; z: number; r: number }
  /** a fire needs the fire steel (campaign levels: found in level 1, carried over) */
  fireSteel: boolean
  /** journal line on arrival, instead of the goal's own */
  found?: string
  /** what grows where (scenery) */
  ecology: Ecology
  /** named features drawn on the map once seen: summits and lakes */
  landmarks: Landmark[]
}

export interface Goal extends Point {
  kind: GoalKind
  /** radians around Y, for the 3D model (boat along the river, cave facing out of the cliff…) */
  rotation: number
}

export interface Clue extends Point {
  kind: ClueKind
  /** degrees from north: toward the next clue, or the goal for the last one */
  bearing: number
  /** a trail post whose arrow has snapped off: it gives no direction */
  broken?: boolean
  /** degrees: which way the prop faces, when not `bearing` (the closure barrier stands across the trail) */
  facing?: number
  /** journal line instead of the kind's own (the level tells it as his trace), `{dir}` = bearing */
  text?: string
  /** name in the journal and on the end screen, instead of the kind's own */
  name?: string
  /** a trail post that is also one of his traces (the initials carved in level 1) */
  his?: boolean
  /** only scenery to follow (a line of prints): never found, never in the journal, on the map or in the score */
  crumb?: boolean
  /** a text carved or written on it, shown whole when you stand by it (instead of the kind's own) */
  written?: string[]
}

export interface Landmark {
  kind: 'peak' | 'lake'
  x: number
  z: number
  label: string
}

/** The highest summits (well apart) and the lakes of the map. */
function findLandmarks(field: HeightField, map: Terrain): Landmark[] {
  const n = map.segments + 1
  const cell = map.size / map.segments
  const h = map.heights
  const W = 10
  const tops: { x: number; z: number; h: number }[] = []
  for (let iz = W; iz < n - W; iz += 2) {
    for (let ix = W; ix < n - W; ix += 2) {
      const c = h[iz * n + ix]
      let top = true
      for (let dz = -W; dz <= W && top; dz += 2) for (let dx = -W; dx <= W; dx += 2) if (h[(iz + dz) * n + ix + dx] > c) { top = false; break }
      if (top) tops.push({ x: -map.size / 2 + ix * cell, z: -map.size / 2 + iz * cell, h: c })
    }
  }
  tops.sort((a, b) => b.h - a.h)
  const out: Landmark[] = []
  for (const t of tops) {
    if (out.length >= 10) break
    if (out.some((o) => Math.hypot(o.x - t.x, o.z - t.z) < 450)) continue
    out.push({ kind: 'peak', x: t.x, z: t.z, label: `Summit, ${Math.round(t.h)} m` })
  }
  const half = map.size / 2
  for (const l of field.lakesNear(0, 0, map.size * 0.72)) {
    if (l.radius < 30 || Math.abs(l.x) > half || Math.abs(l.z) > half) continue
    out.push({ kind: 'lake', x: l.x, z: l.z, label: l.radius > 250 ? 'Lake' : 'Pond' })
  }
  return out
}

/**
 * The easiest walking line from `from` to `to` (Dijkstra on the map grid): steep ground costs a lot more than
 * its length (a trail goes round a hill or zigzags up it rather than straight over), crossing water costs extra;
 * cliffs, drops, scrub and lakes are not walkable (as in reachable()). Returns grid points from → to, or null.
 */
function easiestPath(field: HeightField, map: Terrain, from: Point, to: Point): Point[] | null {
  const n = map.segments + 1
  const cell = map.size / map.segments
  const half = map.size / 2
  const idx = (p: Point) => Math.round((p.z + half) / cell) * n + Math.round((p.x + half) / cell)
  const toX = (k: number) => k * cell - half
  const start = idx(from)
  const goal = idx(to)
  const cost = new Float32Array(n * n).fill(Infinity)
  const prev = new Int32Array(n * n).fill(-1)
  const done = new Uint8Array(n * n)
  // binary heap of [cost, index]
  const hc: number[] = []
  const hi: number[] = []
  const push = (c: number, i: number) => {
    let k = hc.length
    hc.push(c)
    hi.push(i)
    while (k > 0) {
      const p = (k - 1) >> 1
      if (hc[p] <= hc[k]) break
      ;[hc[p], hc[k]] = [hc[k], hc[p]]
      ;[hi[p], hi[k]] = [hi[k], hi[p]]
      k = p
    }
  }
  const pop = () => {
    const i = hi[0]
    const lc = hc.pop()!
    const li = hi.pop()!
    if (hc.length) {
      hc[0] = lc
      hi[0] = li
      let k = 0
      for (;;) {
        const l = 2 * k + 1
        const r = l + 1
        let m = k
        if (l < hc.length && hc[l] < hc[m]) m = l
        if (r < hc.length && hc[r] < hc[m]) m = r
        if (m === k) break
        ;[hc[m], hc[k]] = [hc[k], hc[m]]
        ;[hi[m], hi[k]] = [hi[k], hi[m]]
        k = m
      }
    }
    return i
  }
  cost[start] = 0
  push(0, start)
  while (hc.length) {
    const i = pop()
    if (done[i]) continue
    done[i] = 1
    if (i === goal) break
    const ix = i % n
    const iz = (i - ix) / n
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const jx = ix + dx
        const jz = iz + dz
        if ((!dx && !dz) || jx < 1 || jz < 1 || jx >= n - 1 || jz >= n - 1) continue
        const j = jz * n + jx
        if (done[j]) continue
        const len = cell * Math.hypot(dx, dz)
        const grade = (map.heights[j] - map.heights[i]) / len
        const x = toX(jx)
        const z = toX(jz)
        if (grade > MAX_UPHILL || grade < -MAX_DOWNHILL || field.scrub(x, z) || field.lake(x, z) > map.heights[j]) continue
        const wet = field.water(x, z) > map.heights[j] ? 60 : 0
        const c = cost[i] + len * (1 + 40 * grade * grade) + wet
        if (c < cost[j]) {
          cost[j] = c
          prev[j] = i
          push(c, j)
        }
      }
    }
  }
  if (!done[goal]) return null
  const out: Point[] = []
  for (let i = goal; i >= 0; i = prev[i]) out.push({ x: toX(i % n), z: toX(Math.floor(i / n)) })
  return out.reverse()
}

export const MAX_UPHILL = 0.85 // rise/run (~40°): steeper = cliff
export const MAX_DOWNHILL = 1.1

/** Thick scrub blocks walking. */
export function isScrub(field: HeightField, x: number, z: number): boolean {
  return field.scrub(x, z)
}

/**
 * Which map vertices can be reached on foot from `start` (8-neighbour flood fill with the walking
 * rules: no cliffs, no drops, no scrub, no lakes; rivers can be swum). Coarser than the walk itself, good enough to validate a level.
 */
function reachable(field: HeightField, map: Terrain, start: Point, parent?: Int32Array): Uint8Array {
  const n = map.segments + 1
  const cell = map.size / map.segments
  const seen = new Uint8Array(n * n)
  const queue = new Int32Array(n * n)
  const toX = (ix: number) => ix * cell - map.size / 2
  const sx = Math.round((start.x + map.size / 2) / cell)
  const sz = Math.round((start.z + map.size / 2) / cell)
  let head = 0
  let tail = 0
  queue[tail++] = sz * n + sx
  seen[sz * n + sx] = 1
  while (head < tail) {
    const i = queue[head++]
    const ix = i % n
    const iz = (i - ix) / n
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const jx = ix + dx
        const jz = iz + dz
        if ((!dx && !dz) || jx < 1 || jz < 1 || jx >= n - 1 || jz >= n - 1) continue
        const j = jz * n + jx
        if (seen[j]) continue
        const grade = (map.heights[j] - map.heights[i]) / (cell * Math.hypot(dx, dz))
        if (grade > MAX_UPHILL || grade < -MAX_DOWNHILL || field.scrub(toX(jx), toX(jz)) || field.lake(toX(jx), toX(jz)) > map.heights[j]) continue
        seen[j] = 1
        if (parent) parent[j] = i
        queue[tail++] = j
      }
    }
  }
  return seen
}

export function generateValley(seed: string, spec: LevelSpec = DEFAULT_SPEC): Valley {
  const field = createHeightField(seed, spec.geography)
  const map = sampleTerrain(field, MAP_SIZE, MAP_SEGMENTS)
  const start = { x: 0, z: 0 }
  const n = map.segments + 1
  const parent = new Int32Array(n * n).fill(-1)
  const ok = reachable(field, map, start, parent)
  const cell = map.size / map.segments
  const index = (x: number, z: number) => Math.round((z + map.size / 2) / cell) * n + Math.round((x + map.size / 2) / cell)
  const site = { field, map, ok, index }
  // bearing levels (the goal is a boat on the big river): the spot is chosen for its straight line from the start
  const onBearingGoal = spec.bearing && spec.goal === 'boat' ? placeOnBearing(site, spec) : null
  const onBearing = !!onBearingGoal
  let goal = onBearingGoal ?? placeGoal(site, spec) ?? placeGoal(site, { ...spec, distance: [450, 1300] }) ?? { ...placeGoal(site, { ...DEFAULT_SPEC, distance: [450, 1300] })!, kind: spec.goal }
  const trail = spec.trail ? layTrail(site, goal, seed) : undefined
  const clues = trail ? waymarks(site, trail) : placeClues(site, seed, spec, goal, parent, onBearing)
  // level 1: the GR doesn't lead to the end. It runs on to a closure; the house is off the trail, reached from
  // the post whose arrow he cut (his boot prints) or from the closure's missing-person notice
  if (trail && spec.goal === 'house') {
    const hidden = hideHouse(site, seed, trail, clues)
    if (hidden) {
      clues.push(...hidden.clues)
      goal = hidden.house
    }
  }
  const ruin = trail && spec.goal === 'house' ? placeRuin(site, seed, trail) : undefined
  // the search area on the notice: 200 m round, its centre 40–90 m from the house
  let searchArea: Valley['searchArea']
  if (trail && goal.kind === 'house' && clues.some((c) => c.kind === 'notice')) {
    const r = makeRng(seed, 'search')
    const a = r() * Math.PI * 2
    const off = 40 + r() * 50
    searchArea = { x: goal.x + Math.cos(a) * off, z: goal.z + Math.sin(a) * off, r: 200 }
  }
  // campaign levels: a fire needs the fire steel (level 1's ruin, carried over); free valleys don't
  const fireSteel = spec !== DEFAULT_SPEC
  // the level tells its clues as his traces
  for (const c of clues) if (spec.texts?.[c.kind] && !c.text) c.text = spec.texts[c.kind]
  // level 1: low on one early post (the second after where you join the GR), the initials you carved together years ago
  if (trail && spec.goal === 'house') {
    const posts = clues.filter((c) => c.kind === 'waymark')
    let first = 0
    posts.forEach((c, i) => {
      if (Math.hypot(c.x, c.z) < Math.hypot(posts[first].x, posts[first].z)) first = i
    })
    const post = posts.slice(first + 1).find((c) => !c.broken)
    if (post) {
      post.his = true
      post.name = 'Initials on a post'
      post.text = 'A trail post with the red and white mark. Low on the wood, half grown over, something is carved. The arrow shows the way on.'
      // two sets of initials and a year: his and yours, from the summer you walked it together
      post.written = ['T + M', "summer '04"]
    }
  }
  // the bezel only if the goal really was chosen on a bearing (else no bearing at all)
  const bezel = onBearing ? Math.round(bearingOf(goal.x, goal.z)) % 360 : undefined
  const intro = spec.intro?.replaceAll('{bezel}', String(bezel ?? ''))
  return { seed, field, map, start, village: { x: goal.x, z: goal.z }, goal, clues, trail, intro, bezel, time: spec.time ?? DEFAULT_TIME, compass: spec.compass !== false, ruin, searchArea, fireSteel, found: spec.found, ecology: createEcology(seed, field), landmarks: findLandmarks(field, map) }
}

/**
 * A long-distance trail (GR) to the goal: it enters from the map edge on the far side and passes 120–400 m from the
 * start (close enough to find, not under your feet), following walkable ground. Smoothed, resampled every 4 m.
 */
function layTrail(s: SiteInfo, goal: Goal, seed: string): Point[] | undefined {
  const n = s.map.segments + 1
  const cell = s.map.size / s.map.segments
  const half = s.map.size / 2
  const gl = Math.hypot(goal.x, goal.z) || 1
  const ux = goal.x / gl
  const uz = goal.z / gl
  const rng = makeRng(seed, 'trail')
  // one search from the goal: which entry points and bends can reach it at all
  const parent = new Int32Array(n * n).fill(-1)
  const ok = reachable(s.field, s.map, { x: goal.x, z: goal.z }, parent)
  let best: Point[] | undefined
  let bestMiss = Infinity
  for (const side of [180, -180, 260, -260, 360, -360, 480, -480]) {
    const ex = Math.max(-half + 120, Math.min(half - 120, -ux * (half - 150) - uz * side))
    const ez = Math.max(-half + 120, Math.min(half - 120, -uz * (half - 150) + ux * side))
    if (!ok[s.index(ex, ez)]) continue
    // a real trail wanders: it swings from side to side around the straight line (bends 70–190 m off it),
    // and between the bends follows the easiest ground (round the hills, zigzagging up the steep bits)
    const lx = goal.x - ex
    const lz = goal.z - ez
    const ll = Math.hypot(lx, lz) || 1
    const px = -lz / ll
    const pz = lx / ll
    for (const phase of [1, -1]) {
      const bends: Point[] = []
      for (let k = 1; k <= 8; k++) {
        const t = k / 9
        let off = phase * (k % 2 ? 1 : -1) * (70 + rng() * 120)
        for (let tries = 0; tries < 4; tries++, off *= 0.55) {
          const b = { x: ex + lx * t + px * off, z: ez + lz * t + pz * off }
          if (Math.abs(b.x) < half - 60 && Math.abs(b.z) < half - 60 && ok[s.index(b.x, b.z)]) {
            bends.push(b)
            break
          }
        }
      }
      const stops = [{ x: ex, z: ez }, ...bends]
      const path: Point[] = []
      let broken = false
      for (let k = 0; k < stops.length && !broken; k++) {
        const to = k + 1 < stops.length ? stops[k + 1] : { x: goal.x, z: goal.z }
        const part = easiestPath(s.field, s.map, stops[k], to)
        if (!part) broken = true
        else path.push(...(k + 1 < stops.length ? part.slice(0, -1) : part))
      }
      if (broken) continue
      let nearest = Infinity
      for (const p of path) nearest = Math.min(nearest, Math.hypot(p.x, p.z))
      // the trail should pass 120–400 m from the start; if none does, keep the closest to that band
      const miss = nearest < 120 ? 120 - nearest : nearest > 400 ? nearest - 400 : 0
      if (miss < bestMiss) {
        bestMiss = miss
        best = path
      }
      if (miss === 0) break
    }
    if (bestMiss === 0) break
  }
  if (!best) return undefined
  let pts = best
  // smooth the grid staircase (Chaikin), then resample
  for (let pass = 0; pass < 3; pass++) {
    const q: Point[] = [pts[0]]
    for (let k = 0; k < pts.length - 1; k++) {
      const a = pts[k]
      const b = pts[k + 1]
      q.push({ x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 })
    }
    q.push(pts[pts.length - 1])
    pts = q
  }
  const out: Point[] = [pts[0]]
  let carry = 0
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1]
    const b = pts[k]
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    if (len === 0) continue
    let t = 4 - carry
    while (t <= len) {
      out.push({ x: a.x + ((b.x - a.x) * t) / len, z: a.z + ((b.z - a.z) * t) / len })
      t += 4
    }
    carry = len - (t - 4)
  }
  out.push({ x: goal.x, z: goal.z })
  return out
}

/**
 * GR posts: one every ~WAYMARK_STEP trail points (~120 m of trail), the first at WAYMARK_FIRST. Each post's arrow
 * points straight at the next post (the last at the end of the trail), so you cross the ground between by eye and
 * compass; where the trail bends in between, the post comes sooner (never closer than WAYMARK_MIN points).
 */
export const WAYMARK_FIRST = 4
export const WAYMARK_STEP = 30
const WAYMARK_MIN = 12
const WAYMARK_STRAY = 28 // m: the straight line to the next post may stray this far from the trail

function postIndices(s: SiteInfo, trail: Point[]): number[] {
  const end = trail.length - 8
  const strays = (a: number, b: number) => {
    const dx = trail[b].x - trail[a].x
    const dz = trail[b].z - trail[a].z
    const l = Math.hypot(dx, dz) || 1
    for (let j = a + 1; j < b; j++) if (Math.abs((trail[j].x - trail[a].x) * dz - (trail[j].z - trail[a].z) * dx) / l > WAYMARK_STRAY) return true
    return false
  }
  // ground the straight line can't be walked: more than ~8 m of it too steep
  const climbs = (a: number, b: number) => {
    const d = Math.hypot(trail[b].x - trail[a].x, trail[b].z - trail[a].z)
    let steep = 0
    for (let t = 0; t <= d; t += 4) {
      const f = t / d
      if (slopeAt(s.map, trail[a].x + (trail[b].x - trail[a].x) * f, trail[a].z + (trail[b].z - trail[a].z) * f) > MAX_UPHILL) steep++
    }
    return steep > 2
  }
  const out = [WAYMARK_FIRST]
  for (let i = WAYMARK_FIRST; ; ) {
    let next = i + WAYMARK_STEP
    if (next >= end) break
    // the farthest post (up to the step) whose straight line holds to the trail and isn't a few metres away
    // (a hairpin); failing that, the plain step
    for (let c = next; c >= i + WAYMARK_MIN; c -= 2) {
      if (!strays(i, c) && !climbs(i, c) && Math.hypot(trail[c].x - trail[i].x, trail[c].z - trail[i].z) >= 45) {
        next = c
        break
      }
    }
    out.push(next)
    i = next
  }
  return out
}

/**
 * Level 1's ending, off the trail: the abandoned house 200–450 m (and ≥500 m from the start) from the post whose arrow was cut, on the side
 * away from the rest of the trail and out of its sight lines (≥150 m from any trail point), reachable on foot.
 * His boot prints lead there from the cut post; at the trail's end, a closure board with a missing-person notice
 * points to it too (the two ways in).
 */
function hideHouse(s: SiteInfo, seed: string, trail: Point[], clues: Clue[]): { house: Goal; clues: Clue[] } | null {
  const k = clues.findIndex((c) => c.broken)
  if (k < 0) return null
  const cut = clues[k]
  const rng = makeRng(seed, 'house')
  const bearingTo = (a: Point, b: Point) => ((Math.atan2(b.x - a.x, -(b.z - a.z)) * 180) / Math.PI + 360) % 360
  const spots: { x: number; z: number; score: number }[] = []
  for (let t = 0; t < 400; t++) {
    const a = rng() * Math.PI * 2
    const r = 200 + rng() * 250
    const x = cut.x + Math.cos(a) * r
    const z = cut.z + Math.sin(a) * r
    if (Math.abs(x) > s.map.size / 2 - 150 || Math.abs(z) > s.map.size / 2 - 150) continue
    if (!standable(s, x, z, 0.25) || !s.ok[s.index(x, z)]) continue
    if (Math.hypot(x, z) < 500) continue // not something you stumble on from the start
    let near = Infinity
    for (let i = 0; i < trail.length; i += 3) near = Math.min(near, Math.hypot(trail[i].x - x, trail[i].z - z))
    if (near < 150) continue
    // tucked away: lower than its surroundings scores higher (a hollow, not a ridge top)
    const around = [0, 1, 2, 3].reduce((m, q) => m + s.field.height(x + Math.cos(q * 1.57) * 40, z + Math.sin(q * 1.57) * 40), 0) / 4
    spots.push({ x, z, score: around - s.field.height(x, z) + rng() * 4 })
  }
  // the best hollow that can actually be walked to from the cut post (try the top few)
  spots.sort((a, b) => b.score - a.score)
  let best: { x: number; z: number } | null = null
  let path: Point[] | null = null
  for (const c of spots.slice(0, 8)) {
    path = easiestPath(s.field, s.map, cut, c)
    if (path && path.length >= 6) {
      best = c
      break
    }
  }
  if (!best || !path) return null
  // his prints: a line of them every ~45 m along the way, each pointing at the next (the last at the house). The
  // first (~25 m from the post, seen when you look around it) is a clue; the rest are only there to follow
  // (`crumb`: no journal line, no pin, not counted). Without a compass, what you see is all you have.
  const crumbs: Point[] = []
  let next = 25
  let walked = 0
  for (let i = 1; i < path.length; i++) {
    walked += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z)
    if (walked >= next && Math.hypot(path[i].x - best.x, path[i].z - best.z) > 22) {
      crumbs.push(path[i])
      next = walked + 45
    }
  }
  if (!crumbs.length) crumbs.push(path[Math.floor(path.length / 2)])
  const prints: Clue[] = crumbs.map((p, k) => ({ kind: 'footprints', x: p.x, z: p.z, bearing: bearingTo(p, k + 1 < crumbs.length ? crumbs[k + 1] : best!), ...(k > 0 ? { crumb: true } : {}) }))
  // the closure at the trail's end
  const end = trail[trail.length - 1]
  const before = trail[Math.max(0, trail.length - 6)]
  // the text points to the house; the barrier itself stands across the trail
  const notice: Clue = { kind: 'notice', x: end.x, z: end.z, bearing: bearingTo(end, best!), facing: (bearingTo(before, end) + 90) % 360 }
  const house: Goal = { kind: 'house', x: best.x, z: best.z, rotation: Math.atan2(cut.x - best.x, cut.z - best.z) }
  return { house, clues: [...prints, notice] }
}

/** A ruined shepherd's hut 50–110 m off the GR, about a third of the way: seen from the trail, worth the detour. */
function placeRuin(s: SiteInfo, seed: string, trail: Point[]): Point | undefined {
  const rng = makeRng(seed, 'ruin')
  const i = Math.floor(trail.length * 0.3)
  const a = trail[i]
  const b = trail[Math.min(trail.length - 1, i + 5)]
  const l = Math.hypot(b.x - a.x, b.z - a.z) || 1
  for (let t = 0; t < 60; t++) {
    const side = (t % 2 ? 1 : -1) * (50 + rng() * 60)
    const along = (rng() - 0.5) * 60
    const x = a.x + ((b.x - a.x) / l) * along - ((b.z - a.z) / l) * side
    const z = a.z + ((b.z - a.z) / l) * along + ((b.x - a.x) / l) * side
    if (Math.abs(x) > s.map.size / 2 - 100 || Math.abs(z) > s.map.size / 2 - 100) continue
    if (standable(s, x, z, 0.25) && s.ok[s.index(x, z)]) return { x, z }
  }
  return undefined
}

function waymarks(s: SiteInfo, trail: Point[]): Clue[] {
  const out: Clue[] = []
  const idx = postIndices(s, trail)
  const bearing = (a: Point, b: Point) => ((Math.atan2(b.x - a.x, -(b.z - a.z)) * 180) / Math.PI + 360) % 360
  idx.forEach((i, k) => {
    const a = trail[i]
    const b = trail[Math.min(trail.length - 1, i + 6)]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const l = Math.hypot(dx, dz) || 1
    // beside the trail, on dry, gentle ground: whichever side is fine, else on the trail itself
    const side = [1.8, -1.8].find((o) => standable(s, a.x - (dz / l) * o, a.z + (dx / l) * o, 0.6)) ?? 0
    // the arrow: straight at the next post, the last one at the end of the trail
    const to = k + 1 < idx.length ? trail[idx[k + 1]] : trail[trail.length - 1]
    out.push({ kind: 'waymark', x: a.x - (dz / l) * side, z: a.z + (dx / l) * side, bearing: bearing(a, to) })
  })
  // past the middle of the trail, one post has lost its arrow: it lies in the grass and the player must find the
  // way alone. Not near the end: from there the village is already in sight
  // Where: after the trail's closest approach to the start (you join it around there and walk on toward the end,
  // so you pass it), as far from the start as that allows, with a post or two left before the end
  if (out.length >= 6) {
    const dist = (c: Clue) => Math.hypot(c.x, c.z)
    let near = 0
    out.forEach((c, i) => {
      if (dist(c) < dist(out[near])) near = i
    })
    let pick = Math.floor(out.length * 0.6)
    let far = -1
    for (let i = near + 2; i <= out.length - 3; i++) {
      if (dist(out[i]) > far) {
        far = dist(out[i])
        pick = i
      }
    }
    out[pick].broken = true
  }
  return out
}

interface SiteInfo {
  field: HeightField
  map: Terrain
  ok: Uint8Array
  index: (x: number, z: number) => number
}

const angleDiff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180)
const inMap = (x: number, z: number) => Math.abs(x) < MAP_SIZE / 2 - 120 && Math.abs(z) < MAP_SIZE / 2 - 120

/** Firm, dry, walkable ground reachable from the start. */
function standable(s: SiteInfo, x: number, z: number, maxSlope = 0.3): boolean {
  return inMap(x, z) && !!s.ok[s.index(x, z)] && s.field.water(x, z) === -Infinity && !s.field.scrub(x, z) && slopeAt(s.map, x, z) <= maxSlope
}

/** Steepest rise within 40–90 m around a spot (a cliff behind it). */
function wallBehind(f: HeightField, x: number, z: number): { rise: number; bearing: number } {
  const h0 = f.height(x, z)
  let rise = 0
  let bearing = 0
  for (let a = 0; a < 360; a += 30) {
    const r = (a * Math.PI) / 180
    for (const d of [40, 65, 90]) {
      const g = (f.height(x + Math.sin(r) * d, z - Math.cos(r) * d) - h0) / d
      if (g > rise) {
        rise = g
        bearing = a
      }
    }
  }
  return { rise, bearing }
}

/** The end of the level: best spot of its kind on a ring around the start, toward where the land drains. */
function placeGoal(s: SiteInfo, spec: LevelSpec): Goal | null {
  const { field, map } = s
  const [rMin, rMax] = spec.distance
  const kind = spec.goal
  const towardExit = (x: number, z: number) => angleDiff(bearingOf(x, z), field.exitBearing) <= 75
  let best: Goal | null = null
  let bestScore = -Infinity
  const consider = (x: number, z: number, score: number, rotation = 0) => {
    const d = Math.hypot(x, z)
    if (d < rMin || d > rMax || !towardExit(x, z) || score <= bestScore) return
    bestScore = score
    best = { kind, x, z, rotation }
  }

  if (kind === 'boat') {
    for (const r of field.rivers.reaches) {
      if (!r.river) continue
      for (let i = 0; i < r.n; i += 3) {
        if (!r.wet[i]) continue
        for (const side of [1, -1]) {
          const off = r.halfW[i] + 6
          const x = r.x[i] - r.dz[i] * off * side
          const z = r.z[i] + r.dx[i] * off * side
          if (!standable(s, x, z, 0.35)) continue
          consider(x, z, r.halfW[i] - angleDiff(bearingOf(x, z), field.exitBearing) * 0.05, Math.atan2(r.dx[i], r.dz[i]))
        }
      }
    }
    return best
  }
  if (kind === 'hut') {
    for (const l of field.lakesNear(0, 0, rMax + 300)) {
      if (l.radius < 35) continue
      for (let a = 0; a < 360; a += 15) {
        const r = (a * Math.PI) / 180
        const x = l.x + Math.sin(r) * (l.radius + 10)
        const z = l.z - Math.cos(r) * (l.radius + 10)
        if (!standable(s, x, z, 0.35)) continue
        consider(x, z, l.radius, Math.atan2(l.x - x, l.z - z))
      }
    }
    return best
  }
  for (let a = 0; a < 360; a += 2) {
    for (let d = rMin; d <= rMax; d += 20) {
      const x = Math.sin((a * Math.PI) / 180) * d
      const z = -Math.cos((a * Math.PI) / 180) * d
      if (!standable(s, x, z, kind === 'cave' ? 0.4 : 0.25)) continue
      if (kind === 'village') consider(x, z, -heightAt(map, x, z))
      else if (kind === 'cave') {
        const w = wallBehind(field, x, z)
        if (w.rise > 0.8) consider(x, z, w.rise, (w.bearing * Math.PI) / 180)
      } else if (kind === 'home') {
        // his cabin: flat ground by running water, sheltered (a little lower than around)
        let water = 0
        for (let k = 0; k < 8; k++) if (field.water(x + Math.sin(k * 0.785) * 60, z - Math.cos(k * 0.785) * 60) > -Infinity) water = 1
        if (water && field.water(x, z) === -Infinity) consider(x, z, field.moisture(x, z) - slopeAt(map, x, z) * 3)
      } else {
        // cabin: in the woods, the more thorns around the better hidden
        let thorns = 0
        for (let k = 0; k < 8; k++) if (field.scrub(x + Math.sin(k * 0.785) * 250, z - Math.cos(k * 0.785) * 250)) thorns++
        if (field.moisture(x, z) > 0.45) consider(x, z, thorns + field.moisture(x, z))
      }
    }
  }
  return best
}

/**
 * Bearing levels: of all the boat spots along the big river that can be reached on foot, the one whose straight
 * line from the start crosses the most varied obstacles: water to cross, thickets, ground too steep, bogs (each
 * kind counted once per stretch, the variety weighs more than the count). Following the bearing then means
 * detours and getting back on the line, never a walk.
 */
function placeOnBearing(s: SiteInfo, spec: LevelSpec): Goal | null {
  const { field } = s
  const [rMin, rMax] = spec.distance
  let best: Goal | null = null
  let bestScore = -Infinity
  const lineScore = (gx: number, gz: number) => {
    const d = Math.hypot(gx, gz)
    const steps = Math.ceil(d / 8)
    const kinds = new Set<string>()
    let stretches = 0
    let prev = ''
    for (let k = 4; k < steps - 2; k++) {
      const x = (gx * k) / steps
      const z = (gz * k) / steps
      const h = field.height(x, z)
      const here =
        field.water(x, z) > h ? 'water'
        : field.scrub(x, z) ? 'thicket'
        : slopeAt(s.map, x, z) > MAX_UPHILL ? 'steep'
        : field.moisture(x, z) > 0.82 ? 'bog'
        : ''
      if (here && here !== prev) {
        kinds.add(here)
        stretches++
      }
      prev = here
    }
    return kinds.size * 4 + Math.min(stretches, 8)
  }
  for (const r of field.rivers.reaches) {
    if (!r.river) continue
    for (let i = 0; i < r.n; i += 4) {
      if (!r.wet[i]) continue
      for (const side of [1, -1]) {
        const off = r.halfW[i] + 6
        const x = r.x[i] - r.dz[i] * off * side
        const z = r.z[i] + r.dx[i] * off * side
        const d = Math.hypot(x, z)
        if (d < rMin || d > rMax || Math.abs(x) > s.map.size / 2 - 100 || Math.abs(z) > s.map.size / 2 - 100) continue
        if (!standable(s, x, z, 0.35) || !s.ok[s.index(x, z)]) continue
        const score = lineScore(x, z)
        if (score > bestScore) {
          bestScore = score
          best = { kind: spec.goal, x, z, rotation: Math.atan2(r.dx[i], r.dz[i]) }
        }
      }
    }
  }
  return best
}

function bearingOf(x: number, z: number): number {
  return ((Math.atan2(x, -z) * 180) / Math.PI + 360) % 360
}

/** Clues along a walkable route from the start to the goal, nudged sideways so the route isn't a straight line. */
function placeClues(s: SiteInfo, seed: string, spec: LevelSpec, goal: Goal, parent: Int32Array, onLine = false): Clue[] {
  const c = spec.clues.length
  if (c === 0) return []
  const n = s.map.segments + 1
  const cell = s.map.size / s.map.segments
  const route: Point[] = []
  if (onLine) {
    // bearing levels: his traces lie on the bearing line itself (he followed it), not on the easy way round
    const steps = Math.max(1, Math.ceil(Math.hypot(goal.x, goal.z) / 10))
    for (let k = steps; k >= 0; k--) route.push({ x: (goal.x * k) / steps, z: (goal.z * k) / steps })
  } else {
    for (let i = s.index(goal.x, goal.z); i >= 0 && route.length < n * n; i = parent[i]) {
      route.push({ x: (i % n) * cell - s.map.size / 2, z: Math.floor(i / n) * cell - s.map.size / 2 })
    }
  }
  route.reverse() // start → goal
  if (route.length < 4) return []
  const rng = makeRng(seed, 'clues')
  const spots: Point[] = []
  spec.clues.forEach((kind, k) => {
    const f = c === 1 ? 0.6 : 0.2 + (0.78 - 0.2) * (k / (c - 1))
    const p = route[Math.min(route.length - 1, Math.floor(f * route.length))]
    let spot = p
    let bestH = -Infinity
    // cairns on the highest walkable ground nearby, other clues a little off the route
    for (let t = 0; t < 40; t++) {
      const a = rng() * Math.PI * 2
      // on a bearing line a cairn stays on it (it confirms the line), elsewhere it goes up to a ridge
      const r = kind === 'cairn' ? rng() * (onLine ? 30 : 250) : 25 + rng() * 75
      const x = p.x + Math.cos(a) * r
      const z = p.z + Math.sin(a) * r
      if (!standable(s, x, z, 0.5)) continue
      // fireflies: by a stream
      const wet = kind === 'fireflies' ? [0, 1, 2, 3, 4, 5].some((a) => s.field.water(x + Math.cos(a) * 15, z + Math.sin(a) * 15) > -Infinity) : false
      const h = kind === 'cairn' ? s.field.height(x, z) : kind === 'fireflies' ? (wet ? 1 : 0) + rng() * 0.5 : rng()
      if (h > bestH) {
        bestH = h
        spot = { x, z }
      }
    }
    // nothing dry and walkable close by (a line through bogs and water): look farther, never in the water
    for (let r = 120; bestH === -Infinity && r <= 300; r += 30) {
      for (let a = 0; a < 16; a++) {
        const x = p.x + Math.cos((a / 16) * Math.PI * 2) * r
        const z = p.z + Math.sin((a / 16) * Math.PI * 2) * r
        if (standable(s, x, z, 0.5)) {
          spot = { x, z }
          bestH = 0
          break
        }
      }
    }
    spots.push(spot)
  })
  return spots.map((p, k) => {
    const to = k + 1 < spots.length ? spots[k + 1] : goal
    return { kind: spec.clues[k], x: p.x, z: p.z, bearing: ((Math.atan2(to.x - p.x, -(to.z - p.z)) * 180) / Math.PI + 360) % 360 }
  })
}
