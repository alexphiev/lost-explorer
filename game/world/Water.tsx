'use client'

import { useCallback, useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { BufferAttribute, BufferGeometry, DoubleSide, IcosahedronGeometry, InstancedMesh, MeshBasicMaterial, MeshStandardNodeMaterial, Object3D, RingGeometry, Vector2, Vector3, Vector4 } from 'three/webgpu'
import {
  attribute,
  cameraViewMatrix,
  color,
  cos,
  dot,
  exp,
  float,
  Fn,
  fract,
  If,
  Loop,
  max,
  mix,
  mx_noise_float,
  normalView,
  normalize,
  modelWorldMatrix,
  positionGeometry,
  positionLocal,
  positionViewDirection,
  reflect,
  sin,
  smoothstep,
  time,
  uniform,
  uniformArray,
  vec2,
  vec3,
  vec4,
} from 'three/tsl'
import type { HeightField } from '@/game/core/terrain'
import type { Terrain } from '@/game/core/terrain'
import { heightAt } from '@/game/core/terrain'
import { RIBBON_MARGIN } from '@/game/core/rivers'
import { runStore } from '@/game/state/run'
import { HAZE_COOL_COLOR, SUN_DIR } from './Daylight'

export function waterLevelAt(field: HeightField, tile: Terrain, localX: number, localZ: number): number {
  return field.water(localX + tile.centerX, localZ + tile.centerZ)
}

/** Shared by every water surface: where the player is in the water, and how hard they stir it (0..1). */
const wakeAt = uniform(new Vector3(0, -1000, 0))
/** 0..1: the player is in the water */
const wakeStrength = uniform(0)
/** unit direction the player moves in, and 0..1 how fast */
const wakeDir = uniform(new Vector2(0, 1))
const wakeSpeed = uniform(0)

/**
 * Rings left on the water (steps while wading, swim strokes, falling in, standing still): each [x, z, start time,
 * strength], in a fixed ring buffer. They stay where they were made and spread and fade on their own, so you leave a
 * trail. `rippleNow` is the water's own clock (the one the starts are written with).
 */
const RIPPLES = 16
const RIPPLE_SPEED = 1.4 // m/s the ring front spreads
const RIPPLE_LIFE = 2.8 // s
const rippleList = Array.from({ length: RIPPLES }, () => new Vector4(0, 0, -100, 0))
const ripples = uniformArray(rippleList, 'vec4')
type V4 = ReturnType<typeof vec4>
const rippleNow = uniform(0)

/** splash droplets */
const DROPS = 18
const DROP_GEO = new IcosahedronGeometry(0.035, 0)
const DROP_MAT = new MeshBasicMaterial({ color: '#e8f5fb' })
const DUMMY = new Object3D()

/** the sun (Daylight) and the sky colour the water reflects at grazing angles */
const sunDir = uniform(SUN_DIR)
const skyTint = uniform(HAZE_COOL_COLOR)

/** the type of a world xz node (as the materials build it) */
const worldXZ = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xz

/** Height and slope (x, z) of all the live rings at a world point (xz). */
const rippleField = Fn(([pos]: [typeof worldXZ]) => {
  const h = float(0).toVar()
  const gx = float(0).toVar()
  const gz = float(0).toVar()
  Loop(RIPPLES, ({ i }) => {
    const r = ripples.element(i) as unknown as V4
    const age = rippleNow.sub(r.z)
    // a dead or empty slot costs nothing (and a calm lake, with no live ring at all, costs just this test ×16)
    If(age.greaterThanEqual(0).and(age.lessThan(RIPPLE_LIFE)), () => {
      const live = float(1).sub(smoothstep(RIPPLE_LIFE * 0.4, RIPPLE_LIFE, age))
      const off = pos.sub(r.xy)
      const d = off.length().add(0.001)
      const x = d.sub(age.mul(RIPPLE_SPEED))
      // a band of 2–3 wavelets at the front, weaker as it spreads
      const env = exp(x.mul(x).mul(-2.5)).mul(live).mul(r.w).div(age.mul(RIPPLE_SPEED).mul(0.7).add(1))
      h.addAssign(sin(x.mul(8)).mul(env))
      const dw = cos(x.mul(8)).mul(env)
      gx.addAssign(off.x.div(d).mul(dw))
      gz.addAssign(off.y.div(d).mul(dw))
    })
  })
  return vec3(h, gx, gz)
})

/**
 * Still water (lakes, ponds) or, with `flowing`, streams: deep blue, rolling waves, ripples that run with the current
 * (two-phase flow: the pattern is advected along the flow twice, half a cycle apart, and cross-faded, so it never
 * stretches), foam streaks where it runs fast, the sky's colour at grazing angles, sun glints, the player's wake and
 * the rings they leave. `up` = the local axis that points up (lakes are discs lying in their XY plane).
 */
function makeWaterMaterial(flowing: boolean, up: 'y' | 'z') {
  const m = new MeshStandardNodeMaterial()
  m.transparent = true
  m.depthWrite = false
  m.side = DoubleSide
  m.roughness = 0.25
  m.metalness = 0

  const t = time
  const current = flowing ? attribute('flow', 'vec2') : null
  // world position of the undisplaced vertex (positionWorld would loop back through positionNode)
  const world = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xz
  const speed = current ? current.length() : float(0)

  // two-phase flow: q0 and q1 are the point carried back along the current by phase × PERIOD; each phase resets in
  // turn while its weight is zero. A per-place phase offset keeps the river from pulsing all at once
  const PERIOD = 3
  const ph0 = current ? fract(t.div(PERIOD).add(mx_noise_float(world.mul(0.04)).mul(0.5))) : float(0)
  const ph1 = fract(ph0.add(0.5))
  const w1 = current ? ph0.mul(2).sub(1).abs() : float(0) // weight of layer 1: 1 when layer 0 resets
  const q0 = current ? world.sub(current.mul(ph0.mul(PERIOD))) : world
  const q1 = current ? world.sub(current.mul(ph1.mul(PERIOD))).add(vec2(17.3, 9.1)) : world

  // rolling waves: two crossing swells + noise, choppier on running water
  const swellAt = (q: typeof world) =>
    sin(q.x.mul(0.22).add(q.y.mul(0.13)).add(t.mul(1.1)))
      .mul(0.5)
      .add(sin(q.y.mul(0.31).sub(q.x.mul(0.07)).sub(t.mul(1.4))).mul(0.35))
      .add(mx_noise_float(vec3(q.x.mul(0.18), q.y.mul(0.18), t.mul(0.35))).mul(0.4))
  const swell = current ? mix(swellAt(q0), swellAt(q1), w1) : swellAt(world)
  const amp = speed.mul(0.05).add(0.06)

  // the player's wake. Moving: a V trailing behind (two arms at ~20°, like any swimmer or boat) with small
  // transverse ripples inside it. Always: a few small ripples and a little foam right around the body.
  const off = world.sub(wakeAt.xz)
  const d = off.length().add(0.001)
  const along = dot(off, wakeDir).negate() // > 0 behind the swimmer
  const across = off.x.mul(wakeDir.y).sub(off.y.mul(wakeDir.x)).abs()
  const trail = smoothstep(0, 0.8, along).mul(exp(along.mul(-0.22))).mul(wakeSpeed).mul(wakeStrength)
  const arm = smoothstep(0.28, 0, across.sub(along.mul(0.36)).abs()).mul(trail)
  const inside = smoothstep(0.2, -0.2, across.sub(along.mul(0.36)))
  const trans = sin(along.mul(3.5).sub(t.mul(6))).mul(inside).mul(trail)
  const ripple = sin(d.mul(5).sub(t.mul(4))).mul(smoothstep(2.5, 0.4, d)).mul(wakeStrength)
  const height = swell.mul(amp).add(arm.mul(0.04)).add(trans.mul(0.025)).add(ripple.mul(0.015))
  m.positionNode = up === 'y' ? positionLocal.add(vec3(0, height, 0)) : positionLocal.add(vec3(0, 0, height))

  // slopes of the waves for lighting
  const slopeAt = (q: typeof world) =>
    vec2(
      cos(q.x.mul(0.22).add(q.y.mul(0.13)).add(t.mul(1.1))).mul(0.11).add(sin(q.y.mul(0.9).add(q.x.mul(0.4)).sub(t.mul(1.3))).mul(0.25)),
      cos(q.y.mul(0.31).sub(q.x.mul(0.07)).sub(t.mul(1.4))).mul(0.11).add(sin(q.x.mul(1.1).sub(q.y.mul(0.5)).add(t.mul(1.1))).mul(0.25)),
    )
  const waves = current ? mix(slopeAt(q0), slopeAt(q1), w1) : slopeAt(world)
  // the rings left behind (fragment only: they are finer than the mesh)
  const rings = rippleField(world)
  const tilt = waves
    .mul(speed.mul(0.25).add(0.35))
    .add(off.div(d).mul(cos(d.mul(5).sub(t.mul(4))).mul(smoothstep(2.5, 0.4, d)).mul(wakeStrength).mul(0.25)))
    .add(wakeDir.mul(cos(along.mul(3.5).sub(t.mul(6))).mul(inside).mul(trail).mul(0.35)))
    .add(rings.yz.mul(0.9))
  const perturbed = normalize(normalView.add(vec3(tilt.x, 0, tilt.y).mul(0.35)))
  m.normalNode = perturbed

  // colour by depth: turquoise in the shallows, clear blue deeper; the sky's colour at grazing angles, light crests.
  // Lit partly by itself (emissive): without an environment map a PBR surface goes near black in the shade.
  const depth = attribute('depth', 'float')
  const fres = float(1).sub(dot(normalView, positionViewDirection).abs()).clamp(0, 1)
  const deepness = smoothstep(0.15, 2.5, depth)
  const body = mix(color(0x5cc0cf), color(0x1f6fa8), deepness)
  let col = mix(body, color(0xb4dcf0), fres.pow(2.5).mul(0.45))
  col = mix(col, skyTint, fres.pow(3).mul(0.35))
  col = mix(col, color(0x8fd0e6), smoothstep(0.5, 1, swell).mul(0.3))
  // the wake: faint white on the V arms, a little foam where the body breaks the surface, and on the rings' crests
  const churn = smoothstep(0.8, 0.3, d).mul(wakeStrength).mul(wakeSpeed.mul(0.6).add(0.4))
  const ringFoam = smoothstep(0.25, 0.6, rings.x)
  col = mix(col, color(0xeef7fa), arm.mul(0.3).add(churn.mul(0.35)).add(ringFoam.mul(0.4)).clamp(0, 1))
  // soft shoreline: fade out where the water gets thin instead of a jagged cut by the terrain
  const shore = smoothstep(0.02, 0.4, depth)
  let alpha = mix(float(0.82), float(0.95), deepness).add(fres.mul(0.05))
  if (current) {
    // white water where the stream runs fast: streaks drawn out along the current (the noise is squashed across it)
    const dir = current.div(speed.add(0.001))
    const foamAt = (q: typeof world) => {
      const a = dot(q, dir)
      const b = q.x.mul(dir.y).sub(q.y.mul(dir.x))
      return mx_noise_float(vec3(a.mul(0.25), b.mul(0.9), t.mul(0.5)))
    }
    const n = mix(foamAt(q0), foamAt(q1), w1)
    const foam = smoothstep(0.15, 0.55, n).mul(speed.sub(0.5).clamp(0, 1))
    col = mix(col, color(0xeef5f4), foam.mul(0.75))
    alpha = alpha.add(foam.mul(0.1))
  }
  // the sun on the water: sharp glints that twinkle on the moving surface, by day
  const sunView = cameraViewMatrix.mul(vec4(sunDir, 0)).xyz.normalize()
  const mirror = reflect(positionViewDirection.negate(), perturbed) // the glints dance on the waves, wake and rings
  const sparkle = smoothstep(0.55, 0.85, mx_noise_float(vec3(world.x.mul(2.5), world.y.mul(2.5), t.mul(1.5))))
  const glint = max(dot(mirror, sunView), 0).pow(220).mul(sparkle.mul(0.7).add(0.3)).mul(smoothstep(0.0, 0.12, sunDir.y))
  m.colorNode = col
  m.emissiveNode = col.mul(0.35).add(vec3(1, 0.95, 0.85).mul(glint.mul(2.5)))
  m.opacityNode = alpha.add(arm.mul(0.05)).add(ringFoam.mul(0.05)).add(glint).mul(shore).clamp(0, 1)
  return m
}

/** Water ribbons along the streams and rivers of the tile (local coordinates), cut every few metres so the waves can roll. */
function buildStreams(field: HeightField, tile: Terrain) {
  const half = tile.size / 2
  const pos: number[] = []
  const flow: number[] = []
  const depth: number[] = []
  const idx: number[] = []
  const ACROSS = 6 // vertices across the ribbon − 1
  for (const r of field.rivers.near(tile.centerX, tile.centerZ, half + 50)) {
    let prev = -1 // first vertex index of the previous node's row, −1 at the start of a run
    const inLake = Array.from({ length: r.n }, (_, i) => field.lake(r.x[i], r.z[i]) > -Infinity)
    for (let i = 0; i < r.n; i++) {
      const x = r.x[i] - tile.centerX
      const z = r.z[i] - tile.centerZ
      // inside a lake the ribbon is hidden under its surface: keep the first node in, so the stream reaches the shore
      const drowned = inLake[i] && !(i > 0 && !inLake[i - 1]) && !(i < r.n - 1 && !inLake[i + 1])
      if (!r.wet[i] || drowned || Math.abs(x) > half || Math.abs(z) > half) {
        prev = -1
        continue
      }
      const w = r.halfW[i] + RIBBON_MARGIN
      const px = -r.dz[i] * w
      const pz = r.dx[i] * w
      const v = pos.length / 3
      const y = r.level[i] + 0.03
      const fx = r.dx[i] * r.speed[i]
      const fz = r.dz[i] * r.speed[i]
      for (let k = 0; k <= ACROSS; k++) {
        const s = 1 - (2 * k) / ACROSS
        pos.push(x + px * s, y, z + pz * s)
        flow.push(fx, fz)
        depth.push(r.level[i] - heightAt(tile, x + px * s, z + pz * s))
      }
      if (prev >= 0) for (let k = 0; k < ACROSS; k++) idx.push(prev + k, prev + k + 1, v + k, prev + k + 1, v + k + 1, v + k)
      prev = v
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('flow', new BufferAttribute(new Float32Array(flow), 2))
  g.setAttribute('depth', new BufferAttribute(new Float32Array(depth), 1))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3))
  g.setIndex(idx)
  return g
}

export default function Water({ field, tile }: { field: HeightField; tile: Terrain }) {
  const still = useMemo(() => makeWaterMaterial(false, 'z'), [])
  const running = useMemo(() => makeWaterMaterial(true, 'y'), [])
  const lakes = useMemo(
    () =>
      field
        .lakesNear(tile.centerX, tile.centerZ, tile.size * 0.75)
        // only lakes on this terrain: those beyond its edge floated in the haze over nothing
        .filter((l) => Math.abs(l.x - tile.centerX) < tile.size / 2 && Math.abs(l.z - tile.centerZ) < tile.size / 2)
        .map((l) => {
        // rings of vertices so the swell can move the surface; depth per vertex for the colour and the soft shore
        const geo = new RingGeometry(0, l.radius + 1.5, 64, Math.max(8, Math.round(l.radius / 4)))
        const pos = geo.getAttribute('position')
        const depth = new Float32Array(pos.count)
        const lx = l.x - tile.centerX
        const lz = l.z - tile.centerZ
        // the disc lies in XY and is turned flat (−90° about X): local y → world −z
        for (let i = 0; i < pos.count; i++) depth[i] = l.level - heightAt(tile, lx + pos.getX(i), lz - pos.getY(i))
        geo.setAttribute('depth', new BufferAttribute(depth, 1))
        return { l, geo }
      }),
    [field, tile],
  )
  useEffect(() => () => lakes.forEach((k) => k.geo.dispose()), [lakes])
  const streams = useMemo(() => buildStreams(field, tile), [field, tile])
  const last = useMemo(() => ({ x: 0, z: 0, y: 0, stir: 0, speed: 0, dx: 0, dz: 1, phase: 0, inWater: false, clock: 0, idle: 0, next: 0, drop: 0, first: true }), [])
  // the rings are shared by the water materials (one Water per scene): start clean on mount, so a remount never
  // replays old ones, and leave nothing behind
  useEffect(() => {
    for (const r of rippleList) r.set(0, 0, -100, 0)
    rippleNow.value = 0
    return () => {
      for (const r of rippleList) r.set(0, 0, -100, 0)
    }
  }, [])
  // a ring on the water at (x, z): written over the oldest one
  const ring = useCallback(
    (x: number, z: number, strength: number) => {
      rippleList[last.next].set(x, z, last.clock, strength)
      last.next = (last.next + 1) % RIPPLES
    },
    [last],
  )
  // splash droplets: one instanced mesh, a short ballistic flight each
  const drops = useMemo(() => {
    const mesh = new InstancedMesh(DROP_GEO, DROP_MAT, DROPS)
    mesh.frustumCulled = false
    mesh.count = DROPS
    const state = Array.from({ length: DROPS }, () => ({ x: 0, y: -1000, z: 0, vx: 0, vy: 0, vz: 0, life: 0 }))
    // parked: an instanced mesh starts with identity matrices (every droplet at the origin)
    DUMMY.position.set(0, -1000, 0)
    DUMMY.scale.setScalar(0)
    DUMMY.updateMatrix()
    for (let k = 0; k < DROPS; k++) mesh.setMatrixAt(k, DUMMY.matrix)
    return { mesh, state }
  }, [])
  useEffect(() => () => drops.mesh.dispose(), [drops])
  const splash = useCallback(
    (x: number, y: number, z: number, strength: number) => {
      const n = Math.round(DROPS * Math.min(1, strength))
      // a ring buffer like the rings: a new splash takes over the oldest droplets
      for (let used = 0; used < n; used++) {
        const d = drops.state[last.drop]
        last.drop = (last.drop + 1) % DROPS
        const a = Math.random() * Math.PI * 2
        const out = 0.6 + Math.random() * 1.6
        d.x = x
        d.y = y
        d.z = z
        d.vx = Math.cos(a) * out
        d.vz = Math.sin(a) * out
        d.vy = (2 + Math.random() * 2.5) * Math.min(1.2, strength)
        d.life = 0.6 + Math.random() * 0.4
      }
    },
    [drops],
  )
  useEffect(
    () => () => {
      streams.dispose()
    },
    [streams],
  )
  useEffect(
    () => () => {
      still.dispose()
      running.dispose()
    },
    [still, running],
  )

  // the wake follows the player while they are in the water, stronger the faster they move; steps, strokes and
  // falling in leave rings where they happen
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    last.clock += dt
    rippleNow.value = last.clock
    const st = runStore.getState()
    const p = st.playerPosition
    const level = field.water(p.x + tile.centerX, p.z + tile.centerZ)
    const ground = heightAt(tile, p.x, p.z)
    const inWater = level > ground + 0.05 && p.y - 1 < level
    // falling or jumping in: a big ring and a splash, more the faster you came down
    // (the first frame only reads the state: no splash for starting in the water)
    if (last.first) {
      last.first = false
      last.y = p.y
      last.inWater = inWater
      last.x = p.x
      last.z = p.z
    }
    const vy = dt > 0 ? (p.y - last.y) / dt : 0
    last.y = p.y
    if (inWater && !last.inWater) {
      const hit = Math.min(1.4, 0.5 + Math.max(0, -vy) * 0.15)
      ring(p.x, p.z, hit)
      splash(p.x, level, p.z, hit)
    }
    last.inWater = inWater
    // a ring at each step while wading and each swim stroke (half a gait cycle), and a small one now and then
    // when standing still in the water
    const a = st.audio
    const crossed = (last.phase < 0.5 && a.phase >= 0.5) || a.phase < last.phase - 0.3
    last.phase = a.phase
    if (inWater) {
      if (crossed && a.mode === 2) ring(p.x, p.z, 0.7)
      else if (crossed && a.mode === 0 && a.speed > 0.4) ring(p.x, p.z, 0.35 + Math.min(0.4, a.speed * 0.1))
      // standing still: a small ring every ~2 s (the timer only runs while still, and starts over after moving)
      if (a.speed < 0.3) {
        last.idle += dt
        if (last.idle > 1.8) {
          ring(p.x, p.z, 0.2)
          last.idle = 0
        }
      } else last.idle = 0
    } else last.idle = 0
    // droplets fly and fall back; nothing is recomputed or uploaded while none is in the air
    const o = DUMMY
    let any = false
    for (let k = 0; k < DROPS; k++) {
      const d = drops.state[k]
      if (d.life <= 0 && d.y < -500) continue // already parked
      any = true
      if (d.life > 0) {
        d.life -= dt
        d.vy -= 9.8 * dt
        d.x += d.vx * dt
        d.y += d.vy * dt
        d.z += d.vz * dt
      }
      const flying = d.life > 0
      if (!flying) d.y = -1000
      o.position.set(d.x, d.y, d.z)
      o.scale.setScalar(flying ? 0.5 + d.life : 0)
      o.updateMatrix()
      drops.mesh.setMatrixAt(k, o.matrix)
    }
    if (any) drops.mesh.instanceMatrix.needsUpdate = true
    const mx = p.x - last.x
    const mz = p.z - last.z
    const moved = dt > 0 ? Math.hypot(mx, mz) / dt : 0
    last.x = p.x
    last.z = p.z
    const k = Math.min(1, dt * 3)
    last.stir += ((inWater ? 1 : 0) - last.stir) * k
    last.speed += ((inWater ? Math.min(1, moved / 1.4) : 0) - last.speed) * k
    if (moved > 0.15) {
      // eased heading, so the V turns smoothly
      const l = Math.hypot(mx, mz)
      last.dx += (mx / l - last.dx) * k
      last.dz += (mz / l - last.dz) * k
      const n = Math.hypot(last.dx, last.dz) || 1
      wakeDir.value.set(last.dx / n, last.dz / n)
    }
    wakeStrength.value = last.stir
    wakeSpeed.value = last.speed
    if (inWater) wakeAt.value.set(p.x, level, p.z)
  })

  return (
    <>
      {lakes.map(({ l, geo }, i) => (
        <mesh
          key={i}
          geometry={geo}
          material={still}
          position={[l.x - tile.centerX, l.level, l.z - tile.centerZ]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        />
      ))}
      <mesh geometry={streams} material={running} receiveShadow />
      <primitive object={drops.mesh} />
    </>
  )
}
