'use client'
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { SpotLight, Vector3 } from 'three/webgpu'
import { KeyboardControls } from '@react-three/drei'
import { Physics } from '@react-three/rapier'
import { createRenderer } from '@/game/render/renderer'
import { useSettings } from '@/game/state/settings'
import { runStore } from '@/game/state/run'
import { useJourney } from '@/game/state/journey'
import { loadStory } from '@/game/state/save'
import { isTouchDevice } from '@/game/state/touch'
import TouchControls from '@/game/ui/TouchControls'
import { heightAt, sampleWorld } from '@/game/core/terrain'
import { buildEcoGrid, placeFlora } from '@/game/core/flora'
import type { Instance } from '@/game/core/placement'
import { anchorIn, placeScrub, placeBerries, placeDecor, placeGround, placeVillage, safeSpawn } from '@/game/core/placement'
import { BERRY_ENERGY, clueLine, DAY_START, formatHour, HURT, hoursUsed, limitHours, minutesLeft, NIGHT_COLD_PER_MIN, NIGHTFALL, RESERVE_HUNGER_PER_MIN, STARVING_PER_MIN } from '@/game/core/travel'

/** metres: within this of your camp you are "at camp" (rest, sleep, the fire's warmth) */
const CAMP_NEAR = 12
const DEATH_DELAY_MS = 3600
const cellKey = (cx: number, cz: number) => (cx + 2048) * 4096 + (cz + 2048)
const READ_NEAR = 2.2 // m: stand this close to a clue you found and its words show
import { trailMarks, type Point, type Valley } from '@/game/core/valley'
import type { WaterSample } from '@/game/core/rivers'
import { HAZE_COOL } from '@/game/render/tsl/atmosphere'
import Terrain from './Terrain'
import Animals from './Animals'
import Vegetation, { CON_DEAD, CON_DWARF, ROCK_SINK, ROCK_STONE, TREE_SINK, rockHalf, rockRadius } from './Vegetation'
import Player, { CLIMB_STRIDE, HAZARD_STRIDE, keyboardMap, type PlayerHud } from './Player'
import Water from './Water'
import SoundScape from './SoundScape'
import Daylight, { DaylightFog, SUN_DIR } from './Daylight'
import PostFX from './PostFX'
import Village from './Village'
import { placeTraces } from '@/game/core/traces'
import { BerryBushes, Traces, CampProp, ClueProp, GoalProp, GrMarks, RuinCamp, NorthStar, SummitTree, type GrMarkSpot } from './Landmarks'
import { campSpot, campVerdict } from '@/game/core/camp'
import Decor, { LOG_HALF, LOG_R } from './Decor'


const PX_PER_DEG = 2.4
const COMPASS_W = 320
const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']

/** Writes the camera heading into the compass strip every frame (no re-render, no allocation). */
function Heading({ target }: { target: React.RefObject<HTMLDivElement | null> }) {
  const fwd = useMemo(() => new Vector3(), [])
  useFrame(({ camera }) => {
    const el = target.current
    if (!el) return
    camera.getWorldDirection(fwd)
    const deg = ((Math.atan2(fwd.x, -fwd.z) * 180) / Math.PI + 360) % 360 // clockwise from north (−z)
    el.style.transform = `translateX(${COMPASS_W / 2 - (deg + 360) * PX_PER_DEG}px)`
  })
  return null
}

/**
 * First display: compile every material for the scene as it stands, then let a few frames settle (vegetation
 * chunks, the hill-shadow texture), and only then call `onReady`. Until then the scene is hidden under the
 * loading card, physics is paused and nothing is counted (no empty sky, no fall, no energy lost).
 */
function WarmUp({ onReady }: { onReady: () => void }) {
  const frames = useRef(0)
  const compiled = useRef(false)
  const since = useRef(performance.now())
  const done = useRef(false)
  const { gl, scene, camera } = useThree()
  useEffect(() => {
    let alive = true
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const r = gl as any
    Promise.resolve(r.compileAsync ? r.compileAsync(scene, camera) : null)
      .catch(() => null)
      .then(() => {
        if (alive) compiled.current = true
      })
    return () => {
      alive = false
    }
  }, [gl, scene, camera])
  useFrame(() => {
    if (done.current) return
    frames.current++
    if (compiled.current && frames.current > 30 && performance.now() - since.current > 900) {
      done.current = true
      onReady()
    }
  })
  return null
}

/**
 * Puts each GR mark between two posts on something by the trail: the nearest trunk or rock within 5 m (the mark
 * faces whoever comes along the trail), else a small painted stone at the trail's edge. Local coordinates.
 */
function paintGrMarks(terrain: ReturnType<typeof sampleWorld>, veg: { conifers: Instance[]; broadleaves: Instance[]; rocks: Instance[] }, marks: { x: number; z: number; toward: number; turn?: number }[]): GrMarkSpot[] {
  return marks.map((m) => ({ ...paintGrMark(terrain, veg, m), turn: m.turn }))
}
function paintGrMark(terrain: ReturnType<typeof sampleWorld>, veg: { conifers: Instance[]; broadleaves: Instance[]; rocks: Instance[] }, m: { x: number; z: number; toward: number }): GrMarkSpot {
  const x = m.x - terrain.centerX
  const z = m.z - terrain.centerZ
  const t = (m.toward * Math.PI) / 180
  // heading on the trail (x east, z south); the mark faces back toward the walker coming
  const hx = Math.sin(t)
  const hz = -Math.cos(t)
  let best: { it: Instance; d: number; rock: boolean } | null = null
  const look = (l: Instance[], rock: boolean) => {
    for (const it of l) {
      const dx = it.x - x
      const dz = it.z - z
      if (Math.abs(dx) > 5 || Math.abs(dz) > 5) continue
      if (rock ? it.sp === ROCK_STONE : it.sp === CON_DWARF) continue
      const d = Math.hypot(dx, dz)
      if (d < 5 && (!best || d < best.d)) best = { it, d, rock }
    }
  }
  look(veg.conifers, false)
  look(veg.broadleaves, false)
  look(veg.rocks, true)
  const b = best as { it: Instance; d: number; rock: boolean } | null
  if (!b) {
    // a painted stone at the trail's edge
    const sx = x - hz * 1.3
    const sz = z + hx * 1.3
    return { kind: 'stone' as const, x: sx, y: heightAt(terrain, sx, sz), z: sz, r: 0.32, h: 0.25, face: Math.atan2(-hx, -hz) }
  }
  const it = b.it
  // face: from the object toward the trail point, turned toward the incoming walker
  let fx = x - it.x - hx * 1.5
  let fz = z - it.z - hz * 1.5
  const fl = Math.hypot(fx, fz) || 1
  fx /= fl
  fz /= fl
  if (b.rock) {
    const half = rockHalf(it)
    return { kind: 'rock' as const, x: it.x, y: it.y - ROCK_SINK * it.scale, z: it.z, r: rockRadius(it) * 0.95, h: Math.max(0.25, half * 0.5), face: Math.atan2(fx, fz) }
  }
  return { kind: 'tree' as const, x: it.x, y: it.y, z: it.z, r: 0.28 * it.scale + 0.02, h: 1.5, face: Math.atan2(fx, fz) }
}

/** ?debug=1: the three.js scene, camera and renderer on window.__bearingThree (inspection from the console / tests). */
function DebugThree() {
  const { scene, camera, gl } = useThree()
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('debug') !== '1') return
    const w = window as unknown as { __bearingThree?: unknown }
    w.__bearingThree = { scene, camera, gl }
    return () => {
      delete w.__bearingThree
    }
  }, [scene, camera, gl])
  return null
}

/** Frame rate, frame time, draw calls and triangles, written into a DOM node twice a second (no re-render). */
function PerfProbe({ target }: { target: React.RefObject<HTMLDivElement | null> }) {
  const acc = useRef({ frames: 0, since: 0, worst: 0, last: 0, draws: 0, tris: 0 })
  useFrame(({ gl }) => {
    // the renderer zeroes its counters at the start of each render (before this runs): count by hand instead,
    // reading what the last frame drew (all passes, shadows included) and resetting here
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ri = (gl as any).info
    if (ri) {
      ri.autoReset = false
      acc.current.draws = ri.render.drawCalls
      acc.current.tris = ri.render.triangles
      ri.reset()
    }
    const now = performance.now()
    const a = acc.current
    if (a.last) a.worst = Math.max(a.worst, now - a.last)
    a.last = now
    a.frames++
    if (!a.since) a.since = now
    if (now - a.since < 500) return
    const el = target.current
    if (el) {
      const fps = (a.frames * 1000) / (now - a.since)
      el.textContent = `${fps.toFixed(0)} fps · ${(1000 / fps).toFixed(1)} ms (worst ${a.worst.toFixed(0)}) · ${a.draws} draws · ${(a.tris / 1e6).toFixed(2)} M tris`
      el.style.color = fps < 30 ? '#ff8a6a' : fps < 50 ? '#ffd27a' : '#b8f0b0'
    }
    a.frames = 0
    a.since = now
    a.worst = 0
  })
  return null
}

/** Heading strip at the top of the screen; the red mark is the bearing chosen on the map. */
function Compass({ strip, bearing, his = false }: { strip: React.RefObject<HTMLDivElement | null>; bearing: number | null; his?: boolean }) {
  // three turns so the window never runs out while wrapping
  const ticks = useMemo(() => Array.from({ length: 3 * 24 }, (_, i) => i * 15), [])
  return (
    <div className="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2">
      <div className="relative h-9 overflow-hidden rounded-md border border-white/25 bg-black/45 font-mono text-white shadow" style={{ width: COMPASS_W }}>
        <div ref={strip} className="absolute left-0 top-0 h-full will-change-transform">
          {ticks.map((d) => {
            const a = d % 360
            const label = a % 45 === 0 ? POINTS[a / 45] : null
            return (
              <div key={d} className="absolute top-0 flex h-full flex-col items-center" style={{ left: d * PX_PER_DEG, transform: 'translateX(-50%)' }}>
                <div className={label ? 'h-2 w-px bg-white' : 'h-1.5 w-px bg-white/50'} />
                {label && <span className={`text-xs ${a === 0 ? 'font-bold text-red-400' : ''}`}>{label}</span>}
              </div>
            )
          })}
          {bearing !== null &&
            [0, 1, 2].map((k) => (
              <div key={k} className="absolute bottom-0 h-0 w-0 border-x-[6px] border-b-[8px] border-x-transparent border-b-amber-400" style={{ left: (bearing + k * 360) * PX_PER_DEG - 6 }} title="Your bearing" />
            ))}
        </div>
        <div className="absolute left-1/2 top-0 h-full w-0.5 -translate-x-1/2 bg-amber-300/90" />
      </div>
      {bearing !== null && <div className="mt-0.5 text-center text-[10px] text-white/80 drop-shadow">▲ {his ? 'his bearing (the bezel)' : 'your bearing'} {Math.round(bearing)}°</div>}
    </div>
  )
}

/**
 * The 3D stop scene. It stays mounted (paused, hidden) while the player only looks at the map, so the tile, the player and
 * the camera are exactly where they were when they come back; it is rebuilt only after a map walk moves them.
 */
export default function Scene({ valley, center, active }: { valley: Valley; center: Point; active: boolean }) {
  const forceWebGL = useSettings((s) => s.forceWebGL)
  const muted = useSettings((s) => s.muted)
  const run = useJourney((s) => s.run)
  const leaveScene = useJourney((s) => s.leaveScene)
  const hud = useRef<PlayerHud>({ prompt: null, grip: null, gripBox: null, warmth: null, warmthBox: null })
  // one visit = from entering (or coming back from the map) to leaving. Energy, health and hour when it started:
  // cold water (runStore.coldLoss) and falls (runStore.injury) eat into them, applied when you leave.
  const [visit, setVisit] = useState(() => ({ enteredAt: performance.now(), energy: run?.energy ?? 100, reserve: run?.reserve ?? 100, health: run?.health ?? 100, hour: run?.hour ?? 12, day: run?.day ?? 1 }))
  const { enteredAt, energy: startEnergy, reserve: startReserve, health: startHealth } = visit
  // hidden and frozen until the first frames are fully drawn (see WarmUp); then the visit starts for real
  const [ready, setReady] = useState(false)
  // the loading card lifts a moment after: the camera settles behind the player first
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (!ready) return
    const id = window.setTimeout(() => setShown(true), 450)
    return () => window.clearTimeout(id)
  }, [ready])
  const onReady = useCallback(() => {
    const r = useJourney.getState().run
    const st = runStore.getState()
    st.coldLoss = 0
    st.injury = 0
    st.fatigue = 0
    st.reserveLoss = 0
    setVisit({ enteredAt: performance.now(), energy: r?.energy ?? 100, reserve: r?.reserve ?? 100, health: r?.health ?? 100, hour: r?.hour ?? 12, day: r?.day ?? 1 })
    setReady(true)
  }, [])
  // the level's clock (fixed for the run): game seconds per real second
  const scale = run?.scale ?? 1
  const clock = useMemo(() => ({ start: run?.start ?? 10, scale, limitMin: run?.limitMin }), [run?.start, scale, run?.limitMin])
  const wasActive = useRef(active)
  useEffect(() => {
    if (active && !wasActive.current) {
      const r = useJourney.getState().run
      setVisit({ enteredAt: performance.now(), energy: r?.energy ?? 100, reserve: r?.reserve ?? 100, health: r?.health ?? 100, hour: r?.hour ?? 12, day: r?.day ?? 1 })
      setElapsed(0)
    }
    wasActive.current = active
  }, [active])
  useEffect(() => {
    if (!active) return
    runStore.getState().coldLoss = 0
    runStore.getState().injury = 0
    runStore.getState().fatigue = 0
    runStore.getState().reserveLoss = 0
    runStore.getState().sceneEnteredAt = enteredAt
    return () => {
      runStore.getState().sceneEnteredAt = 0
    }
  }, [enteredAt, active])
  // his objects carried from the levels before (and what this run found): rope, torch, tent, binoculars, fire steel
  const [kept] = useState(() => loadStory().kept)
  // phones and tablets: on-screen controls instead of the keyboard help and the debug readouts
  const [touch] = useState(isTouchDevice)
  const has = useCallback((id: string) => kept.includes(id) || (useJourney.getState().run?.items?.includes(id) ?? false), [kept])
  useEffect(() => {
    runStore.setState({ rope: has('rope'), torch: false, zoom: false })
  }, [has])
  useEffect(() => {
    if (!active) return
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase()
      if (e.repeat) return
      if (k === 't' && has('torch')) runStore.setState({ torch: !runStore.getState().torch })
      else if (k === 'b' && has('binoculars')) runStore.setState({ zoom: true })
    }
    const up = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'b') runStore.setState({ zoom: false })
    }
    // the B key released elsewhere (map, another window) must not leave the view zoomed
    const blur = () => runStore.setState({ zoom: false })
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
      blur()
    }
  }, [active, has])
  const [elapsed, setElapsed] = useState(0)
  const [atEdge, setAtEdge] = useState(false)
  const compass = useRef<HTMLDivElement>(null)
  const perf = useRef<HTMLDivElement>(null)
  const bearing = useJourney((s) => s.bearing)

  const world = useMemo(() => {
    // the whole level, one continuous terrain centred on the start (world origin)
    const terrain = sampleWorld(valley.field)
    // what grows where: ecotopes on an 8 m grid, then clustered species (flora.ts); thorny scrub on its own
    const grid = buildEcoGrid(terrain, valley.field, valley.ecology)
    const flora = placeFlora(terrain, valley.field, valley.seed, grid)
    const vegetation = { ...flora, bushes: placeScrub(terrain, valley.field, valley.seed), grass: [] as Instance[], flowers: [] as Instance[] }
    // the clues stand in the open: no tree, rock or bush hides them (a 5 m clearing round each)
    {
      const spots = valley.clues.map((c) => ({ x: c.x - terrain.centerX, z: c.z - terrain.centerZ }))
      const clear = (l: Instance[]) => l.filter((it) => !spots.some((p) => (it.x - p.x) ** 2 + (it.z - p.z) ** 2 < 25))
      Object.assign(vegetation, { conifers: clear(vegetation.conifers), broadleaves: clear(vegetation.broadleaves), rocks: clear(vegetation.rocks), bushes: clear(vegetation.bushes) })
    }
    // his cabin stands in a clearing he made: no tree, rock or thorn bush on it or his garden
    if (valley.goal.kind === 'home') {
      const gx = valley.goal.x - terrain.centerX
      const gz = valley.goal.z - terrain.centerZ
      const clear = (l: Instance[]) => l.filter((it) => (it.x - gx) ** 2 + (it.z - gz) ** 2 > 16 * 16)
      Object.assign(vegetation, { conifers: clear(vegetation.conifers), broadleaves: clear(vegetation.broadleaves), rocks: clear(vegetation.rocks), bushes: clear(vegetation.bushes) })
    }
    const ruin = valley.ruin ? { x: valley.ruin.x - terrain.centerX, z: valley.ruin.z - terrain.centerZ } : null
    // appear where you stood on the map, or the nearest flat, safe ground
    const run = useJourney.getState().run
    const lx = (run?.x ?? center.x) - center.x
    const lz = (run?.z ?? center.z) - center.z
    // a resumed run puts you back exactly where you were; a new one on the nearest safe ground
    const at = useJourney.getState().freshSpawn ? safeSpawn(terrain, valley.field, vegetation, lx, lz) : { x: lx, z: lz }
    return {
      terrain,
      grid,
      grMarks: valley.trail ? paintGrMarks(terrain, vegetation, trailMarks(valley.trail, valley.clues)) : [],
      traces: (() => {
        const tr = placeTraces(terrain, grid, valley.seed)
        // level 1: the ruin where he slept, by the GR
        if (ruin) tr.ruins.push({ x: ruin.x, y: heightAt(terrain, ruin.x, ruin.z), z: ruin.z, rotation: 0.6 })
        return tr
      })(),
      // the camp props turn with the ruin's walls
      ruin: ruin ? { x: ruin.x, y: heightAt(terrain, ruin.x, ruin.z), z: ruin.z, rotation: 0.6 } : null,
      vegetation,
      berries: placeBerries(terrain, valley.field, valley.seed),
      // a tall dead tree on every summit in the world: landmarks to aim for
      summits: valley.landmarks
        .filter((l) => l.kind === 'peak' && Math.abs(l.x) < terrain.size / 2 - 20 && Math.abs(l.z) < terrain.size / 2 - 20)
        .map((l) => ({ x: l.x - terrain.centerX, y: heightAt(terrain, l.x - terrain.centerX, l.z - terrain.centerZ), z: l.z - terrain.centerZ })),
      houses: valley.goal.kind === 'village' ? placeVillage(terrain, valley.field, valley.seed, valley.village.x, valley.village.z) : [],
      goal: valley.goal.kind === 'village' ? null : anchorIn(terrain, valley.goal.x, valley.goal.z, valley.goal.rotation),
      clues: valley.clues.flatMap((c) => {
        const at = anchorIn(terrain, c.x, c.z, Math.PI / 2 - ((c.facing ?? c.bearing) * Math.PI) / 180, 5)
        return at ? [{ kind: c.kind, at, broken: !!c.broken }] : []
      }),
      spawn: [at.x, heightAt(terrain, at.x, at.z) + 1.2, at.z] as [number, number, number],
    }
  }, [valley, center])

  // small things (grass, flowers, pebbles, ferns, logs…) only around the player: rebuilt after ~60 m (not in the frame loop)
  const [near, setNear] = useState(() => ({ x: world.spawn[0], z: world.spawn[2] }))
  useEffect(() => {
    if (!active) return
    const id = window.setInterval(() => {
      const p = runStore.getState().playerPosition
      setNear((n) => (Math.hypot(p.x - n.x, p.z - n.z) > 60 ? { x: p.x, z: p.z } : n))
    }, 500)
    return () => window.clearInterval(id)
  }, [active])
  const ground = useMemo(() => {
    const g = placeGround(world.terrain, valley.field, valley.seed, near, world.grid.at)
    return { conifers: [], broadleaves: [], rocks: [], bushes: g.bushes, grass: g.grass, flowers: g.flowers, reeds: g.reeds }
  }, [world, valley, near])
  const decor = useMemo(() => placeDecor(world.terrain, valley.field, valley.seed, near, world.grid.at), [world, valley, near])
  // trees and rocks the player can touch: only those around (the frame loop scans these lists)
  const nearVeg = useMemo(() => {
    const R2 = 280 * 280
    const keep = (l: Instance[]) => l.filter((it) => (it.x - near.x) ** 2 + (it.z - near.z) ** 2 < R2)
    const v = world.vegetation
    return { conifers: keep(v.conifers), broadleaves: keep(v.broadleaves), rocks: keep(v.rocks) }
  }, [world, near])
  const nearTrees = useMemo(() => [...nearVeg.conifers, ...nearVeg.broadleaves], [nearVeg])

  // camera occluders: tree crowns and rocks as vertical cylinders [x, z, yBottom, yTop, radius]
  const occluders = useMemo(() => {
    const v = nearVeg
    const out = new Float32Array((v.conifers.length + v.broadleaves.length + v.rocks.length) * 5)
    let o = 0
    const add = (x: number, z: number, y0: number, y1: number, r: number) => {
      out[o++] = x
      out[o++] = z
      out[o++] = y0
      out[o++] = y1
      out[o++] = r
    }
    for (const it of v.conifers) if (it.sp !== CON_DEAD && it.sp !== CON_DWARF) add(it.x, it.z, it.y + 1.3 * it.scale, it.y + 8.2 * it.scale, 1.5 * it.scale)
    for (const it of v.broadleaves) add(it.x, it.z, it.y + 2.2 * it.scale, it.y + 6.3 * it.scale, 2.0 * it.scale)
    for (const it of v.rocks) if (it.sp !== ROCK_STONE) add(it.x, it.z, it.y - it.scale, it.y - ROCK_SINK * it.scale + rockHalf(it), rockRadius(it))
    return out
  }, [nearVeg])

  // game clock shown in the HUD (not in the frame loop)
  // walking up to the goal ends the level
  useEffect(() => {
    let reach = valley.goal.kind === 'village' ? 60 : 12
    let gx = valley.village.x - world.terrain.centerX
    let gz = valley.village.z - world.terrain.centerZ
    if (valley.goal.kind === 'house') {
      // walk in, up to the table (house-local (−0.9, −1.2), turned with the house)
      const r = valley.goal.rotation
      gx += -0.9 * Math.cos(r) + -1.2 * Math.sin(r)
      gz += 0.9 * Math.sin(r) + -1.2 * Math.cos(r)
      reach = 1.5
    }
    if (!active || !ready) return
    let last = performance.now()
    let diedAt = 0 // out of health: the explorer collapses (Player), the end shows a little later
    const id = setInterval(() => {
      const now = performance.now()
      const dt = Math.min(2, (now - last) / 1000)
      last = now
      const secs = (now - enteredAt) / 1000
      setElapsed(secs)
      const r = runStore.getState()
      const p = r.playerPosition
      if (Math.hypot(p.x - gx, p.z - gz) < reach) return leaveScene(p.x, p.z, secs, false)
      // survival, once a second (rates per real minute): the night is cold; an empty energy bar eats into health
      const mins = dt / 60
      const h = (visit.hour + (secs * scale) / 3600) % 24
      const dark = h >= NIGHTFALL || h < DAY_START
      r.night = dark ? 1 : 0
      const c = useJourney.getState().run?.camp
      const atCamp = c ? Math.hypot(c.x - p.x, c.z - p.z) < CAMP_NEAR : false
      // at camp: a fire keeps you warm; without one, his tent (level 4 on) halves the cold again
      if (dark) r.coldLoss += NIGHT_COLD_PER_MIN * mins * (atCamp ? (c!.fire ? 0 : has('tent') ? 0.25 : 0.5) : 1)
      // hunger wears the reserve; once it is empty (not just out of breath), health goes
      r.reserveLoss += RESERVE_HUNGER_PER_MIN * mins
      if (visit.reserve - r.reserveLoss - r.coldLoss <= 0) r.injury += STARVING_PER_MIN * mins
      // the end: collapse, or out of time
      const used = hoursUsed({ day: visit.day, hour: visit.hour, start: clock.start }) + (secs * scale) / 3600
      if (visit.health - r.injury <= 0) {
        // ~1.6 s to collapse, then 2 s lying still before the end screen
        if (!diedAt) diedAt = now
        if (now - diedAt >= DEATH_DELAY_MS) return leaveScene(p.x, p.z, secs, false)
        return
      }
      if (used >= limitHours(clock)) return leaveScene(p.x, p.z, secs, false)
      // the valley's edge: walls stop you, say why
      const edge = world.terrain.size / 2 - 60
      setAtEdge(Math.abs(p.x) > edge || Math.abs(p.z) > edge)
    }, 1000)
    return () => clearInterval(id)
  }, [enteredAt, valley, world, leaveScene, active, visit, scale, clock, ready, has])

  // what you see: the map fills in as you go (every 0.5 s, not in the frame loop), clues are found on the spot
  const observe = useJourney((s) => s.observe)
  const eat = useJourney((s) => s.eat)
  const take = useJourney((s) => s.take)
  const [toast, setToast] = useState<string | null>(null)
  // a new clue: when it was found (the note shows 3 s); the text of the clue you stand by (≤ READ_NEAR)
  const [clueNote, setClueNote] = useState(0)
  const [reading, setReading] = useState<string | null>(null)
  useEffect(() => {
    if (!clueNote) return
    const id = window.setTimeout(() => setClueNote(0), 3000)
    return () => window.clearTimeout(id)
  }, [clueNote])
  // messages fade after a few seconds
  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => setToast(null), 8000)
    return () => window.clearTimeout(id)
  }, [toast])
  useEffect(() => {
    if (!active) return
    let toastUntil = 0
    const id = window.setInterval(() => {
      const p = runStore.getState().playerPosition
      const above = Math.max(0, p.y - 1 - heightAt(world.terrain, p.x, p.z))
      const h = (visit.hour + ((performance.now() - visit.enteredAt) / 1000) * scale / 3600) % 24
      const lines = observe(p.x, p.z, 1.7 + above, h >= NIGHTFALL || h < DAY_START, h)
      // level 1's ruin: his stove by the hearth, and a fire steel under it (side quest)
      const items = useJourney.getState().run?.items ?? []
      let tookSteel = false
      if (world.ruin && !items.includes('firesteel') && Math.hypot(world.ruin.x - p.x, world.ruin.z - p.z) < 3) {
        const msg = 'A ruined shepherd’s hut. By the hearth, a camping stove: recent, cold. Someone slept here not long ago. Tucked under it, a fire steel. You take it: your camps can have a fire now.'
        take('firesteel', world.ruin.x, world.ruin.z, 'ruin', 'Ruin: his stove', msg)
        setToast(msg)
        toastUntil = performance.now() + 10000
        tookSteel = true
      }
      // berries within reach are eaten on the way
      const eaten = useJourney.getState().run?.eaten ?? []
      world.berries.forEach((b, i) => {
        if (!eaten.includes(i) && Math.hypot(b.x - p.x, b.z - p.z) < 2.2) {
          eat(i, b.x, b.z)
          setToast(`A bush heavy with berries: +${BERRY_ENERGY} energy.`)
        }
      })
      // a new clue: a short note (top left), the words themselves when you stand by it (the card below)
      if (lines.length && !tookSteel) setClueNote(performance.now())
      const found = useJourney.getState().run?.found ?? []
      let read: string | null = null
      let best = READ_NEAR
      for (const i of found) {
        const c = valley.clues[i]
        const d = Math.hypot(c.x - world.terrain.centerX - p.x, c.z - world.terrain.centerZ - p.z)
        if (d < best) {
          best = d
          read = clueLine(c)
        }
      }
      setReading((prev) => (prev === read ? prev : read))
      if (toastUntil && performance.now() > toastUntil) {
        toastUntil = 0
        setToast(null)
      }
    }, 500)
    return () => window.clearInterval(id)
  }, [active, observe, eat, take, world, visit, scale, valley])

  // the camp: C pitch / pack up, R rest a while (a few minutes pass; what the scene spent is settled first)
  const camp = run?.camp ?? null
  const setCamp = useJourney((s) => s.setCamp)
  const campRest = useJourney((s) => s.campRest)
  const [nearCamp, setNearCamp] = useState(false)
  const restartVisit = useCallback(() => {
    const r = useJourney.getState().run
    setVisit({ enteredAt: performance.now(), energy: r?.energy ?? 100, reserve: r?.reserve ?? 100, health: r?.health ?? 100, hour: r?.hour ?? 12, day: r?.day ?? 1 })
    setElapsed(0)
  }, [])
  useEffect(() => {
    if (!active) return
    const id = window.setInterval(() => {
      const c = useJourney.getState().run?.camp
      const p = runStore.getState().playerPosition
      const near = !!c && Math.hypot(c.x - p.x, c.z - p.z) < CAMP_NEAR
      setNearCamp(near)
      // walked away: the camp is packed up
      if (c && Math.hypot(c.x - p.x, c.z - p.z) > CAMP_NEAR * 2.5) setCamp(null)
    }, 500)
    return () => window.clearInterval(id)
  }, [active, setCamp])
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase()
      if (k !== 'c' && k !== 'r') return
      const p = runStore.getState().playerPosition
      const a = runStore.getState().audio
      const c = useJourney.getState().run?.camp
      const near = !!c && Math.hypot(c.x - p.x, c.z - p.z) < CAMP_NEAR
      const secs = (performance.now() - enteredAt) / 1000
      if (k === 'c') {
        if (c) {
          setCamp(null)
          setToast('You pack up your camp.')
          return
        }
        if (a.mode !== 0 || !a.grounded) return setToast('Find firm ground first.')
        const v = world.vegetation
        const spot = campSpot(world.terrain, valley.field, [v.conifers, v.broadleaves], v.rocks, p.x, p.z)
        if (!spot.ok) return setToast(spot.refusal ?? 'Not here.')
        // wood isn't enough: a fire needs the fire steel (level 1's ruin)
        const lighter = !valley.fireSteel || has('firesteel')
        const fire = spot.fire && lighter
        const tent = has('tent')
        const quality = Math.min(1, (spot.fire && !lighter ? Math.max(0, spot.quality - 0.25) : spot.quality) + (tent ? 0.2 : 0))
        const notes = [...spot.notes.map((n) => (n === 'a fire' && !lighter ? 'wood, but nothing to light it' : n)), ...(tent ? ['his tent'] : [])]
        const verdict = campVerdict(quality)
        setCamp({ x: p.x, z: p.z, quality, fire, verdict: `${verdict} (${notes.join(', ')})` })
        setToast(`${verdict}: ${notes.join(', ')}.`)
        return
      }
      if (!near) return
      campRest(p.x, p.z, secs)
      restartVisit()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, enteredAt, world, valley, setCamp, campRest, restartVisit, has])

  // M = back to the map (letter by key, not code, so AZERTY works). E (climb / look around) lives in Player.
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'n') return useSettings.getState().setMuted(!useSettings.getState().muted)
      if (e.key.toLowerCase() !== 'm') return
      const p = runStore.getState().playerPosition
      leaveScene(p.x, p.z, (performance.now() - enteredAt) / 1000, false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [enteredAt, leaveScene, active])

  // looking around from a tree top or a rock = the map's "climb" reveal from this spot
  const onLookAround = useCallback(() => {
    const p = runStore.getState().playerPosition
    leaveScene(p.x, p.z, (performance.now() - enteredAt) / 1000, true)
  }, [enteredAt, leaveScene])

  const waterAt = useCallback(
    (x: number, z: number) => valley.field.water(x + world.terrain.centerX, z + world.terrain.centerZ),
    [valley, world],
  )
  // thorns slow you only inside an actual bush, not anywhere in a scrub zone: bushes in 4 m cells
  const bushCells = useMemo(() => {
    const m = new Map<number, Instance[]>()
    for (const b of world.vegetation.bushes) {
      const k = cellKey(Math.floor(b.x / 4), Math.floor(b.z / 4))
      const l = m.get(k)
      if (l) l.push(b)
      else m.set(k, [b])
    }
    return m
  }, [world])
  const scrubAt = useCallback(
    (x: number, z: number) => {
      const cx = Math.floor(x / 4)
      const cz = Math.floor(z / 4)
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          const l = bushCells.get(cellKey(cx + dx, cz + dz))
          if (!l) continue
          for (const b of l) {
            const r = 1.1 * b.scale + 0.3 // the bush's crown, plus the explorer's body
            if ((b.x - x) ** 2 + (b.z - z) ** 2 < r * r) return true
          }
        }
      return false
    },
    [bushCells],
  )
  const groundAt = useCallback((x: number, z: number) => {
    const e = world.grid.at(x, z)
    return e === 'scree' || e === 'outcrop' || e === 'riverside' ? 1 : e === 'conifer' || e === 'beech' || e === 'birch' ? 2 : 0
  }, [world])
  const streamAt = useCallback(
    (x: number, z: number, out: WaterSample) => valley.field.stream(x + world.terrain.centerX, z + world.terrain.centerZ, out),
    [valley, world],
  )

  // climbables: [x, z, yGround, yTop, climbRadius, type] — rocks (top = collider top) and trees (perch height)
  const climbables = useMemo(() => {
    const v = nearVeg
    const out = new Float32Array((v.rocks.length + v.conifers.length + v.broadleaves.length) * CLIMB_STRIDE)
    let o = 0
    const add = (x: number, z: number, y0: number, y1: number, r: number, type: number) => {
      out[o++] = x
      out[o++] = z
      out[o++] = y0
      out[o++] = y1
      out[o++] = r
      out[o++] = type
    }
    // rocks: climbing radius = collider radius + capsule radius + a little air
    for (const it of v.rocks) if (it.sp !== ROCK_STONE) add(it.x, it.z, it.y, it.y - ROCK_SINK * it.scale + rockHalf(it), rockRadius(it) + 0.35, 0)
    // trees: hug the trunk (collisions are off while climbing a tree); perch just under the top so the head pokes out
    for (const it of v.conifers) if (it.sp !== CON_DWARF) add(it.x, it.z, it.y, it.y + (7.4 - TREE_SINK) * it.scale - 1.3, it.scale * 0.2 + 0.28, 1)
    for (const it of v.broadleaves) add(it.x, it.z, it.y, it.y + (5.6 - TREE_SINK) * it.scale - 1.4, it.scale * 0.25 + 0.28, 1)
    return out
  }, [nearVeg])

  // trip hazards: [x, z, yGround, top, radius, type, axisX, axisZ, halfLength] — type 0 trunk, 1 rock, 2 stump, 3 log
  const hazards = useMemo(() => {
    const v = nearVeg
    const d = decor
    const out = new Float32Array((v.conifers.length + v.broadleaves.length + v.rocks.length + d.stumps.length + d.logs.length) * HAZARD_STRIDE)
    let o = 0
    const add = (x: number, z: number, y0: number, y1: number, r: number, type: number, ax: number, az: number, half: number) => {
      out[o++] = x
      out[o++] = z
      out[o++] = y0
      out[o++] = y1
      out[o++] = r
      out[o++] = type
      out[o++] = ax
      out[o++] = az
      out[o++] = half
    }
    for (const it of v.conifers) {
      const r = it.sp === CON_DWARF ? 1.1 : it.sp === CON_DEAD ? 0.35 : 0.7
      add(it.x, it.z, it.y, it.y + (it.sp === CON_DWARF ? 2 : 4) * it.scale, r * it.scale, 0, 0, 0, 0)
    }
    for (const it of v.broadleaves) add(it.x, it.z, it.y, it.y + 3 * it.scale, 0.35 * it.scale, 0, 0, 0, 0)
    for (const it of v.rocks) if (it.sp !== ROCK_STONE) add(it.x, it.z, it.y, it.y - ROCK_SINK * it.scale + rockHalf(it), rockRadius(it), 1, 0, 0, 0)
    for (const it of d.stumps) add(it.x, it.z, it.y, it.y + 0.5 * it.scale, 0.42 * it.scale, 2, 0, 0, 0)
    for (const it of d.logs) add(it.x, it.z, it.y, it.y + 2 * LOG_R * it.scale, LOG_R * it.scale, 3, Math.cos(it.rotation), -Math.sin(it.rotation), LOG_HALF * it.scale)
    return out
  }, [nearVeg, decor])

  // ?debug=1: expose the tile to scripts (find a tree, a rock, a cliff, a lake)
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('debug') !== '1') return
    const w = window as unknown as { __bearingWorld?: unknown }
    w.__bearingWorld = { eco: world.grid.at, goal: { x: valley.goal.x, z: valley.goal.z }, clues: valley.clues, climbables, waterAt, height: (x: number, z: number) => heightAt(world.terrain, x, z), player: runStore.getState().playerPosition, sun: SUN_DIR }
    return () => {
      delete w.__bearingWorld
    }
  }, [climbables, waterAt, world])


  // continuous game hour for the light (read every frame, no re-render)
  const startHour = visit.hour
  const getHour = useCallback(
    () => (startHour + ((performance.now() - enteredAt) / 1000) * scale / 3600) % 24,
    [startHour, enteredAt, scale],
  )
  const hour = startHour + (elapsed * scale) / 3600
  const left = minutesLeft({ day: visit.day, hour: visit.hour, ...clock }, (elapsed * scale) / 3600)
  const live = runStore.getState()
  const liveReserve = Math.min(100, startReserve - live.reserveLoss - live.coldLoss)
  const liveEnergy = Math.min(liveReserve, startEnergy - live.coldLoss - live.fatigue)
  const liveHealth = startHealth - live.injury
  const t = world.terrain

  return (
    <KeyboardControls map={keyboardMap}>
      <Canvas
        key={forceWebGL ? 'webgl' : 'webgpu'}
        gl={createRenderer(forceWebGL)}
        dpr={[1, 1.5]}
        shadows="percentage"
        camera={{ fov: 55, near: 0.1, far: 900 }}
        frameloop={active ? 'always' : 'never'}
      >
        <Heading target={compass} />
        <HeadTorch />
        <PerfProbe target={perf} />
        <DebugThree />
        <color attach="background" args={[HAZE_COOL]} />
        <DaylightFog mistHeight={t.minHeight + (t.maxHeight - t.minHeight) * 0.15} />
        <Daylight getHour={getHour} />
        <Suspense fallback={null}>
          <Physics timeStep={1 / 60} paused={!active || !ready}>
            <Terrain terrain={t} grid={world.grid} />
            <Vegetation data={world.vegetation} near={near} />
            <Vegetation data={ground} />
            <Decor data={decor} />
            <Village houses={world.houses} />
            {world.goal && valley.goal.kind !== 'village' && <GoalProp kind={valley.goal.kind} at={world.goal} />}
            <NorthStar />
            <Traces traces={world.traces} terrain={world.terrain} />
            <BerryBushes bushes={world.berries} eaten={run?.eaten ?? []} />
            {world.summits.map((p, i) => (
              <SummitTree key={i} x={p.x} y={p.y} z={p.z} />
            ))}
            {camp && <CampProp at={{ x: camp.x - world.terrain.centerX, y: heightAt(world.terrain, camp.x - world.terrain.centerX, camp.z - world.terrain.centerZ), z: camp.z - world.terrain.centerZ, rotation: 0 }} fire={camp.fire} />}
            <GrMarks spots={world.grMarks} />
            {world.ruin && <RuinCamp at={world.ruin} steel={!run?.items?.includes('firesteel')} />}
            {world.clues.map((c, i) => (
              <ClueProp key={i} kind={c.kind} at={c.at} broken={c.broken} />
            ))}
            <Water field={valley.field} tile={t} />
            <SoundScape field={valley.field} tile={t} active={active} getHour={getHour} />
            <Animals terrain={t} grid={world.grid} waterAt={waterAt} trees={nearTrees} seed={valley.seed} active={active} />
            <Player
              spawn={world.spawn}
              terrain={t}
              occluders={occluders}
              climbables={climbables}
              waterAt={waterAt}
              scrubAt={scrubAt}
              groundAt={groundAt}
              streamAt={streamAt}
              energy={startEnergy}
              reserve={startReserve}
              health={startHealth}
              hazards={hazards}
              hud={hud}
              onLookAround={onLookAround}
              frozen={!ready}
            />
            {!ready && <WarmUp onReady={onReady} />}
          </Physics>
        </Suspense>
        <PostFX />
      </Canvas>
      {!shown && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#2a2219]">
          <p className="rounded-md border border-amber-200/40 bg-[#3b2a1a]/90 px-5 py-3 font-serif text-base text-amber-50 shadow-lg">Walking into the valley…</p>
        </div>
      )}
      {/* no bearing of your own set on the map: the compass shows his (the bezel) */}
      {valley.compass && <Compass strip={compass} bearing={bearing ?? valley.bezel ?? null} his={bearing === null && valley.bezel !== undefined} />}
      {/* performance, for playtests */}
      <div ref={perf} className={`pointer-events-none absolute bottom-2 left-2 rounded bg-black/55 px-2 py-0.5 font-mono text-xs ${touch ? 'hidden' : ''}`} />
      {touch && active && <TouchControls nearCamp={nearCamp && !!camp} fire={!!camp?.fire} torch={kept.includes('torch')} binoculars={kept.includes('binoculars')} muted={muted} />}
      {nearCamp && camp && !touch && (
        <div className="pointer-events-none absolute bottom-28 left-1/2 -translate-x-1/2 rounded bg-black/55 px-3 py-1.5 text-center font-mono text-xs text-white">
          ⛺ Camp{camp.fire ? ' · 🔥' : ''} · <b>R</b> rest 1 h · <b>C</b> pack up
        </div>
      )}
      {clueNote > 0 && (
        <div
          className="pointer-events-none absolute z-20 rounded-md border border-amber-200/40 bg-[#3b2a1a]/85 px-3 py-1.5 font-serif text-sm text-amber-50 shadow-lg"
          style={{ top: touch ? 'calc(3.5rem + env(safe-area-inset-top))' : '0.75rem', left: 'calc(0.75rem + env(safe-area-inset-left))' }}
        >
          📍 New clue added to the map
        </div>
      )}
      {reading && (
        // the clue's words, as if read up close (a note, a carving, a board)
        <div className="pointer-events-none absolute left-1/2 top-1/2 z-20 w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2">
          <div className="paper rounded-md px-5 py-4 font-serif text-base leading-snug shadow-2xl ring-1 ring-black/40">{reading}</div>
        </div>
      )}
      {toast && (
        <div className="pointer-events-none absolute left-1/2 top-24 max-w-lg -translate-x-1/2 rounded-md border border-amber-200/40 bg-[#3b2a1a]/85 px-4 py-2 text-center font-serif text-sm text-amber-50 shadow-lg">
          {toast}
        </div>
      )}
      {atEdge && (
        <div className="pointer-events-none absolute left-1/2 top-24 -translate-x-1/2 rounded bg-black/55 px-3 py-1 font-mono text-sm text-white">
          The valley ends here: impenetrable forest and gorges. Turn back.
        </div>
      )}
      <div
        className={`pointer-events-none absolute right-3 top-3 rounded bg-black/50 text-right font-mono text-white ${touch ? 'px-2 py-1 text-xs' : 'px-3 py-2 text-sm'}`}
        style={touch ? { top: 'calc(0.75rem + env(safe-area-inset-top))', right: 'calc(0.75rem + env(safe-area-inset-right))' } : undefined}
      >
        {run && (
          <div>
            {formatHour(hour % 24)} {hour % 24 >= NIGHTFALL || hour % 24 < DAY_START ? '☾' : '☀'}
            {left !== null && <span className={left < 5 ? 'text-amber-300' : ''}> · {Math.ceil(left)} min left</span>}
            <br />
            <span className={liveEnergy < 20 ? 'text-amber-300' : ''} title="energy / what it can come back to without rest">
              energy {Math.max(0, Math.round(liveEnergy))}
              <span className="text-white/60">/{Math.max(0, Math.round(liveReserve))}</span>
            </span> ·{' '}
            <span className={liveHealth < HURT ? 'text-red-400' : ''}>health {Math.max(0, Math.round(liveHealth))}</span>
            {forceWebGL && <span className="ml-2 text-amber-300">(WebGL)</span>}
          </div>
        )}
        {!touch && <>
        <div className="text-xs text-white/70">ZQSD/WASD/arrows · Shift run · Space jump · drag to look</div>
        <div className="text-xs text-white/90">Walk into a steep slope or a rock to climb · E climb a tree · C make camp · M map</div>
        {(['rope', 'torch', 'tent', 'binoculars'] as const).some((g) => kept.includes(g)) && (
          <div className="text-xs text-amber-200/90">
            His gear: {[kept.includes('rope') && 'rope', kept.includes('torch') && 'torch (T)', kept.includes('tent') && 'tent', kept.includes('binoculars') && 'binoculars (hold B)'].filter(Boolean).join(' · ')}
          </div>
        )}
        <button
          className="pointer-events-auto mt-1 rounded bg-white/15 px-2 py-0.5 text-xs hover:bg-white/25"
          onClick={() => useSettings.getState().setMuted(!muted)}
          title="N: sound on / off"
        >
          {muted ? '🔇 sound off' : '🔊 sound on'} <span className="text-white/60">(N)</span>
        </button>
        </>}
      </div>
      {/* contextual prompt + grip (climbing stamina), written directly by Player */}
      <div className="pointer-events-none absolute bottom-10 left-1/2 flex w-72 -translate-x-1/2 flex-col items-center gap-2 font-mono text-sm text-white">
        <div ref={(el) => { hud.current.prompt = el }} className="rounded bg-black/45 px-3 py-1 empty:hidden" />
        {/* grip = climbing stamina: shown only while it drains; empty → you slip */}
        <div ref={(el) => { hud.current.gripBox = el }} className="flex items-center gap-2 opacity-0 transition-opacity">
          <span className="text-xs">Grip</span>
          <div className="h-1.5 w-40 overflow-hidden rounded bg-black/40">
            <div ref={(el) => { hud.current.grip = el }} className="h-full w-full origin-left" />
          </div>
        </div>
        {/* warmth = energy left while cold water drains it: shown only in the water */}
        <div ref={(el) => { hud.current.warmthBox = el }} className="flex items-center gap-2 opacity-0 transition-opacity">
          <span className="text-xs">Warmth</span>
          <div className="h-1.5 w-40 overflow-hidden rounded bg-black/40">
            <div ref={(el) => { hud.current.warmth = el }} className="h-full w-full origin-left" />
          </div>
        </div>
      </div>
    </KeyboardControls>
  )
}

/** His head torch (T): a spot of light from the camera along the view, only once you carry it and switch it on. */
function HeadTorch() {
  const light = useRef<SpotLight>(null)
  const camera = useThree((st) => st.camera)
  useFrame(() => {
    const l = light.current
    if (!l) return
    // intensity, not visibility: toggling a light's presence would recompile every material (a hitch)
    const on = runStore.getState().torch
    l.intensity = on ? 60 : 0
    if (!on) return
    l.position.copy(camera.position)
    camera.getWorldDirection(torchDir)
    l.target.position.copy(camera.position).addScaledVector(torchDir, 10)
    l.target.updateMatrixWorld()
  })
  return <spotLight ref={light} color="#fff1d6" intensity={0} distance={45} angle={0.42} penumbra={0.5} decay={1.4} />
}
const torchDir = new Vector3()
