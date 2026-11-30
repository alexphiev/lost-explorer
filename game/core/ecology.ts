import { createNoise2D } from 'simplex-noise'
import { makeRng } from './rng'
import { fbm, worldRel, type HeightField } from './terrain'

/** What grows where (scenery plan §2). Pure and deterministic per seed. */
export type Ecotope =
  | 'water'
  | 'riverside' // banks: alders, willows, reeds, pebbles
  | 'bog' // flat soaked hollows: tussocks, cotton grass, dwarf birch
  | 'scrub' // thorny thickets
  | 'meadow' // open grass and flowers, lone trees
  | 'edge' // forest edge: shrubs, young trees, brambles
  | 'beech' // broadleaf wood on low, sunny-to-mid slopes
  | 'birch' // light wood on damp low ground and clearings
  | 'conifer' // dense spruce and fir, shaded and higher slopes
  | 'alpine' // high short grass, dwarf pines, rocks
  | 'scree' // loose stones below steep faces
  | 'outcrop' // bare rock: cliffs, ridges

export const ECOTOPES: Ecotope[] = ['water', 'riverside', 'bog', 'scrub', 'meadow', 'edge', 'beech', 'birch', 'conifer', 'alpine', 'scree', 'outcrop']

export interface Site {
  /** 0 valley floor .. 1 highest peaks */
  h: number
  slope: number
  moisture: number
  /** −1 north-facing (shade) .. 1 south-facing (sun) */
  sun: number
  /** > 0 ridge / bump, < 0 hollow (metres above the ring 20 m around) */
  convex: number
  /** metres to the nearest water, capped at 40 */
  water: number
  /** 0..1 forest cover: where woods stand, with clearings and edges */
  forest: number
}

export interface Ecology {
  site(x: number, z: number, out: Site): Site
  at(x: number, z: number): Ecotope
  /** forest cover at world (x, z) for a site whose moisture and sun are known */
  forest(x: number, z: number, s: Site): number
  /** ecotope from an already sampled site */
  classify(s: Site, x: number, z: number): Ecotope
}

export function createSite(): Site {
  return { h: 0, slope: 0, moisture: 0, sun: 0, convex: 0, water: 40, forest: 0 }
}

export function createEcology(seed: string, field: HeightField): Ecology {
  const woods = createNoise2D(makeRng(seed, 'ecology:woods'))
  const mix = createNoise2D(makeRng(seed, 'ecology:mix'))
  const tmp = createSite()

  // woods come in big patches with clearings; wetter and shadier ground is more wooded
  const forest = (x: number, z: number, s: Site) => 0.5 + 0.5 * fbm(woods, x / 420, z / 420, 3) + (s.moisture - 0.5) * 0.35 - s.sun * 0.08

  const site = (x: number, z: number, out: Site) => {
    const e = 3
    const h0 = field.height(x, z)
    const dx = (field.height(x + e, z) - field.height(x - e, z)) / (2 * e)
    const dz = (field.height(x, z + e) - field.height(x, z - e)) / (2 * e)
    out.h = worldRel(h0)
    out.slope = Math.hypot(dx, dz)
    out.moisture = field.moisture(x, z)
    // the ground faces where it goes down: south = +z
    out.sun = out.slope > 0.03 ? -dz / out.slope : 0
    let ring = 0
    for (let a = 0; a < 6; a++) ring += field.height(x + Math.cos(a * 1.047) * 20, z + Math.sin(a * 1.047) * 20)
    out.convex = h0 - ring / 6
    out.water = 40
    if (field.water(x, z) > -Infinity) out.water = 0
    else
      for (const r of [6, 14, 25, 40]) {
        let wet = false
        for (let a = 0; a < 8 && !wet; a++) wet = field.water(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r) > -Infinity
        if (wet) {
          out.water = r
          break
        }
      }
    out.forest = forest(x, z, out)
    return out
  }

  const classify = (s: Site, x: number, z: number): Ecotope => {
    if (s.water === 0) return 'water'
    if (field.scrub(x, z)) return 'scrub'
    if (s.slope > 1.1 || (s.slope > 0.8 && s.convex > 3)) return 'outcrop'
    // steep slopes stay wooded down low; loose scree only up high
    if (s.slope > 0.7 && s.h > 0.4) return 'scree'
    if (s.water <= 14 && s.slope < 0.35) return 'riverside'
    if (s.moisture > 0.74 && s.slope < 0.12 && s.convex < 0.3) return 'bog'
    if (s.h > 0.62) return 'alpine'
    const f = s.forest
    if (f < 0.42) return 'meadow'
    if (f < 0.5) return 'edge'
    // which wood: higher and shadier → conifers; low and sunny → beech; damp low → birch
    const m = 0.5 + 0.5 * mix(x / 260, z / 260)
    const conif = s.h * 1.6 - s.sun * 0.25 + (m - 0.5) * 0.5
    if (conif > 0.62) return 'conifer'
    if (s.moisture > 0.7 && s.h < 0.35) return 'birch'
    return 'beech'
  }

  return { site, forest, classify, at: (x, z) => classify(site(x, z, tmp), x, z) }
}
