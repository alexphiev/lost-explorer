import { makeRng } from './rng'
import type { Ecotope } from './ecology'
import { heightAt, moistureAt, slopeAt, worldRel, type HeightField, type Terrain } from './terrain'

/** Positions are in the tile's local coordinates (see Terrain). */
export interface Instance {
  x: number
  y: number
  z: number
  scale: number
  rotation: number
  /** 0..1, free per-instance variation (colour, shape). */
  tint: number
  /** species / look within its list (see flora.ts) */
  sp?: number
}

export interface Site {
  /** world-normalised height 0..1 */
  h: number
  slope: number
  moisture: number
}

const CHUNK = 250 // metres: placement is decided per world chunk, so a spot always has the same trees
const SPAWN_CLEAR_RADIUS = 8

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * Rejection sampling per world chunk: `perChunk` candidates, each kept with probability `chance(site)`.
 * Only instances inside the tile are returned, in local coordinates.
 */
function scatter(
  t: Terrain,
  water: (x: number, z: number) => number,
  seed: string,
  name: string,
  perChunk: number,
  chance: (s: Site) => number,
  minScale: number,
  maxScale: number,
  clear = SPAWN_CLEAR_RADIUS,
  maxRadius = Infinity, // only keep instances this close to `around` (small decor streamed around the player)
  around: { x: number; z: number } = { x: 0, z: 0 }, // tile-local
  weight?: (x: number, z: number) => number, // extra chance factor by place (ecotope)
): Instance[] {
  const out: Instance[] = []
  const half = t.size / 2 - 5
  const site: Site = { h: 0, slope: 0, moisture: 0 }
  const r = Math.min(half, maxRadius)
  const ax = maxRadius < Infinity ? around.x : 0
  const az = maxRadius < Infinity ? around.z : 0
  const c0x = Math.floor((t.centerX + ax - r) / CHUNK)
  const c1x = Math.floor((t.centerX + ax + r) / CHUNK)
  const c0z = Math.floor((t.centerZ + az - r) / CHUNK)
  const c1z = Math.floor((t.centerZ + az + r) / CHUNK)
  for (let cz = c0z; cz <= c1z; cz++) {
    for (let cx = c0x; cx <= c1x; cx++) {
      const rng = makeRng(seed, `${name}:${cx}:${cz}`)
      for (let k = 0; k < perChunk; k++) {
        // always draw the same numbers per candidate, kept or not
        const wx = (cx + rng()) * CHUNK
        const wz = (cz + rng()) * CHUNK
        const keep = rng()
        const scale = minScale + rng() * (maxScale - minScale)
        const rotation = rng() * Math.PI * 2
        const tint = rng()
        const x = wx - t.centerX
        const z = wz - t.centerZ
        if (Math.abs(x) > half || Math.abs(z) > half) continue
        if (maxRadius < Infinity && (x - ax) * (x - ax) + (z - az) * (z - az) > maxRadius * maxRadius) continue
        if (x * x + z * z < clear * clear) continue
        const y = heightAt(t, x, z)
        if (water(wx, wz) > y - 0.1) continue // nothing grows under water
        site.h = worldRel(y)
        site.slope = slopeAt(t, x, z)
        site.moisture = moistureAt(t, x, z)
        if (keep > chance(site) * (weight ? weight(x, z) : 1)) continue
        out.push({ x, y, z, scale, rotation, tint })
      }
    }
  }
  return out
}

/**
 * Bushes on a jittered grid wherever the map has thorny scrub. Two layers: big, sparse ones (STEP 9 m) over the
 * whole world so thickets read from afar, and the dense 3.5 m layer only within `radius` of `around` (tile-local).
 */
function scrubBushes(t: Terrain, field: HeightField, seed: string, max: number, STEP: number, scaleMul: number, around?: { x: number; z: number }, radius = Infinity): Instance[] {
  const out: Instance[] = []
  const half = t.size / 2 - 5
  const ax = around?.x ?? 0
  const az = around?.z ?? 0
  const r = Math.min(half, radius)
  const g0x = Math.ceil((t.centerX + ax - r) / STEP)
  const g1x = Math.floor((t.centerX + ax + r) / STEP)
  const g0z = Math.ceil((t.centerZ + az - r) / STEP)
  const g1z = Math.floor((t.centerZ + az + r) / STEP)
  for (let gz = g0z; gz <= g1z && out.length < max; gz++) {
    for (let gx = g0x; gx <= g1x && out.length < max; gx++) {
      const wx = gx * STEP
      const wz = gz * STEP
      if (!field.scrub(wx, wz)) continue
      const rng = makeRng(seed, `bush${STEP}:${gx}:${gz}`)
      const x = wx - t.centerX + (rng() - 0.5) * STEP
      const z = wz - t.centerZ + (rng() - 0.5) * STEP
      if (x * x + z * z < 9 || Math.abs(x) > half || Math.abs(z) > half) continue
      if (radius < Infinity && (x - ax) * (x - ax) + (z - az) * (z - az) > radius * radius) continue
      out.push({ x, y: heightAt(t, x, z), z, scale: (0.9 + rng() * 0.8) * scaleMul, rotation: rng() * Math.PI * 2, tint: rng() })
    }
  }
  return out
}

export interface Vegetation {
  conifers: Instance[]
  broadleaves: Instance[]
  rocks: Instance[]
  grass: Instance[]
  flowers: Instance[]
  bushes: Instance[]
  /** undergrowth: hazel, juniper, bramble… (no colliders) */
  shrubs?: Instance[]
  /** reed beds on banks and in bogs (streamed) */
  reeds?: Instance[]
}

// Per 250 m chunk (16 chunks per km²): ~1300 conifers, 700 broadleaves, 500 rocks, 14k grass, 4k flowers per km² before rejection.
export function placeVegetation(t: Terrain, field: HeightField, seed: string): Vegetation {
  return {
    // conifers: mid/high slopes, wetter
    conifers: scatter(t, field.water, seed, 'conifers', 160, (s) =>
      s.slope > 0.6 ? 0 : 0.15 + 0.85 * smooth(0.2, 0.45, s.h) * (0.4 + 0.6 * s.moisture) * (1 - smooth(0.85, 0.95, s.h)),
    0.7, 1.5),
    // broadleaves: low valleys and meadow edges
    broadleaves: scatter(t, field.water, seed, 'broadleaves', 90, (s) =>
      s.slope > 0.5 ? 0 : (1 - smooth(0.3, 0.55, s.h)) * (0.3 + 0.7 * s.moisture),
    0.8, 1.4),
    rocks: [
      ...scatter(t, field.water, seed, 'rocks', 60, (s) => (s.slope > 0.9 ? 0 : 0.3 + smooth(0.2, 0.6, s.slope) + smooth(0.6, 0.9, s.h)), 0.4, 2.2),
      // boulders worth climbing (2–4 m), more on slopes and high ground
      ...scatter(t, field.water, seed, 'boulders', 8, (s) => (s.slope > 0.8 ? 0 : 0.25 + 0.5 * smooth(0.15, 0.5, s.slope) + 0.4 * smooth(0.4, 0.8, s.h)), 2.6, 4.6),
    ],
    // grass and flowers: streamed around the player (placeGround)
    grass: [],
    flowers: [],
    bushes: scrubBushes(t, field, seed, 15000, 9, 1.8),
  }
}

/** Ground cover is the densest layer: only within GROUND_RADIUS of `around` (tile-local), rebuilt as the player moves. */
export const GROUND_RADIUS = 150
type EcoAt = (x: number, z: number) => Ecotope
const by = (eco: EcoAt | undefined, table: Partial<Record<Ecotope, number>>, other = 0.1) => (eco ? (x: number, z: number) => table[eco(x, z)] ?? other : undefined)
/** flowers bloom in patches (~15 m) of one kind */
const patch = (x: number, z: number) => ((Math.floor(x / 15) * 73856093) ^ (Math.floor(z / 15) * 19349663)) >>> 0

export function placeGround(t: Terrain, field: HeightField, seed: string, around: { x: number; z: number }, eco?: EcoAt): Pick<Vegetation, 'grass' | 'flowers' | 'bushes' | 'reeds'> {
  const R = GROUND_RADIUS
  const grassW = by(eco, { meadow: 1, edge: 0.85, birch: 0.75, riverside: 0.7, alpine: 0.7, bog: 0.6, scrub: 0.4, beech: 0.22, conifer: 0.08, scree: 0.1, outcrop: 0 })
  const flowerW = by(eco, { meadow: 1, alpine: 0.7, edge: 0.45, riverside: 0.3, birch: 0.2 }, 0.03)
  const flowerPatch = flowerW ? (x: number, z: number) => (patch(x, z) % 100 < 45 ? flowerW(x, z) : 0.04) : undefined
  const out = {
    // reed beds: banks, bogs and shallow margins (≤ ~0.5 m of water), never in deep water
    reeds: eco ? scatter(t, (x, z) => field.water(x, z) - 0.6, seed, 'reeds', 2600, (s) => (s.slope > 0.25 ? 0 : 1), 0.7, 1.4, 1, R, around, by(eco, { riverside: 1, bog: 0.7, water: 0.5 }, 0)) : [],
    // the dense thicket layer of scrub, close by only
    bushes: scrubBushes(t, field, seed, 8000, 3.5, 0.8, around, 250),
    // grass tufts and flowers: flat-ish meadows
    grass: scatter(t, field.water, seed, 'grass', 4200, (s) => (s.slope > 0.45 ? 0 : 1 - smooth(0.55, 0.8, s.h)), 0.6, 1.4, 1.5, R, around, grassW),
    flowers: scatter(t, field.water, seed, 'flowers', 500, (s) =>
      s.slope > 0.35 ? 0 : (1 - smooth(0.3, 0.55, s.h)) * (0.3 + 0.7 * (1 - Math.abs(s.moisture - 0.5) * 2)), 0.6, 1.2, 2, R, around, flowerPatch),
  }
  // one colour per patch
  for (const f of out.flowers) f.tint = ((patch(f.x, f.z) % 5) + 0.5) / 5
  return out
}

/** A few houses around the village if it falls inside the tile (local coordinates); never in a lake. */
export function placeVillage(t: Terrain, field: HeightField, seed: string, villageX: number, villageZ: number): Instance[] {
  const x0 = villageX - t.centerX
  const z0 = villageZ - t.centerZ
  if (Math.abs(x0) > t.size / 2 - 60 || Math.abs(z0) > t.size / 2 - 60) return []
  const rng = makeRng(seed, 'village')
  const houses: Instance[] = []
  for (let i = 0; i < 40 && houses.length < 7; i++) {
    const a = rng() * Math.PI * 2
    const r = 12 + rng() * 45
    const x = x0 + Math.cos(a) * r
    const z = z0 + Math.sin(a) * r
    const scale = 0.85 + rng() * 0.4
    const rotation = rng() * Math.PI
    const tint = rng()
    const y = heightAt(t, x, z)
    // keep the whole footprint (~6 m) on dry ground
    const wet = (dx: number, dz: number) => field.water(x + dx + t.centerX, z + dz + t.centerZ) > -Infinity
    if (wet(0, 0) || wet(4, 0) || wet(-4, 0) || wet(0, 4) || wet(0, -4)) continue
    houses.push({ x, y, z, scale, rotation, tint })
  }
  return houses
}

/** Small ground decor, dense but only within DECOR_RADIUS of the player (fog hides the rest). */
export const DECOR_RADIUS = 220

export interface Decor {
  pebbles: Instance[]
  ferns: Instance[]
  shrubs: Instance[]
  mushrooms: Instance[]
  logs: Instance[]
  stumps: Instance[]
  branches: Instance[]
}

export function placeDecor(t: Terrain, field: HeightField, seed: string, around: { x: number; z: number } = { x: 0, z: 0 }, eco?: EcoAt): Decor {
  const woods = { conifer: 1, beech: 1, birch: 0.8 }
  const R = DECOR_RADIUS
  const w = field.water
  return {
    // stones everywhere, more on slopes and high ground
    pebbles: scatter(t, w, seed, 'pebbles', 4000, (s) => 0.25 + 0.5 * smooth(0.15, 0.6, s.slope) + 0.3 * smooth(0.5, 0.9, s.h), 0.08, 0.45, 1, R, around, by(eco, { scree: 2, riverside: 1.8, outcrop: 1.6, alpine: 1.2, meadow: 0.5 }, 0.35)),
    // ferns in damp, shaded mid ground
    ferns: scatter(t, w, seed, 'ferns', 3500, (s) => (s.slope > 0.6 ? 0 : (0.15 + 0.85 * smooth(0.3, 0.75, s.moisture)) * (1 - smooth(0.7, 0.9, s.h))), 0.5, 1.2, 1.5, R, around, by(eco, { conifer: 1.3, beech: 1.2, birch: 1, edge: 0.6, riverside: 0.6, bog: 0.4 }, 0.05)),
    // low bushes at forest edges and in meadows
    shrubs: scatter(t, w, seed, 'shrubs', 900, (s) => (s.slope > 0.55 ? 0 : 0.25 + 0.5 * s.moisture), 0.5, 1.3, 3, R, around, by(eco, { edge: 1, meadow: 0.35, beech: 0.4, birch: 0.5, riverside: 0.6 }, 0.1)),
    mushrooms: scatter(t, w, seed, 'mushrooms', 700, (s) => (s.slope > 0.4 ? 0 : 0.1 + 0.9 * smooth(0.4, 0.8, s.moisture)), 0.6, 1.4, 1.5, R, around, by(eco, woods, 0)),
    // fallen trunks and stumps in the forest band
    logs: scatter(t, w, seed, 'logs', 45, (s) => (s.slope > 0.35 ? 0 : 0.3 + 0.7 * smooth(0.2, 0.5, s.h) * s.moisture), 0.7, 1.4, 6, R, around, by(eco, { ...woods, edge: 0.4 }, 0.05)),
    stumps: scatter(t, w, seed, 'stumps', 60, (s) => (s.slope > 0.45 ? 0 : 0.2 + 0.6 * smooth(0.2, 0.5, s.h)), 0.6, 1.3, 4, R, around, by(eco, { ...woods, edge: 0.5 }, 0.05)),
    branches: scatter(t, w, seed, 'branches', 700, (s) => (s.slope > 0.5 ? 0 : 0.3 + 0.5 * s.moisture), 0.5, 1.3, 1.5, R, around, by(eco, { ...woods, edge: 0.6 }, 0.1)),
  }
}

export interface Anchor {
  x: number
  y: number
  z: number
  rotation: number
}

/** A world spot as tile-local coordinates on the ground, or null outside the tile. */
export function anchorIn(t: Terrain, x: number, z: number, rotation: number, margin = 30): Anchor | null {
  const lx = x - t.centerX
  const lz = z - t.centerZ
  if (Math.abs(lx) > t.size / 2 - margin || Math.abs(lz) > t.size / 2 - margin) return null
  return { x: lx, y: heightAt(t, lx, lz), z: lz, rotation }
}

/**
 * A flat, dry spot to appear on in the 3D tile, as close as possible to (x0, z0) (tile-local):
 * gentle ground, no drop within 10 m, away from water, trunks and rocks. Never on a mountainside.
 */
export function safeSpawn(t: Terrain, field: HeightField, veg: Vegetation, x0: number, z0: number): { x: number; z: number } {
  const half = t.size / 2 - 40
  const blockers = [...veg.conifers, ...veg.broadleaves, ...veg.rocks].filter((b) => Math.abs(b.x - x0) < 360 && Math.abs(b.z - z0) < 360)
  const ok = (x: number, z: number) => {
    if (Math.abs(x) > half || Math.abs(z) > half) return false
    if (slopeAt(t, x, z) > 0.18) return false
    const h0 = heightAt(t, x, z)
    for (let a = 0; a < 8; a++) {
      const r = (a * Math.PI) / 4
      if (Math.abs(heightAt(t, x + Math.cos(r) * 10, z + Math.sin(r) * 10) - h0) > 2) return false
      if (field.water(x + t.centerX + Math.cos(r) * 6, z + t.centerZ + Math.sin(r) * 6) > -Infinity) return false
    }
    if (field.water(x + t.centerX, z + t.centerZ) > -Infinity) return false
    // not in the middle of thorny scrub: clear ground a few metres around
    for (let a = 0; a < 6; a++) if (field.scrub(x + t.centerX + Math.cos(a * 1.047) * 5, z + t.centerZ + Math.sin(a * 1.047) * 5)) return false
    if (field.scrub(x + t.centerX, z + t.centerZ)) return false
    for (const b of blockers) if (Math.abs(b.x - x) < 4 && Math.abs(b.z - z) < 4) return false
    return true
  }
  // spiral outwards, 4 m steps, up to ~350 m
  for (let r = 0; r <= 350; r += 4) {
    const steps = r === 0 ? 1 : Math.ceil((2 * Math.PI * r) / 4)
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * Math.PI * 2
      const x = x0 + Math.cos(a) * r
      const z = z0 + Math.sin(a) * r
      if (ok(x, z)) return { x, z }
    }
  }
  return { x: x0, z: z0 }
}

/** Berry bushes to eat (energy): a few per 250 m chunk on gentle ground below the high slopes, the same every visit. */
export function placeBerries(t: Terrain, field: HeightField, seed: string): Instance[] {
  return scatter(t, field.water, seed, 'berries', 6, (s) => (s.slope > 0.35 || s.h > 0.75 ? 0 : 0.7), 0.9, 1.2, 12)
}

/** The sparse, world-wide layer of thorny scrub (the dense layer is streamed by placeGround). */
export function placeScrub(t: Terrain, field: HeightField, seed: string): Instance[] {
  return scrubBushes(t, field, seed, 15000, 9, 1.15)
}
