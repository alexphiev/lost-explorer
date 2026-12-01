'use client'
import { useRef } from 'react'
import { pressKey, touchInput } from '@/game/state/touch'

const STICK_R = 56 // px: how far the knob travels
const DIR = 0.38 // share of the travel before a direction counts (8 directions, like the arrow keys)
const RUN = 0.92 // pushed to the rim: run

/** Left thumb: a semi-transparent joystick. Pushed to its rim, the explorer runs. */
function Joystick() {
  const knob = useRef<HTMLDivElement>(null)
  const origin = useRef<{ x: number; y: number; id: number } | null>(null)
  const set = (nx: number, ny: number) => {
    touchInput.forward = -ny > DIR
    touchInput.backward = ny > DIR
    touchInput.leftward = -nx > DIR
    touchInput.rightward = nx > DIR
    touchInput.run = Math.hypot(nx, ny) > RUN
    if (knob.current) knob.current.style.transform = `translate(${nx * STICK_R}px, ${ny * STICK_R}px)`
  }
  return (
    <div
      className="pointer-events-auto absolute bottom-6 left-6 h-36 w-36 touch-none select-none rounded-full border-2 border-white/30 bg-white/10"
      onPointerDown={(e) => {
        const r = e.currentTarget.getBoundingClientRect()
        origin.current = { x: r.left + r.width / 2, y: r.top + r.height / 2, id: e.pointerId }
        e.currentTarget.setPointerCapture(e.pointerId)
        const dx = e.clientX - origin.current.x
        const dy = e.clientY - origin.current.y
        const l = Math.max(STICK_R, Math.hypot(dx, dy))
        set(dx / l, dy / l)
      }}
      onPointerMove={(e) => {
        const o = origin.current
        if (!o || o.id !== e.pointerId) return
        const dx = e.clientX - o.x
        const dy = e.clientY - o.y
        const l = Math.max(STICK_R, Math.hypot(dx, dy))
        set(dx / l, dy / l)
      }}
      onPointerUp={() => {
        origin.current = null
        set(0, 0)
      }}
      onPointerCancel={() => {
        origin.current = null
        set(0, 0)
      }}
    >
      <div ref={knob} className="absolute left-1/2 top-1/2 -ml-8 -mt-8 h-16 w-16 rounded-full border-2 border-white/50 bg-white/30" />
    </div>
  )
}

/** A round button. `hold` keeps it pressed while the finger is down (jump, binoculars); else one tap = one key. */
function Btn({ label, sub, onDown, onUp, big = false }: { label: string; sub?: string; onDown: () => void; onUp?: () => void; big?: boolean }) {
  return (
    <button
      className={`pointer-events-auto flex touch-none select-none flex-col items-center justify-center rounded-full border-2 border-white/40 bg-black/35 font-mono text-white active:bg-white/35 ${big ? 'h-20 w-20 text-base' : 'h-14 w-14 text-xs'}`}
      onPointerDown={(e) => {
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        onDown()
      }}
      onPointerUp={() => onUp?.()}
      onPointerCancel={() => onUp?.()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="font-bold">{label}</span>
      {sub && <span className="text-[10px] opacity-70">{sub}</span>}
    </button>
  )
}

/**
 * Phone and tablet controls: joystick bottom left, actions bottom right (jump, climb / look around, camp, rest,
 * torch, binoculars), menu buttons top left (menu, map, sound). Drag anywhere else to turn the camera, pinch to zoom.
 */
export default function TouchControls({ nearCamp, torch, binoculars, muted }: { nearCamp: boolean; torch: boolean; binoculars: boolean; muted: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-10" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <Joystick />
      <div className="absolute bottom-6 right-5 flex items-end gap-3">
        <div className="flex flex-col gap-3">
          {binoculars && <Btn label="B" sub="look far" onDown={() => pressKey('b')} onUp={() => pressKey('b', 'keyup')} />}
          {torch && <Btn label="T" sub="torch" onDown={() => pressKey('t')} />}
          <Btn label={nearCamp ? 'R' : 'C'} sub={nearCamp ? 'rest' : 'camp'} onDown={() => pressKey(nearCamp ? 'r' : 'c')} />
        </div>
        <div className="flex flex-col items-center gap-3">
          <Btn label="E" sub="climb" onDown={() => pressKey('e')} />
          <Btn
            big
            label="Jump"
            onDown={() => {
              touchInput.jump = true
            }}
            onUp={() => {
              touchInput.jump = false
            }}
          />
        </div>
      </div>
      <div className="absolute left-3 top-3 flex gap-2" style={{ marginTop: 'env(safe-area-inset-top)' }}>
        <a href="/" className="pointer-events-auto rounded bg-black/45 px-3 py-2 font-mono text-xs text-white">
          ← Menu
        </a>
        <button className="pointer-events-auto rounded bg-black/45 px-3 py-2 font-mono text-xs text-white" onClick={() => pressKey('m')}>
          Map
        </button>
        <button className="pointer-events-auto rounded bg-black/45 px-3 py-2 font-mono text-xs text-white" onClick={() => pressKey('n')}>
          {muted ? '🔇' : '🔊'}
        </button>
      </div>
    </div>
  )
}
