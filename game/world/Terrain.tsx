'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { runStore } from '@/game/state/run'
import * as THREE from 'three/webgpu'
import { CuboidCollider, HeightfieldCollider, RigidBody } from '@react-three/rapier'
import { worldRel, type Terrain as TerrainData } from '@/game/core/terrain'
import { terrainMaterial } from '@/game/render/tsl/surface'
import { hillLight, hillSide } from '@/game/core/hillshade'
import { setHillData } from '@/game/render/tsl/hillShadow'
import { SUN_DIR } from './Daylight'
import type { EcoGrid } from '@/game/core/flora'
import type { Ecotope } from '@/game/core/ecology'

const DRY_GRASS = new THREE.Color('#c2b25f')
const LUSH_GRASS = new THREE.Color('#77a24a')
const MOSS = new THREE.Color('#4f7f3c')
const FOREST_FLOOR = new THREE.Color('#4a6531')
const ALPINE = new THREE.Color('#a7a571')
const ROCK_WARM = new THREE.Color('#8f8273')
const ROCK_COOL = new THREE.Color('#a29d94')
const ROCK_DARK = new THREE.Color('#6b645c')

/** ground by ecotope: needles under conifers, leaf litter under beech, grey scree, gravel by the water, peat in bogs */
const ECO_GROUND: Partial<Record<Ecotope, [THREE.Color, number]>> = {
  conifer: [new THREE.Color('#4b4a30'), 0.55],
  beech: [new THREE.Color('#6e5c3a'), 0.4],
  birch: [new THREE.Color('#7c8a48'), 0.25],
  edge: [new THREE.Color('#6a7a3a'), 0.2],
  alpine: [new THREE.Color('#a6a27c'), 0.35],
  scree: [new THREE.Color('#9a958c'), 0.7],
  outcrop: [new THREE.Color('#8a857c'), 0.5],
  riverside: [new THREE.Color('#8f9070'), 0.25],
  bog: [new THREE.Color('#646436'), 0.5],
  scrub: [new THREE.Color('#5c5a34'), 0.35],
}
const ecoTint = new THREE.Color()
const vcol = new THREE.Color()
const sumC = new THREE.Color()
/** average ecotope ground colour and weight around (x, z) */
function ecoBlend(grid: EcoGrid, x: number, z: number, out: THREE.Color): number {
  sumC.setRGB(0, 0, 0)
  let w = 0
  let n = 0
  for (const [dx, dz] of [[-5, -5], [5, -5], [-5, 5], [5, 5], [0, 0]]) {
    const e = ECO_GROUND[grid.at(x + dx, z + dz)]
    n++
    if (!e) continue
    sumC.r += e[0].r * e[1]
    sumC.g += e[0].g * e[1]
    sumC.b += e[0].b * e[1]
    w += e[1]
  }
  if (w === 0) return 0
  out.setRGB(sumC.r / w, sumC.g / w, sumC.b / w)
  return w / n
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** The world is drawn in CHUNK_CELLS × CHUNK_CELLS-cell chunks: full detail near the player, coarse (every LOD_STEP-th vertex) far away. */
const CHUNK_CELLS = 128 // 500 m
const LOD_STEP = 4
const DETAIL_RADIUS = 750 // metres from the player to a chunk's centre
const SKIRT = 6 // metres: coarse chunks hang a skirt down their edges, hiding cracks against detailed neighbours

/** Mesh for the cells [ix0, ix0 + count) × [iz0, iz0 + count), one vertex every `step` cells. */
function buildGeometry(t: TerrainData, ix0: number, iz0: number, count: number, step: number, grid?: EcoGrid) {
  const n = t.segments + 1
  const cell = t.size / t.segments
  const cellsPerSide = count / step
  const tris = cellsPerSide * cellsPerSide * 2 + (step > 1 ? cellsPerSide * 4 * 4 : 0)
  const pos = new Float32Array(tris * 9)
  const col = new Float32Array(tris * 9)
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  const ab = new THREE.Vector3()
  const ac = new THREE.Vector3()
  const grass = new THREE.Color()
  const rock = new THREE.Color()
  const color = new THREE.Color()
  let p = 0

  // Coarse chunks skip vertices: a stream or a narrow river bed between two of them was filled in, so far water
  // sank under the ground and popped back as you came closer. Near water, a coarse vertex takes the lowest
  // height around it, keeping the bed open.
  const r = step >> 1
  const heightOf = (ix: number, iz: number) => {
    const h = t.heights[iz * n + ix]
    if (step === 1 || !grid) return h
    let wet = false
    for (let dz = -r; dz <= r && !wet; dz += r) {
      for (let dx = -r; dx <= r && !wet; dx += r) {
        if (grid.at((ix + dx) * cell - t.size / 2, (iz + dz) * cell - t.size / 2) === 'water') wet = true
      }
    }
    if (!wet) return h
    let m = h
    for (let jz = Math.max(0, iz - r); jz <= Math.min(n - 1, iz + r); jz++) {
      for (let jx = Math.max(0, ix - r); jx <= Math.min(n - 1, ix + r); jx++) m = Math.min(m, t.heights[jz * n + jx])
    }
    return m
  }
  const vx = (ix: number, iz: number, out: THREE.Vector3) => out.set(ix * cell - t.size / 2, heightOf(ix, iz), iz * cell - t.size / 2)

  const pushTri = (moist: number) => {
    ab.subVectors(b, a)
    ac.subVectors(c, a)
    const normal = ab.cross(ac).normalize()
    const slope = 1 - Math.abs(normal.y)
    const y = (a.y + b.y + c.y) / 3
    const h = worldRel(y)
    const hash = Math.abs((Math.sin(a.x * 12.9898 + a.z * 78.233) * 43758.5453) % 1)

    // vegetation ground: dry golden → lush by moisture, moss in wet hollows,
    // darker forest floor mid-slope, pale alpine grass up high
    grass.copy(DRY_GRASS).lerp(LUSH_GRASS, smooth(0.25, 0.65, moist))
    grass.lerp(MOSS, smooth(0.7, 0.95, moist) * (1 - smooth(0.2, 0.45, h)))
    grass.lerp(FOREST_FLOOR, smooth(0.3, 0.5, h) * (1 - smooth(0.68, 0.8, h)) * (0.5 + 0.5 * moist))
    grass.lerp(ALPINE, smooth(0.72, 0.88, h))

    // rock: warm/cool strata bands, darker in steep faces
    const band = 0.5 + 0.5 * Math.sin(y * 0.35 + Math.sin(a.x * 0.01) * 2)
    rock.copy(ROCK_WARM).lerp(ROCK_COOL, band * 0.8).lerp(ROCK_DARK, smooth(0.5, 0.8, slope) * 0.6)
    // faceted cliffs: each face a little lighter or darker, cracks darker
    rock.offsetHSL(0, 0, (hash - 0.5) * 0.14 - (hash > 0.85 ? 0.08 : 0))

    const rockAmt = smooth(0.22, 0.38, slope + (hash - 0.5) * 0.06)
    color.copy(grass).lerp(rock, rockAmt)
    color.offsetHSL((hash - 0.5) * 0.012, 0, (hash - 0.5) * 0.05)

    for (const v of [a, b, c]) {
      pos[p] = v.x
      pos[p + 1] = v.y
      pos[p + 2] = v.z
      vcol.copy(color)
      // the ecotope tints the ground per vertex, averaged over ±5 m: soft transitions, no grid blocks
      if (grid) {
        const w = ecoBlend(grid, v.x, v.z, ecoTint)
        if (w > 0) vcol.lerp(ecoTint, w * (1 - rockAmt) * (0.85 + hash * 0.3))
      }
      col[p] = vcol.r
      col[p + 1] = vcol.g
      col[p + 2] = vcol.b
      p += 3
    }
  }

  const S = step
  for (let iz = iz0; iz < iz0 + count; iz += S) {
    for (let ix = ix0; ix < ix0 + count; ix += S) {
      const moist = t.moisture[iz * n + ix]
      // counter-clockwise seen from above (+y)
      vx(ix, iz, a); vx(ix, iz + S, b); vx(ix + S, iz, c); pushTri(moist)
      vx(ix + S, iz, a); vx(ix, iz + S, b); vx(ix + S, iz + S, c); pushTri(moist)
    }
  }
  if (S > 1) {
    // skirts: both faces of a strip hanging under each edge
    const edge = (x0: number, z0: number, x1: number, z1: number) => {
      const m = t.moisture[z0 * n + x0]
      vx(x0, z0, a); vx(x1, z1, b); vx(x1, z1, c); c.y -= SKIRT; pushTri(m)
      vx(x0, z0, a); vx(x1, z1, b); b.y -= SKIRT; vx(x1, z1, c); pushTri(m) // same strip, the other face
      vx(x0, z0, a); vx(x1, z1, b); b.y -= SKIRT; vx(x0, z0, c); c.y -= SKIRT; pushTri(m)
      vx(x0, z0, a); vx(x0, z0, b); b.y -= SKIRT; vx(x1, z1, c); c.y -= SKIRT; pushTri(m)
    }
    const e = count
    for (let k = 0; k < e; k += S) {
      edge(ix0 + k, iz0, ix0 + k + S, iz0)
      edge(ix0 + k, iz0 + e, ix0 + k + S, iz0 + e)
      edge(ix0, iz0 + k, ix0, iz0 + k + S)
      edge(ix0 + e, iz0 + k, ix0 + e, iz0 + k + S)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  geo.computeVertexNormals()
  return geo
}

function Chunk({ terrain, cx, cz, detailed, material, grid }: { terrain: TerrainData; cx: number; cz: number; detailed: boolean; material: THREE.Material; grid?: EcoGrid }) {
  const geometry = useMemo(
    () => buildGeometry(terrain, cx * CHUNK_CELLS, cz * CHUNK_CELLS, CHUNK_CELLS, detailed ? 1 : LOD_STEP, grid),
    [terrain, cx, cz, detailed, grid],
  )
  // the geometry is passed as a prop: R3F won't free it for us
  useEffect(() => () => geometry.dispose(), [geometry])
  // near chunks also cast: ridges, banks and cliffs shade the ground around you (the shadow map covers ~90 m;
  // farther, the hills' shadows come from the hill-shadow texture)
  return <mesh geometry={geometry} material={material} receiveShadow castShadow={detailed} />
}

const HILL_STRIDE = 2 // one sample every 2 terrain cells (~7.8 m)
const HILL_ROWS_PER_TICK = 24

/**
 * Keeps the hill-shadow texture in step with the sun: computed in full when the scene starts, then, when the
 * sun has turned by more than ~0.7°, recomputed a few rows at a time (no hitch) and swapped in when done.
 */
function useHillShadows(terrain: TerrainData) {
  useEffect(() => {
    const side = hillSide(terrain, HILL_STRIDE)
    const baked = new THREE.Vector3()
    let work: Uint8Array | null = null
    let row = 0
    const sun = new THREE.Vector3()
    const start = () => {
      sun.copy(SUN_DIR)
      work = new Uint8Array(side * side)
      row = 0
    }
    const tick = () => {
      if (!work) {
        if (baked.lengthSq() === 0 || baked.angleTo(SUN_DIR) > 0.012) start()
        else return
      }
      const end = Math.min(side, row + (baked.lengthSq() === 0 ? side : HILL_ROWS_PER_TICK))
      hillLight(terrain, sun, HILL_STRIDE, work!, row, end)
      row = end
      if (row >= side) {
        setHillData(work!, side, terrain.size)
        baked.copy(sun)
        work = null
      }
    }
    // first pass shortly after the sun is placed (Daylight sets SUN_DIR in its frame loop)
    const first = window.setTimeout(tick, 300)
    const id = window.setInterval(tick, 120)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(id)
    }
  }, [terrain])
}

export default function Terrain({ terrain, grid }: { terrain: TerrainData; grid?: EcoGrid }) {
  const material = useMemo(terrainMaterial, [])
  useEffect(() => () => material.dispose(), [material])
  useHillShadows(terrain)
  const chunks = terrain.segments / CHUNK_CELLS
  const chunkSize = CHUNK_CELLS * (terrain.size / terrain.segments)
  const lodFor = useCallback(() => {
    const p = runStore.getState().playerPosition
    const out: boolean[] = []
    for (let cz = 0; cz < chunks; cz++) {
      for (let cx = 0; cx < chunks; cx++) {
        const mx = -terrain.size / 2 + (cx + 0.5) * chunkSize
        const mz = -terrain.size / 2 + (cz + 0.5) * chunkSize
        out.push(Math.hypot(Math.max(0, Math.abs(p.x - mx) - chunkSize / 2), Math.max(0, Math.abs(p.z - mz) - chunkSize / 2)) < DETAIL_RADIUS - chunkSize / 2)
      }
    }
    return out
  }, [terrain, chunks, chunkSize])
  const [detail, setDetail] = useState(lodFor)
  // which chunks are detailed: checked once a second (not in the frame loop)
  useEffect(() => {
    const id = window.setInterval(() => {
      const next = lodFor()
      setDetail((prev) => (prev.length === next.length && prev.every((v, i) => v === next[i]) ? prev : next))
    }, 1000)
    return () => window.clearInterval(id)
  }, [lodFor])

  // Rapier heightfields are column-major: index = iz + ix * n
  const heights = useMemo(() => {
    const n = terrain.segments + 1
    const out = new Array<number>(n * n)
    for (let iz = 0; iz < n; iz++) for (let ix = 0; ix < n; ix++) out[iz + ix * n] = terrain.heights[iz * n + ix]
    return out
  }, [terrain])

  const half = terrain.size / 2
  return (
    <>
      {detail.map((d, i) => (
        <Chunk key={i} terrain={terrain} cx={i % chunks} cz={Math.floor(i / chunks)} detailed={d} material={material} grid={grid} />
      ))}
      <RigidBody type="fixed" colliders={false}>
        <HeightfieldCollider
          args={[terrain.segments, terrain.segments, heights, { x: terrain.size, y: 1, z: terrain.size }]}
        />
        {/* invisible walls */}
        <CuboidCollider args={[1, 400, half]} position={[half + 1, 200, 0]} />
        <CuboidCollider args={[1, 400, half]} position={[-half - 1, 200, 0]} />
        <CuboidCollider args={[half, 400, 1]} position={[0, 200, half + 1]} />
        <CuboidCollider args={[half, 400, 1]} position={[0, 200, -half - 1]} />
      </RigidBody>
    </>
  )
}
