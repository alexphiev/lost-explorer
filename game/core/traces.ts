import type { EcoGrid } from './flora'
import { makeRng } from './rng'
import { heightAt, slopeAt, type Terrain } from './terrain'
import type { Ecotope } from './ecology'

/** Old human traces in the valley (scenery §6): dry-stone walls, a ruined hut, woodpiles, fences. Tile-local. */
export interface Line {
  x0: number
  z0: number
  x1: number
  z1: number
}
export interface Spot {
  x: number
  y: number
  z: number
  rotation: number
}
export interface Traces {
  walls: Line[]
  fences: Line[]
  ruins: Spot[]
  woodpiles: Spot[]
}

export function placeTraces(t: Terrain, grid: EcoGrid, seed: string): Traces {
  const rng = makeRng(seed, 'traces')
  const half = t.size / 2 - 60
  const pick = (ok: Ecotope[], maxSlope: number) => {
    for (let k = 0; k < 400; k++) {
      const x = (rng() * 2 - 1) * half
      const z = (rng() * 2 - 1) * half
      if (x * x + z * z < 40 * 40) continue
      if (ok.includes(grid.at(x, z)) && slopeAt(t, x, z) < maxSlope && grid.waterAt(x, z) > 12) return { x, z }
    }
    return null
  }
  const line = (ok: Ecotope[], min: number, max: number): Line | null => {
    const p = pick(ok, 0.3)
    if (!p) return null
    const a = rng() * Math.PI
    const len = min + rng() * (max - min)
    const x1 = p.x + Math.cos(a) * len
    const z1 = p.z + Math.sin(a) * len
    // stop where the line leaves good ground
    let end = 0
    for (let d = 0; d <= len; d += 4) {
      const x = p.x + Math.cos(a) * d
      const z = p.z + Math.sin(a) * d
      if (Math.abs(x) > half || Math.abs(z) > half || slopeAt(t, x, z) > 0.4 || grid.waterAt(x, z) < 4) break
      end = d
    }
    return end < min * 0.5 ? null : { x0: p.x, z0: p.z, x1: p.x + ((x1 - p.x) * end) / len, z1: p.z + ((z1 - p.z) * end) / len }
  }
  const spot = (ok: Ecotope[], maxSlope: number): Spot | null => {
    const p = pick(ok, maxSlope)
    return p ? { x: p.x, y: heightAt(t, p.x, p.z), z: p.z, rotation: rng() * Math.PI * 2 } : null
  }
  const many = <T>(n: number, f: () => T | null) => Array.from({ length: n }, f).filter((v): v is T => v !== null)
  return {
    walls: many(9, () => line(['meadow', 'edge', 'alpine'], 25, 70)),
    fences: many(5, () => line(['meadow'], 20, 45)),
    ruins: many(2, () => spot(['meadow', 'alpine', 'edge'], 0.15)),
    woodpiles: many(7, () => spot(['edge', 'beech', 'conifer'], 0.2)),
  }
}
