'use client'
import { Suspense, useEffect, useRef, useState, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { useKeyboardControls } from '@react-three/drei'
import { touchInput } from '@/game/state/touch'
import { Ecctrl, type EcctrlHandle } from 'ecctrl'
import { EcctrlCameraControls, type EcctrlCameraControlsHandle } from 'ecctrl/camera'
import * as THREE from 'three/webgpu'
import { heightAt, slopeAt, type Terrain } from '@/game/core/terrain'
import { createWaterSample, type WaterSample } from '@/game/core/rivers'
import { runStore } from '@/game/state/run'
import { brushPlayer, brushSpeed } from '@/game/render/tsl/wind'
import { bodyDropFor, footAlongCycle, HIP_Y, solveLeg, solveLimb, createLimbAngles, slopeSpeedFactor, strideLength, THIGH, type FootTarget, type LegAngles } from './gait'
import { CharacterModel, USE_CHARACTER_MODEL } from './CharacterModel'
import { climbPose, createPose, fallPose, mantlePose, scrambleArms, swimPose } from './poses'
import { HURT, RESERVE_WEAR, STAMINA, STAMINA_REGEN_DELAY } from '@/game/core/travel'

export type Controls = 'forward' | 'backward' | 'leftward' | 'rightward' | 'jump' | 'run'

// Physical key codes: KeyW/KeyA = Z/Q on AZERTY, W/A on QWERTY.
export const keyboardMap: { name: Controls; keys: string[] }[] = [
  { name: 'forward', keys: ['KeyW', 'ArrowUp'] },
  { name: 'backward', keys: ['KeyS', 'ArrowDown'] },
  { name: 'leftward', keys: ['KeyA', 'ArrowLeft'] },
  { name: 'rightward', keys: ['KeyD', 'ArrowRight'] },
  { name: 'jump', keys: ['Space'] },
  { name: 'run', keys: ['ShiftLeft', 'ShiftRight'] },
]

const SKIN = '#e0b48c'
const JACKET = '#b5813a'
const SCARF = '#b3322b'
const PACK = '#6b4f32'
const PANTS = '#5a5f3a'
const BOOT = '#3b2a1c'
const HAT = '#8a6a3c'

const WALK_VEL = 2.4 // m/s, brisk hiking (a bit faster than real life: it's a game)
const RUN_VEL = 6.2 // m/s, running (hold Shift)
// running form (rad unless noted): arms swing from the shoulder, elbows ~85°, modest forward lean
// running arms: a big fore-aft pump from the shoulder, in step with the opposite leg (its swing only sets the
// timing: it is saturated, so the arms always use their full range whatever the thigh amplitude)
const RUN_ARM_SHARP = 3.5 // how quickly the swing saturates (tanh of the opposite thigh angle × this)
const RUN_ARM_MID = 0.25 // swing centre: carried a little behind the torso
const RUN_ARM_AMP = 0.85 // ± around it: −0.6 rad in front (hands to the chest) → +1.1 rad behind (hands past the hip)
const RUN_ELBOW = 1.35 // elbow bend (~77°): closes a little in front, opens behind
const RUN_LEAN = 0.14 // torso lean at running pace (~8°)
const RUN_HEEL_KICK = 0.9 // extra knee flex in the swing phase
const RUN_KNEE_DRIVE = 0.25 // extra thigh lift late in the swing
const RUN_SQUAT = 0.035 // m, stance compression at mid-stance
const ACC_DELTA = 0.2 // ecctrl accDeltaTime
const HIP_X = 0.11
const BASE_FOV = 55
const CLIMB_MIN_SLOPE = 0.9 // rise/run over the next 1.5 m (~42°) that turns walking into climbing
const GRIP_WALL_ANGLE = (55 * Math.PI) / 180 // grip drains on walls steeper than this; slabs below are restful
const CLIMB_EXIT_ANGLE = 0.61 // rad (~35°): ground walkable again
const SWIM_DEPTH = 1.3 // water deeper than this under you → swim
const ROOT_TO_FEET = 1.0
const SCRUB_SPEED = 0.4 // walking speed factor inside thorny scrub
const COLLIDE_ALL = 0xffffffff // Rapier collision groups: (memberships << 16) | filter
const COLLIDE_NONE = 0x00010000
// arm model (see <Arm>): shoulder in the torso group, upper arm to the elbow, forearm to the hand's centre
const SHOULDER_X = 0.25
const SHOULDER_Y = 0.5
const UPPER_ARM = 0.32
const FOREARM = 0.31
const HAND_R = 0.05
// climbing holds: limbs move in diagonal pairs (0 = left hand + right foot, 1 = right hand + left foot)
const HOLD_STEP = 0.45 // a planted limb this far from its ideal hold (body moved on) lets its pair reach again
// camera auto-follow (see the camera section): starts after moving CAM_FOLLOW_DELAY s, waits CAM_FOLLOW_AFTER_DRAG ms
// after a mouse drag, eases at CAM_FOLLOW_RATE (1/s), never swings more than CAM_FOLLOW_MAX_TURN (walking back)
const CAM_FOLLOW_DELAY = 0.35
const CAM_FOLLOW_AFTER_DRAG = 1500
const CAM_FOLLOW_RATE = 2.2
const CAM_FOLLOW_MAX_TURN = 2.4
const HEAD_YAW_MAX = 1.22 // ±70°: how far the head turns toward where the camera looks
const HEAD_TURN_BACK = 2.2 // looking further back than ~125°: the head turns back to the front
const HOLD_LEAD = 0.25 // new holds land this far ahead in the direction of travel
const BODY_OFF_WALL = 0.4 // body origin (hips) distance from the surface while climbing
const MANTLE_HANDS_END = 0.65 // mantle progress until which the hands stay on the edge
// leg model (see <Leg>): knee → ankle pivot, and the boot's contact points in the ankle's frame
const ANKLE_Y = 0.36
const BOOT_SOLE = 0.06 // sole below the ankle pivot
const BOOT_MID = 0.04 // mid-sole ahead of the pivot (slabs)
const BOOT_TOE = 0.15 // toe ahead of the pivot (walls)

/** Camera occluders: flat [x, z, yBottom, yTop, radius] per tree crown / rock, in tile coordinates. */
export type Occluders = Float32Array
/** Climbables: flat [x, z, yGround, yTop, climbRadius, type] (type 0 = rock, 1 = tree). */
export type Climbables = Float32Array
export const CLIMB_STRIDE = 6
/** Trip hazards: flat [x, z, yGround, yTop, radius, type, axisX, axisZ, halfLength] (type 0 trunk, 1 rock, 2 stump, 3 log). */
export type Hazards = Float32Array
export const HAZARD_STRIDE = 9

export interface PlayerHud {
  prompt: HTMLDivElement | null
  grip: HTMLDivElement | null
  gripBox: HTMLDivElement | null
  warmth: HTMLDivElement | null
  warmthBox: HTMLDivElement | null
}

/** Cold water drains energy (per real second, scene time runs ×20): swimming, more in a strong current; wading a little. */
const COLD_SWIM = 0.22
const COLD_CURRENT = 0.12
const COLD_WADE = 0.04

/** Falls (issue #19) */
const RUN_FALL_SPEED = 4.3 // m/s: only running trips you (walk tops out ~2.8 downhill)
const STEEP_RUN_GRADE = -0.6 // running down ground steeper than this (~31°) → you lose your footing
const HARD_LANDING = 2.6 // m dropped below where the jump / fall started
const LOG_TRIP_CHANCE = 0.4 // per log run across
const WET_SLIP_RATE = 0.5 // per second running through a stream
const FALL_SAFE = 1.2 // s after getting up before you can trip again
const DEAD_T = [0.55, 0.5, 0.7, 1] // fall t where each fall kind lies still (trip, crumple, tumble, collapse)
const FALL_HURT = 0.75 // every fall hurts this share of its nominal damage (tuned down: falls were too punishing)

type Mode = 'ground' | 'climb' | 'mantle' | 'swim' | 'fallen'
type ClimbKind = 'terrain' | 'rock' | 'tree'

// ---- reused every frame (no allocation in the loop) ----
const input = { forward: false, backward: false, leftward: false, rightward: false, jump: false, run: false }
const vec = { x: 0, y: 0, z: 0 }
const flow = createWaterSample()
const rot = { x: 0, y: 0, z: 0, w: 1 }
const P = new THREE.Vector3()
const camDir = new THREE.Vector3()
const foot: FootTarget = { z: 0, lift: 0, stance: true, swing: 0 }
const leg: LegAngles = { thigh: 0, knee: 0, ankle: 0 }
const feetY = [0, 0]
const feetZ = [0, 0]
const feetSwing = [0, 0]
const pose = createPose()
// climbing surface frame (world): outward normal, up along the surface, left along it
const cN = new THREE.Vector3()
const cU = new THREE.Vector3()
const cL = new THREE.Vector3()
const V = new THREE.Vector3()
const Q = new THREE.Vector3() // projectSurface output: point on the surface
const QN = new THREE.Vector3() // and its outward normal
const holds = new Float32Array(12) // world x, y, z per limb: 0 left hand, 1 right hand, 2 left foot, 3 right foot
const homes = new Float32Array(12)
const swingFrom = new Float32Array(12)
const limb = createLimbAngles()
const roots = new Float32Array(12) // shoulder / hip world positions (reach check)
const W = new THREE.Vector3()
const FF = new THREE.Vector3() // boot forward and sole normal on the hold (world)
const FN = new THREE.Vector3()
/** surface being climbed: terrain (cN is its normal) or a vertical cylinder (rock / trunk) */
const surf = { cylinder: false, rock: false, cx: 0, cz: 0, r: 1, top: 0 }

/** Project a world point onto the climbed surface → Q, QN. Rocks: holds above the top land on its top edge. */
function projectSurface(terrain: Terrain, x: number, y: number, z: number, clampTop: boolean) {
  if (surf.cylinder) {
    const dx = x - surf.cx
    const dz = z - surf.cz
    const d = Math.hypot(dx, dz) || 1e-3
    QN.set(dx / d, 0, dz / d)
    if (clampTop && surf.rock && y > surf.top) {
      Q.set(surf.cx + QN.x * (surf.r - 0.12), surf.top, surf.cz + QN.z * (surf.r - 0.12))
      QN.set(0, 1, 0)
    } else Q.set(surf.cx + QN.x * surf.r, y, surf.cz + QN.z * surf.r)
    return
  }
  // terrain: slide along the normal onto the slope (twice: it curves), then sit exactly on the mesh
  Q.set(x, y, z)
  for (let it = 0; it < 2; it++) Q.addScaledVector(cN, -(Q.y - heightAt(terrain, Q.x, Q.z)) * cN.y)
  Q.y = heightAt(terrain, Q.x, Q.z)
  QN.copy(cN)
}

type G = React.RefObject<THREE.Group | null>

function Part({ pos, color, children, rot }: { pos: [number, number, number]; color: string; children: React.ReactNode; rot?: [number, number, number] }) {
  return (
    <mesh position={pos} rotation={rot} castShadow>
      {children}
      <meshLambertMaterial color={color} flatShading />
    </mesh>
  )
}

function Arm({ x, upper, fore }: { x: number; upper: G; fore: G }) {
  return (
    <group ref={upper} position={[x, 0.5, 0]}>
      <Part pos={[0, -0.16, 0]} color={JACKET}>
        <capsuleGeometry args={[0.05, 0.2, 2, 6]} />
      </Part>
      <group ref={fore} position={[0, -0.32, 0]}>
        <Part pos={[0, -0.14, 0]} color={JACKET}>
          <capsuleGeometry args={[0.045, 0.16, 2, 6]} />
        </Part>
        <Part pos={[0, -0.31, 0]} color={SKIN}>
          <icosahedronGeometry args={[0.05, 0]} />
        </Part>
      </group>
    </group>
  )
}

/** hip → thigh → knee → shin → ankle → boot; sole 0.42 m below the knee. */
function Leg({ x, thigh, shin, ankle }: { x: number; thigh: G; shin: G; ankle: G }) {
  return (
    <group ref={thigh} position={[x, HIP_Y, 0]}>
      <Part pos={[0, -0.21, 0]} color={PANTS}>
        <capsuleGeometry args={[0.075, 0.28, 2, 6]} />
      </Part>
      <group ref={shin} position={[0, -THIGH, 0]}>
        <Part pos={[0, -0.18, 0]} color={PANTS}>
          <capsuleGeometry args={[0.062, 0.2, 2, 6]} />
        </Part>
        <group ref={ankle} position={[0, -ANKLE_Y, 0]}>
          <Part pos={[0, -0.01, 0.04]} color={BOOT}>
            <boxGeometry args={[0.13, 0.1, 0.26]} />
          </Part>
        </group>
      </group>
    </group>
  )
}

const damp = (current: number, target: number, k: number, dt: number) => current + (target - current) * (1 - Math.exp(-k * dt))
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
/** joint easing that never swings the long way round (swim strokes wrap from +π to −π) */
const ease = (current: number, target: number, k: number, dt: number) =>
  Math.abs(target - current) > 3 ? target : damp(current, target, k, dt)

const SPAWN_GRACE_MS = 4000

export default function Player({
  spawn,
  terrain,
  occluders,
  climbables,
  hazards,
  waterAt,
  scrubAt,
  groundAt,
  streamAt,
  energy,
  reserve,
  health,
  hud,
  onLookAround,
  frozen,
}: {
  spawn: [number, number, number]
  terrain: Terrain
  occluders: Occluders
  climbables: Climbables
  hazards: Hazards
  /** water surface height at local (x, z), −Infinity if dry */
  waterAt: (x: number, z: number) => number
  /** thorny scrub at tile-local (x, z): passable, but slow */
  scrubAt: (x: number, z: number) => boolean
  /** what the ground is made of at tile-local (x, z): 0 grass/earth, 1 stones/gravel, 2 forest litter */
  groundAt: (x: number, z: number) => number
  /** stream / river at local (x, z): fills `out` with its current */
  streamAt: (x: number, z: number, out: WaterSample) => boolean
  /** energy when the scene started (cold water drains it, see runStore.coldLoss) */
  energy: number
  /** reserve (stamina ceiling) when the scene started */
  reserve: number
  /** health when the scene started (falls hurt, see runStore.injury) */
  health: number
  hud: React.RefObject<PlayerHud>
  /** loading: hold still, nothing counts yet (the spawn grace starts when this turns false) */
  frozen?: boolean
  onLookAround: () => void
}) {
  const ecctrl = useRef<EcctrlHandle>(null)
  const cam = useRef<EcctrlCameraControlsHandle>(null)
  /** last time the player dragged the camera (ms): auto-follow waits after it */
  const camTouched = useRef(0)
  useEffect(() => {
    const c = cam.current
    if (!c) return
    const touch = () => {
      camTouched.current = performance.now()
    }
    c.addEventListener('control', touch)
    c.addEventListener('controlstart', touch)
    return () => {
      c.removeEventListener('control', touch)
      c.removeEventListener('controlstart', touch)
    }
  }, [])
  const root = useRef<THREE.Group>(null)
  const body = useRef<THREE.Group>(null)
  const torso = useRef<THREE.Group>(null)
  const head = useRef<THREE.Group>(null)
  const scarfTail = useRef<THREE.Group>(null)
  const arms = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)]
  const fores = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)]
  const thighs = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)]
  const shins = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)]
  const ankles = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)]
  // ecctrl drives walking; climbing / mantling / swimming drive the body directly (toggled on mode changes only)
  const [ecctrlOn, setEcctrlOn] = useState(true)
  const bornAt = useRef(performance.now())
  const framesSince = useRef(0)
  // ?debug: scripted views never hurt the player
  const noHurt = useMemo(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('debug') === '1', [])
  const s = useRef({
    mode: 'ground' as Mode,
    climb: 'terrain' as ClimbKind,
    target: -1, // climbable index
    angle: 0, // around a rock/trunk
    climbY: 0,
    yaw: 0,
    phase: 0,
    amp: 0,
    bodyY: 0,
    landing: 0,
    lastVy: 0,
    airTime: 0,
    exertion: 0,
    breath: 0,
    lean: 0,
    roll: 0,
    camPull: 1,
    slopeF: 1,
    grip: 1,
    mantleT: 0,
    mantleDur: 0.75,
    mantleFromX: 0,
    mantleFromY: 0,
    mantleFromZ: 0,
    mantleToX: 0,
    mantleToY: 0,
    mantleToZ: 0,
    swimVx: 0,
    swimVz: 0,
    ePressed: false,
    forceGround: false,
    jumpHeld: false,
    prompt: '',
    gripShown: -1,
    warmthShown: -1,
    coldTime: 0, // seconds in cold water (for the first warning)
    bodyX: 0, // body group offset in the root (climbing: pressed against the surface)
    bodyZ: 0,
    px: 0, // last root position → velocity (climbing holds lead in the direction of travel)
    py: 0,
    pz: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    climbPitch: 0,
    limbsReady: false,
    swingPair: -1, // diagonal pair reaching for new holds, −1 = all four planted
    swingS: 0,
    lastPair: 1,
    ikBlend: 0,
    // falls
    fallT: 0,
    fallDur: 1.6,
    regenWait: 0, // s before energy comes back after an effort
    camFollow: 0, // 0..1: how long you have been moving without touching the camera (auto-follow starts at 1)
    fallKind: 0, // 0 trip forward, 1 crumple (hard landing), 2 tumble (rolls down a steep slope)
    fallVx: 0,
    fallVz: 0,
    fallGround: -Infinity, // standing on a rock / log when it happened
    fallX: 0,
    fallZ: 0,
    fallFromY: spawn[1], // body height where the current jump / fall started
    fallMsg: '',
    msgTime: 0, // keep the fall message up a moment after getting up
    safeT: 0,
    prevHv: 0,
    steepTime: 0,
    dead: false, // out of health: down for good
    noGrabT: 0, // s after letting go (jump, slip): the slope or rock in front can't catch you again yet
    climbDownT: 0, // s: just went over the edge to climb down (no exit back onto the lip yet)
    downX: 0, // the way you walked over the edge (horizontal unit vector)
    downZ: 0,
    lastLog: -1,
  })
  const [, getKeys] = useKeyboardControls<Controls>()
  const [debugLog] = useState(() => new URLSearchParams(window.location.search).get('debug') === '1')

  useEffect(() => {
    cam.current?.setLookAt(spawn[0], spawn[1] + 3, spawn[2] - 8, spawn[0], spawn[1], spawn[2], false)
  }, [spawn])

  // ?debug=1: let scripts teleport the player (smoke checks of climbing / swimming)
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('debug') !== '1') return
    const w = window as unknown as { __bearingTeleport?: (x: number, z: number, yaw: number, dist?: number, up?: number) => void }
    w.__bearingTeleport = (x, z, yaw, dist, up) => {
      const rb = ecctrl.current?.body
      if (!rb) return
      s.current.forceGround = true
      s.current.fallFromY = heightAt(terrain, x, z) + 1.3
      s.current.airTime = 0
      rb.setTranslation({ x, y: heightAt(terrain, x, z) + 1.3, z }, true)
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true)
      rb.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true)
      const y = heightAt(terrain, x, z) + 1.3
      cam.current?.setLookAt(x - Math.sin(yaw) * (dist ?? 6), y + (up ?? 2.5), z - Math.cos(yaw) * (dist ?? 6), x, y, z, false)
    }
    return () => {
      delete w.__bearingTeleport
    }
  }, [terrain])

  // nothing to act on once the explorer is gone (map, another run)
  useEffect(() => () => {
    runStore.getState().canAct = ''
  }, [])

  // E = climb a tree / look around (letter by key so AZERTY works)
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      // only while on foot (the scene stays mounted, paused, behind the map)
      if (ev.key.toLowerCase() === 'e' && runStore.getState().sceneEnteredAt) s.current.ePressed = true
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useFrame((st, rawDt) => {
    const e = ecctrl.current
    const rb = e?.body
    if (!e || !rb || !root.current) return
    if (frozen) {
      bornAt.current = performance.now()
      framesSince.current = 0
      return
    }
    framesSince.current++
    const dt = Math.min(rawDt, 0.05)
    const g = s.current
    const time = st.clock.elapsedTime

    // ---- input ----
    const k = getKeys()
    const focused = document.hasFocus() // alt-tab with a key held must not keep the player running
    // keyboard, or the on-screen joystick and buttons (game/state/touch.ts)
    const tch = touchInput
    input.forward = (focused && k.forward) || tch.forward
    input.backward = (focused && k.backward) || tch.backward
    input.leftward = (focused && k.leftward) || tch.leftward
    input.rightward = (focused && k.rightward) || tch.rightward
    input.jump = (focused && k.jump) || tch.jump
    const hp = health - runStore.getState().injury
    const hurt = hp < HURT
    input.run = ((focused && k.run) || tch.run) && !hurt // too hurt to run
    const jumpPressed = input.jump && !g.jumpHeld
    g.noGrabT = Math.max(0, g.noGrabT - Math.min(rawDt, 0.05))
    g.jumpHeld = input.jump
    const ePressed = g.ePressed
    g.ePressed = false
    const upDown = (input.forward ? 1 : 0) - (input.backward ? 1 : 0)
    const leftRight = (input.leftward ? 1 : 0) - (input.rightward ? 1 : 0)
    const anyMove = upDown !== 0 || leftRight !== 0
    if (g.mode === 'ground') e.setMovement(input)

    root.current.getWorldPosition(P)
    g.vx = damp(g.vx, (P.x - g.px) / Math.max(rawDt, 1e-3), 8, dt)
    g.vy = damp(g.vy, (P.y - g.py) / Math.max(rawDt, 1e-3), 8, dt)
    g.vz = damp(g.vz, (P.z - g.pz) / Math.max(rawDt, 1e-3), 8, dt)
    g.px = P.x
    g.py = P.y
    g.pz = P.z
    const hC = heightAt(terrain, P.x, P.z)
    const water = waterAt(P.x, P.z)
    const feet = P.y - ROOT_TO_FEET
    const inStream = streamAt(P.x, P.z, flow)
    const flowX = inStream ? flow.flowX : 0
    const flowZ = inStream ? flow.flowZ : 0
    const flowSpeed = Math.hypot(flowX, flowZ)
    const run = runStore.getState()
    // stamina (per real minute): running, climbing, swimming and going uphill drain it; walking and standing
    // still bring it back, up to the reserve (which only rest and food restore)
    const was = run.audio // last frame's mode and pace
    const rate =
      was.mode === 1 ? STAMINA.climb
      : was.mode === 2 ? STAMINA.swim
      : was.mode === 3 ? 0
      : (was.speed > 4.5 ? STAMINA.run : was.speed > 0.5 ? STAMINA.walk : STAMINA.idle) + STAMINA.uphill * Math.max(0, g.vy)
    const spend = (rawDt * rate) / 60
    if (spend > 0) {
      run.fatigue += spend
      run.reserveLoss += spend * RESERVE_WEAR
      g.regenWait = STAMINA_REGEN_DELAY
    } else if ((g.regenWait -= rawDt) <= 0) {
      // recover, never above the reserve: energy − coldLoss − fatigue ≤ reserve − reserveLoss − coldLoss
      run.fatigue = Math.max(energy - reserve + run.reserveLoss, run.fatigue + spend)
    }
    const strength = Math.max(0, energy - run.coldLoss - run.fatigue) // what effort and the cold have left you
    let chilling = false
    let prompt = ''
    if (g.forceGround) {
      g.forceGround = false
      toGround()
    }
    // safety net: fell through or out of the world → back to spawn
    if (P.y < terrain.minHeight - 30) {
      toGround()
      g.fallFromY = spawn[1]
      rb.setTranslation({ x: spawn[0], y: spawn[1], z: spawn[2] }, true)
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true)
      return
    }
    if (debugLog) {
      const w = window as unknown as { __bearingSpeed?: number; __bearingRun?: boolean }
      w.__bearingSpeed = e.moveSpeed
      w.__bearingRun = e.runActive
    }
    const store = runStore.getState().playerPosition
    store.x = P.x
    store.y = P.y
    store.z = P.z
    // bushes bend away from the body and shake with the pace
    brushPlayer.value.set(P.x, P.y - ROOT_TO_FEET, P.z)
    brushSpeed.value = runStore.getState().audio.speed
    const aud = runStore.getState().audio
    aud.mode = g.mode === 'ground' ? 0 : g.mode === 'climb' ? 1 : g.mode === 'swim' ? 2 : 3
    aud.phase = g.phase % 1

    // position-following gain: never overshoot, even when a slow frame runs several physics steps
    const gain = Math.min(10, 0.8 / Math.max(rawDt, 1e-3))
    const follow = (err: number, k = 1) => clamp(err * gain * k, -6, 6)
    function setBody(vx: number, vy: number, vz: number, yaw: number) {
      if (rb!.gravityScale() !== 0) rb!.setGravityScale(0, true) // ecctrl may have set it on its last frame
      vec.x = clamp(vx, -6, 6)
      vec.y = clamp(vy, -6, 6)
      vec.z = clamp(vz, -6, 6)
      rb!.setLinvel(vec, true)
      rot.y = Math.sin(yaw / 2)
      rot.w = Math.cos(yaw / 2)
      rb!.setRotation(rot, true)
      vec.x = 0
      vec.y = 0
      vec.z = 0
      rb!.setAngvel(vec, true)
    }
    function toCustom(mode: Mode) {
      if (debugLog) console.info(`[mode] ${g.mode} → ${mode} P.y ${P.y.toFixed(2)} ground ${hC.toFixed(2)} water ${water.toFixed(2)}`)
      if (g.mode === 'ground') {
        const f = e!.bodyZAxis
        g.yaw = Math.atan2(f.x, f.z)
        setEcctrlOn(false)
        rb!.setGravityScale(0, true)
      }
      g.mode = mode
      g.phase = 0
      g.limbsReady = false
      g.swingPair = -1
      g.ikBlend = 0
    }
    function toGround() {
      if (g.mode === 'ground') return
      g.climbDownT = 0
      e!.collider?.setCollisionGroups(COLLIDE_ALL)
      if (debugLog) console.info(`[mode] ${g.mode} → ground (grip ${g.grip.toFixed(2)}) P.y ${P.y.toFixed(2)} ground ${hC.toFixed(2)} water ${water.toFixed(2)} climbY ${g.climbY.toFixed(2)} upDown ${upDown}`)
      if (g.mode === 'fallen') {
        g.msgTime = 2.5
        g.safeT = FALL_SAFE
      }
      g.mode = 'ground'
      g.fallFromY = P.y // a jump off a wall / tree, or a slip, starts here
      rb!.setGravityScale(1, true)
      setEcctrlOn(true)
    }
    function climbableAt(i: number) {
      const o = i * CLIMB_STRIDE
      return { x: climbables[o], z: climbables[o + 1], ground: climbables[o + 2], top: climbables[o + 3], r: climbables[o + 4], tree: climbables[o + 5] === 1 }
    }
    /** nearest climbable of a type within `reach` of the climbing radius, optionally in front of the player */
    function nearest(type: number, reach: number, fx: number, fz: number, needFront: boolean) {
      let best = -1
      let bestD = Infinity
      for (let o = 0, i = 0; o < climbables.length; o += CLIMB_STRIDE, i++) {
        if (climbables[o + 5] !== type) continue
        const dx = climbables[o] - P.x
        const dz = climbables[o + 1] - P.z
        if (Math.abs(dx) > 6 || Math.abs(dz) > 6) continue
        const d = Math.hypot(dx, dz)
        if (d > climbables[o + 4] + reach || d >= bestD) continue
        if (needFront && (dx * fx + dz * fz) / (d || 1) < 0.55) continue
        best = i
        bestD = d
      }
      return best
    }

    // ================= modes =================
    // out of health: collapse where you are and stay down (the scene shows the end a moment later)
    // a fall that kills goes on to its lying pose and stays there; otherwise the explorer collapses where he stands
    if (hp <= 0 && !g.dead) {
      g.dead = true
      e.collider?.setCollisionGroups(COLLIDE_ALL)
      if (g.mode !== 'fallen') {
        toCustom('fallen')
        g.fallKind = 3
        g.fallT = 0
        g.fallDur = 1.6
        g.fallVx = 0
        g.fallVz = 0
        g.fallGround = -Infinity
        g.fallX = P.x
        g.fallZ = P.z
      }
      g.fallMsg = 'You can’t go on.'
    }
    let climbSteep = 0
    let draining = false // grip spent this frame (drives the Grip widget)
    let moving = 0
    if (g.mode === 'ground') {
      const fwd = e.bodyZAxis
      const grounded = e.isOnGround
      const sliding0 = e.actualSlopeAngle > 0.7
      // → swim
      if (water - hC > SWIM_DEPTH && feet < water - 1.0) {
        toCustom('swim')
        g.swimVx = e.currLinVel.x * 0.5
        g.swimVz = e.currLinVel.z * 0.5
      } else if (anyMove && g.noGrabT <= 0 && (grounded || sliding0 || feet - hC < 0.5)) {
        // → climb a rock in front of you
        const rock = nearest(0, 0.3, fwd.x, fwd.z, true)
        if (rock >= 0 && climbableAt(rock).top > feet + 0.7) {
          const c = climbableAt(rock)
          toCustom('climb')
          g.climb = 'rock'
          g.target = rock
          g.angle = Math.atan2(P.z - c.z, P.x - c.x)
          g.climbY = P.y
        } else {
          // → climb a slope steeper than ~40° ahead. Also when you walk into it at an angle: along your facing the
          // rise looked gentle enough, but the ground itself was too steep to stand on and you slid oddly across it
          const ahead = (heightAt(terrain, P.x + fwd.x * 1.5, P.z + fwd.z * 1.5) - hC) / 1.5
          const gx = (heightAt(terrain, P.x + 0.75, P.z) - heightAt(terrain, P.x - 0.75, P.z)) / 1.5
          const gz = (heightAt(terrain, P.x, P.z + 0.75) - heightAt(terrain, P.x, P.z - 0.75)) / 1.5
          const steep = Math.hypot(gx, gz)
          const intoIt = steep > 1e-3 ? (fwd.x * gx + fwd.z * gz) / steep : 0 // 1 = straight up the slope
          if ((input.forward && ahead > CLIMB_MIN_SLOPE) || (steep > CLIMB_MIN_SLOPE && intoIt > 0.3)) {
            toCustom('climb')
            g.climb = 'terrain'
          } else if (-ahead > CLIMB_MIN_SLOPE || (steep > CLIMB_MIN_SLOPE && intoIt < -0.3)) {
            // walking toward a drop too steep to walk down: turn round and climb down it, head up (the climb faces
            // up the slope and steers by the camera, so pushing on keeps you going down)
            toCustom('climb')
            g.climb = 'terrain'
            g.climbDownT = 0.8
            const fl = Math.hypot(fwd.x, fwd.z) || 1
            g.downX = fwd.x / fl
            g.downZ = fwd.z / fl
          }
        }
      }
      if (g.mode === 'ground') {
        // E: climb a tree, or look around from the top of a rock
        const tree = nearest(1, 1.0, 0, 0, false)
        const onRock = grounded && e.standPoint.y > hC + 0.7
        if (onRock) prompt = 'E  look around from here'
        else if (tree >= 0) prompt = 'E  climb the tree'
        if (ePressed) {
          if (onRock) onLookAround()
          else if (tree >= 0) {
            const c = climbableAt(tree)
            toCustom('climb')
            g.climb = 'tree'
            g.target = tree
            e.collider?.setCollisionGroups(COLLIDE_NONE) // through the branches (keeps its mass, unlike a sensor)
            g.angle = Math.atan2(P.z - c.z, P.x - c.x)
            g.climbY = P.y
          }
        }
        if (hurt && anyMove && ((focused && k.run) || tch.run)) prompt = 'Too hurt to run'
      }
      // ---- falls while running: into a trunk / rock / stump, over a log, down a steep slope, on wet stones ----
      g.safeT -= dt
      const vel = e.currLinVel
      const hv = Math.hypot(vel.x, vel.z)
      const speedNow = Math.max(hv, g.prevHv) // hitting a trunk stops you dead: use last frame's speed too
      g.prevHv = hv
      // running = Shift allowed (not too hurt) and fast; never on the landing frame (a hard landing wins)
      const running = g.mode === 'ground' && grounded && input.run && speedNow > RUN_FALL_SPEED && g.safeT <= 0 && g.airTime < 0.15
      let nearLog = -1
      if (g.mode === 'ground') {
        // logs are tracked whatever the speed, so slowing down beside one doesn't earn a second roll
        for (let o = 0, i = 0; o < hazards.length; o += HAZARD_STRIDE, i++) {
          const dx = hazards[o] - P.x
          const dz = hazards[o + 1] - P.z
          if (Math.abs(dx) > 5 || Math.abs(dz) > 5) continue
          const type = hazards[o + 5]
          const r = hazards[o + 4]
          const rise = hazards[o + 3] - feet
          if (type === 3) {
            // log: distance to its axis segment
            const ax = hazards[o + 6]
            const az = hazards[o + 7]
            const t = clamp(-(dx * ax + dz * az), -hazards[o + 8], hazards[o + 8])
            const qx = -dx - ax * t
            const qz = -dz - az * t
            if (rise > 0.1 && Math.hypot(qx, qz) < r + 0.35) nearLog = i
            continue
          }
          if (!running) continue
          if (type === 1 && (rise < 0.15 || rise > 0.7)) continue // big rocks are climbed, pebbles stepped on
          if (type === 2 && rise < 0.12) continue
          const d = Math.hypot(dx, dz) || 1e-3
          if (d - r - 0.3 > 0.25 || (dx * fwd.x + dz * fwd.z) / d < 0.75) continue
          if (type === 0) startFall(0, 4 + speedNow * 0.6 + Math.random() * 2, -fwd.x * 1.2, -fwd.z * 1.2, 'You run straight into a tree trunk')
          else if (type === 1) startFall(0, 3 + speedNow * 0.4 + Math.random() * 2, fwd.x * speedNow * 0.35, fwd.z * speedNow * 0.35, 'You catch your foot on a rock and go sprawling')
          else startFall(0, 3 + speedNow * 0.3 + Math.random() * 2, fwd.x * speedNow * 0.35, fwd.z * speedNow * 0.35, 'You trip over a stump')
          break
        }
      }
      if (nearLog !== g.lastLog) {
        // one roll per log you run across (walking over them is fine)
        if (nearLog >= 0 && running && Math.random() < LOG_TRIP_CHANCE) {
          startFall(0, 3 + Math.random() * 3, fwd.x * speedNow * 0.35, fwd.z * speedNow * 0.35, 'Your boot catches on a fallen log')
        }
        g.lastLog = nearLog
      }
      if (g.mode === 'ground') {
        // running down ground that is too steep: you lose your footing after a moment
        let grade = 0
        if (hv > 0.5) {
          const ux = vel.x / hv
          const uz = vel.z / hv
          grade = (heightAt(terrain, P.x + ux, P.z + uz) - heightAt(terrain, P.x - ux, P.z - uz)) / 2
        }
        const steepRun = running && grade < STEEP_RUN_GRADE
        if (steepRun) g.steepTime += dt
        else g.steepTime = Math.max(0, g.steepTime - dt * 2)
        const dark = 1 + 2 * run.night // you see the ground less well at night
        if (steepRun && g.steepTime > 0.35 && Math.random() < dt * 3 * dark) {
          // you keep going down the hill: rolling ~3–5 m before you sprawl
          startFall(2, 4 + Math.random() * 4, fwd.x * speedNow * 0.95, fwd.z * speedNow * 0.95, 'Too steep to run: your legs run away from you and you tumble down the slope')
        } else if (running && water - feet > 0.05 && water - feet < 0.9 && Math.random() < dt * WET_SLIP_RATE * dark) {
          startFall(0, 3 + Math.random() * 3, fwd.x * speedNow * 0.3, fwd.z * speedNow * 0.3, 'You slip on a wet stone')
        }
      }
    }

    function startFall(kind: number, damage: number, vx: number, vz: number, msg: string) {
      if (g.dead) return
      const grounded = e!.isOnGround
      toCustom('fallen')
      g.fallKind = kind
      g.fallT = 0
      g.fallVx = vx
      g.fallVz = vz
      g.fallGround = grounded && e!.standPoint.y > hC + 0.2 ? e!.standPoint.y : -Infinity
      g.fallX = P.x
      g.fallZ = P.z
      g.steepTime = 0
      const cur = Math.max(0, health - run.injury)
      // the first seconds after appearing never hurt (settling onto the ground)
      // grace: the first seconds AND the first frames (a slow machine can spend seconds on its first frames)
      const settling = performance.now() - bornAt.current < SPAWN_GRACE_MS || framesSince.current < 180
      // his rope (level 2 on): you lower yourself on it, falls hurt half as much
      const d = settling || noHurt ? 0 : Math.min(cur, Math.round(damage * FALL_HURT * (run.rope ? 0.5 : 1)))
      g.fallDur = kind === 0 ? 1.5 + d * 0.03 : kind === 2 ? 2.8 + d * 0.03 : 1.4 + Math.min(1.6, d * 0.025)
      run.injury += d
      g.fallMsg = d > 0 ? `${msg}  ·  −${d} health` : msg
      if (debugLog) console.info(`[fall] ${msg} −${d}`)
    }

    if (g.mode === 'climb') {
      const speedMul = input.run ? 1.5 : 1
      if (g.climb === 'terrain') {
        // slope frame from the terrain gradient
        const gx = (heightAt(terrain, P.x + 0.6, P.z) - heightAt(terrain, P.x - 0.6, P.z)) / 1.2
        const gz = (heightAt(terrain, P.x, P.z + 0.6) - heightAt(terrain, P.x, P.z - 0.6)) / 1.2
        const gl = Math.hypot(gx, gz) || 1e-3
        const theta = Math.atan(gl)
        const ux = gx / gl
        const uz = gz / gl
        climbSteep = clamp((theta - 0.7) / 0.43, 0, 1) // 40° → 0, 65° → 1
        surf.cylinder = false
        cN.set(-gx, 1, -gz).normalize()
        cU.set(ux * Math.cos(theta), Math.sin(theta), uz * Math.cos(theta))
        cL.set(uz, 0, -ux)
        g.climbPitch = 0.9 * (Math.PI / 2 - theta) // lie along the slope
        // brisk on easy slabs, slowing down progressively, crawling only near vertical: 45° 1.7, 60° 1.35, 70° 0.9, ≥75° 0.6 m/s
        const hard = clamp((theta - 0.7) / 0.6, 0, 1)
        const speed = (1.7 - 1.1 * hard * hard) * speedMul
        // steer by the camera, as on foot: the way you push (camera forward / right) split into up-down the slope
        // and along the contour. Facing the slope with the camera behind, forward = up; looking down from the lip,
        // forward = down (you climb down head up)
        const m = st.camera.matrixWorld.elements
        const fl = Math.hypot(m[8], m[10]) || 1
        const rl = Math.hypot(m[0], m[2]) || 1
        const wx = (-m[8] / fl) * upDown - (m[0] / rl) * leftRight
        const wz = (-m[10] / fl) * upDown - (m[2] / rl) * leftRight
        const wl = Math.hypot(wx, wz)
        const along = wl > 1e-3 ? (wx * ux + wz * uz) / wl : 0
        const side = wl > 1e-3 ? (wx * uz - wz * ux) / wl : 0
        // the two axes snap like arrow keys; together they share one speed (no faster diagonal)
        let cUp = Math.abs(along) > 0.38 ? Math.sign(along) : 0
        let cSide = Math.abs(side) > 0.38 ? Math.sign(side) : 0
        if (cUp && cSide) {
          cUp *= Math.SQRT1_2
          cSide *= Math.SQRT1_2
        }
        g.climbDownT = Math.max(0, g.climbDownT - dt)
        // up the slope along the surface, sideways along the contour (left = up × facing)
        const cosT = Math.cos(theta)
        const sinT = Math.sin(theta)
        let vx = (ux * cosT * cUp + uz * cSide) * speed
        let vz = (uz * cosT * cUp - ux * cSide) * speed
        let vy = sinT * cUp * speed
        // still on the lip (gentle ground, gradient meaningless): step back over the edge the way you were walking
        // pushing back up while still on the lip: changed your mind, stay on top
        // (measured against the way you walked over the edge: the lip's own gradient is meaningless)
        if (g.climbDownT > 0 && theta < CLIMB_EXIT_ANGLE && wl > 1e-3 && (wx * g.downX + wz * g.downZ) / wl < -0.38) g.climbDownT = 0
        const onLip = g.climbDownT > 0 && theta < CLIMB_EXIT_ANGLE
        if (onLip) {
          vx = g.downX * 1.2
          vz = g.downZ * 1.2
          vy = 0
        }
        // stay against the wall: spring toward the surface height only (no push into the slope: you move only with input)
        vy += follow(hC + ROOT_TO_FEET + 0.25 * (1 / cosT - 1) - P.y, 0.4)
        moving = anyMove || onLip ? 1 : 0 // on the lip the legs step over the edge even without input
        g.phase += (Math.hypot(vx, vy, vz) * dt * moving) / 0.9
        const faceYaw = onLip ? Math.atan2(-g.downX, -g.downZ) : Math.atan2(ux, uz)
        g.yaw = damp(g.yaw, g.yaw + wrapAngle(faceYaw - g.yaw), 8, dt)
        setBody(vx, vy, vz, g.yaw)
        // grip: walls tire your arms, on slabs you can rest
        if (theta > GRIP_WALL_ANGLE) {
          g.grip -= dt * (0.02 + 0.05 * climbSteep) * (input.run ? 1.6 : 1) * (anyMove ? 1 : 0.6)
          draining = true
        }
        else if (!anyMove) g.grip = Math.min(1, g.grip + dt * 0.08)
        prompt = 'Climbing  ·  Space jump off'
        if (theta < CLIMB_EXIT_ANGLE && g.climbDownT <= 0) {
          if (cUp > 0) {
            // over the top: pull up onto the flatter ground ahead
            startMantle(P.x + ux * 0.8, P.z + uz * 0.8, heightAt(terrain, P.x + ux * 0.8, P.z + uz * 0.8) + ROOT_TO_FEET)
          } else toGround()
        }
      } else {
        // around and up a rock or a trunk
        const c = climbableAt(g.target)
        climbSteep = 1
        surf.cylinder = true
        surf.rock = !c.tree
        surf.cx = c.x
        surf.cz = c.z
        surf.r = c.r - (c.tree ? 0.28 : 0.35) // the climbing radius keeps the capsule off the surface
        surf.top = c.top
        const na = Math.atan2(P.z - c.z, P.x - c.x)
        cN.set(Math.cos(na), 0, Math.sin(na))
        cU.set(0, 1, 0)
        cL.set(-cN.z, 0, cN.x)
        g.climbPitch = 0
        const speed = (c.tree ? 1.1 : 0.9) * speedMul
        g.angle += (leftRight * speed * dt) / c.r
        g.climbY += upDown * speed * dt
        const feetNow = g.climbY - ROOT_TO_FEET
        if (c.tree && feetNow > c.top) g.climbY = c.top + ROOT_TO_FEET
        const tx = c.x + Math.cos(g.angle) * c.r
        const tz = c.z + Math.sin(g.angle) * c.r
        moving = anyMove ? 1 : 0
        g.phase += (speed * dt * moving) / 0.7
        g.yaw = damp(g.yaw, g.yaw + wrapAngle(Math.atan2(c.x - P.x, c.z - P.z) - g.yaw), 10, dt)
        setBody(follow(tx - P.x), follow(g.climbY - P.y), follow(tz - P.z), g.yaw)
        g.grip -= dt * 0.025 * (input.run ? 1.6 : 1) * (anyMove ? 1 : 0.5)
        draining = true
        if (c.tree && feetNow >= c.top - 0.05) {
          prompt = 'E  look around   ·   S  climb down'
          if (ePressed) onLookAround()
        } else prompt = 'Climbing  ·  Space jump off'
        if (!c.tree && feetNow >= c.top - 1.1 && upDown > 0) {
          // onto the top of the rock, once the hands are on its top edge (shoulders just under it)
          const inward = Math.min(c.r * 0.5, 0.6)
          startMantle(c.x + Math.cos(g.angle) * inward, c.z + Math.sin(g.angle) * inward, c.top + ROOT_TO_FEET + 0.05)
        } else if (feetNow <= c.ground + 0.05 && upDown < 0) toGround()
      }
      if (g.mode === 'climb' && (jumpPressed || g.grip <= 0)) {
        // push away from the wall (a jump) or slip when the grip is gone; whatever keys are held, nothing catches
        // you again for a moment (walking into the slope would grab it back the same frame)
        g.noGrabT = 0.7
        const away = g.grip <= 0 ? 0.8 : 2.5
        const fx = Math.sin(g.yaw)
        const fz = Math.cos(g.yaw)
        toGround()
        vec.x = -fx * away
        vec.y = g.grip <= 0 ? -0.5 : 3
        vec.z = -fz * away
        rb.setLinvel(vec, true)
      }
    }

    function startMantle(x: number, z: number, y: number) {
      if (debugLog) console.info(`[mode] ${g.mode} → mantle`)
      g.mode = 'mantle'
      g.mantleT = 0
      g.mantleFromX = P.x
      g.mantleFromY = P.y
      g.mantleFromZ = P.z
      g.mantleToX = x
      g.mantleToY = y
      g.mantleToZ = z
      g.mantleDur = 0.6 + 0.25 * Math.max(0, y - P.y)
      if (g.swingPair >= 0) {
        // a pair caught mid-reach: put it on its destination hold, not in the air
        for (let l = 0; l < 4; l++) {
          if ((l === 0 || l === 3 ? 0 : 1) !== g.swingPair) continue
          for (let c = 0; c < 3; c++) holds[l * 3 + c] = homes[l * 3 + c]
        }
        g.lastPair = g.swingPair
        g.swingPair = -1
      }
    }

    if (g.mode === 'mantle') {
      g.mantleT = Math.min(1, g.mantleT + dt / g.mantleDur)
      const t = g.mantleT
      // up first, then forward over the edge
      const up = Math.min(1, t * 1.7)
      const fwdT = clamp((t - 0.35) / 0.65, 0, 1)
      const tx = g.mantleFromX + (g.mantleToX - g.mantleFromX) * fwdT
      const ty = g.mantleFromY + (g.mantleToY + 0.15 - g.mantleFromY) * up
      const tz = g.mantleFromZ + (g.mantleToZ - g.mantleFromZ) * fwdT
      setBody(follow(tx - P.x), follow(ty - P.y), follow(tz - P.z), g.yaw)
      if (t >= 1) toGround()
    }

    if (g.mode === 'fallen') {
      // dead: each fall stops on its lying-down key (trip: face down, crumple: on the knees, tumble: sprawled)
      g.fallT = Math.min(g.dead ? DEAD_T[g.fallKind] : 1, g.fallT + dt / g.fallDur)
      // skid to a stop along the ground (or bounce back off a trunk)
      // a tumble keeps rolling down until you sprawl, then stops short
      const brake = g.fallKind === 2 ? (g.fallT < 0.6 ? 0.9 : 6) : 3
      g.fallVx = damp(g.fallVx, 0, brake, dt)
      g.fallVz = damp(g.fallVz, 0, brake, dt)
      // the rock / log you fell on only holds you while you're still on it
      if (g.fallGround > -Infinity && Math.hypot(P.x - g.fallX, P.z - g.fallZ) > 0.6) g.fallGround = -Infinity
      const gy = Math.max(hC, g.fallGround) + ROOT_TO_FEET
      setBody(g.fallVx, clamp(follow(gy - P.y, 0.5), -6, 2), g.fallVz, g.yaw)
      prompt = g.fallMsg
      if (g.dead) {
        // never gets up
      } else if (water - hC > SWIM_DEPTH) toCustom('swim')
      else if (g.fallT >= 1) toGround()
    }

    let crawl = 0
    if (g.mode === 'swim' && !(water - hC > SWIM_DEPTH - 0.2)) {
      // wade out where it gets shallow (or the lake ends: water = −Infinity) before any swim target is computed
      toGround()
    } else if (g.mode === 'swim') {
      // camera-relative strokes
      st.camera.getWorldDirection(camDir)
      const cl = Math.hypot(camDir.x, camDir.z) || 1
      const cx = camDir.x / cl
      const cz = camDir.z / cl
      // right = forward × up = (−cz, 0, cx)
      const ix = cx * upDown + cz * leftRight
      const iz = cz * upDown - cx * leftRight
      const il = Math.hypot(ix, iz)
      // the cold saps your strokes: weaker below 20 energy, barely moving at 0
      const weak = 0.3 + 0.7 * clamp(strength / 20, 0, 1)
      const swimSpeed = (input.run ? 1.7 : 1.1) * weak
      const tvx = il > 0 ? (ix / il) * swimSpeed : 0
      const tvz = il > 0 ? (iz / il) * swimSpeed : 0
      g.swimVx = damp(g.swimVx, tvx, 1.8, dt) // water: slow to start, glides to a stop
      g.swimVz = damp(g.swimVz, tvz, 1.8, dt)
      const sp = Math.hypot(g.swimVx, g.swimVz)
      crawl = clamp(sp / 0.7, 0, 1)
      const targetY = water - 0.15 * crawl - 0.75 * (1 - crawl)
      const vy = clamp(follow(targetY - P.y, 0.3), -3, 2) + Math.sin(time * 2) * 0.05
      if (sp > 0.1) g.yaw = damp(g.yaw, g.yaw + wrapAngle(Math.atan2(g.swimVx, g.swimVz) - g.yaw), 4, dt)
      // the current carries you along (strokes are relative to the water)
      setBody(g.swimVx + flowX, vy, g.swimVz + flowZ, g.yaw)
      run.coldLoss += rawDt * (COLD_SWIM + COLD_CURRENT * clamp(flowSpeed - 0.6, 0, 1))
      chilling = true
      g.coldTime += dt
      if (strength <= 0) prompt = 'Too cold! Get out of the water'
      else if (strength < 20) prompt = 'Freezing: your strokes weaken'
      else if (g.coldTime < 6) prompt = flowSpeed > 0.4 ? 'Cold water saps your energy  ·  stop swimming to drift with the current' : 'Cold water saps your energy'
      g.phase += sp > 0.1 ? (sp * dt) / 1.8 : dt * 0.4
      run.audio.speed = sp
      g.grip = Math.min(1, g.grip + dt * 0.1)
    }

    // ================= poses =================
    let kJoints = 45
    for (let i = 0; i < 2; i++) {
      pose.legZ[i] = 0
      pose.legY[i] = 0
      pose.armY[i] = 0
    }
    if (g.mode !== 'climb' && g.mode !== 'mantle') g.ikBlend = 0
    let hardDrop = 0 // set by groundGait on landing
    const runBlend0 = g.mode === 'ground' ? clamp((e.moveSpeed - 2.3) / 1.5, 0, 1) : 0
    if (g.mode === 'ground') {
      groundGait()
    } else if (g.mode === 'climb') {
      climbPose(g.climbPitch, g.swingPair < 0 ? 0 : (g.swingPair === 0 ? 1 : -1) * Math.sin(Math.PI * g.swingS), pose)
      g.ikBlend = Math.min(1, g.ikBlend + dt / 0.3)
      kJoints = 12 + 300 * g.ikBlend * g.ikBlend // ease in from the previous pose, then follow the IK exactly
    } else if (g.mode === 'mantle') {
      mantlePose(g.mantleT, pose)
      // hands planted on the edge: the drawn body stays low enough for them (shoulders ≤ ~0.5 m above),
      // then rises with the capsule once the knee comes up
      let drop = 0
      if (g.limbsReady) {
        const handY = (holds[1] + holds[4]) / 2
        drop = Math.min(0, handY + 0.5 - (P.y + 0.4)) * clamp((0.9 - g.mantleT) / 0.25, 0, 1)
      }
      g.bodyY = damp(g.bodyY, pose.bodyY + drop, 14, dt)
      kJoints = 16
    } else if (g.mode === 'fallen') {
      fallPose(g.fallT, g.fallKind, pose)
      g.bodyY = damp(g.bodyY, pose.bodyY, 12, dt)
      kJoints = 12
    } else {
      swimPose(g.phase, crawl, time, pose)
      g.bodyY = damp(g.bodyY, 0, 6, dt)
      kJoints = 10
    }

    function groundGait() {
      const fwd = e!.bodyZAxis
      const side = e!.bodyXAxis
      const vel = e!.currLinVel
      const speed = e!.moveSpeed
      const grounded = e!.isOnGround
      const hv = Math.hypot(vel.x, vel.z)
      let grade = 0
      if (hv > 0.15) {
        const ux = vel.x / hv
        const uz = vel.z / hv
        grade = (heightAt(terrain, P.x + ux, P.z + uz) - heightAt(terrain, P.x - ux, P.z - uz)) / 2
      }
      const pitch = (heightAt(terrain, P.x + fwd.x * 0.6, P.z + fwd.z * 0.6) - heightAt(terrain, P.x - fwd.x * 0.6, P.z - fwd.z * 0.6)) / 1.2
      const steepness = clamp((Math.abs(pitch) - 0.35) / 0.35, 0, 1)
      // 25–30° is still walked upright (leaning in); hands come down from ~35°, fully on all fours by ~42°,
      // where climbing proper takes over
      const scramble = clamp((pitch - 0.7) / 0.2, 0, 1)
      if (scramble > 0.6 && hv > 0.3 && !prompt) prompt = 'Scrambling up on all fours'
      // wading: water between the feet and the chest
      const wade = water > -Infinity ? clamp((water - feet) / 1.2, 0, 1) : 0

      // Tobler (slope) × water drag: brake against ecctrl's push
      // slope (slower uphill, faster downhill) × water drag, eased so bumps don't jerk.
      // ecctrl pushes each frame by Δv = accDeltaTime · slideFriction · (vmax − v); an extra impulse
      // −b·v with b = k·(1/f − 1) (k = that same gain) settles the speed at exactly f · vmax
      // (b < 0 is a push, for the faster descents).
      const hurtF = (hp <= 0 ? 0.55 : hurt ? 0.75 : 1) * (strength <= 0 ? 0.6 : 1) // limping; exhausted
      // thorny scrub: you can push through it, at a crawl
      const inScrub = scrubAt(P.x, P.z)
      if (inScrub && !prompt) prompt = 'Pushing through thorny scrub'
      // eased so bumps don't jerk, but slowing down is near instant: turning from a run downhill to uphill kept the
      // downhill boost a moment and pushed the player up the slope
      const slopeTarget = slopeSpeedFactor(grade) * (1 - 0.5 * wade) * hurtF * (inScrub ? SCRUB_SPEED : 1) * (1 - 0.2 * scramble)
      g.slopeF = damp(g.slopeF, slopeTarget, slopeTarget < g.slopeF ? 25 : 4, dt)
      if (wade > 0.15) {
        // cold feet, and the current pushes the deeper you stand in it
        run.coldLoss += rawDt * COLD_WADE * wade
        chilling = true
        if (flowSpeed > 0.05) {
          const push = wade * wade * 2.5 * dt * rb!.mass()
          vec.x = flowX * push
          vec.y = 0
          vec.z = flowZ * push
          rb!.applyImpulse(vec, true)
        }
      }
      if (grounded && hv > 0.2 && Math.abs(g.slopeF - 1) > 0.02) {
        const k = ACC_DELTA * e!.slideFriction
        // a push (b < 0) only while really going downhill
        const b = clamp(k * (1 / g.slopeF - 1), grade < -0.03 ? -0.08 : 0, 0.5) * rb!.mass()
        vec.x = -vel.x * b
        vec.y = 0
        vec.z = -vel.z * b
        rb!.applyImpulse(vec, true)
      }

      // air, landing, sliding
      const vy = e!.verticalSpeed
      const aboveGround = P.y - ROOT_TO_FEET - hC
      if (!grounded) {
        g.airTime += dt
        g.lastVy = Math.min(g.lastVy, vy)
      } else {
        if (g.airTime > 0.15) g.landing = Math.min(0.3, Math.max(0, -g.lastVy - 1.5) * 0.045)
        hardDrop = g.airTime > 0.15 ? g.fallFromY - P.y : 0
        g.airTime = 0
        g.lastVy = 0
      }
      // where a jump / fall starts: on the ground, or sliding slowly down a steep slope
      if (grounded || (aboveGround < 0.6 && e!.actualSlopeAngle > 0.7 && vy > -4)) g.fallFromY = P.y
      g.landing *= Math.exp(-dt * 7)
      const sliding = aboveGround < 0.6 && (e!.actualSlopeAngle > 0.7 || (!grounded && g.airTime > 0.1 && vy < 0 && vy > -6))
      const airborne = !grounded && !sliding && g.airTime > 0.08

      // gait driven by the distance covered
      const runBlend = clamp((speed - 2.3) / 1.5, 0, 1)
      const duty = 0.62 - 0.27 * runBlend
      const stride = strideLength(speed, grade) * (1 - 0.3 * wade)
      if (grounded) g.phase = (g.phase + (speed * dt) / stride) % 1
      const aud = run.audio
      aud.speed = speed
      aud.grounded = grounded
      aud.wade = wade
      const ground = groundAt(P.x, P.z)
      aud.rock = (grounded && e!.standPoint.y > hC + 0.2) || slopeAt(terrain, P.x, P.z) > 0.55 || ground === 1
      aud.litter = ground === 2
      g.amp = damp(g.amp, grounded ? clamp(speed / 0.5, 0, 1) : 0, 8, dt)
      const lift = (0.09 + 0.07 * runBlend + 0.04 * Math.max(0, grade) + 0.25 * wade) * g.amp
      const groundY = grounded ? e!.standPoint.y : hC

      let bodyTarget = -0.03 - 0.12 * steepness // knees never locked, lower on steep ground
      let squat = 0
      for (let i = 0; i < 2; i++) {
        const ph = (g.phase + i * 0.5) % 1
        footAlongCycle(ph, duty, stride, lift, foot)
        // running: the legs absorb the landing, lowest at mid-stance
        if (foot.stance) squat = Math.max(squat, Math.sin((Math.PI * ph) / duty))
        const fz = foot.z * g.amp
        const fx = i === 0 ? HIP_X : -HIP_X
        const wx = P.x + side.x * fx + fwd.x * fz
        const wz = P.z + side.z * fx + fwd.z * fz
        const ground = groundY + heightAt(terrain, wx, wz) - hC - P.y
        feetY[i] = ground + foot.lift
        feetZ[i] = fz
        feetSwing[i] = foot.swing
        bodyTarget = Math.min(bodyTarget, bodyDropFor(ground, fz))
      }
      bodyTarget -= RUN_SQUAT * runBlend * g.amp * squat
      bodyTarget = clamp(bodyTarget - g.landing - (sliding ? 0.28 : 0), -0.45, 0)
      g.bodyY = airborne ? damp(g.bodyY, 0, 6, dt) : damp(g.bodyY, bodyTarget, 18, dt)

      for (let i = 0; i < 2; i++) {
        if (airborne) {
          const rising = vy > 0.5
          pose.thigh[i] = i === 0 ? (rising ? -0.9 : -0.4) : rising ? -0.25 : 0.1
          pose.knee[i] = i === 0 ? (rising ? 1.4 : 0.5) : rising ? 0.9 : 0.35
          pose.ankle[i] = 0.2
        } else if (sliding) {
          pose.thigh[i] = i === 0 ? -0.75 : 0.25
          pose.knee[i] = i === 0 ? 0.55 : 1.3
          pose.ankle[i] = -0.3
        } else {
          const toe = feetSwing[i] > 0 ? 0.35 * Math.sin(Math.PI * feetSwing[i]) : 0
          solveLeg(HIP_Y + g.bodyY, feetY[i], feetZ[i], pitch, toe, leg)
          pose.thigh[i] = leg.thigh
          pose.knee[i] = leg.knee
          pose.ankle[i] = leg.ankle
          if (feetSwing[i] > 0) {
            // running swing: heel kicks up behind, then the knee drives forward
            const k = runBlend * g.amp * Math.sin(Math.PI * feetSwing[i])
            pose.knee[i] += RUN_HEEL_KICK * k * (1 - 0.5 * feetSwing[i])
            pose.thigh[i] -= RUN_KNEE_DRIVE * k * feetSwing[i]
          }
        }
      }
      kJoints = airborne || sliding ? 12 : 45

      // arms: counter-swing, pump when running, out for balance (steep ground, air, deep water)
      const balance = Math.max(steepness * 0.6, sliding ? 1 : 0, airborne ? 0.8 : 0, wade * 0.7)
      for (let i = 0; i < 2; i++) {
        const other = thighs[1 - i].current
        const t = other ? other.rotation.x * g.amp : 0 // > 0: the opposite leg is back, so this arm swings back
        // walking: loose arms, elbows barely bent
        const walkX = t * 0.75 + 0.05
        const walkFore = -(0.2 + 0.35 * Math.max(0, -t * 0.75))
        // running: swing from the shoulder, more back than forward, elbow ~80–92°, hands hip → lower chest
        // difference of the two thighs: centred on zero whatever their mean angle (so the pump is symmetric)
        const own = thighs[i].current
        const split = other && own ? (other.rotation.x - own.rotation.x) * 0.5 * g.amp : 0
        const sw = Math.tanh(split * RUN_ARM_SHARP) // −1 arm fully forward … +1 fully back
        const runX = RUN_ARM_MID + RUN_ARM_AMP * sw
        const runFore = -(RUN_ELBOW + 0.15 * Math.max(0, -sw) - 0.2 * Math.max(0, sw))
        pose.armX[i] = airborne ? -0.5 : sliding ? 0.5 : walkX + (runX - walkX) * runBlend
        pose.armZ[i] = (i === 0 ? 1 : -1) * (0.06 + 0.05 * runBlend + balance * (airborne ? 1.2 : 0.8))
        pose.fore[i] = walkFore + (runFore - walkFore) * runBlend
        // no upper-arm twist: with the elbow bent it swung the forearms across the chest (a boxer's guard)
        pose.armY[i] = 0
      }

      // body: lean into speed and slope, roll into turns, hip twist; scramble with hands on steep slopes
      const speedLean = 0.035 * speed + (RUN_LEAN - 0.035 * speed) * runBlend
      pose.lean = sliding ? -0.25 : airborne ? 0.1 : speedLean + 0.5 * clamp(grade, -0.4, 0.6)
      if (!airborne && !sliding) scrambleArms(g.phase, scramble, pose)
      g.roll = damp(g.roll, clamp(-e!.currAngVel.y * speed * 0.05, -0.25, 0.25), 6, dt)
      pose.bodyRoll = g.roll + (g.amp < 0.2 ? Math.sin(time * 0.8) * 0.015 : 0)
      pose.bodyYaw = Math.sin(g.phase * Math.PI * 2) * 0.1 * g.amp
      pose.bodyPitch = 0
      pose.torsoYaw = -Math.sin(g.phase * Math.PI * 2) * 0.16 * g.amp
      pose.bodyY = g.bodyY - (airborne || sliding ? 0 : 0.18 * scramble) // crouched low over the slope
      g.grip = Math.min(1, g.grip + dt * 0.3)
    }

    if (hardDrop > HARD_LANDING) {
      // hard landing (after FALL_HURT): −3 at 2.6 m, rising steeply (≈ −13 at 6 m, −29 at 8 m)
      const over = hardDrop - HARD_LANDING
      startFall(1, 4 + 1.2 * over * over, 0, 0, hardDrop > 8 ? 'A terrible fall. Something cracks as you hit the ground' : hardDrop > 4.5 ? 'You land hard and crumple' : 'You land badly and fall')
    }

    // ================= apply the pose =================
    // climbing: press the body against the surface (the collider capsule keeps the root ~1 m above a slab)
    if (g.mode === 'climb') {
      projectSurface(terrain, P.x, P.y, P.z, false)
      V.copy(Q).addScaledVector(QN, BODY_OFF_WALL)
      root.current.worldToLocal(V)
      g.bodyX = damp(g.bodyX, V.x, 6, dt)
      g.bodyY = damp(g.bodyY, V.y, 6, dt)
      g.bodyZ = damp(g.bodyZ, V.z, 6, dt)
    } else {
      g.bodyX = damp(g.bodyX, 0, 8, dt)
      g.bodyZ = damp(g.bodyZ, 0, 8, dt)
    }
    if (body.current) {
      body.current.position.set(g.bodyX, g.bodyY, g.bodyZ)
      // a roll is set as is (easing would lag a full turn behind); otherwise ease, taking the short way round
      // (a roll ends at 4π: back to 0 without spinning backwards)
      if (g.mode === 'fallen' && g.fallKind === 2) body.current.rotation.x = pose.bodyPitch
      else body.current.rotation.x = damp(pose.bodyPitch + wrapAngle(body.current.rotation.x - pose.bodyPitch), pose.bodyPitch, 6, dt)
      body.current.rotation.z = damp(body.current.rotation.z, pose.bodyRoll, 8, dt)
      body.current.rotation.y = damp(body.current.rotation.y, pose.bodyYaw, 8, dt)
    }
    g.lean = damp(g.lean, pose.lean, 6, dt)
    if (torso.current) {
      torso.current.rotation.x = g.lean
      torso.current.rotation.y = damp(torso.current.rotation.y, pose.torsoYaw, 8, dt)
    }
    // climbing: tip the head back to look up where you're going, not face-first into the wall.
    // On foot or swimming the head follows the camera: turns up to ±70°, looks up 25° / down 35°; when you look
    // back at the explorer's face, it turns back to the front (nobody turns their head 180°)
    if (head.current) {
      let yaw = 0
      let pitchH = 0
      if (g.mode === 'ground' || g.mode === 'swim') {
        const f = e!.bodyZAxis
        const rel = wrapAngle(Math.atan2(run.view.x, run.view.z) - Math.atan2(f.x, f.z))
        if (Math.abs(rel) < HEAD_TURN_BACK) yaw = clamp(rel, -HEAD_YAW_MAX, HEAD_YAW_MAX) - pose.torsoYaw
        const cp = st.camera.position
        const camPitch = Math.atan2(cp.y - (P.y + 0.6), Math.hypot(cp.x - P.x, cp.z - P.z)) // > 0: camera above
        pitchH = clamp((camPitch - 0.25) * 0.8, -0.45, 0.6) - g.lean * 0.6
      }
      const lookUp = g.mode === 'climb' ? 0.35 + 0.25 * climbSteep : g.mode === 'mantle' ? 0.2 : 0
      head.current.rotation.x = damp(head.current.rotation.x, pitchH - lookUp, 5, dt)
      head.current.rotation.y = damp(head.current.rotation.y, yaw, 5, dt)
    }
    // hands and feet on holds: climbing (all four), mantling (hands push on the edge for the first part)
    let kArm = g.mode === 'ground' ? 20 : kJoints
    let kArmZ = 8
    let kFore = 14
    const handsIk = g.mode === 'mantle' && g.limbsReady && g.mantleT < MANTLE_HANDS_END
    if ((g.mode === 'climb' || handsIk) && body.current && torso.current) {
      climbLimbs(body.current, torso.current)
      if (handsIk) kArm = 12 + 300 * g.ikBlend * g.ikBlend
      kArmZ = kArm
      kFore = kArm
    }

    function climbLimbs(bodyG: THREE.Group, torsoG: THREE.Group) {
      bodyG.updateWorldMatrix(true, true)
      if (g.mode === 'climb') {
        // ideal hold of each limb: up the surface from the shoulder / down from the hip, a bit ahead when moving
        const sp = Math.hypot(g.vx, g.vy, g.vz)
        const lead = anyMove && sp > 0.05 ? HOLD_LEAD / sp : 0
        for (let l = 0; l < 4; l++) {
          const side = l % 2 === 0 ? 1 : -1
          if (l < 2) torsoG.localToWorld(V.set(side * SHOULDER_X, SHOULDER_Y, 0))
          else bodyG.localToWorld(V.set(side * HIP_X, HIP_Y, 0))
          roots[l * 3] = V.x
          roots[l * 3 + 1] = V.y
          roots[l * 3 + 2] = V.z
          V.addScaledVector(cU, l < 2 ? 0.38 : -0.42).addScaledVector(cL, side * (l < 2 ? 0.1 : 0.07))
          V.x += g.vx * lead
          V.y += g.vy * lead
          V.z += g.vz * lead
          projectSurface(terrain, V.x, V.y, V.z, true)
          const off = l < 2 ? HAND_R : 0 // hand centre off the surface; feet: the sole / toe contact point
          homes[l * 3] = Q.x + QN.x * off
          homes[l * 3 + 1] = Q.y + QN.y * off
          homes[l * 3 + 2] = Q.z + QN.z * off
        }
        let err0 = 0
        let err1 = 0
        let over0 = false
        let over1 = false
        for (let l = 0; l < 4; l++) {
          const o = l * 3
          const d = Math.hypot(holds[o] - homes[o], holds[o + 1] - homes[o + 1], holds[o + 2] - homes[o + 2])
          // a supporting limb close to full stretch must move on, however near its ideal hold it still is
          const r = Math.hypot(holds[o] - roots[o], holds[o + 1] - roots[o + 1], holds[o + 2] - roots[o + 2])
          const over = d > 0.08 && r > 0.9 * (l < 2 ? UPPER_ARM + FOREARM : THIGH + ANKLE_Y + BOOT_SOLE)
          if (l === 0 || l === 3) {
            err0 = Math.max(err0, d)
            over0 = over0 || over
          } else {
            err1 = Math.max(err1, d)
            over1 = over1 || over
          }
        }
        if (!g.limbsReady || Math.max(err0, err1) > 1.2) {
          holds.set(homes) // just started (or teleported): grab where the limbs fall
          g.limbsReady = true
          g.swingPair = -1
        } else if (g.swingPair < 0) {
          const thr = anyMove ? HOLD_STEP : HOLD_STEP + 0.12 // at rest, only fix a really awkward hold
          const e0 = over0 ? 99 : err0
          const e1 = over1 ? 99 : err1
          const p = e0 > thr && (e0 >= e1 || g.lastPair === 1) ? 0 : e1 > thr ? 1 : -1
          if (p >= 0) {
            g.swingPair = p
            g.swingS = 0
            swingFrom.set(holds)
          }
        }
        if (g.swingPair >= 0) {
          // the reaching pair lifts off, arcs to its new hold (tracked as the body moves) and plants;
          // it hurries when the supporting pair is running out of reach
          const hurry = (g.swingPair === 0 ? over1 : over0) ? 2.5 : 1
          g.swingS = Math.min(1, g.swingS + (dt * hurry) / (input.run ? 0.28 : 0.38))
          const t = g.swingS
          const e = t * t * (3 - 2 * t)
          const lift = 0.1 * Math.sin(Math.PI * t)
          for (let l = 0; l < 4; l++) {
            if ((l === 0 || l === 3 ? 0 : 1) !== g.swingPair) continue
            for (let c = 0; c < 3; c++) {
              const o = l * 3 + c
              holds[o] = swingFrom[o] + (homes[o] - swingFrom[o]) * e + (c === 0 ? cN.x : c === 1 ? cN.y : cN.z) * lift
            }
          }
          if (t >= 1) {
            g.lastPair = g.swingPair
            g.swingPair = -1
          }
        }
      }
      // boot orientation on the hold: slab → sole flat on the slope, toes up it; wall → foot level, toe on the face
      const wall = surf.cylinder ? 1 : clamp((Math.PI / 2 - g.climbPitch / 0.9 - 0.9) / 0.5, 0, 1)
      const nh = Math.hypot(cN.x, cN.z) || 1
      FF.set(cU.x * (1 - wall) - (cN.x / nh) * wall, cU.y * (1 - wall), cU.z * (1 - wall) - (cN.z / nh) * wall).normalize()
      FN.set(cN.x * (1 - wall), cN.y * (1 - wall) + wall, cN.z * (1 - wall)).normalize()
      const contactZ = BOOT_MID + (BOOT_TOE - BOOT_MID) * wall
      // two-bone IK onto the holds (each target brought into its limb's parent frame)
      for (let l = 0; l < 4; l++) {
        if (handsIk && l >= 2) break
        const i = l % 2
        const side = i === 0 ? 1 : -1
        V.set(holds[l * 3], holds[l * 3 + 1], holds[l * 3 + 2])
        if (l < 2) {
          torsoG.worldToLocal(V)
          solveLimb(V.x - side * SHOULDER_X, V.y - SHOULDER_Y, V.z, UPPER_ARM, FOREARM, -1, side * 0.7, -0.4, -0.6, limb)
          pose.armX[i] = limb.x
          pose.armY[i] = limb.y
          pose.armZ[i] = limb.z
          pose.fore[i] = limb.bend
        } else {
          // the ankle pivot sits above and behind the contact point by the boot's offset
          V.addScaledVector(FN, BOOT_SOLE).addScaledVector(FF, -contactZ)
          W.copy(V).add(FF)
          bodyG.worldToLocal(V)
          bodyG.worldToLocal(W)
          solveLimb(V.x - side * HIP_X, V.y - HIP_Y, V.z, THIGH, ANKLE_Y, 1, side * 0.3, 0, 1, limb)
          pose.thigh[i] = limb.x
          pose.legY[i] = limb.y
          pose.legZ[i] = limb.z
          pose.knee[i] = limb.bend
          // boot forward in the shin's frame → ankle angle (positive tips the toe down)
          const fx = W.x - V.x
          const fy = W.y - V.y
          const fz = W.z - V.z
          const ty = limb.yx * fx + limb.yy * fy + limb.yz * fz
          const tz = limb.zx * fx + limb.zy * fy + limb.zz * fz
          const cb = Math.cos(limb.bend)
          const sb = Math.sin(limb.bend)
          pose.ankle[i] = clamp(Math.atan2(-(ty * cb + tz * sb), -ty * sb + tz * cb), -1.2, 1.2)
        }
      }
    }

    for (let i = 0; i < 2; i++) {
      const th = thighs[i].current
      const sh = shins[i].current
      const an = ankles[i].current
      const a = arms[i].current
      const f = fores[i].current
      if (th) {
        th.rotation.x = ease(th.rotation.x, pose.thigh[i], kJoints, dt)
        th.rotation.y = ease(th.rotation.y, pose.legY[i], kJoints, dt)
        th.rotation.z = ease(th.rotation.z, pose.legZ[i], kJoints, dt)
      }
      if (sh) sh.rotation.x = ease(sh.rotation.x, pose.knee[i], kJoints, dt)
      if (an) an.rotation.x = ease(an.rotation.x, pose.ankle[i], kJoints, dt)
      if (a) {
        a.rotation.x = ease(a.rotation.x, pose.armX[i], kArm, dt)
        a.rotation.y = ease(a.rotation.y, pose.armY[i], kArmZ, dt)
        a.rotation.z = ease(a.rotation.z, pose.armZ[i], kArmZ, dt)
      }
      if (f) f.rotation.x = ease(f.rotation.x, pose.fore[i], kFore, dt)
    }
    // breathing: faster and deeper after running, climbing or swimming
    const effort = g.mode === 'ground' ? (runBlend0 > 0.5 ? 0.12 : -0.04) : g.mode === 'swim' ? 0.05 : 0.07
    g.exertion = clamp(g.exertion + dt * effort, 0, 1)
    g.breath += dt * Math.PI * 2 * (0.28 + 0.6 * g.exertion)
    if (torso.current) {
      const chest = 1 + Math.sin(g.breath) * (0.008 + 0.025 * g.exertion)
      torso.current.scale.set(chest, 1 + (chest - 1) * 0.5, chest)
    }
    // flutters back, never forward into the pack
    if (scarfTail.current) scarfTail.current.rotation.x = Math.max(0.08, clamp(g.amp, 0, 1) * 0.7 + Math.sin(time * 6 + g.phase * 6) * 0.12 * (0.3 + g.amp))

    // ================= HUD (direct DOM, only when it changes) =================
    const h = hud.current
    if (g.msgTime > 0) {
      g.msgTime -= dt
      if (!prompt) prompt = g.fallMsg
    }
    if (debugLog) prompt = `[${g.mode}${g.mode === 'climb' ? ':' + g.climb : ''}] ${prompt}`
    if (h?.prompt && prompt !== g.prompt) {
      h.prompt.textContent = prompt
      g.prompt = prompt
    }
    // the on-screen E button shows only when E does something, labelled with what (every frame: never stale)
    run.canAct = prompt.startsWith('E ') ? (prompt.charCodeAt(3) === 99 ? 'climb' : 'look') : ''
    if (!chilling) g.coldTime = 0
    const warmthShown = chilling ? Math.round(clamp(strength / 100, 0, 1) * 100) / 100 : -1
    if (h?.warmth && warmthShown !== g.warmthShown) {
      if (h.warmthBox) h.warmthBox.style.opacity = warmthShown < 0 ? '0' : '1'
      h.warmth.style.transform = `scaleX(${Math.max(0, warmthShown)})`
      h.warmth.style.background = strength < 20 ? '#e05a3a' : '#9cc8e0'
      g.warmthShown = warmthShown
    }
    const gripShown = draining ? Math.round(g.grip * 50) / 50 : -1
    if (h?.grip && gripShown !== g.gripShown) {
      if (h.gripBox) h.gripBox.style.opacity = gripShown < 0 ? '0' : '1'
      h.grip.style.transform = `scaleX(${Math.max(0, gripShown)})`
      h.grip.style.background = g.grip < 0.25 ? '#e05a3a' : '#e8d9a0'
      g.gripShown = gripShown
    }

    // ================= camera =================
    cam.current?.moveTo(P.x, P.y + 0.6, P.z, true)
    // auto-follow: while you walk or swim without touching the mouse, the camera swings back behind the
    // explorer, smoothly, after a short pause (as in most third-person games), so the game plays on the keys
    // alone. Walking toward the camera doesn't spin it round; any mouse drag takes over for a moment.
    if (cam.current && (g.mode === 'ground' || g.mode === 'swim')) {
      const v = e.currLinVel
      const sp = Math.hypot(v.x, v.z)
      g.camFollow = sp > 0.6 && performance.now() - camTouched.current > CAM_FOLLOW_AFTER_DRAG ? Math.min(1, g.camFollow + dt / CAM_FOLLOW_DELAY) : 0
      if (g.camFollow >= 1) {
        const f = e.bodyZAxis
        const behind = Math.atan2(f.x, f.z) + Math.PI
        const delta = wrapAngle(behind - cam.current.azimuthAngle)
        if (Math.abs(delta) < CAM_FOLLOW_MAX_TURN) {
          const k = 1 - Math.exp(-dt * CAM_FOLLOW_RATE * clamp(sp / 3, 0.5, 1.5))
          cam.current.rotate(delta * k, 0, false)
        }
      }
    }
    const c = st.camera as THREE.PerspectiveCamera
    const tx = P.x
    const ty = P.y + 0.6
    const tz = P.z
    {
      // where the player is looking (horizontal), for clue discovery
      const vx = tx - c.position.x
      const vz = tz - c.position.z
      const vl = Math.hypot(vx, vz)
      if (vl > 1e-3) {
        run.view.x = vx / vl
        run.view.z = vz / vl
      }
      // and where the body faces: the walking direction, not the camera (on foot the body is what ecctrl turns)
      const bf = e.bodyZAxis
      const bl = Math.hypot(bf.x, bf.z)
      if (g.mode === 'ground' && bl > 1e-3) {
        run.facing.x = bf.x / bl
        run.facing.z = bf.z / bl
      } else if (g.mode !== 'ground') {
        run.facing.x = Math.sin(g.yaw)
        run.facing.z = Math.cos(g.yaw)
      }
    }
    const dx = c.position.x - tx
    const dy = c.position.y - ty
    const dz = c.position.z - tz
    const len2 = dx * dx + dz * dz
    let hit = 1
    const climbingTree = g.mode === 'climb' && g.climb === 'tree'
    const treeX = climbingTree ? climbables[g.target * CLIMB_STRIDE] : 0
    const treeZ = climbingTree ? climbables[g.target * CLIMB_STRIDE + 1] : 0
    if (len2 > 0.01) {
      for (let o = 0; o < occluders.length; o += 5) {
        const ox = occluders[o] - tx
        const oz = occluders[o + 1] - tz
        if (Math.abs(ox) > 25 || Math.abs(oz) > 25) continue
        if (climbingTree && Math.abs(occluders[o] - treeX) < 0.05 && Math.abs(occluders[o + 1] - treeZ) < 0.05) continue
        const r = occluders[o + 4]
        const t = clamp((ox * dx + oz * dz) / len2, 0, 1)
        const qx = dx * t - ox
        const qz = dz * t - oz
        const d2 = qx * qx + qz * qz
        if (d2 >= r * r) continue
        const tIn = t - Math.sqrt(r * r - d2) / Math.sqrt(len2)
        if (tIn <= 0.05 || tIn >= hit) continue
        const y = ty + dy * tIn
        if (y > occluders[o + 2] && y < occluders[o + 3]) hit = tIn
      }
    }
    // the terrain itself (ridges, rock walls) between the player and the camera
    for (let i = 1; i <= 8; i++) {
      const t = i / 8
      if (t >= hit) break
      if (ty + dy * t < heightAt(terrain, tx + dx * t, tz + dz * t) + 0.4) {
        hit = Math.max(0.05, t - 0.125)
        break
      }
    }
    g.camPull = hit < g.camPull ? hit : damp(g.camPull, hit, 2.5, dt)
    if (g.camPull < 0.999) {
      const kPull = Math.max(0.12, g.camPull - 0.04)
      c.position.set(tx + dx * kPull, ty + dy * kPull, tz + dz * kPull)
      c.lookAt(tx, ty, tz)
    }
    // above the ground, and above the water surface
    const camFloor = Math.max(heightAt(terrain, c.position.x, c.position.z) + 0.8, waterAt(c.position.x, c.position.z) + 0.35)
    if (c.position.y < camFloor) {
      c.position.y = camFloor
      c.lookAt(tx, ty, tz)
    }
    // his binoculars (B held): a narrow view
    const fov = runStore.getState().zoom ? 12 : BASE_FOV + 7 * runBlend0 * g.amp
    if (Math.abs(c.fov - fov) > 0.01) {
      c.fov = damp(c.fov, fov, 3, dt)
      c.updateProjectionMatrix()
    }
  })

  return (
    <>
      <Ecctrl
        ref={ecctrl}
        enable={ecctrlOn}
        position={spawn}
        enabledRotations={[false, true, false]}
        slopeMaxAngle={Math.atan(CLIMB_MIN_SLOPE)}
        capsuleHalfHeight={0.5}
        capsuleRadius={0.3}
        maxWalkVel={WALK_VEL}
        maxRunVel={RUN_VEL}
        jumpVel={4.2}
        enableToggleRun={false}
        accDeltaTime={ACC_DELTA}
        decDeltaTime={0.2}
      >
        {/* feet at -1.0 (capsule bottom -0.8, float height 0.2) */}
        <group ref={root}>
          {USE_CHARACTER_MODEL && (
            <Suspense fallback={null}>
              <CharacterModel state={s} procedural={body} />
            </Suspense>
          )}
          <group ref={body}>
            <Leg x={HIP_X} thigh={thighs[0]} shin={shins[0]} ankle={ankles[0]} />
            <Leg x={-HIP_X} thigh={thighs[1]} shin={shins[1]} ankle={ankles[1]} />
            <group ref={torso} position={[0, -0.1, 0]}>
              <Part pos={[0, 0.25, 0]} color={JACKET}>
                <capsuleGeometry args={[0.17, 0.35, 2, 7]} />
              </Part>
              <Part pos={[0, 0.5, 0]} color={SKIN}>
                <cylinderGeometry args={[0.06, 0.07, 0.14, 6]} />
              </Part>
              {/* head + hat pivot at the neck */}
              <group ref={head} position={[0, 0.55, 0]}>
                <Part pos={[0, 0.13, 0]} color={SKIN}>
                  <icosahedronGeometry args={[0.13, 1]} />
                </Part>
                <Part pos={[0, 0.22, 0]} color={HAT}>
                  <cylinderGeometry args={[0.3, 0.3, 0.025, 8]} />
                </Part>
                <Part pos={[0, 0.28, 0]} color={HAT}>
                  <cylinderGeometry args={[0.12, 0.15, 0.13, 8]} />
                </Part>
              </group>
              <Part pos={[0, 0.58, 0]} color={SCARF} rot={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.15, 0.05, 4, 8]} />
              </Part>
              {/* the scarf's end goes over the bedroll and hangs behind the pack (it swung through the pack) */}
              <Part pos={[0, 0.605, -0.265]} color={SCARF}>
                <boxGeometry args={[0.09, 0.03, 0.2]} />
              </Part>
              <group ref={scarfTail} position={[0, 0.6, -0.365]}>
                <Part pos={[0, -0.14, 0]} color={SCARF}>
                  <boxGeometry args={[0.09, 0.3, 0.03]} />
                </Part>
              </group>
              <Part pos={[0, 0.27, -0.25]} color={PACK}>
                <boxGeometry args={[0.32, 0.38, 0.17]} />
              </Part>
              <Part pos={[0, 0.52, -0.25]} color={HAT} rot={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.065, 0.065, 0.38, 7]} />
              </Part>
              <Arm x={0.25} upper={arms[0]} fore={fores[0]} />
              <Arm x={-0.25} upper={arms[1]} fore={fores[1]} />
            </group>
          </group>
        </group>
      </Ecctrl>
      <EcctrlCameraControls ref={cam} makeDefault smoothTime={0.12} minDistance={2.5} maxDistance={20} maxPolarAngle={Math.PI * 0.62} />
    </>
  )
}
