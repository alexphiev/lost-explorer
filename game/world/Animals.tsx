import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three/webgpu'
import { runStore } from '@/game/state/run'
import { useJourney } from '@/game/state/journey'
import { heightAt, type Terrain } from '@/game/core/terrain'
import type { EcoGrid } from '@/game/core/flora'
import type { Instance } from '@/game/core/placement'
import { AnimalModel, MODELS, USE_MODELS, preloadModels, type ModelKind } from './AnimalModel'

/**
 * Animals, low-poly and animated in code (like the explorer): red deer herds that graze, look up and bolt; by day
 * rabbits; at night, dawn and dusk foxes, wild boars and badgers; small birds that burst out of the trees as you
 * pass. They make the land alive and say things without words: a herd bolting away is something coming (later:
 * the wolves), birds taking off mean someone passed. Who is about depends on the hour and the ground.
 * Spawned around the player and dropped far away, a handful at a time. Local (tile) coordinates.
 */

// ---------------------------------------------------------------- deer

/**
 * Per kind: where it lives, when it is about (weight by game hour), group size, how far it spawns and is dropped,
 * when it looks up and when it runs (metres, farther if you run), how fast and how far it flees.
 */
interface KindDef {
  homes: Set<string>
  hours: (h: number) => number
  group: [number, number]
  spawn: [number, number]
  drop: number
  alert: number
  flee: number
  run: number
  walk: number
  fleeDist: number
  /** rabbits hop: the body bounces, the legs barely swing */
  hop?: boolean
}
const dawnDusk = (h: number) => (h >= 5 && h < 9) || (h >= 17.5 && h < 21.5)
const dark = (h: number) => h >= 21.5 || h < 5
const WOODS = new Set(['beech', 'conifer', 'birch', 'edge'])
const KINDS: Record<Kind, KindDef> = {
  // red deer: mostly at dawn and dusk, a few by day and at night
  deer: { homes: new Set(['meadow', 'edge', 'birch', 'beech', 'alpine', 'riverside']), hours: (h) => (dawnDusk(h) ? 1 : dark(h) ? 0.3 : 0.25), group: [2, 4], spawn: [130, 260], drop: 340, alert: 25, flee: 10, run: 9, walk: 0.6, fleeDist: 160 },
  // rabbits: by day in meadows and at forest edges; freeze, then dash
  rabbit: { homes: new Set(['meadow', 'edge', 'alpine']), hours: (h) => (dawnDusk(h) ? 0.6 : dark(h) ? 0.05 : 1), group: [1, 2], spawn: [40, 95], drop: 160, alert: 8, flee: 4, run: 6, walk: 0.5, fleeDist: 40, hop: true },
  // foxes: night, dawn and dusk; alone; slip away early
  fox: { homes: new Set(['edge', 'meadow', 'birch', 'beech']), hours: (h) => (dark(h) ? 1 : dawnDusk(h) ? 0.8 : 0.03), group: [1, 1], spawn: [55, 120], drop: 200, alert: 20, flee: 10, run: 7, walk: 0.9, fleeDist: 90 },
  // wild boars: a sow and piglets in the woods; hold their ground, then crash away
  boar: { homes: WOODS, hours: (h) => (dark(h) ? 1 : dawnDusk(h) ? 0.8 : 0.03), group: [2, 5], spawn: [60, 130], drop: 220, alert: 20, flee: 10, run: 6.5, walk: 0.5, fleeDist: 100 },
  // badgers: alone, slow, low to the ground, in the woods
  badger: { homes: WOODS, hours: (h) => (dark(h) ? 1 : dawnDusk(h) ? 0.7 : 0.02), group: [1, 1], spawn: [40, 90], drop: 150, alert: 8, flee: 4, run: 3, walk: 0.35, fleeDist: 30 },
}
/** how common each kind is, before the hour and the ground */
const KIND_BASE: [Kind, number][] = [['deer', 1], ['rabbit', 1.2], ['fox', 0.6], ['boar', 0.5], ['badger', 0.4]]
const MAX_GROUPS = 3
/** model spike: a herd of deer grazing ~22 m from the start of level 1 (whatever the hour), to see them up close */
const TEST_DEER_AT_START = true

/** the animals that roam (deer have their own model, the others share BeastModel) */
export type Kind = 'deer' | 'rabbit' | 'fox' | 'boar' | 'badger'

interface Deer {
  kind: Kind
  /** 1 = adult (piglets are smaller) */
  scale: number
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

// shared by every animal: spawning a herd adds meshes, never new geometries or materials
const lam = (c: string, flat = false) => new THREE.MeshLambertMaterial({ color: c, flatShading: flat })
const M = {
  body: lam(DEER_BODY, true),
  dark: lam(DEER_DARK, true),
  pale: lam(DEER_PALE),
  tail: lam('#e8dcc6'),
  antler: lam('#d8c8a8'),
  bird: lam('#3a3530'),
  wing: lam('#4a443c'),
}
// eyeshine: in the beam of your torch at night, eyes light up (unlit, unfogged, a little bigger far away)
const EYE = (() => {
  const m = new THREE.MeshBasicMaterial({ color: '#e9ffb8' })
  m.toneMapped = false
  m.fog = false
  return m
})()
const EYE_GEO = new THREE.SphereGeometry(0.022, 6, 4)
const EYE_RANGE = 45
const eyeAt = new THREE.Vector3()
const eyeDir = new THREE.Vector3()
const EYE_BEAM = Math.cos(0.5) // the torch's cone (Scene: angle 0.42 plus its soft edge)
/** shows the eyes (a group of two spheres) when the torch is on at night and you are near, scaled for distance */
function shine(eyes: THREE.Group | null, camera: THREE.Camera) {
  if (!eyes) return
  const st = runStore.getState()
  if (!st.torch || !st.night) {
    eyes.visible = false
    return
  }
  eyes.updateWorldMatrix(true, false)
  eyes.getWorldPosition(eyeAt)
  eyeAt.sub(camera.position)
  const d = eyeAt.length()
  // only inside the torch's beam (the camera looks where the torch points)
  camera.getWorldDirection(eyeDir)
  eyes.visible = d < EYE_RANGE && eyeAt.dot(eyeDir) > d * EYE_BEAM
  // each eye grows with distance (not the pair: they must stay on the head)
  const k = Math.max(1, d / 10)
  for (const e of eyes.children) e.scale.setScalar(k)
}
function Eyes({ at, gap, ref }: { at: [number, number, number]; gap: number; ref: React.Ref<THREE.Group> }) {
  return (
    <group ref={ref} position={at} visible={false}>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * gap, 0, 0]} geometry={EYE_GEO} material={EYE} />
      ))}
    </group>
  )
}

const G = {
  body: new THREE.BoxGeometry(0.42, 0.45, 1.25),
  belly: new THREE.BoxGeometry(0.36, 0.12, 1.0),
  tail: new THREE.BoxGeometry(0.2, 0.22, 0.05),
  neck: new THREE.BoxGeometry(0.2, 0.55, 0.22),
  head: new THREE.BoxGeometry(0.18, 0.38, 0.2),
  ear: new THREE.BoxGeometry(0.05, 0.14, 0.03),
  antler: new THREE.CylinderGeometry(0.018, 0.025, 0.45, 4),
  tine: new THREE.CylinderGeometry(0.014, 0.018, 0.2, 4),
  leg: new THREE.BoxGeometry(0.08, 0.86, 0.09),
  birdBody: new THREE.BoxGeometry(0.06, 0.06, 0.18),
  wing: new THREE.BoxGeometry(0.3, 0.01, 0.1),
}
const LEGS = [
  [-0.14, 0.45],
  [0.14, 0.45],
  [-0.14, -0.45],
  [0.14, -0.45],
]
const WALK_OFFS = [0, Math.PI, Math.PI, 0] // diagonal pairs
const RUN_OFFS = [0, 0, Math.PI, Math.PI] // bounding: front pair, then hind pair

function DeerModel({ d, terrain }: { d: Deer; terrain: Terrain }) {
  const root = useRef<THREE.Group>(null)
  const neck = useRef<THREE.Group>(null)
  const eyes = useRef<THREE.Group>(null)
  const legs = useRef<(THREE.Group | null)[]>([])
  useFrame(({ camera }) => {
    const g = root.current
    if (!g) return
    const y = heightAt(terrain, d.x, d.z)
    const running = d.state === 2
    const amp = running ? 0.85 : d.speed > 0.05 ? 0.35 : 0
    const offs = running ? RUN_OFFS : WALK_OFFS
    for (let i = 0; i < 4; i++) {
      const l = legs.current[i]
      if (l) l.rotation.x = Math.sin(d.phase + offs[i]) * amp
    }
    const bob = running ? Math.abs(Math.sin(d.phase)) * 0.35 : 0
    g.position.set(d.x, y + bob, d.z)
    g.rotation.y = d.yaw
    g.rotation.x = running ? Math.sin(d.phase) * 0.12 : 0
    // the neck pitches forward and down to graze (+x tips +y toward the front), upright when alert
    if (neck.current) neck.current.rotation.x = -0.1 + 1.6 * (1 - d.head)
    // after the body moved: the eyes are where the head is this frame
    shine(eyes.current, camera)
  })
  return (
    <group ref={root}>
      {/* body along +z (the way it faces) */}
      <mesh position={[0, 1.0, 0]} geometry={G.body} material={M.body} castShadow />
      <mesh position={[0, 0.8, -0.05]} geometry={G.belly} material={M.pale} />
      <mesh position={[0, 1.08, -0.64]} geometry={G.tail} material={M.tail} />
      <group ref={neck} position={[0, 1.15, 0.55]}>
        <mesh position={[0, 0.25, 0.08]} rotation={[0.4, 0, 0]} geometry={G.neck} material={M.body} castShadow />
        <mesh position={[0, 0.55, 0.25]} rotation={[1.0, 0, 0]} geometry={G.head} material={M.dark} castShadow />
        <Eyes ref={eyes} at={[0, 0.63, 0.3]} gap={0.085} />
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.1, 0.72, 0.18]} rotation={[0, 0, s * 0.6]} geometry={G.ear} material={M.dark} />
        ))}
        {d.stag &&
          [-1, 1].map((s) => (
            <group key={s} position={[s * 0.07, 0.75, 0.2]} rotation={[-0.3, 0, s * 0.45]}>
              <mesh position={[0, 0.22, 0]} geometry={G.antler} material={M.antler} />
              <mesh position={[0, 0.3, 0.08]} rotation={[0.9, 0, 0]} geometry={G.tine} material={M.antler} />
            </group>
          ))}
      </group>
      {/* legs: pivots at the shoulders and hips */}
      {LEGS.map(([x, z], i) => (
        <group
          key={i}
          ref={(el) => {
            legs.current[i] = el
          }}
          position={[x, 0.85, z]}
        >
          <mesh position={[0, -0.42, 0]} geometry={G.leg} material={M.dark} />
        </group>
      ))}
    </group>
  )
}

// ---------------------------------------------------------------- rabbits, foxes, boars, badgers

type V3 = [number, number, number]
/** one box of a model: size, position, rotation, colour */
type Part = [V3, V3, V3, string]
interface BeastDef {
  /** parts fixed to the body */
  body: Part[]
  /** the head pivot (grazing lowers it) and its parts */
  neck: V3
  head: Part[]
  /** shoulder / hip pivots and the leg box below each */
  legs: [number, number][]
  legY: number
  leg: [number, number, string]
  /** eyes in the head pivot: centre and half gap */
  eyes: [V3, number]
}
const BEASTS: Record<Exclude<Kind, 'deer'>, BeastDef> = {
  rabbit: {
    body: [
      [[0.17, 0.16, 0.28], [0, 0.17, 0], [0, 0, 0], '#8b7a66'],
      [[0.13, 0.06, 0.2], [0, 0.1, 0], [0, 0, 0], '#cdbfa8'],
      [[0.08, 0.08, 0.06], [0, 0.2, -0.16], [0, 0, 0], '#efeae0'],
    ],
    neck: [0, 0.22, 0.12],
    head: [
      [[0.11, 0.11, 0.13], [0, 0.03, 0.04], [0, 0, 0], '#8b7a66'],
      [[0.03, 0.15, 0.05], [-0.03, 0.15, 0.0], [-0.2, 0, -0.1], '#7a6a58'],
      [[0.03, 0.15, 0.05], [0.03, 0.15, 0.0], [-0.2, 0, 0.1], '#7a6a58'],
    ],
    legs: [[-0.05, 0.08], [0.05, 0.08], [-0.06, -0.1], [0.06, -0.1]],
    legY: 0.12,
    leg: [0.12, 0.04, '#6e6050'],
    eyes: [[0, 0.06, 0.09], 0.05],
  },
  fox: {
    body: [
      [[0.17, 0.19, 0.58], [0, 0.42, 0], [0, 0, 0], '#c45f25'],
      [[0.12, 0.1, 0.3], [0, 0.33, 0.12], [0, 0, 0], '#efe3cf'],
      // the brush: long, low, white-tipped
      [[0.11, 0.11, 0.42], [0, 0.34, -0.47], [-0.45, 0, 0], '#b8561f'],
      [[0.1, 0.1, 0.09], [0, 0.22, -0.66], [-0.45, 0, 0], '#efe3cf'],
    ],
    neck: [0, 0.5, 0.3],
    head: [
      [[0.15, 0.13, 0.15], [0, 0.03, 0.06], [0, 0, 0], '#c45f25'],
      [[0.07, 0.06, 0.14], [0, 0.0, 0.18], [0, 0, 0], '#efe3cf'],
      [[0.04, 0.04, 0.04], [0, 0.02, 0.26], [0, 0, 0], '#1e1812'],
      [[0.05, 0.1, 0.02], [-0.05, 0.13, 0.04], [0, 0, -0.2], '#2e2018'],
      [[0.05, 0.1, 0.02], [0.05, 0.13, 0.04], [0, 0, 0.2], '#2e2018'],
    ],
    legs: [[-0.06, 0.22], [0.06, 0.22], [-0.06, -0.22], [0.06, -0.22]],
    legY: 0.36,
    leg: [0.36, 0.05, '#2e2018'],
    eyes: [[0, 0.07, 0.12], 0.05],
  },
  boar: {
    body: [
      [[0.44, 0.5, 1.0], [0, 0.6, 0], [0, 0, 0], '#4a3c32'],
      // a bristly ridge over the shoulders
      [[0.16, 0.12, 0.55], [0, 0.88, 0.15], [0, 0, 0], '#2e2620'],
      [[0.04, 0.16, 0.04], [0, 0.6, -0.52], [0.4, 0, 0], '#2e2620'],
    ],
    neck: [0, 0.62, 0.48],
    head: [
      [[0.3, 0.32, 0.36], [0, -0.02, 0.12], [0.35, 0, 0], '#3e322a'],
      [[0.15, 0.13, 0.18], [0, -0.12, 0.33], [0.35, 0, 0], '#6e5a50'],
      [[0.07, 0.1, 0.03], [-0.1, 0.16, 0.06], [0, 0, -0.3], '#2e2620'],
      [[0.07, 0.1, 0.03], [0.1, 0.16, 0.06], [0, 0, 0.3], '#2e2620'],
    ],
    legs: [[-0.13, 0.32], [0.13, 0.32], [-0.13, -0.32], [0.13, -0.32]],
    legY: 0.42,
    leg: [0.42, 0.09, '#2a221c'],
    eyes: [[0, 0.06, 0.24], 0.1],
  },
  badger: {
    body: [
      [[0.32, 0.22, 0.62], [0, 0.26, 0], [0, 0, 0], '#8b8a86'],
      [[0.26, 0.06, 0.5], [0, 0.14, 0], [0, 0, 0], '#2a2826'],
    ],
    neck: [0, 0.27, 0.32],
    // the white face with its two black stripes
    head: [
      [[0.17, 0.14, 0.2], [0, 0.0, 0.08], [0.15, 0, 0], '#e8e6e0'],
      [[0.05, 0.145, 0.21], [-0.05, 0.005, 0.08], [0.15, 0, 0], '#1e1c1a'],
      [[0.05, 0.145, 0.21], [0.05, 0.005, 0.08], [0.15, 0, 0], '#1e1c1a'],
      [[0.06, 0.05, 0.08], [0, -0.04, 0.2], [0.15, 0, 0], '#1e1c1a'],
    ],
    legs: [[-0.11, 0.2], [0.11, 0.2], [-0.11, -0.2], [0.11, -0.2]],
    legY: 0.18,
    leg: [0.18, 0.07, '#1e1c1a'],
    eyes: [[0, 0.05, 0.17], 0.06],
  },
}
// one geometry per box size and one material per colour, shared by every animal of every kind
const boxes = new Map<string, THREE.BoxGeometry>()
const box = (v: V3) => {
  const k = v.join(',')
  let g = boxes.get(k)
  if (!g) boxes.set(k, (g = new THREE.BoxGeometry(...v)))
  return g
}
const colours = new Map<string, THREE.MeshLambertMaterial>()
const paint = (c: string) => {
  let m = colours.get(c)
  if (!m) colours.set(c, (m = lam(c, true)))
  return m
}

function BeastModel({ d, terrain }: { d: Deer; terrain: Terrain }) {
  const def = BEASTS[d.kind as Exclude<Kind, 'deer'>]
  const hop = !!KINDS[d.kind].hop
  const root = useRef<THREE.Group>(null)
  const neck = useRef<THREE.Group>(null)
  const eyes = useRef<THREE.Group>(null)
  const legs = useRef<(THREE.Group | null)[]>([])
  useFrame(({ camera }) => {
    const g = root.current
    if (!g) return
    const y = heightAt(terrain, d.x, d.z)
    const running = d.state === 2
    const moving = running || d.speed > 0.05
    const amp = hop ? (moving ? 0.5 : 0) : running ? 0.9 : moving ? 0.45 : 0
    const offs = running || hop ? RUN_OFFS : WALK_OFFS
    for (let i = 0; i < 4; i++) {
      const l = legs.current[i]
      if (l) l.rotation.x = Math.sin(d.phase + offs[i]) * amp
    }
    // a rabbit bounds, the others jog
    const bob = moving ? Math.abs(Math.sin(d.phase)) * (hop ? 0.16 : running ? 0.08 : 0.02) * d.scale : 0
    g.position.set(d.x, y + bob, d.z)
    g.rotation.y = d.yaw
    g.scale.setScalar(d.scale)
    if (neck.current) neck.current.rotation.x = 0.9 * (1 - d.head)
    shine(eyes.current, camera)
  })
  const part = ([size, pos, rot, c]: Part, i: number) => <mesh key={i} position={pos} rotation={rot} geometry={box(size)} material={paint(c)} castShadow={i === 0} />
  return (
    <group ref={root}>
      {def.body.map(part)}
      <group ref={neck} position={def.neck}>
        {def.head.map(part)}
        <Eyes ref={eyes} at={def.eyes[0]} gap={def.eyes[1]} />
      </group>
      {def.legs.map(([x, z], i) => (
        <group
          key={i}
          ref={(el) => {
            legs.current[i] = el
          }}
          position={[x, def.legY, z]}
        >
          <mesh position={[0, -def.leg[0] / 2, 0]} geometry={box([def.leg[1], def.leg[0], def.leg[1]])} material={paint(def.leg[2])} />
        </group>
      ))}
    </group>
  )
}

/** a downloaded model (deer, fox) when there is one, the procedural one meanwhile (loading) and otherwise */
function Animal({ d, terrain }: { d: Deer; terrain: Terrain }) {
  const proc = d.kind === 'deer' ? <DeerModel d={d} terrain={terrain} /> : <BeastModel d={d} terrain={terrain} />
  if (!USE_MODELS || !(d.kind in MODELS)) return proc
  return (
    <Suspense fallback={proc}>
      <Modelled d={d} terrain={terrain} kind={d.kind as ModelKind} />
    </Suspense>
  )
}
function Modelled({ d, terrain, kind }: { d: Deer; terrain: Terrain; kind: ModelKind }) {
  const eyes = useRef<THREE.Group>(null)
  const ground = useMemo(() => (x: number, z: number) => heightAt(terrain, x, z), [terrain])
  return (
    <>
      <AnimalModel kind={kind} d={d} y={ground} walkSpeed={KINDS[kind].walk} eyes={eyes} onFrame={(camera) => shine(eyes.current, camera)} />
      <Eyes ref={eyes} at={[0, 0, 0]} gap={MODELS[kind].eyes[2]} />
    </>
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
  /** seconds alive (the scene's time) */
  age: number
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
      <mesh geometry={G.birdBody} material={M.bird} />
      {/* wings hinge at the body */}
      <group ref={l}>
        <mesh position={[0.15, 0, 0]} geometry={G.wing} material={M.wing} />
      </group>
      <group ref={r}>
        <mesh position={[-0.15, 0, 0]} geometry={G.wing} material={M.wing} />
      </group>
    </group>
  )
}

// ---------------------------------------------------------------- a buzzard by day

/** when the buzzard is up (its cry in the soundscape uses the same hours) */
export const buzzardHours = (h: number) => h > 8 && h < 18.5

const RAPTOR_BODY = new THREE.BoxGeometry(0.14, 0.1, 0.5)
const RAPTOR_WING = new THREE.BoxGeometry(0.75, 0.02, 0.3)
const RAPTOR_TAIL = new THREE.BoxGeometry(0.2, 0.02, 0.2)
const RAPTOR = lam('#5a4636', true)

/**
 * One buzzard circling high over the land you are on, by day (08:00–18:30): wings held in a shallow V, banking
 * into the turn, its circle drifting after you. Its cry is in the soundscape.
 */
function Buzzard({ terrain, getHour }: { terrain: Terrain; getHour: () => number }) {
  const g = useRef<THREE.Group>(null)
  const s = useRef({ cx: 0, cz: 0, a: 0, set: false })
  useFrame((_, rawDt) => {
    const o = g.current
    if (!o) return
    const h = getHour()
    o.visible = buzzardHours(h)
    // gone for the night: tomorrow it starts again over wherever you are
    if (!o.visible) {
      s.current.set = false
      return
    }
    const dt = Math.min(rawDt, 0.05)
    const p = runStore.getState().playerPosition
    const c = s.current
    if (!c.set) {
      c.cx = p.x + 60
      c.cz = p.z - 40
      c.set = true
    }
    // the circle drifts slowly after you (it stays in your sky without following you exactly)
    c.cx += (p.x + 50 - c.cx) * dt * 0.03
    c.cz += (p.z - 30 - c.cz) * dt * 0.03
    c.a += dt * 0.22
    const r = 48
    const x = c.cx + Math.cos(c.a) * r
    const z = c.cz + Math.sin(c.a) * r
    // high over the ground under it (a ridge under the bird lifts it too)
    o.position.set(x, Math.max(heightAt(terrain, x, z), heightAt(terrain, c.cx, c.cz)) + 75 + Math.sin(c.a * 0.7) * 6, z)
    // flying along the circle (tangent), banked toward its centre
    o.rotation.set(0, Math.atan2(-Math.sin(c.a), Math.cos(c.a)), 0.35)
  })
  return (
    <group ref={g} visible={false}>
      <mesh geometry={RAPTOR_BODY} material={RAPTOR} />
      {[-1, 1].map((sd) => (
        <mesh key={sd} position={[sd * 0.42, 0.05, 0]} rotation={[0, 0, sd * 0.18]} geometry={RAPTOR_WING} material={RAPTOR} />
      ))}
      <mesh position={[0, 0, -0.33]} geometry={RAPTOR_TAIL} material={RAPTOR} />
    </group>
  )
}

// ---------------------------------------------------------------- manager

export default function Animals({
  terrain,
  grid,
  waterAt,
  trees,
  seed,
  active,
  getHour,
}: {
  terrain: Terrain
  grid: EcoGrid
  waterAt: (x: number, z: number) => number
  /** trees near the player (birds take off from their crowns) */
  trees: Instance[]
  seed: string
  /** false while the map is shown: animals freeze, no spawning */
  active: boolean
  /** the game hour now (who is about) */
  getHour: () => number
}) {
  // start downloading the animal models with the scene (they replace the procedural ones once loaded)
  useEffect(() => {
    if (USE_MODELS) preloadModels()
  }, [])
  // the trees list changes as you walk: keep it in a ref so the birds' cooldown isn't reset
  const treesRef = useRef(trees)
  useEffect(() => {
    treesRef.current = trees
  }, [trees])
  // the hour, read by the spawner without restarting its interval when the callback changes
  const hourRef = useRef(getHour)
  useEffect(() => {
    hourRef.current = getHour
  }, [getHour])
  // wet = standing water over the ground (the same test for spawning and for moving)
  const wet = (x: number, z: number) => waterAt(x, z) > heightAt(terrain, x, z) + 0.1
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

  // model spike: deer near the player at the start of level 1
  const testHerd = useRef(false)
  useEffect(() => {
    if (!TEST_DEER_AT_START || !active || testHerd.current || useJourney.getState().level !== 1) return
    testHerd.current = true
    const p = runStore.getState().playerPosition
    for (let t = 0; t < 16; t++) {
      const a = (t / 16) * Math.PI * 2
      const x = p.x + Math.cos(a) * 22
      const z = p.z + Math.sin(a) * 22
      if (wet(x, z)) continue
      const deer: Deer[] = [0, 1, 2].map((k) => ({
        kind: 'deer' as const,
        scale: 1,
        x: x + (k - 1) * 3,
        z: z + (rnd() - 0.5) * 4,
        yaw: rnd() * 6.28,
        state: 0,
        speed: 0,
        phase: rnd() * 6,
        head: 0,
        t: rnd() * 5,
        stag: k === 0,
        fleeX: 0,
        fleeZ: 0,
      }))
      herdsRef.current = [...herdsRef.current, { id: nextId.current++, deer }]
      setHerds(herdsRef.current)
      break
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active])

  // spawn and drop groups around the player (every 3 s, not in the frame loop): who comes depends on the hour
  useEffect(() => {
    if (!active) return
    const id = window.setInterval(() => {
      const p = runStore.getState().playerPosition
      // a group goes once all of it is far (fleeing animals spread out)
      let list = herdsRef.current.filter((h) => h.deer.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < KINDS[c.kind].drop))
      if (list.length < MAX_GROUPS && rnd() < 0.5) {
        const hour = hourRef.current()
        const weights = KIND_BASE.map(([k, w]) => [k, w * KINDS[k].hours(hour) * (k === 'deer' && list.filter((h) => h.deer[0].kind === 'deer').length >= 2 ? 0 : 1)] as const)
        let pick = rnd() * weights.reduce((a, [, w]) => a + w, 0)
        // (rounding can leave `pick` ≥ 0 at the end: fall back to the last kind that is allowed, never a capped one)
        const kind = (weights.find(([, w]) => (pick -= w) < 0) ?? [...weights].reverse().find(([, w]) => w > 0) ?? weights[0])[0]
        const def = KINDS[kind]
        for (let t = 0; t < 12; t++) {
          const a = rnd() * Math.PI * 2
          const r = def.spawn[0] + rnd() * (def.spawn[1] - def.spawn[0])
          const x = p.x + Math.cos(a) * r
          const z = p.z + Math.sin(a) * r
          if (Math.abs(x) > terrain.size / 2 - 80 || Math.abs(z) > terrain.size / 2 - 80) continue
          if (!def.homes.has(grid.at(x, z)) || wet(x, z)) continue
          const n = def.group[0] + Math.floor(rnd() * (def.group[1] - def.group[0] + 1))
          const deer: Deer[] = []
          const spread = kind === 'deer' ? 14 : 5
          for (let k = 0; k < n; k++) {
            deer.push({
              kind,
              // boars: the sow first, then her piglets
              scale: kind === 'boar' && k > 0 ? 0.45 : 1,
              x: x + (rnd() - 0.5) * spread,
              z: z + (rnd() - 0.5) * spread,
              yaw: rnd() * 6.28,
              state: 0,
              speed: 0,
              phase: rnd() * 6,
              head: 0,
              t: rnd() * 5,
              stag: kind === 'deer' && k === 0 && rnd() < 0.6,
              fleeX: 0,
              fleeZ: 0,
            })
          }
          list = [...list, { id: nextId.current++, deer }]
          break
        }
      }
      if (list.length !== herdsRef.current.length || list.some((h, i) => h !== herdsRef.current[i])) setHerds(list)
    }, 3000)
    return () => window.clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [terrain, grid, waterAt, rnd, active])

  // birds burst out of a tree crown near you when you pass (more likely when you move fast)
  useEffect(() => {
    if (!active) return
    let last = 0
    const id = window.setInterval(() => {
      const st = runStore.getState()
      const p = st.playerPosition
      const now = performance.now()
      // flocks live a few seconds (their age counts only while the scene runs: see the frame loop)
      const alive = flocksRef.current.filter((f) => f.age < 7)
      if (alive.length !== flocksRef.current.length) setFlocks(alive)
      if (now - last < 9000 || st.audio.speed < 0.8 || flocksRef.current.length > 1) return
      if (rnd() > 0.12 + 0.05 * st.audio.speed) return
      let tree: Instance | null = null
      for (const t of treesRef.current) {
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
      setFlocks((f) => [...f, { id: nextId.current++, age: 0, birds }])
    }, 700)
    return () => window.clearInterval(id)
  }, [rnd, active])

  // behaviour: the herd grazes and drifts, looks up when you come near, and bolts away if you come closer
  useFrame((_, rawDt) => {
    if (!active) return
    const dt = Math.min(rawDt, 0.05)
    const st = runStore.getState()
    const p = st.playerPosition
    const running = st.audio.speed > 4.5
    for (const h of herdsRef.current) {
      // the group decides together: the nearest one to you sets the mood
      const def = KINDS[h.deer[0].kind]
      let dMin = Infinity
      for (const d of h.deer) dMin = Math.min(dMin, Math.hypot(d.x - p.x, d.z - p.z))
      const flee = dMin < (running ? def.flee * 1.7 : def.flee)
      const alert = dMin < (running ? def.alert * 1.6 : def.alert)
      for (const d of h.deer) {
        d.t -= dt
        if (flee && d.state !== 2) {
          d.state = 2
          // away from you, fanned out a little; then they settle again
          const ax = d.x - p.x
          const az = d.z - p.z
          const al = Math.hypot(ax, az) || 1
          const spread = (rnd() - 0.5) * 0.6
          d.fleeX = d.x + ((ax / al) * Math.cos(spread) - (az / al) * Math.sin(spread)) * def.fleeDist
          d.fleeZ = d.z + ((az / al) * Math.cos(spread) + (ax / al) * Math.sin(spread)) * def.fleeDist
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
            d.speed = def.run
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
            d.speed = rnd() < 0.4 ? def.walk : 0
            d.yaw += (rnd() - 0.5) * 1.2
          }
        }
        const nx = d.x + Math.sin(d.yaw) * d.speed * dt
        const nz = d.z + Math.cos(d.yaw) * d.speed * dt
        const half = terrain.size / 2 - 40
        if (wet(nx, nz) || Math.abs(nx) > half || Math.abs(nz) > half) {
          // water or the valley's edge ahead: a fleeing deer runs on along it (whichever side is dry), else stops
          // and watches; a grazing one turns away
          if (d.state === 2) {
            let turned = false
            for (const side of [1, -1]) {
              const a = d.yaw + (side * Math.PI) / 2
              const tx = d.x + Math.sin(a) * 6
              const tz = d.z + Math.cos(a) * 6
              if (!wet(tx, tz) && Math.abs(tx) < half && Math.abs(tz) < half) {
                d.fleeX = d.x + Math.sin(a) * 80
                d.fleeZ = d.z + Math.cos(a) * 80
                d.yaw = a
                turned = true
                break
              }
            }
            if (!turned) {
              d.fleeX = d.x
              d.fleeZ = d.z
            }
          } else d.yaw += Math.PI * 0.6
        } else {
          d.x = nx
          d.z = nz
        }
        // stride rate: small animals take quicker steps
        d.phase += dt * (d.state === 2 ? 11 : d.speed * 7) * (d.kind === 'deer' ? 1 : 1.6 / Math.max(0.5, d.scale))
        d.head += ((d.state === 0 && d.speed === 0 ? 0 : 1) - d.head) * Math.min(1, dt * (d.state === 2 ? 8 : 2))
      }
    }
    for (const f of flocksRef.current) {
      f.age += dt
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
      {herds.map((h) => h.deer.map((d, i) => <Animal key={`${h.id}:${i}`} d={d} terrain={terrain} />))}
      {flocks.map((f) => f.birds.map((b, i) => <BirdModel key={`${f.id}:${i}`} b={b} />))}
      <Buzzard terrain={terrain} getHour={getHour} />
    </>
  )
}
