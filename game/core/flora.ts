import { createSite, ECOTOPES, type Ecology, type Ecotope } from './ecology'
import type { Instance } from './placement'
import { makeRng } from './rng'
import { heightAt, moistureAt, slopeAt, worldRel, type HeightField, type Terrain } from './terrain'

/**
 * Ecotopes sampled once on an 8 m grid over the world terrain (fast to look up while placing ~100k things).
 * Distance to water comes from a flood over the grid, not from ring probes.
 */
export interface EcoGrid {
  cell: number
  n: number
  half: number
  /** ECOTOPES index per cell */
  eco: Uint8Array
  /** metres to the nearest water cell (capped 255) */
  water: Uint8Array
  /** tile-local lookup */
  at(x: number, z: number): Ecotope
  waterAt(x: number, z: number): number
}

export function buildEcoGrid(t: Terrain, field: HeightField, ecology: Ecology): EcoGrid {
  const cell = 8
  const half = t.size / 2
  const n = Math.floor(t.size / cell)
  const eco = new Uint8Array(n * n)
  const water = new Uint8Array(n * n).fill(255)
  const cx = (i: number) => -half + (i + 0.5) * cell
  // water mask, then a breadth-first distance in cells
  const queue = new Int32Array(n * n)
  let head = 0
  let tail = 0
  for (let iz = 0; iz < n; iz++) {
    for (let ix = 0; ix < n; ix++) {
      if (field.water(cx(ix) + t.centerX, cx(iz) + t.centerZ) > heightAt(t, cx(ix), cx(iz)) - 0.05) {
        water[iz * n + ix] = 0
        queue[tail++] = iz * n + ix
      }
    }
  }
  while (head < tail) {
    const i = queue[head++]
    const ix = i % n
    const iz = (i - ix) / n
    const d = water[i] + cell
    if (d > 254) continue
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const jx = ix + dx
      const jz = iz + dz
      if (jx < 0 || jz < 0 || jx >= n || jz >= n) continue
      const j = jz * n + jx
      if (water[j] <= d) continue
      water[j] = d
      queue[tail++] = j
    }
  }
  // the site from the sampled terrain (cheap), classified by the ecology rules
  const s = createSite()
  for (let iz = 0; iz < n; iz++) {
    for (let ix = 0; ix < n; ix++) {
      const x = cx(ix)
      const z = cx(iz)
      const h0 = heightAt(t, x, z)
      s.h = worldRel(h0)
      s.slope = slopeAt(t, x, z)
      s.moisture = moistureAt(t, x, z)
      const dz = (heightAt(t, x, z + 4) - heightAt(t, x, z - 4)) / 8
      s.sun = s.slope > 0.03 ? Math.max(-1, Math.min(1, -dz / s.slope)) : 0
      let ring = 0
      for (let a = 0; a < 6; a++) ring += heightAt(t, x + Math.cos(a * 1.047) * 20, z + Math.sin(a * 1.047) * 20)
      s.convex = h0 - ring / 6
      s.water = Math.min(40, water[iz * n + ix])
      s.forest = ecology.forest(x + t.centerX, z + t.centerZ, s)
      eco[iz * n + ix] = ECOTOPES.indexOf(ecology.classify(s, x + t.centerX, z + t.centerZ))
    }
  }
  const idx = (x: number, z: number) => {
    const ix = Math.min(n - 1, Math.max(0, Math.floor((x + half) / cell)))
    const iz = Math.min(n - 1, Math.max(0, Math.floor((z + half) / cell)))
    return iz * n + ix
  }
  return { cell, n, half, eco, water, at: (x, z) => ECOTOPES[eco[idx(x, z)]], waterAt: (x, z) => water[idx(x, z)] }
}

/** Trees: a conifer or a broadleaf (gameplay: colliders, climbing, camp shelter); `sp` picks the look. */
export const CONIFERS = ['spruce', 'fir', 'pine', 'larch', 'dead', 'dwarfPine', 'lowPine'] as const
export const BROADLEAVES = ['beech', 'oak', 'birch', 'alder', 'willow', 'lowBirch', 'lowRound', 'autumn'] as const
export const ROCKS = ['boulder', 'slab', 'stone', 'block'] as const
export const SHRUBS = ['hazel', 'juniper', 'bramble', 'willowShrub', 'dwarfBirch', 'youngSpruce'] as const
type Conifer = (typeof CONIFERS)[number]
type Broadleaf = (typeof BROADLEAVES)[number]
type Rock = (typeof ROCKS)[number]
type Shrub = (typeof SHRUBS)[number]

/** per hectare, per ecotope; `cluster`: mean instances per group, `spread`: group radius (m), `scale` range */
interface Recipe<K extends string> {
  kind: K
  perHa: Partial<Record<Ecotope, number>>
  cluster: number
  spread: number
  scale: [number, number]
  /** minimum spacing to others of the same list (m) */
  gap: number
}

const CONIFER_RECIPES: Recipe<Conifer>[] = [
  { kind: 'spruce', perHa: { conifer: 210, beech: 14, edge: 18, birch: 10, alpine: 3 }, cluster: 7, spread: 14, scale: [0.6, 1.45], gap: 2.6 },
  { kind: 'fir', perHa: { conifer: 55, beech: 8 }, cluster: 4, spread: 10, scale: [0.8, 1.4], gap: 3 },
  { kind: 'pine', perHa: { conifer: 8, meadow: 0.6, scree: 1.5, outcrop: 3, bog: 3, alpine: 2 }, cluster: 2, spread: 12, scale: [0.7, 1.3], gap: 3 },
  { kind: 'larch', perHa: { alpine: 9, conifer: 4, scree: 1.5 }, cluster: 3, spread: 12, scale: [0.7, 1.2], gap: 3 },
  { kind: 'dead', perHa: { conifer: 4, beech: 1.5, bog: 2, alpine: 1 }, cluster: 1, spread: 1, scale: [0.7, 1.2], gap: 3 },
  { kind: 'dwarfPine', perHa: { alpine: 22, outcrop: 4, scree: 4 }, cluster: 5, spread: 8, scale: [0.35, 0.6], gap: 1.6 },
  // downloaded low-poly trees (species.ts, baked): mixed in with the procedural ones
  { kind: 'lowPine', perHa: { conifer: 25, edge: 4, alpine: 2 }, cluster: 4, spread: 10, scale: [0.7, 1.3], gap: 2.6 },
]
const BROADLEAF_RECIPES: Recipe<Broadleaf>[] = [
  { kind: 'beech', perHa: { beech: 130, edge: 16, conifer: 6, meadow: 0.8 }, cluster: 6, spread: 16, scale: [0.7, 1.5], gap: 3.2 },
  { kind: 'oak', perHa: { beech: 9, meadow: 1.4, edge: 4 }, cluster: 2, spread: 14, scale: [0.9, 1.6], gap: 4 },
  { kind: 'birch', perHa: { birch: 110, edge: 16, bog: 6, beech: 6, meadow: 0.8 }, cluster: 6, spread: 10, scale: [0.6, 1.2], gap: 2.2 },
  { kind: 'alder', perHa: { riverside: 28, birch: 6, bog: 3 }, cluster: 4, spread: 9, scale: [0.7, 1.2], gap: 2.6 },
  { kind: 'willow', perHa: { riverside: 14 }, cluster: 2, spread: 8, scale: [0.8, 1.3], gap: 3 },
  { kind: 'lowBirch', perHa: { birch: 25, edge: 4, bog: 2 }, cluster: 4, spread: 10, scale: [0.7, 1.2], gap: 2.2 },
  { kind: 'lowRound', perHa: { beech: 18, edge: 6, meadow: 0.6 }, cluster: 3, spread: 12, scale: [0.8, 1.3], gap: 3 },
  { kind: 'autumn', perHa: { beech: 6, edge: 3 }, cluster: 2, spread: 10, scale: [0.8, 1.2], gap: 3 },
]
const ROCK_RECIPES: Recipe<Rock>[] = [
  { kind: 'boulder', perHa: { outcrop: 25, scree: 12, alpine: 10, conifer: 6, beech: 3, meadow: 1.2, edge: 2, riverside: 6 }, cluster: 3, spread: 10, scale: [0.6, 2.6], gap: 1.5 },
  { kind: 'slab', perHa: { outcrop: 18, alpine: 6, scree: 4, meadow: 0.5 }, cluster: 3, spread: 8, scale: [0.8, 2.2], gap: 2 },
  { kind: 'stone', perHa: { scree: 160, outcrop: 40, alpine: 25, riverside: 25 }, cluster: 12, spread: 9, scale: [0.25, 0.7], gap: 0.6 },
  { kind: 'block', perHa: { outcrop: 6, scree: 3, meadow: 0.15, beech: 0.4, conifer: 0.6 }, cluster: 1, spread: 1, scale: [2.8, 4.6], gap: 4 },
]
const SHRUB_RECIPES: Recipe<Shrub>[] = [
  { kind: 'hazel', perHa: { edge: 45, beech: 10, meadow: 2, birch: 6 }, cluster: 4, spread: 7, scale: [0.6, 1.2], gap: 1.6 },
  { kind: 'juniper', perHa: { alpine: 25, meadow: 4, edge: 8, outcrop: 6, scree: 4 }, cluster: 3, spread: 6, scale: [0.5, 1.1], gap: 1.2 },
  { kind: 'bramble', perHa: { edge: 35, beech: 6, birch: 6 }, cluster: 5, spread: 5, scale: [0.6, 1.1], gap: 1 },
  { kind: 'willowShrub', perHa: { riverside: 40, bog: 10 }, cluster: 4, spread: 6, scale: [0.6, 1.1], gap: 1.2 },
  { kind: 'dwarfBirch', perHa: { bog: 45, alpine: 4 }, cluster: 5, spread: 6, scale: [0.4, 0.8], gap: 1 },
  { kind: 'youngSpruce', perHa: { conifer: 30, edge: 18, alpine: 4, meadow: 1 }, cluster: 4, spread: 8, scale: [0.3, 0.7], gap: 1.4 },
]

const CHUNK = 250

/**
 * Clustered placement (Neyman–Scott): group centres are scattered, each group spreads its members around it, and a
 * member is kept with the probability its ecotope gives that kind (so woods are dense, clearings empty, edges mixed).
 * Same seed → same flora.
 */
function place<K extends string>(t: Terrain, grid: EcoGrid, field: HeightField, seed: string, layer: string, recipes: Recipe<K>[], kinds: readonly K[], out: Instance[]) {
  const half = t.size / 2 - 4
  const occupied = new Map<number, number[]>() // 4 m buckets → indices in out
  const bucket = (x: number, z: number) => Math.floor(x / 4) * 100003 + Math.floor(z / 4)
  const free = (x: number, z: number, gap: number) => {
    const bx = Math.floor(x / 4)
    const bz = Math.floor(z / 4)
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const list = occupied.get((bx + dx) * 100003 + (bz + dz))
      if (list) for (const i of list) if ((out[i].x - x) ** 2 + (out[i].z - z) ** 2 < gap * gap) return false
    }
    return true
  }
  const chunks = Math.ceil(t.size / CHUNK)
  for (const r of recipes) {
    const maxHa = Math.max(...Object.values(r.perHa as Record<string, number>))
    const sp = kinds.indexOf(r.kind)
    for (let cz = 0; cz < chunks; cz++) {
      for (let cx = 0; cx < chunks; cx++) {
        const rng = makeRng(seed, `${layer}:${r.kind}:${cx}:${cz}`)
        const groups = Math.round((maxHa * (CHUNK * CHUNK)) / 10000 / r.cluster)
        for (let g = 0; g < groups; g++) {
          const gx = -t.size / 2 + (cx + rng()) * CHUNK
          const gz = -t.size / 2 + (cz + rng()) * CHUNK
          const members = Math.max(1, Math.round(r.cluster * (0.4 + rng() * 1.2)))
          for (let m = 0; m < members; m++) {
            // gaussian-ish spread around the group centre
            const a = rng() * Math.PI * 2
            const d = r.spread * Math.sqrt(-2 * Math.log(1 - rng() * 0.98)) * 0.6
            const x = gx + Math.cos(a) * d
            const z = gz + Math.sin(a) * d
            const keep = rng()
            const s0 = rng()
            const rot = rng() * Math.PI * 2
            const tint = rng()
            if (Math.abs(x) > half || Math.abs(z) > half || x * x + z * z < 64) continue
            const p = (r.perHa[grid.at(x, z)] ?? 0) / maxHa
            if (keep > p) continue
            if (field.water(x + t.centerX, z + t.centerZ) > heightAt(t, x, z) - 0.2) continue
            if (!free(x, z, r.gap)) continue
            const y = heightAt(t, x, z)
            const scale = r.scale[0] + (r.scale[1] - r.scale[0]) * s0 * s0 // more young than old
            out.push({ x, y, z, scale, rotation: rot, tint, sp })
            const b = bucket(x, z)
            const list = occupied.get(b)
            if (list) list.push(out.length - 1)
            else occupied.set(b, [out.length - 1])
          }
        }
      }
    }
  }
}

export interface Flora {
  conifers: Instance[]
  broadleaves: Instance[]
  rocks: Instance[]
  shrubs: Instance[]
}

export function placeFlora(t: Terrain, field: HeightField, seed: string, grid: EcoGrid): Flora {
  const conifers: Instance[] = []
  const broadleaves: Instance[] = []
  const rocks: Instance[] = []
  const shrubs: Instance[] = []
  place(t, grid, field, seed, 'flora:c', CONIFER_RECIPES, CONIFERS, conifers)
  place(t, grid, field, seed, 'flora:b', BROADLEAF_RECIPES, BROADLEAVES, broadleaves)
  place(t, grid, field, seed, 'flora:r', ROCK_RECIPES, ROCKS, rocks)
  place(t, grid, field, seed, 'flora:s', SHRUB_RECIPES, SHRUBS, shrubs)
  return { conifers, broadleaves, rocks, shrubs }
}
