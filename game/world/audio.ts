/**
 * Procedural sounds for the 3D scene (Web Audio, no files): footsteps by ground, splashes and strokes,
 * running water, wind, birds by day and owls at night, crickets and frogs at dusk, a woodpecker and a buzzard by day. One engine per scene; everything goes through a master gain (mute).
 */
export type Surface = 'grass' | 'rock' | 'water' | 'litter'

export interface SoundEngine {
  ctx: AudioContext
  step: (surface: Surface, loud: number) => void
  stroke: (loud: number) => void
  /** ambient levels 0..1, eased */
  setAmbient: (water: number, rushing: number, wind: number) => void
  chirp: (pan: number, loud: number) => void
  /** a tawny owl: `answer` = the female's sharp 'ke-wick' instead of the male's hoot */
  hoot: (pan: number, loud: number, answer: boolean) => void
  /** crickets in the grass, 0..1, eased (dusk and night) */
  setCrickets: (level: number) => void
  /** a frog by the water */
  croak: (pan: number, loud: number) => void
  /** a woodpecker drumming on a trunk */
  drum: (pan: number, loud: number) => void
  /** a buzzard's mewing cry from high up */
  mew: (pan: number, loud: number) => void
  setMuted: (m: boolean) => void
  close: () => void
}

export function createSoundEngine(muted: boolean): SoundEngine {
  const ctx = new AudioContext()
  const master = ctx.createGain()
  master.gain.value = muted ? 0 : 0.9
  master.connect(ctx.destination)

  // 2 s of white noise, shared by every noisy sound
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const data = noise.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1

  const loop = (type: BiquadFilterType, freq: number, q: number) => {
    const src = ctx.createBufferSource()
    src.buffer = noise
    src.loop = true
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = freq
    f.Q.value = q
    const g = ctx.createGain()
    g.gain.value = 0
    src.connect(f).connect(g).connect(master)
    src.start()
    return { f, g }
  }
  // babbling stream (bright), river rush (low), wind (moving band)
  const babble = loop('bandpass', 1700, 0.6)
  const rush = loop('lowpass', 500, 0.5)
  const wind = loop('bandpass', 380, 0.8)

  // crickets: a 4.4 kHz tone pulsed ~28×/s, in trills about 2.4×/s; its gain follows setCrickets
  const crickets = (() => {
    const tone = ctx.createOscillator()
    tone.frequency.value = 4400
    const pulse = ctx.createGain()
    pulse.gain.value = 0.5
    const pulseLfo = ctx.createOscillator()
    pulseLfo.frequency.value = 28
    const pulseDepth = ctx.createGain()
    pulseDepth.gain.value = 0.5
    pulseLfo.connect(pulseDepth).connect(pulse.gain)
    const trill = ctx.createGain()
    trill.gain.value = 0.5
    const trillLfo = ctx.createOscillator()
    trillLfo.type = 'square'
    trillLfo.frequency.value = 2.4
    const trillDepth = ctx.createGain()
    trillDepth.gain.value = 0.5
    // smoothed, so the square doesn't click on and off
    const soften = ctx.createBiquadFilter()
    soften.type = 'lowpass'
    soften.frequency.value = 40
    trillLfo.connect(soften).connect(trillDepth).connect(trill.gain)
    const level = ctx.createGain()
    level.gain.value = 0
    const p = ctx.createStereoPanner()
    p.pan.value = 0.3
    tone.connect(pulse).connect(trill).connect(level).connect(p).connect(master)
    tone.start()
    pulseLfo.start()
    trillLfo.start()
    return level
  })()

  const burst = (when: number, dur: number, type: BiquadFilterType, freq: number, q: number, gain: number, pan = 0) => {
    const src = ctx.createBufferSource()
    src.buffer = noise
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = freq
    f.Q.value = q
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, when)
    g.gain.linearRampToValueAtTime(gain, when + Math.min(0.012, dur * 0.2))
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur)
    const p = ctx.createStereoPanner()
    p.pan.value = pan
    src.connect(f).connect(g).connect(p).connect(master)
    src.start(when, Math.random() * 1.8, dur + 0.05)
  }
  const thump = (when: number, freq: number, gain: number) => {
    const o = ctx.createOscillator()
    o.frequency.setValueAtTime(freq, when)
    o.frequency.exponentialRampToValueAtTime(freq * 0.5, when + 0.08)
    const g = ctx.createGain()
    g.gain.setValueAtTime(gain, when)
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.1)
    o.connect(g).connect(master)
    o.start(when)
    o.stop(when + 0.12)
  }

  return {
    ctx,
    step(surface, loud) {
      const t = ctx.currentTime
      const v = (0.25 + 0.75 * loud) * 0.35 // playtest: steps were too loud
      const jitter = 0.85 + Math.random() * 0.3
      if (surface === 'water') {
        burst(t, 0.25, 'lowpass', 600 * jitter, 1.5, 0.6 * v)
      } else if (surface === 'litter') {
        // dry leaves and needles: a light, crackly crunch
        burst(t, 0.11, 'highpass', 2600 * jitter, 0.7, 0.22 * v)
        burst(t + 0.015, 0.08, 'bandpass', 4200 * jitter, 2, 0.12 * v)
        thump(t, 70 * jitter, 0.08 * v)
      } else if (surface === 'rock') {
        burst(t, 0.07, 'bandpass', 2200 * jitter, 2.5, 0.35 * v)
        thump(t, 110 * jitter, 0.25 * v)
      } else {
        // grass and earth: a soft crunch
        burst(t, 0.13, 'bandpass', 1300 * jitter, 0.9, 0.3 * v)
        burst(t + 0.02, 0.09, 'highpass', 4500, 0.6, 0.06 * v)
        thump(t, 75 * jitter, 0.12 * v)
      }
    },
    stroke(loud) {
      // a hand entering the water: a low, closing slosh (falling low-pass) and a couple of bubbly blips, no hiss
      const t = ctx.currentTime
      const v = 0.25 + 0.35 * loud
      const src = ctx.createBufferSource()
      src.buffer = noise
      const f = ctx.createBiquadFilter()
      f.type = 'lowpass'
      f.Q.value = 2
      f.frequency.setValueAtTime(900 + Math.random() * 300, t)
      f.frequency.exponentialRampToValueAtTime(180, t + 0.35)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(v * 0.5, t + 0.04)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4)
      const pan = ctx.createStereoPanner()
      pan.pan.value = (Math.random() - 0.5) * 0.5
      src.connect(f).connect(g).connect(pan).connect(master)
      src.start(t, Math.random() * 1.5, 0.45)
      for (let i = 0; i < 2; i++) {
        const bt = t + 0.05 + Math.random() * 0.15
        const o = ctx.createOscillator()
        const f0 = 250 + Math.random() * 350
        o.frequency.setValueAtTime(f0, bt)
        o.frequency.exponentialRampToValueAtTime(f0 * 2.2, bt + 0.05)
        const og = ctx.createGain()
        og.gain.setValueAtTime(0, bt)
        og.gain.linearRampToValueAtTime(v * 0.06, bt + 0.005)
        og.gain.exponentialRampToValueAtTime(0.0001, bt + 0.06)
        o.connect(og).connect(pan)
        o.start(bt)
        o.stop(bt + 0.07)
      }
    },
    setAmbient(water, rushing, w) {
      const t = ctx.currentTime
      // kept low: noise beds tire the ear fast (playtest: −75 %)
      babble.g.gain.setTargetAtTime(water * 0.035, t, 0.4)
      rush.g.gain.setTargetAtTime(rushing * 0.05, t, 0.5)
      wind.g.gain.setTargetAtTime(w * 0.055, t, 1.2)
      // gusts: the band wanders
      wind.f.frequency.setTargetAtTime(260 + Math.random() * 380 * (0.4 + w), t, 1.5)
      babble.f.frequency.setTargetAtTime(1500 + Math.random() * 500, t, 0.3)
    },
    chirp(pan, loud) {
      // a little bird: 2–5 quick rising whistles
      const n = 2 + Math.floor(Math.random() * 4)
      const base = 2600 + Math.random() * 1600
      const p = ctx.createStereoPanner()
      p.pan.value = pan
      p.connect(master)
      for (let i = 0; i < n; i++) {
        const t = ctx.currentTime + i * (0.09 + Math.random() * 0.05)
        const o = ctx.createOscillator()
        o.type = 'sine'
        o.frequency.setValueAtTime(base, t)
        o.frequency.exponentialRampToValueAtTime(base * (1.2 + Math.random() * 0.4), t + 0.06)
        const g = ctx.createGain()
        g.gain.setValueAtTime(0, t)
        g.gain.linearRampToValueAtTime(0.06 * loud, t + 0.01)
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07)
        o.connect(g).connect(p)
        o.start(t)
        o.stop(t + 0.08)
      }
    },
    hoot(pan, loud, answer) {
      const p = ctx.createStereoPanner()
      p.pan.value = pan
      // a little air around it: a soft low-pass, the owl is somewhere in the trees
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 1800
      lp.connect(p).connect(master)
      const note = (t: number, f0: number, f1: number, dur: number, vol: number, wobble = 0) => {
        const o = ctx.createOscillator()
        o.type = 'sine'
        o.frequency.setValueAtTime(f0, t)
        o.frequency.exponentialRampToValueAtTime(f1, t + dur)
        if (wobble) {
          // the long quavering 'hoo-oo-oo'
          const lfo = ctx.createOscillator()
          lfo.frequency.value = 9
          const depth = ctx.createGain()
          depth.gain.value = wobble
          lfo.connect(depth).connect(o.frequency)
          lfo.start(t)
          lfo.stop(t + dur + 0.05)
        }
        const g = ctx.createGain()
        g.gain.setValueAtTime(0, t)
        g.gain.linearRampToValueAtTime(vol * loud, t + Math.min(0.08, dur * 0.3))
        g.gain.setValueAtTime(vol * loud, t + dur * 0.7)
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
        o.connect(g).connect(lp)
        o.start(t)
        o.stop(t + dur + 0.02)
      }
      const t = ctx.currentTime + 0.05
      if (answer) {
        // 'ke-wick': a sharp rise and drop
        note(t, 1100, 1500, 0.12, 0.05)
        note(t + 0.13, 1500, 950, 0.22, 0.05)
      } else {
        // 'hooo' … pause … 'hu' 'hu-hu-hooo' (quavering)
        note(t, 430, 395, 0.6, 0.09)
        note(t + 1.6, 410, 400, 0.12, 0.05)
        note(t + 1.85, 420, 390, 1.1, 0.08, 14)
      }
    },
    setCrickets(level) {
      crickets.gain.setTargetAtTime(0.012 * level, ctx.currentTime, 1.5)
    },
    croak(pan, loud) {
      // 'kroak': a few fast pulses of low, nasal noise
      const t = ctx.currentTime + 0.02
      const n = 3 + Math.floor(Math.random() * 3)
      for (let i = 0; i < n; i++) burst(t + i * 0.045, 0.05, 'bandpass', 520 + Math.random() * 80, 6, 0.09 * loud, pan)
    },
    drum(pan, loud) {
      // 14–20 knocks, quickening and fading
      const t = ctx.currentTime + 0.02
      const n = 14 + Math.floor(Math.random() * 7)
      let at = t
      for (let i = 0; i < n; i++) {
        burst(at, 0.025, 'bandpass', 1300 + Math.random() * 200, 4, 0.06 * loud * (1 - i / (n + 4)), pan)
        at += 0.06 - i * 0.0012
      }
    },
    mew(pan, loud) {
      // 'peee-yow': a falling, slightly hoarse whistle
      const t = ctx.currentTime + 0.02
      const o = ctx.createOscillator()
      o.type = 'sawtooth'
      o.frequency.setValueAtTime(2900, t)
      o.frequency.exponentialRampToValueAtTime(1600, t + 0.85)
      const f = ctx.createBiquadFilter()
      f.type = 'bandpass'
      f.frequency.value = 2400
      f.Q.value = 2
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(0.05 * loud, t + 0.12)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9)
      const p = ctx.createStereoPanner()
      p.pan.value = pan
      o.connect(f).connect(g).connect(p).connect(master)
      o.start(t)
      o.stop(t + 0.95)
    },
    setMuted(m) {
      master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.05)
    },
    close() {
      void ctx.close()
    },
  }
}
