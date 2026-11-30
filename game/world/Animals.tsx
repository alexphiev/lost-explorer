import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three/webgpu'
import { runStore } from '@/game/state/run'
import { heightAt, type Terrain } from '@/game/core/terrain'
import type { EcoGrid } from '@/game/core/flora'
import type { Instance } from '@/game/core/placement'

/**
 * Animals, low-poly and animated in code (like the explorer): red deer herds that graze, look up and bolt, and
 * small birds that burst out of the trees as you pass. They make the land alive and say things without words:
 * a herd bolting away is something coming (later: the wolves), birds taking off mean someone passed.
 * Spawned around the player and dropped far away, a handful at a time. Local (tile) coordinates.
 */

// ---------------------------------------------------------------- deer

const ALERT = 70 // metres: heads come up
const FLEE = 42 // metres: they bolt (farther if you run)
const RUN = 9 // m/s bounding away
const WALK = 0.6

interface Deer {
  x: number
  z: number
  yaw: number
  /** 0 graze, 1 alert, 2 flee */
  state: number
  speed: number
  phase: number
  /** head height 0 (grazing) .. 1 (up) */
  head: number
  t: number
  stag: boolean
  fleeX: number
  fleeZ: number
}

interface Herd {
  id: number
  deer: Deer[]
}

const DEER_BODY = '#8a5a34'
const DEER_DARK = '#5e3c22'
const DEER_PALE = '#cfb18a'

function DeerModel({ d, terrain }: { d: Deer; terrain: Terrain }) {
  const root = useRef<THREE.Group>(null)
  const neck = useRef<THREE.Group>(null)
  const legs = [useRef<THREE.Group>(null), useRef<THREE.Group>(null), useRef<THREE.Group>(null), useRef<THREE.Group>(null)]
  useFrame(() => {
    const g = root.current
    if (!g) return
    const y = heightAt(terrain, d.x, d.z)
    const running = d.state === 2
    // gait: walking legs in diagonal pairs, bounding front pair then hind pair together
    const amp = running ? 0.85 : d.speed > 0.05 ? 0.35 : 0
    const offs = running ? [0, 0, Math.PI, Math.PI] : [0, Math.PI, Math.PI, 0]
    for (let i = 0; i < 4; i++) {
      const l = legs[i].current
      if (l) l.rotation.x = Math.sin(d.phase + offs[i]) * amp
    }
    const bob = running ? Math.abs(Math.sin(d.phase)) * 0.35 : 0
    g.position.set(d.x, y + bob, d.z)
    g.rotation.y = d.yaw
    g.rotation.x = running ? Math.sin(d.phase) * 0.12 : 0
    if (neck.current) neck.current.rotation.x = 0.35 - 1.35 * (1 - d.head) // grazing: head to the grass
  })
  return (
    <group ref={root}>
      {/* body along +z (the way it faces) */}
      <mesh position={[0, 1.0, 0]} castShadow>
        <boxGeometry args={[0.42, 0.45, 1.25]} />
        <meshLambertMaterial color={DEER_BODY} flatShading />
      </mesh>
      <mesh position={[0, 0.8, -0.05]}>
        <boxGeometry args={[0.36, 0.12, 1.0]} />
        <meshLambertMaterial color={DEER_PALE} />
      </mesh>
      {/* tail patch */}
      <mesh position={[0, 1.08, -0.64]}>
        <boxGeometry args={[0.2, 0.22, 0.05]} />
        <meshLambertMaterial color="#e8dcc6" />
      </mesh>
      <group ref={neck} position={[0, 1.15, 0.55]}>
        <mesh position={[0, 0.25, 0.08]} rotation={[0.4, 0, 0]} castShadow>
          <boxGeometry args={[0.2, 0.55, 0.22]} />
          <meshLambertMaterial color={DEER_BODY} flatShading />
        </mesh>
        <mesh position={[0, 0.55, 0.25]} rotation={[1.0, 0, 0]} castShadow>
          <boxGeometry args={[0.18, 0.38, 0.2]} />
          <meshLambertMaterial color={DEER_DARK} flatShading />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.1, 0.72, 0.18]} rotation={[0, 0, s * 0.6]}>
            <boxGeometry args={[0.05, 0.14, 0.03]} />
            <meshLambertMaterial color={DEER_DARK} />
          </mesh>
        ))}
        {d.stag &&
          [-1, 1].map((s) => (
            <group key={s} position={[s * 0.07, 0.75, 0.2]} rotation={[-0.3, 0, s * 0.45]}>
              <mesh position={[0, 0.22, 0]}>
                <cylinderGeometry args={[0.018, 0.025, 0.45, 4]} />
                <meshLambertMaterial color="#d8c8a8" />
              </mesh>
              <mesh position={[0, 0.3, 0.08]} rotation={[0.9, 0, 0]}>
                <cylinderGeometry args={[0.014, 0.018, 0.2, 4]} />
                <meshLambertMaterial color="#d8c8a8" />
              </mesh>
            </group>
          ))}
      </group>
      {/* legs: pivots at the shoulders and hips */}
      {[
        [-0.14, 0.45],
        [0.14, 0.45],
        [-0.14, -0.45],
        [0.14, -0.45],
      ].map(([x, z], i) => (
        <group key={i} ref={legs[i]} position={[x, 0.85, z]}>
          <mesh position={[0, -0.42, 0]}>
            <boxGeometry args={[0.08, 0.86, 0.09]} />
            <meshLambertMaterial color={DEER_DARK} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

// ---------------------------------------------------------------- birds

interface Bird {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  phase: number
}
interface Flock {
  id: number
  born: number
  birds: Bird[]
}

function BirdModel({ b }: { b: Bird }) {
  const g = useRef<THREE.Group>(null)
  const l = useRef<THREE.Group>(null)
  const r = useRef<THREE.Group>(null)
  useFrame(() => {
    if (!g.current) return
    g.current.position.set(b.x, b.y, b.z)
    g.current.rotation.y = Math.atan2(b.vx, b.vz)
    const f = Math.sin(b.phase) * 0.9
    if (l.current) l.current.rotation.z = f
    if (r.current) r.current.rotation.z = -f
  })
  return (
    <group ref={g}>
      <mesh>
        <boxGeometry args={[0.06, 0.06, 0.18]} />
        <meshLambertMaterial color="#3a3530" />
      </mesh>
      {/* wings hinge at the body */}
      <group ref={l}>
        <mesh position={[0.15, 0, 0]}>
          <boxGeometry args={[0.3, 0.01, 0.1]} />
          <meshLambertMaterial color="#4a443c" />
        </mesh>
      </group>
      <group ref={r}>
        <mesh position={[-0.15, 0, 0]}>
          <boxGeometry args={[0.3, 0.01, 0.1]} />
          <meshLambertMaterial color="#4a443c" />
        </mesh>
      </group>
    </group>
  )
}

// ---------------------------------------------------------------- manager

const DEER_HOME = new Set(['meadow', 'edge', 'birch', 'beech', 'alpine', 'riverside'])

export default function Animals({
  terrain,
  grid,
  waterAt,
  trees,
  seed,
}: {
  terrain: Terrain
  grid: EcoGrid
  waterAt: (x: number, z: number) => number
  /** trees near the player (birds take off from their crowns) */
  trees: Instance[]
  seed: string
}) {
  const [herds, setHerds] = useState<Herd[]>([])
  const [flocks, setFlocks] = useState<Flock[]>([])
  const herdsRef = useRef(herds)
  const flocksRef = useRef(flocks)
  useEffect(() => {
    herdsRef.current = herds
    flocksRef.current = flocks
  }, [herds, flocks])
  const nextId = useRef(1)
  // a seeded-enough random for spawning (animals aren't part of the level's design)
  const rnd = useMemo(() => {
    let a = 0
    for (const ch of seed) a = (a * 31 + ch.charCodeAt(0)) >>> 0
    return () => {
      a = (a + 0x6d2b79f5) >>> 0
      let t = a
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }, [seed])

  // spawn and drop herds around the player (every 3 s, not in the frame loop)
  useEffect(() => {
    const id = window.setInterval(() => {
      const p = runStore.getState().playerPosition
      let list = herdsRef.current.filter((h) => {
        const c = h.deer[0]
        return Math.hypot(c.x - p.x, c.z - p.z) < 340
      })
      if (list.length < 2 && rnd() < 0.5) {
        for (let t = 0; t < 12; t++) {
          const a = rnd() * Math.PI * 2
          const r = 130 + rnd() * 130
          const x = p.x + Math.cos(a) * r
          const z = p.z + Math.sin(a) * r
          if (Math.abs(x) > terrain.size / 2 - 80 || Math.abs(z) > terrain.size / 2 - 80) continue
          if (!DEER_HOME.has(grid.at(x, z)) || waterAt(x, z) > -Infinity) continue
          const n = 2 + Math.floor(rnd() * 3)
          const deer: Deer[] = []
          for (let k = 0; k < n; k++) {
            deer.push({ x: x + (rnd() - 0.5) * 14, z: z + (rnd() - 0.5) * 14, yaw: rnd() * 6.28, state: 0, speed: 0, phase: rnd() * 6, head: 0, t: rnd() * 5, stag: k === 0 && rnd() < 0.6, fleeX: 0, fleeZ: 0 })
          }
          list = [...list, { id: nextId.current++, deer }]
          break
        }
      }
      if (list.length !== herdsRef.current.length || list.some((h, i) => h !== herdsRef.current[i])) setHerds(list)
      // flocks live a few seconds
      const now = performance.now()
      const alive = flocksRef.current.filter((f) => now - f.born < 7000)
      if (alive.length !== flocksRef.current.length) setFlocks(alive)
    }, 3000)
    return () => window.clearInterval(id)
  }, [terrain, grid, waterAt, rnd])

  // birds burst out of a tree crown near you when you pass (more likely when you move fast)
  useEffect(() => {
    let last = 0
    const id = window.setInterval(() => {
      const st = runStore.getState()
      const p = st.playerPosition
      const now = performance.now()
      if (now - last < 9000 || st.audio.speed < 0.8 || flocksRef.current.length > 1) return
      if (rnd() > 0.12 + 0.05 * st.audio.speed) return
      let tree: Instance | null = null
      for (const t of trees) {
        const d = Math.hypot(t.x - p.x, t.z - p.z)
        if (d > 8 && d < 26) {
          tree = t
          break
        }
      }
      if (!tree) return
      last = now
      const ax = tree.x - p.x
      const az = tree.z - p.z
      const al = Math.hypot(ax, az) || 1
      const birds: Bird[] = []
      const n = 4 + Math.floor(rnd() * 5)
      for (let k = 0; k < n; k++) {
        birds.push({
          x: tree.x + (rnd() - 0.5) * 3,
          y: tree.y + 5 * tree.scale + rnd() * 2,
          z: tree.z + (rnd() - 0.5) * 3,
          vx: (ax / al) * (5 + rnd() * 3) + (rnd() - 0.5) * 3,
          vy: 2 + rnd() * 2,
          vz: (az / al) * (5 + rnd() * 3) + (rnd() - 0.5) * 3,
          phase: rnd() * 6,
        })
      }
      setFlocks((f) => [...f, { id: nextId.current++, born: now, birds }])
    }, 700)
    return () => window.clearInterval(id)
  }, [trees, rnd])

  // behaviour: the herd grazes and drifts, looks up when you come near, and bolts away if you come closer
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    const st = runStore.getState()
    const p = st.playerPosition
    const running = st.audio.speed > 4.5
    for (const h of herdsRef.current) {
      // the herd decides together: the nearest deer to you sets the mood
      let dMin = Infinity
      for (const d of h.deer) dMin = Math.min(dMin, Math.hypot(d.x - p.x, d.z - p.z))
      const flee = dMin < (running ? FLEE * 1.7 : FLEE)
      const alert = dMin < (running ? ALERT * 1.6 : ALERT)
      for (const d of h.deer) {
        d.t -= dt
        if (flee && d.state !== 2) {
          d.state = 2
          // away from you, fanned out a little; ~150 m, then they settle again
          const ax = d.x - p.x
          const az = d.z - p.z
          const al = Math.hypot(ax, az) || 1
          const spread = (rnd() - 0.5) * 0.6
          d.fleeX = d.x + ((ax / al) * Math.cos(spread) - (az / al) * Math.sin(spread)) * 160
          d.fleeZ = d.z + ((az / al) * Math.cos(spread) + (ax / al) * Math.sin(spread)) * 160
        }
        if (d.state === 2) {
          const fx = d.fleeX - d.x
          const fz = d.fleeZ - d.z
          const fl = Math.hypot(fx, fz)
          if (fl < 4) {
            d.state = 0
            d.t = 2 + rnd() * 3
          } else {
            const want = Math.atan2(fx, fz)
            d.yaw += Math.atan2(Math.sin(want - d.yaw), Math.cos(want - d.yaw)) * Math.min(1, dt * 6)
            d.speed = RUN
          }
        } else if (alert) {
          // heads up, turned toward you, standing still
          d.state = 1
          d.speed = 0
          const want = Math.atan2(p.x - d.x, p.z - d.z)
          d.yaw += Math.atan2(Math.sin(want - d.yaw), Math.cos(want - d.yaw)) * Math.min(1, dt * 1.5)
        } else {
          d.state = 0
          // grazing: a few steps now and then
          if (d.t < 0) {
            d.t = 2 + rnd() * 5
            d.speed = rnd() < 0.4 ? WALK : 0
            d.yaw += (rnd() - 0.5) * 1.2
          }
        }
        const nx = d.x + Math.sin(d.yaw) * d.speed * dt
        const nz = d.z + Math.cos(d.yaw) * d.speed * dt
        // they don't swim off: stop at water (a fleeing deer turns along the bank)
        if (waterAt(nx, nz) > heightAt(terrain, nx, nz) + 0.4) {
          d.yaw += 1.2 * dt * 4
        } else {
          d.x = nx
          d.z = nz
        }
        d.phase += dt * (d.state === 2 ? 11 : d.speed * 7)
        d.head += ((d.state === 0 && d.speed === 0 ? 0 : 1) - d.head) * Math.min(1, dt * (d.state === 2 ? 8 : 2))
      }
    }
    for (const f of flocksRef.current) {
      for (const b of f.birds) {
        b.x += b.vx * dt
        b.y += b.vy * dt
        b.z += b.vz * dt
        b.vy = Math.max(0.3, b.vy - dt * 0.6)
        b.phase += dt * 26
      }
    }
  })

  return (
    <>
      {herds.map((h) => h.deer.map((d, i) => <DeerModel key={`${h.id}:${i}`} d={d} terrain={terrain} />))}
      {flocks.map((f) => f.birds.map((b, i) => <BirdModel key={`${f.id}:${i}`} b={b} />))}
    </>
  )
}
