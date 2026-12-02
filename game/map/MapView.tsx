'use client'
import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useClock, useJourney } from '@/game/state/journey'
import { runStore } from '@/game/state/run'
import { HURT, bearingTo, compassName, formatHour, minutesLeft } from '@/game/core/travel'
import { completion, levelById, LEVELS } from '@/game/core/levels'
import { MAP_SIZE } from '@/game/core/valley'
import { FOG_UNSEEN, fogAt } from '@/game/core/viewshed'
import { CLUES, GOALS } from '@/game/core/goals'
import { randomSeed } from '@/game/core/rng'
import { formatDuration, loadStory, saveStory } from '@/game/state/save'
import { ENDING, RADIO } from '@/game/core/story'
import { drawMapLand, FOG_RES, getMapLayers, renderEcology, renderFog } from './renderMap'
import { drawMarker, MARKER_NAME, type MarkerKind } from './markers'

const MAX_ZOOM = 8
/** Screen pixels per world metre: zoom 1 fits the whole map in the screen (a margin for the bars). */
const mapScale = (vp: { w: number; h: number }, zoom: number) => (Math.min(vp.w - 16, vp.h - 16) / MAP_SIZE) * zoom
/** Keep the view centre on the map (you can't scroll it away). */
const clampView = (v: { zoom: number; cx: number; cz: number }) => {
  const lim = (MAP_SIZE / 2) * (1 - 1 / v.zoom)
  return { zoom: v.zoom, cx: Math.max(-lim, Math.min(lim, v.cx)), cz: Math.max(-lim, Math.min(lim, v.cz)) }
}

interface Hit {
  x: number
  y: number
  kind: MarkerKind
  label: string
  sub?: string
}

function MarkerIcon({ kind }: { kind: MarkerKind }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    const dpr = window.devicePixelRatio || 1
    c.width = 22 * dpr
    c.height = 22 * dpr
    const ctx = c.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    drawMarker(ctx, kind, 11, kind === 'smoke' ? 14 : 11)
  }, [kind])
  return <canvas ref={ref} style={{ width: 22, height: 22 }} />
}

/**
 * The end screen's one question (docs/story.md §12): the radio in level 4, his compass in level 6 (with the
 * helicopter if you told, and the night by the fire if you carry the fire steel). Saved in the story; asked again
 * on a replay. `onDone` once answered (the next level opens then).
 */
function StoryChoice({ kind, onDone }: { kind: 'radio' | 'ending'; onDone: () => void }) {
  const [picked, setPicked] = useState<string | null>(null)
  const [story] = useState(loadStory)
  const pick = (v: string) => {
    setPicked(v)
    if (kind === 'radio') saveStory({ radio: v as 'told' | 'silent' })
    else saveStory({ compass: v as 'gave' | 'kept' })
    onDone()
  }
  const options = kind === 'radio' ? [RADIO.told, RADIO.silent] : [ENDING.gave, ENDING.kept]
  const ids = kind === 'radio' ? ['told', 'silent'] : ['gave', 'kept']
  const ask = kind === 'radio' ? RADIO.ask : ENDING.ask
  const fire = story.kept.includes('firesteel') || (useJourney.getState().run?.items?.includes('firesteel') ?? false)
  return (
    <div className="mb-4 space-y-2 text-left text-sm">
      {kind === 'ending' && (
        <>
          {ENDING.meeting.map((l, i) => (
            <p key={i} className={l.startsWith('He:') || l.startsWith('You:') ? 'font-bold' : 'italic'}>
              {l}
            </p>
          ))}
          <p className="italic">{story.radio === 'told' ? ENDING.helicopter : ENDING.quiet}</p>
        </>
      )}
      <p className="italic">{ask}</p>
      {picked === null ? (
        <div className="flex flex-col gap-2">
          {options.map((o, i) => (
            <button key={ids[i]} className="btn-game" onClick={() => pick(ids[i])}>
              {o.label}
            </button>
          ))}
        </div>
      ) : (
        <>
          <p className="font-bold">{options[ids.indexOf(picked)].line}</p>
          {kind === 'ending' && (
            <>
              <p className="italic">{fire ? ENDING.fire : ENDING.noFire}</p>
              <p className="pt-2 text-center text-lg font-bold">{ENDING.end}</p>
            </>
          )}
        </>
      )}
    </div>
  )
}

function Clock() {
  const seconds = useClock((c) => c.seconds)
  return <span className="tabular-nums">{formatDuration(seconds)}</span>
}

function Bar({ label, value, color, note }: { label: string; value: number; color: string; note?: string }) {
  const v = Math.max(0, Math.min(100, value))
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-sm">
        <span className="font-bold">{label}</span>
        <span className="tabular-nums opacity-80">
          {Math.round(v)}
          {note && <span className="ml-1 text-xs italic text-[var(--rust)]">· {note}</span>}
        </span>
      </div>
      <div className="h-3 w-full overflow-hidden rounded-full border border-[#3b2a1a]/40 bg-[#3b2a1a]/10">
        <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${v}%`, background: color }} />
      </div>
    </div>
  )
}

export default function MapView() {
  const { level, valley, run, bearing, result, start, setBearing, enterScene } = useJourney()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const offRef = useRef<HTMLCanvasElement | null>(null)
  const offFor = useRef<{ run: unknown; eco: boolean }>({ run: null, eco: false })
  const hits = useRef<Hit[]>([])
  const [hover, setHover] = useState<Hit | null>(null)
  // the map fills the screen; `view` = zoom (1 = whole map fits) and the world point at the centre
  const [vp, setVp] = useState({ w: 800, h: 600 })
  const view = useRef({ zoom: 1, cx: 0, cz: 0 })
  const [tick, redraw] = useReducer((x: number) => x + 1, 0)
  const [journal, setJournal] = useState(false)
  const journalOpen = useRef(false)
  journalOpen.current = journal
  // debug: ?debug=1 then G shows the ecotope map
  const [eco, setEco] = useState(false)
  // the end screen's question answered (radio, compass): only then the next level / the end
  const [answered, setAnswered] = useState(false)
  const runId = useJourney((s) => s.runId)
  useEffect(() => setAnswered(false), [runId])

  useEffect(() => {
    const onResize = () => setVp({ w: window.innerWidth, h: window.innerHeight })
    // opens zoomed in on where you are (much closer on a phone); zoom out by hand to see it all
    const run = useJourney.getState().run
    if (run) view.current = clampView({ zoom: Math.min(window.innerWidth, window.innerHeight) < 700 ? 5 : 2.5, cx: run.x, cz: run.z })
    onResize()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // where each GR post (and the closure's board) sits along the trail: the point of the trail nearest to it
  const trailAt = useMemo(() => {
    const t = valley?.trail
    if (!valley || !t) return []
    const out: { clue: number; at: number }[] = []
    valley.clues.forEach((c, clue) => {
      if (c.kind !== 'waymark' && c.kind !== 'notice') return
      let best = 0
      let bd = Infinity
      for (let i = 0; i < t.length; i++) {
        const d = (t[i].x - c.x) ** 2 + (t[i].z - c.z) ** 2
        if (d < bd) {
          bd = d
          best = i
        }
      }
      out.push({ clue, at: best })
    })
    return out
  }, [valley])

  // draw map + overlays on every state change
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !valley || !run) return
    const n = valley.map.segments + 1
    // the overlay: the fog (FOG_RES px), or the debug ecotopes (one px per map cell)
    const res = eco ? n : FOG_RES
    if (!offRef.current) offRef.current = document.createElement('canvas')
    const off = offRef.current
    if (off.width !== res) {
      off.width = res
      off.height = res
      offFor.current = { run: null, eco: false }
    }
    // the small overlay image (the fog, or the debug ecotopes) only changes with the run or the debug view, not on
    // every pan / zoom step; the land itself is built once per valley
    if (offFor.current.run !== run || offFor.current.eco !== eco) {
      offFor.current = { run, eco }
      const octx = off.getContext('2d')!
      const img = octx.createImageData(res, res)
      if (eco) renderEcology(valley, img)
      else renderFog(valley, run.fog, img)
      octx.putImageData(img, 0, 0)
    }

    const dpr = window.devicePixelRatio || 1
    const { w, h } = vp
    if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr)
    if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr)
    const ctx = canvas.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    // world → screen: zoomed around the view centre (markers keep their size, only the land grows)
    const k = mapScale(vp, view.current.zoom)
    const { cx, cz } = view.current
    const sx = (x: number) => (x - cx) * k + w / 2
    const sz = (z: number) => (z - cz) * k + h / 2
    ctx.fillStyle = 'rgba(0,0,0,0.25)'
    ctx.fillRect(sx(-MAP_SIZE / 2) + 4, sz(-MAP_SIZE / 2) + 6, MAP_SIZE * k, MAP_SIZE * k)
    if (eco) ctx.drawImage(off, sx(-MAP_SIZE / 2), sz(-MAP_SIZE / 2), MAP_SIZE * k, MAP_SIZE * k)
    else {
      // the land and its vector lines, then the fog over them (soft-edged: the overlay is smoothed when scaled)
      drawMapLand(ctx, valley, getMapLayers(valley), k, cx, cz, w, h)
      ctx.drawImage(off, sx(-MAP_SIZE / 2), sz(-MAP_SIZE / 2), MAP_SIZE * k, MAP_SIZE * k)
    }
    const found: Hit[] = []
    const pin = (kind: MarkerKind, x: number, z: number, label: string, sub?: string, dir?: number) => {
      drawMarker(ctx, kind, sx(x), sz(z), dir)
      found.push({ x: sx(x), y: sz(z), kind, label, sub })
    }

    // landmarks you have seen
    for (const l of valley.landmarks) if (fogAt(valley.map, run.fog, l.x, l.z) !== FOG_UNSEEN) pin(l.kind, l.x, l.z, l.label)

    // the search area from the missing-person notice, once you have read it: pencilled over the map (also over what
    // you have not explored), a zone to search and not a pin
    const noticeAt = valley.clues.findIndex((c) => c.kind === 'notice')
    if (valley.searchArea && noticeAt >= 0 && run.found?.includes(noticeAt)) {
      const a = valley.searchArea
      ctx.save()
      ctx.beginPath()
      ctx.arc(sx(a.x), sz(a.z), a.r * k, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(154, 59, 30, 0.12)'
      ctx.fill()
      ctx.strokeStyle = '#9a3b1e'
      ctx.lineWidth = 2.2
      ctx.setLineDash([9, 6])
      ctx.stroke()
      ctx.setLineDash([])
      ctx.fillStyle = '#9a3b1e'
      ctx.font = 'italic bold 13px Georgia, serif'
      ctx.textAlign = 'center'
      ctx.fillText('Search area', sx(a.x), sz(a.z) - a.r * k - 8)
      ctx.restore()
    }

    // the GR between the posts you have found: from one found post to the next one you found (even if one in
    // between was missed), so only what you have actually followed shows. White and red dashes like its paint
    if (valley.trail && trailAt.length) {
      const t = valley.trail
      const seen = trailAt.filter((p) => run.found?.includes(p.clue)).sort((a, b) => a.at - b.at)
      const stretch = () => {
        ctx.beginPath()
        for (let k = 0; k + 1 < seen.length; k++) {
          ctx.moveTo(sx(t[seen[k].at].x), sz(t[seen[k].at].z))
          for (let i = seen[k].at + 1; i <= seen[k + 1].at; i++) ctx.lineTo(sx(t[i].x), sz(t[i].z))
        }
        ctx.stroke()
      }
      ctx.lineCap = 'butt'
      ctx.lineJoin = 'round'
      ctx.strokeStyle = '#f4f1e8'
      ctx.lineWidth = 3.2
      ctx.setLineDash([])
      stretch()
      ctx.strokeStyle = '#c8202a'
      ctx.lineWidth = 3.2
      ctx.setLineDash([6, 6])
      stretch()
      ctx.setLineDash([])
      ctx.lineCap = 'round'
    }

    // walked path
    ctx.strokeStyle = '#7a1f1f'
    ctx.lineWidth = 2
    ctx.setLineDash([6, 4])
    ctx.beginPath()
    for (let i = 0; i < run.path.length; i += 2) {
      if (i === 0) ctx.moveTo(sx(run.path[0]), sz(run.path[1]))
      else ctx.lineTo(sx(run.path[i]), sz(run.path[i + 1]))
    }
    ctx.stroke()
    ctx.setLineDash([])

    pin('start', valley.start.x, valley.start.z, MARKER_NAME.start, 'Day 1, 08:00')
    // what you found along the way
    for (const m of run.marks) {
      if (m.kind === 'village') continue
      const when = `Day ${m.day}, ${formatHour(m.hour % 24)}`
      // a clue's direction isn't drawn: remember it, or go back and look
      pin(m.kind, m.x, m.z, m.label, when)
    }
    // the goal: villages show from afar, small places only once seen up close (or reached)
    const g = valley.goal
    const gf = fogAt(valley.map, run.fog, g.x, g.z)
    if (run.marks.some((m) => m.kind === 'village') || (GOALS[g.kind].visibleFar ? gf !== FOG_UNSEEN : !!run.goalSeen)) {
      pin(g.kind, g.x, g.z, GOALS[g.kind].name, 'Reach it to finish the level')
    }

    const px = sx(run.x)
    const pz = sz(run.z)
    // bearing line
    if (bearing !== null) {
      const r = (bearing * Math.PI) / 180
      const len = Math.max(60, 300 * k)
      const ex = px + Math.sin(r) * len
      const ez = pz - Math.cos(r) * len
      ctx.strokeStyle = '#3b2a1a'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(px, pz)
      ctx.lineTo(ex, ez)
      ctx.stroke()
      // arrow head
      ctx.save()
      ctx.translate(ex, ez)
      ctx.rotate(r)
      ctx.beginPath()
      ctx.moveTo(0, -6)
      ctx.lineTo(4, 3)
      ctx.lineTo(-4, 3)
      ctx.closePath()
      ctx.fillStyle = '#3b2a1a'
      ctx.fill()
      ctx.restore()
    }

    // player, with the way the explorer faces (the body, not the camera): a cone like a phone map's
    const look = runStore.getState().facing
    const la = Math.atan2(look.x, -look.z)
    ctx.save()
    ctx.translate(px, pz)
    ctx.rotate(la)
    const cone = ctx.createRadialGradient(0, 0, 4, 0, 0, 46)
    cone.addColorStop(0, 'rgba(179, 38, 30, 0.45)')
    cone.addColorStop(1, 'rgba(179, 38, 30, 0)')
    ctx.fillStyle = cone
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.arc(0, 0, 46, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#b3261e'
    ctx.beginPath()
    ctx.moveTo(0, -13)
    ctx.lineTo(5, -5)
    ctx.lineTo(-5, -5)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
    ctx.beginPath()
    ctx.arc(px, pz, 9, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(179, 38, 30, 0.2)'
    ctx.fill()
    ctx.beginPath()
    ctx.arc(px, pz, 5, 0, Math.PI * 2)
    ctx.fillStyle = '#b3261e'
    ctx.fill()
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 2
    ctx.stroke()

    // compass rose
    ctx.save()
    ctx.translate(w - 40, 96)
    ctx.globalAlpha = 0.85
    ctx.beginPath()
    ctx.arc(0, 0, 22, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(244, 236, 216, 0.8)'
    ctx.fill()
    ctx.strokeStyle = '#3b2a1a'
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.fillStyle = '#3b2a1a'
    ctx.beginPath()
    ctx.moveTo(0, -18)
    ctx.lineTo(5, 0)
    ctx.lineTo(0, -3)
    ctx.lineTo(-5, 0)
    ctx.closePath()
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(0, 18)
    ctx.lineTo(5, 0)
    ctx.lineTo(0, 3)
    ctx.lineTo(-5, 0)
    ctx.closePath()
    ctx.stroke()
    ctx.font = 'bold 11px Georgia, serif'
    ctx.textAlign = 'center'
    ctx.fillText('N', 0, -26 + 2)
    ctx.restore()

    // scale bar: the longest round length that fits in ~160 px
    const bar = [50, 100, 250, 500, 1000].filter((m) => m * k <= 160).pop() ?? 50
    ctx.save()
    ctx.translate(16, 96)
    ctx.fillStyle = 'rgba(244, 236, 216, 0.85)'
    ctx.fillRect(-6, -18, bar * k + 12, 26)
    ctx.fillStyle = '#3b2a1a'
    ctx.fillRect(0, 0, bar * k, 3)
    ctx.fillStyle = '#f4ecd8'
    ctx.fillRect((bar / 2) * k, 0.5, (bar / 2) * k - 0.5, 2)
    ctx.fillStyle = '#3b2a1a'
    ctx.font = '11px Georgia, serif'
    ctx.fillText(`${bar} m`, 0, -5)
    ctx.restore()

    hits.current = found
  }, [valley, run, bearing, vp, eco, tick, trailAt])

  // ---- zoom and pan: wheel, drag, pinch, +/- buttons; a tap (no drag) sets the bearing ----
  const toWorld = (px: number, py: number) => {
    const k = mapScale(vp, view.current.zoom)
    return { x: (px - vp.w / 2) / k + view.current.cx, z: (py - vp.h / 2) / k + view.current.cz }
  }
  const zoomAt = (px: number, py: number, zoom: number) => {
    const at = toWorld(px, py)
    const z = Math.min(MAX_ZOOM, Math.max(1, zoom))
    const k = mapScale(vp, z)
    view.current = clampView({ zoom: z, cx: at.x - (px - vp.w / 2) / k, cz: at.z - (py - vp.h / 2) / k })
    redraw()
  }
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef({ moved: 0, pinch: 0 })
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return // right / middle click: not a pan, not a bearing
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 1) gesture.current = { moved: 0, pinch: 0 }
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      gesture.current.pinch = Math.hypot(a.x - b.x, a.y - b.y)
      gesture.current.moved = 99 // two fingers never set a bearing
    }
  }
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    let prev = pointers.current.get(e.pointerId)
    // a mouse whose release was swallowed (context menu…): forget it
    if (prev && e.pointerType === 'mouse' && e.buttons === 0) {
      pointers.current.delete(e.pointerId)
      prev = undefined
    }
    if (!prev) {
      // a mouse hovering: what is under it
      if (e.pointerType === 'mouse') hoverAt(e.clientX, e.clientY)
      return
    }
    const cur = { x: e.clientX, y: e.clientY }
    pointers.current.set(e.pointerId, cur)
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      const d = Math.hypot(a.x - b.x, a.y - b.y)
      if (gesture.current.pinch > 0) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, (view.current.zoom * d) / gesture.current.pinch)
      gesture.current.pinch = d
      return
    }
    if (pointers.current.size !== 1) return // three fingers or more: nothing
    const dx = cur.x - prev.x
    const dy = cur.y - prev.y
    gesture.current.moved += Math.abs(dx) + Math.abs(dy)
    if (gesture.current.moved < 6) return
    setHover(null)
    const k = mapScale(vp, view.current.zoom)
    view.current = clampView({ ...view.current, cx: view.current.cx - dx / k, cz: view.current.cz - dy / k })
    redraw()
  }
  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const was = pointers.current.get(e.pointerId)
    pointers.current.delete(e.pointerId)
    if (!was || pointers.current.size > 0 || gesture.current.moved >= 6) return
    const p = toWorld(e.clientX, e.clientY)
    const run = useJourney.getState().run
    if (run) setBearing(bearingTo(run.x, run.z, p.x, p.z))
  }
  // wheels report pixels, lines (Firefox) or pages: all in pixels
  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const dy = e.deltaY * (e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? vp.h : 1)
    zoomAt(e.clientX, e.clientY, view.current.zoom * Math.exp(-dy * 0.0015))
  }
  const centerOnMe = () => {
    const run = useJourney.getState().run
    if (!run) return
    view.current = clampView({ zoom: Math.max(view.current.zoom, 3), cx: run.x, cz: run.z })
    redraw()
  }

  const hoverAt = (mx: number, my: number) => {
    let best: Hit | null = null
    let bd = 12
    for (const h of hits.current) {
      const d = Math.hypot(h.x - mx, h.y - my)
      if (d < bd) {
        bd = d
        best = h
      }
    }
    setHover((prev) => (prev === best ? prev : best))
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase()
      // the map is a tool: close it to walk on
      if (k === 'j') setJournal((v) => !v)
      else if (k === 'escape' && journalOpen.current) setJournal(false)
      else if (k === 'm' || k === 'x' || k === 'escape') enterScene()
      else if (k === 'g' && new URLSearchParams(window.location.search).get('debug') === '1') setEco((v) => !v)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [enterScene])

  if (!valley || !run) return null
  const lv = level !== null ? levelById(level) : undefined
  const next = lv ? LEVELS.find((l) => l.id === lv.id + 1) : undefined
  const playing = run.status === 'playing'
  const sleeping = run.hour >= 20 || run.hour < 7
  let km = 0
  for (let i = 2; i < run.path.length; i += 2) km += Math.hypot(run.path[i] - run.path[i - 2], run.path[i + 1] - run.path[i - 1])
  km /= 1000
  const hoursUsed = (run.day - 1) * 24 + run.hour - 8
  const recent = run.log.slice(-30).reverse() // the journal menu: the whole saved log, newest first
  const seenKinds = new Set<MarkerKind>(['start', ...run.marks.map((m) => m.kind)])
  for (const l of valley.landmarks) if (fogAt(valley.map, run.fog, l.x, l.z) !== FOG_UNSEEN) seenKinds.add(l.kind)
  const goal = GOALS[valley.goal.kind]
  const goalSeen = run.marks.some((m) => m.kind === 'village') || (() => {
    const f = fogAt(valley.map, run.fog, valley.goal.x, valley.goal.z)
    return goal.visibleFar ? f !== FOG_UNSEEN : !!run.goalSeen
  })()
  if (goalSeen) seenKinds.add(valley.goal.kind)
  const legend = (Object.keys(MARKER_NAME) as MarkerKind[]).filter((kd) => seenKinds.has(kd) && kd !== 'village')
  if (goalSeen && valley.goal.kind === 'village') legend.push('village')
  const cluesFound = run.found?.length ?? 0
  // the level's score: his traces are the story clues (not the plain GR posts)
  const done = lv
    ? completion(
        lv.spec,
        run.items ?? [],
        (() => {
          // grouped by name (two boot prints count as one line, 1/2); the cut post and the closure notice are two
          // ways to the same discovery (how he left the trail): either one counts
          const groups = new Map<string, { name: string; found: number; of: number }>()
          const either = { name: 'Where he left the trail', found: 0, of: 1 }
          valley.clues.forEach((c, i) => {
            if ((c.kind === 'waymark' && !c.broken && !c.his) || c.crumb) return
            const seen = run.found?.includes(i) ?? false
            if (c.broken || c.kind === 'notice') {
              if (seen) either.found = 1
              groups.set(either.name, either)
              return
            }
            const name = c.name ?? CLUES[c.kind].name
            const g = groups.get(name) ?? { name, found: 0, of: 0 }
            g.of++
            if (seen) g.found++
            groups.set(name, g)
          })
          return [...groups.values()]
        })(),
        run.status === 'won',
      )
    : null
  const record = result && (!result.previous || result.time.seconds < result.previous.seconds)

  return (
    <div className="topo-bg fixed inset-0 overflow-hidden font-serif text-[var(--ink)]">
      {/* the map, full screen: drag to pan, wheel or pinch to zoom, tap to set a bearing */}
      <canvas
        ref={canvasRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={(e) => pointers.current.delete(e.pointerId)}
        onLostPointerCapture={(e) => pointers.current.delete(e.pointerId)}
        onContextMenu={(e) => e.preventDefault()}
        onPointerLeave={() => setHover(null)}
        onWheel={onWheel}
        style={{ width: vp.w, height: vp.h }}
        className="absolute inset-0 cursor-crosshair touch-none"
      />
      {hover && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded border border-[#3b2a1a]/50 bg-[#fbf3df] px-2 py-1 text-xs shadow"
          style={{ left: hover.x, top: hover.y - 12 }}
        >
          <div className="font-bold">{hover.label}</div>
          {hover.sub && <div className="opacity-70">{hover.sub}</div>}
        </div>
      )}
      {/* top bar */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center gap-3 bg-gradient-to-b from-black/50 to-transparent px-4 pb-6 pt-2 text-amber-50" style={{ paddingTop: 'calc(0.5rem + env(safe-area-inset-top))' }}>
        <a href="/" className="pointer-events-auto btn-game ghost !border-amber-100/40 !bg-black/20 !px-3 !py-1 !text-amber-50">
          ← Menu
        </a>
        <div className="min-w-0 flex-1 truncate">
          {lv ? (
            <>
              <span className="text-xs uppercase tracking-[0.2em] text-amber-200/70">Level {lv.id}</span>{' '}
              <span className="text-lg font-bold">{lv.name}</span>
            </>
          ) : (
            <>
              <span className="text-xs uppercase tracking-[0.2em] text-amber-200/70">Free valley</span>{' '}
              <span className="select-all font-mono text-sm">{valley.seed}</span>
            </>
          )}
        </div>
        <div className="flex items-center gap-2 rounded-full bg-black/30 px-3 py-1 text-sm">
          <span title="Real time on this level">⏱ <Clock /></span>
        </div>
        <div className="rounded-full bg-amber-100 px-3 py-1 text-sm font-bold text-[var(--ink)]">
          {formatHour(run.hour % 24)} {sleeping ? '☾' : '☀'}
          {minutesLeft(run) !== null && <> · {Math.ceil(minutesLeft(run)!)} min left</>}
        </div>
      </header>


      {/* zoom */}
      <div className="absolute top-1/2 z-10 flex -translate-y-1/2 flex-col gap-2" style={{ right: 'calc(0.75rem + env(safe-area-inset-right))' }}>
        {[
          ['+', () => zoomAt(vp.w / 2, vp.h / 2, view.current.zoom * 1.6), 'Zoom in'],
          ['−', () => zoomAt(vp.w / 2, vp.h / 2, view.current.zoom / 1.6), 'Zoom out'],
          ['◎', centerOnMe, 'Where I am'],
        ].map(([label, fn, title]) => (
          <button key={label as string} title={title as string} onClick={fn as () => void} className="paper h-10 w-10 rounded-full text-lg font-bold shadow ring-1 ring-black/30">
            {label as string}
          </button>
        ))}
      </div>

      {/* bearing */}
      <div className="paper absolute left-1/2 z-10 -translate-x-1/2 rounded-full px-4 py-1.5 text-center text-sm shadow ring-1 ring-black/30" style={{ bottom: 'calc(6.5rem + env(safe-area-inset-bottom))' }}>
        {bearing === null ? (
          <span className="italic opacity-70">Tap the map to choose a bearing</span>
        ) : (
          <>
            Heading <b>{compassName(bearing)}</b> · {Math.round(bearing)}°
          </>
        )}
      </div>

      {/* journal (left), back on foot (right, where the action buttons are on foot) */}
      <button
        className="btn-game absolute z-10 !rounded-full !px-5 !py-3"
        style={{ bottom: 'calc(1.5rem + env(safe-area-inset-bottom))', left: 'calc(1.5rem + env(safe-area-inset-left))' }}
        onClick={() => setJournal(true)}
      >
        📓 Journal <span className="kbd hidden sm:inline">J</span>
      </button>
      <button
        className="btn-game green absolute z-10 !rounded-full !px-5 !py-3 text-lg"
        style={{ bottom: 'calc(1.5rem + env(safe-area-inset-bottom))', right: 'calc(1.25rem + env(safe-area-inset-right))' }}
        disabled={!playing}
        onClick={enterScene}
      >
        🥾 Back on foot <span className="kbd hidden sm:inline">M</span>
      </button>

      {journal && (
        <div className="absolute inset-0 z-20 flex bg-black/40" onClick={() => setJournal(false)}>
          <aside
            className="paper flex h-full w-full max-w-sm flex-col gap-4 overflow-y-auto p-4 shadow-[0_12px_40px_rgba(0,0,0,0.5)]"
            style={{ paddingTop: 'calc(1rem + env(safe-area-inset-top))', paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">Journal</h2>
              <button className="btn-game ghost !px-3 !py-1" onClick={() => setJournal(false)}>
                ✕
              </button>
            </div>
            <div className="space-y-3">
              <Bar label="Energy" value={run.energy} color="linear-gradient(90deg,#5f8a43,#8db35a)" note={run.energy < 20 ? 'tired' : undefined} />
              <Bar
                label="Health"
                value={run.health}
                color="linear-gradient(90deg,#9a2a1e,#cf5a3a)"
                note={run.health <= 0 ? 'too hurt to walk' : run.health < HURT ? 'hurt: slower' : undefined}
              />
            </div>

            <div className="flex items-center gap-3 rounded-md border border-[#3b2a1a]/25 bg-[#3b2a1a]/5 p-2">
              <MarkerIcon kind={valley.goal.kind} />
              <div className="flex-1 text-sm">
                <div className="text-xs font-bold uppercase tracking-wider opacity-60">Looking for</div>
                <div className="font-bold">{goalSeen ? goal.name : `${goal.name}?`}</div>
              </div>
              {valley.clues.length > 0 && (
                <div className="text-right text-sm" title="Clues point to the next clue; the last one to the goal">
                  <div className="text-xs font-bold uppercase tracking-wider opacity-60">Clues</div>
                  <div className="font-bold tabular-nums">
                    {cluesFound} / {valley.clues.length}
                  </div>
                </div>
              )}
            </div>

            <div>
              <h3 className="mb-1 text-xs font-bold uppercase tracking-[0.2em] opacity-60">Journal</h3>
              <ul className="space-y-1.5 text-sm italic">
                {recent.map((s, i) => (
                  <li key={run.log.length - i} className={i === 0 ? 'font-bold not-italic' : 'opacity-60'}>
                    {s.message}
                  </li>
                ))}
              </ul>
            </div>
            <p className="text-xs opacity-60">
              {km.toFixed(1)} km walked · {run.marks.length} places found · clues point to the next clue, the last one to the goal. Tap the map to set a bearing: it shows on your compass.
            </p>
            {legend.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <span className="font-bold uppercase tracking-wider opacity-60">Found</span>
                {legend.map((kd) => (
                  <span key={kd} className="flex items-center gap-1">
                    <MarkerIcon kind={kd} />
                    {MARKER_NAME[kd]}
                  </span>
                ))}
              </div>
            )}
          </aside>
        </div>
      )}

      {!playing && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/55 p-4">
          <div className="paper w-full max-w-md rounded-xl p-6 text-center shadow-2xl ring-2 ring-[#3b2a1a]/60">
            <div className="mb-1 text-5xl">{run.status === 'won' ? (lv?.spec.choice === 'ending' ? '🔥' : '🏡') : '🌲'}</div>
            <h2 className="mb-1 text-3xl font-bold">
              {run.status === 'won' ? (lv?.spec.choice === 'ending' ? 'You found him' : lv ? 'Level complete!' : 'You made it!') : 'Lost for good'}
            </h2>
            <p className="mb-4 italic opacity-80">
              {run.status === 'won' ? (valley.found ?? goal.found) : 'Nobody is looking for you here any more.'}
            </p>
            {run.status === 'won' && goal.note && (
              // his note: handwriting on a scrap of paper, then your answer
              <div className="mb-4">
                <div
                  className="mx-auto mb-3 max-w-xs -rotate-1 rounded-sm bg-[#f4efe2] px-5 py-4 text-left text-lg leading-snug text-[#2b2a33] shadow-md"
                  style={{ fontFamily: '"Segoe Script", "Bradley Hand", "Comic Sans MS", cursive' }}
                >
                  {goal.note.map((l, i) => (
                    <div key={i}>{l}</div>
                  ))}
                </div>
                {goal.reply && <p className="font-serif text-lg font-bold">{goal.reply}</p>}
              </div>
            )}
            {run.status === 'won' && lv?.spec.reward && (
              <p className="mb-3 text-sm">
                You take: <b>{lv.spec.reward.text}</b>
              </p>
            )}
            {run.status === 'won' && lv?.spec.choice && <StoryChoice key={runId} kind={lv.spec.choice} onDone={() => setAnswered(true)} />}
            {run.status === 'won' && lv?.spec.after && <p className="mb-4 text-sm italic opacity-80">{lv.spec.after}</p>}
            {done && run.status === 'won' && (
              // what you found by name; what you missed only as a count (something was there, not where)
              <div className="mb-4 rounded bg-[#3b2a1a]/10 p-3 text-left text-sm">
                {(
                  [
                    ['Side quests', done.sides],
                    ['His traces', done.traces],
                  ] as const
                ).map(([label, l]) => {
                  if (!l.length) return null
                  const missed = l.reduce((a, x) => a + x.of - x.found, 0)
                  return (
                    <div key={label} className="mb-1">
                      <span className="text-xs uppercase opacity-60">{label} </span>
                      {l.filter((x) => x.found > 0).map((x, i) => (
                        <span key={i} className="mr-2">
                          ▣ {x.name}
                          {x.of > 1 ? ` ${x.found}/${x.of}` : ''}
                        </span>
                      ))}
                      {missed > 0 && <span className="opacity-60">▢ {missed} missed</span>}
                    </div>
                  )
                })}
                <div className="mt-2 text-center text-2xl font-bold">{done.percent} %</div>
              </div>
            )}
            <div className="mb-4 grid grid-cols-3 gap-2 text-sm">
              <div className="rounded bg-[#3b2a1a]/10 p-2">
                <div className="text-xs uppercase opacity-60">Time</div>
                <div className="text-lg font-bold tabular-nums">{formatDuration(result?.time.seconds ?? useClock.getState().seconds)}</div>
              </div>
              <div className="rounded bg-[#3b2a1a]/10 p-2">
                <div className="text-xs uppercase opacity-60">In game</div>
                <div className="text-lg font-bold">{Math.round(hoursUsed)} h</div>
              </div>
              <div className="rounded bg-[#3b2a1a]/10 p-2">
                <div className="text-xs uppercase opacity-60">Walked</div>
                <div className="text-lg font-bold">{km.toFixed(1)} km</div>
              </div>
            </div>
            {result && lv && (
              <p className="mb-4 text-sm">
                {record ? (
                  <span className="rounded-full bg-[var(--moss)] px-3 py-1 font-bold text-amber-50">★ New best time</span>
                ) : (
                  <>Best: <b>{formatDuration(result.previous!.seconds)}</b></>
                )}
              </p>
            )}
            <div className="flex flex-wrap justify-center gap-2">
              {run.status === 'won' && next && (!lv?.spec.choice || answered) && (
                <a className="btn-game green" href={`/play?level=${next.id}`}>
                  Next: {next.name} →
                </a>
              )}
              <button className="btn-game" onClick={() => start(valley.seed)}>
                {run.status === 'won' ? 'Replay' : 'Try again'}
              </button>
              {lv ? (
                <a className="btn-game ghost" href="/">
                  Menu
                </a>
              ) : (
                <button className="btn-game ghost" onClick={() => start(randomSeed())}>
                  New valley
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
