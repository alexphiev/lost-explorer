'use client'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { runStore } from '@/game/state/run'
import { useRapier } from '@react-three/rapier'
import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { useNatureModels, type NatureModel } from './NatureModels'
import type { Instance, Vegetation as VegetationData } from '@/game/core/placement'
import { plantMaterial, shrubMaterial, windMaterial } from '@/game/render/tsl/wind'
import { makeSpecies } from './species'
import { texturedLambert } from '@/game/render/tsl/surface'

function painted(geo: THREE.BufferGeometry, hex: string, y = 0, x = 0, z = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo
  g.translate(x, y, z)
  const c = new THREE.Color(hex)
  const n = g.attributes.position.count
  const col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.deleteAttribute('uv')
  return g
}

function makeGeometries() {
  const blade = (angle: number, tilt: number) => {
    const g = painted(new THREE.ConeGeometry(0.07, 0.6, 3), '#ffffff', 0.3)
    g.rotateZ(tilt)
    g.rotateY(angle)
    // darker at the base
    const pos = g.attributes.position
    const col = g.attributes.color
    for (let i = 0; i < pos.count; i++) {
      const k = 0.55 + 0.45 * Math.min(1, Math.max(0, pos.getY(i) / 0.6))
      col.setXYZ(i, k, k, k)
    }
    return g
  }
  const grass = mergeGeometries([blade(0, 0.15), blade(2.1, 0.25), blade(4.2, 0.2), blade(1, -0.05)])
  const flower = mergeGeometries([
    painted(new THREE.CylinderGeometry(0.015, 0.02, 0.4, 3), '#7c9a4a', 0.2),
    painted(new THREE.IcosahedronGeometry(0.08, 0), '#ffffff', 0.42),
  ])
  const clump = (r: number, hex: string, y: number, x: number, z: number) => {
    const g = new THREE.IcosahedronGeometry(r, 0)
    g.scale(1.2, 0.7, 1.1)
    return painted(g, hex, y, x, z)
  }
  const stem = (a: number, tilt: number) => {
    const g = painted(new THREE.CylinderGeometry(0.02, 0.04, 1.4, 3), '#4a3a2a', 0.7)
    g.rotateZ(tilt)
    g.rotateY(a)
    return g
  }
  const bush = mergeGeometries([
    clump(0.75, '#4b5e2e', 0.5, 0, 0),
    clump(0.6, '#566a33', 0.75, 0.7, 0.3),
    clump(0.55, '#43552a', 0.45, -0.75, -0.4),
    clump(0.5, '#3f5228', 0.4, 0.2, -0.8),
    clump(0.45, '#5a6e36', 0.9, -0.3, 0.6),
    stem(0.4, 0.5), stem(2.1, 0.6), stem(4.0, 0.45),
  ])
  const bushFar = painted(new THREE.IcosahedronGeometry(1.3, 0), '#4b5e2e', 1)
  // reeds: a tuft of tall thin blades with a brown head or two
  const reedBlade = (a: number, tilt: number, h: number) => {
    const g = painted(new THREE.ConeGeometry(0.035, h, 3), '#7d8f4a', h / 2)
    g.rotateZ(tilt)
    g.rotateY(a)
    return g
  }
  const reed = mergeGeometries([
    reedBlade(0, 0.08, 1.9), reedBlade(1.3, 0.16, 1.6), reedBlade(2.5, 0.1, 2.1), reedBlade(3.8, 0.2, 1.4), reedBlade(5, 0.12, 1.8),
    painted(new THREE.CylinderGeometry(0.05, 0.05, 0.25, 4), '#6a4a2a', 2.05, 0.18, 0),
  ])
  return { reed, grass, flower, bush, bushFar }
}

/** Drawn per 500 m chunk: off-screen chunks are culled; near chunks get the full mesh, far ones a cheap one, beyond FAR nothing (fog). */
const CHUNK = 500
const NEAR = 300
const FAR = 850

function useTiers(keys: { cx: number; cz: number }[]) {
  // hysteresis: a chunk only drops to a lower tier 40 m past the line, so walking along it doesn't remount meshes
  const tiersNow = useCallback(
    (prev?: number[]) => {
      const p = runStore.getState().playerPosition
      return keys.map(({ cx, cz }, i) => {
        const dx = Math.max(0, Math.abs(p.x - (cx + 0.5) * CHUNK) - CHUNK / 2)
        const dz = Math.max(0, Math.abs(p.z - (cz + 0.5) * CHUNK) - CHUNK / 2)
        const d = Math.hypot(dx, dz)
        const was = prev?.[i] ?? 2
        const near = was === 0 ? NEAR + 40 : NEAR
        const far = was <= 1 ? FAR + 40 : FAR
        return d < near ? 0 : d < far ? 1 : 2
      })
    },
    [keys],
  )
  const [tiers, setTiers] = useState(() => tiersNow())
  useEffect(() => {
    if (!keys.length) return
    setTiers(tiersNow())
    const id = window.setInterval(() => {
      setTiers((prev) => {
        const next = tiersNow(prev)
        return prev.length === next.length && prev.every((v, i) => v === next[i]) ? prev : next
      })
    }, 700)
    return () => window.clearInterval(id)
  }, [tiersNow, keys.length])
  return tiers
}

interface LayerProps {
  items: Instance[]
  geo: THREE.BufferGeometry
  /** cheap mesh for far chunks (null: not drawn far) */
  far: THREE.BufferGeometry | null
  mat: THREE.Material | THREE.Material[]
  /** downloaded model (NatureModels.ts) for the instances within MODEL_RADIUS of the player */
  model?: NatureModel | null
  modelColorOf?: (it: Instance, out: THREE.Color) => void
  colorOf: (it: Instance, out: THREE.Color) => void
  squash?: (it: Instance) => number
  sink?: number
  shadow?: boolean
  /** per-instance roots for shrubMaterial (plants the player pushes aside) */
  origins?: boolean
}

function ChunkMesh({ items, geo, mat, colorOf, squash, sink, shadow, origins }: Omit<LayerProps, 'far' | 'model' | 'modelColorOf'>) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const g = useOrigins(geo, items, sink ?? 0, !!origins)
  useLayoutEffect(() => fill(ref.current, items, colorOf, squash, sink), [items, colorOf, squash, sink, g])
  return <instancedMesh ref={ref} args={[g, mat, items.length]} castShadow={shadow} receiveShadow />
}

/**
 * The geometry with a per-instance `origin` (root x, y, z, scale) for shrubMaterial. Shares the source's
 * attributes. Never disposed by hand: an effect cleanup that stripped it ran under React StrictMode while the
 * mesh still used it (WebGPU: "vertex attribute slot … not present"); the small origin buffer goes with the GC.
 */
export function useOrigins(geo: THREE.BufferGeometry, items: Instance[], sink: number, on = true) {
  const g = useMemo(() => {
    if (!on) return geo
    const w = new THREE.BufferGeometry()
    for (const [name, a] of Object.entries(geo.attributes)) w.setAttribute(name, a)
    w.setIndex(geo.index)
    for (const gr of geo.groups) w.addGroup(gr.start, gr.count, gr.materialIndex)
    const o = new Float32Array(items.length * 4)
    items.forEach((it, i) => o.set([it.x, it.y - sink * it.scale, it.z, it.scale], i * 4))
    w.setAttribute('origin', new THREE.InstancedBufferAttribute(o, 4))
    return w
  }, [geo, items, sink, on])
  return g
}

/** One vegetation layer split into chunks with distance tiers. */
/** downloaded models only this close to the player (they are 20–80× heavier than the procedural ones) */
const MODEL_RADIUS = 60
/** the player's position, rounded to 10 m steps (re-splitting the model instances only when it changes) */
function usePlayerCell(on: boolean) {
  const [cell, setCell] = useState<[number, number]>([0, 0])
  useEffect(() => {
    if (!on) return
    const tick = () => {
      const p = runStore.getState().playerPosition
      const x = Math.round(p.x / 10) * 10
      const z = Math.round(p.z / 10) * 10
      setCell((c) => (c[0] === x && c[1] === z ? c : [x, z]))
    }
    tick()
    const id = window.setInterval(tick, 500)
    return () => window.clearInterval(id)
  }, [on])
  return cell
}

/** One vegetation layer split into chunks with distance tiers. */
function Layer({ items, geo, far, mat, model, modelColorOf, colorOf, squash, sink = 0, shadow = true, origins }: LayerProps) {
  const chunks = useMemo(() => {
    const m = new Map<string, { cx: number; cz: number; items: Instance[] }>()
    for (const it of items) {
      const cx = Math.floor(it.x / CHUNK)
      const cz = Math.floor(it.z / CHUNK)
      const k = `${cx}:${cz}`
      const c = m.get(k)
      if (c) c.items.push(it)
      else m.set(k, { cx, cz, items: [it] })
    }
    return [...m.values()]
  }, [items])
  const tiers = useTiers(chunks)
  const cell = usePlayerCell(!!model)
  // near the player: the downloaded model; the rest of the layer keeps the procedural one
  const split = useMemo(() => {
    if (!model) return null
    const r2 = (MODEL_RADIUS + 10) ** 2
    const close: Instance[] = []
    const rest = new Set<Instance>()
    for (const it of items) {
      if ((it.x - cell[0]) ** 2 + (it.z - cell[1]) ** 2 < r2) close.push(it)
      else rest.add(it)
    }
    return { close, rest }
  }, [model, items, cell])
  return (
    <>
      {chunks.map((c, i) => {
        const t = tiers[i] ?? 2
        if (t === 2 || (t === 1 && !far)) return null
        const g = t === 0 ? geo : far!
        const list = t === 0 && split ? c.items.filter((it) => split.rest.has(it)) : c.items
        if (!list.length) return null
        return <ChunkMesh key={`${c.cx}:${c.cz}:${t}:${list.length}`} items={list} geo={g} mat={mat} colorOf={colorOf} squash={squash} sink={sink} shadow={shadow && t === 0} origins={origins} />
      })}
      {model && split && split.close.length > 0 && (
        <ChunkMesh key={`m:${split.close.length}:${cell[0]}:${cell[1]}`} items={split.close} geo={model.geo} mat={model.mat} colorOf={modelColorOf ?? colorOf} squash={squash} sink={sink} shadow={shadow} origins={origins} />
      )}
    </>
  )
}

const tmpM = new THREE.Matrix4()
const tmpQ = new THREE.Quaternion()
const tmpS = new THREE.Vector3()
const tmpP = new THREE.Vector3()
const tmpE = new THREE.Euler()
const tmpC = new THREE.Color()

function fill(
  mesh: THREE.InstancedMesh | null,
  items: Instance[],
  colorOf: (it: Instance, out: THREE.Color) => void,
  squash = (_it: Instance) => 1,
  sink = 0,
) {
  if (!mesh) return
  items.forEach((it, i) => {
    tmpE.set(0, it.rotation, 0)
    tmpQ.setFromEuler(tmpE)
    const sy = squash(it)
    tmpS.set(it.scale, it.scale * sy, it.scale)
    tmpP.set(it.x, it.y - sink * it.scale, it.z)
    tmpM.compose(tmpP, tmpQ, tmpS)
    mesh.setMatrixAt(i, tmpM)
    colorOf(it, tmpC)
    mesh.setColorAt(i, tmpC)
  })
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.computeBoundingSphere()
}

export const rockSquash = (it: Instance) => 0.45 + it.tint * 0.4
/** Rocks by species (flora ROCKS order: boulder, slab, stone, block): collider half-height, and radius. */
export const ROCK_STONE = 2
export const rockHalf = (it: Instance) =>
  it.scale * (it.sp === 1 ? 0.3 : it.sp === 3 ? 0.85 : it.sp === 2 ? 0.5 : rockSquash(it) * 0.85)
export const rockRadius = (it: Instance) => it.scale * (it.sp === 3 ? 1.05 : 0.8)
/** Conifer species that are not full-size trees (flora CONIFERS order): dead snag, dwarf mountain pine. */
export const CON_DEAD = 4
export const CON_DWARF = 5
export const ROCK_SINK = 0.25
export const TREE_SINK = 0.2

/** Fixed colliders: trunks (conifers a bit wider: low branches) and rocks within COLLIDER_RADIUS of the player. Created imperatively. */
/** metres around the player that get trunk and rock colliders (rebuilt as `near` moves, every ~60 m) */
const COLLIDER_RADIUS = 220

function VegetationColliders({ data, near }: { data: VegetationData; near?: { x: number; z: number } }) {
  const { world, rapier } = useRapier()
  // only what you can bump into soon: the whole valley was ~55k colliders built at load and kept in the physics
  // broad phase (what you see far away is unchanged, it is drawn separately)
  const local = useMemo(() => {
    if (!near) return data
    const R2 = COLLIDER_RADIUS * COLLIDER_RADIUS
    const keep = (l: Instance[]) => l.filter((it) => (it.x - near.x) ** 2 + (it.z - near.z) ** 2 < R2)
    return { ...data, conifers: keep(data.conifers), broadleaves: keep(data.broadleaves), rocks: keep(data.rocks) }
  }, [data, near])
  // Layout effect on purpose: its cleanup runs before <Physics>' passive cleanup frees the world
  // (StrictMode double-mount in dev, and leaving the scene). With useEffect the cleanup reached a
  // freed/recreated world, Rapier panicked, and every later call failed with
  // "recursive use of an object detected which would lead to unsafe aliasing in rust" (issue #6).
  useLayoutEffect(() => {
    const body = world.createRigidBody(rapier.RigidBodyDesc.fixed())
    const trunk = (it: Instance, radius: number, height: number) => {
      const half = (height * it.scale) / 2
      world.createCollider(
        rapier.ColliderDesc.cylinder(half, radius * it.scale).setTranslation(it.x, it.y - TREE_SINK * it.scale + half, it.z),
        body,
      )
    }
    for (const it of local.conifers) {
      if (it.sp === CON_DWARF) trunk(it, 1.1, 2) // a low, wide mountain pine: walk around it
      else if (it.sp === CON_DEAD) trunk(it, 0.35, 7)
      else trunk(it, 0.7, 4)
    }
    for (const it of local.broadleaves) trunk(it, 0.35, 3)
    for (const it of local.rocks) {
      if (it.sp === ROCK_STONE) continue // stones: you walk over them
      const half = rockHalf(it)
      world.createCollider(
        rapier.ColliderDesc.cylinder(half, rockRadius(it)).setTranslation(it.x, it.y - ROCK_SINK * it.scale, it.z),
        body,
      )
    }
    // scrub has no collider: you push through it, slowly (see Player), and it tilts away (shrubMaterial)
    return () => world.removeRigidBody(body)
  }, [world, rapier, local])
  return null
}

// species carry their own colours: instances only vary a little in brightness and warmth
// a brightness multiplier around 1 with a slight warm/cool shift (setHSL would clamp half of them to plain white)
const tintMul = (c: THREE.Color, b: number, warm: number) => c.setRGB(b * (1 + warm * 0.06), b, b * (1 - warm * 0.08))
const leafColor = (it: Instance, c: THREE.Color) => tintMul(c, 0.86 + it.tint * 0.28, it.tint - 0.5)
const grassColor = (it: Instance, c: THREE.Color) => c.copy(DRY).lerp(LUSH, it.tint)
const flowerColor = (it: Instance, c: THREE.Color) => c.set(FLOWERS[Math.floor(it.tint * FLOWERS.length)])
const rockColor = (it: Instance, c: THREE.Color) => c.setHSL(0.08 + it.tint * 0.05, 0.07, 0.33 + it.tint * 0.14)
// textured downloaded models: only a little brightness and warmth (the texture has the colour)
const texColor = (it: Instance, c: THREE.Color) => tintMul(c, 0.85 + it.tint * 0.3, it.tint - 0.5)
const bushColor = (it: Instance, c: THREE.Color) => tintMul(c, 0.8 + it.tint * 0.3, it.tint - 0.5)

const FLOWERS = ['#f4f1e6', '#f1d65a', '#a98fd6', '#d9473a', '#f3b6c8']
const DRY = new THREE.Color('#d8c477')
const LUSH = new THREE.Color('#9cc46a')

/** Free the GPU resources a component created itself (R3F doesn't dispose constructor args or primitives). */
function useDisposeOnUnmount(...groups: Record<string, { dispose(): void }>[]) {
  useEffect(() => () => groups.forEach((g) => Object.values(g).forEach((r) => r.dispose())), groups)
}

export default function Vegetation({ data, near }: { data: VegetationData; near?: { x: number; z: number } }) {
  const geos = useMemo(makeGeometries, [])
  const species = useMemo(makeSpecies, [])
  useEffect(
    () => () => {
      for (const list of Object.values(species)) for (const m of list) for (const g of [m.near, m.far]) g?.dispose()
    },
    [species],
  )
  // one layer per species (sp), filtered once
  const bySp = useMemo(() => {
    const split = (items: Instance[], n: number) => Array.from({ length: n }, (_, k) => items.filter((it) => (it.sp ?? 0) === k))
    return {
      conifers: split(data.conifers, species.conifers.length),
      broadleaves: split(data.broadleaves, species.broadleaves.length),
      rocks: split(data.rocks, species.rocks.length),
      shrubs: split(data.shrubs ?? [], species.shrubs.length),
    }
  }, [data, species])
  const mats = useMemo(
    () => ({
      conifer: windMaterial(0.35, 8),
      broadleaf: windMaterial(0.45, 6),
      grass: plantMaterial(0.18, 0.6),
      flower: plantMaterial(0.12, 0.45),
      rock: texturedLambert(1.8, 2), // grainy stone
      bush: shrubMaterial(0.1, 2, 1.1, 0.42),
      shrubs: shrubMaterial(0.12, 2, 1.2, 0.3),
    }),
    [],
  )
  useDisposeOnUnmount(geos, mats)
  // perf spike: downloaded models for the near tier once loaded (NatureModels.ts)
  const nature = useNatureModels(species, geos.bush)
  return (
    <>
      <VegetationColliders data={data} near={near} />
      {bySp.conifers.map((items, k) => (
        <Layer key={`c${k}`} items={items} geo={species.conifers[k].near} far={species.conifers[k].far} mat={mats.conifer} model={nature?.conifers[k]} modelColorOf={texColor} colorOf={leafColor} sink={TREE_SINK} />
      ))}
      {bySp.broadleaves.map((items, k) => (
        <Layer key={`b${k}`} items={items} geo={species.broadleaves[k].near} far={species.broadleaves[k].far} mat={mats.broadleaf} model={nature?.broadleaves[k]} modelColorOf={texColor} colorOf={leafColor} sink={TREE_SINK} />
      ))}
      {bySp.shrubs.map((items, k) => (
        <Layer key={`s${k}`} items={items} geo={species.shrubs[k].near} far={species.shrubs[k].far} mat={mats.shrubs} model={nature?.shrubs[k]} modelColorOf={texColor} colorOf={leafColor} origins />
      ))}
      <Layer items={data.grass} geo={geos.grass} far={null} mat={mats.grass} colorOf={grassColor} shadow={false} />
      {data.reeds && <Layer items={data.reeds} geo={geos.reed} far={null} mat={mats.grass} colorOf={grassColor} shadow={false} />}
      <Layer items={data.flowers} geo={geos.flower} far={null} mat={mats.flower} colorOf={flowerColor} shadow={false} />
      {bySp.rocks.map((items, k) => (
        <Layer key={`r${k}`} items={items} geo={species.rocks[k].near} far={species.rocks[k].far} mat={mats.rock} model={nature?.rocks[k]} modelColorOf={texColor} colorOf={rockColor} squash={k === 0 ? rockSquash : undefined} sink={ROCK_SINK} shadow={k !== 2} />
      ))}
      <Layer items={data.bushes} geo={geos.bush} far={geos.bushFar} mat={mats.bush} model={nature?.bush} modelColorOf={texColor} colorOf={bushColor} sink={0.15} origins />
    </>
  )
}
