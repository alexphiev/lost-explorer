import { FOG_FAR, FOG_UNSEEN } from '@/game/core/viewshed'
import { isScrub, type Valley } from '@/game/core/valley'
import { createSite, type Ecotope } from '@/game/core/ecology'

type RGB = [number, number, number]
const hex = (h: number): RGB => [(h >> 16) & 255, (h >> 8) & 255, h & 255]
const WET = hex(0x8fae6a)
const DRY = hex(0xc8b878)
const FOREST = hex(0x6f8f55)
const HIGH = hex(0xb9ad8c)
const PEAK = hex(0xd8d0bc)
const SCRUB = hex(0x556b3a)
const PARCHMENT = hex(0xe9dfc6)
const WATER = hex(0x6d9bb0)
const SHORE = hex(0x8fb7c4)
const WATER_LINE = hex(0x4f7d92)
const STREAM = hex(0x5a8ca6)

const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

function baseColor(rel: number, moist: number, scrub: boolean): RGB {
  if (scrub) return SCRUB
  if (rel > 0.85) return PEAK
  if (rel > 0.65) return HIGH
  if (rel > 0.35) return mix(FOREST, HIGH, (rel - 0.35) / 0.3 * 0.4)
  return mix(DRY, WET, clamp01(moist))
}

/**
 * The map as a simplified drawing, not a copy of the 3D land: flat colour bands by height, a soft hillshade, thorn
 * thickets as dark patches, water as flat blue, and the lines (contours, shores, streams) as vectors, so they stay
 * sharp at any zoom. The land is built once per valley (`getMapLayers`); the fog is a separate overlay drawn on top
 * (`renderFog`), soft at its edges, so exploring only redraws that.
 */
export interface MapLayers {
  /** the land, MAP_RES² px covering the whole map (soft tints only: the lines are vectors) */
  base: HTMLCanvasElement
  /** world-coordinate paths, stroked by the caller with the transform applied */
  minor: Path2D
  major: Path2D
  shore: Path2D
  streams: Path2D
  rivers: Path2D
}

const MAP_RES = 1536
const cache = new WeakMap<Valley, MapLayers>()

// height bands, low to high: lush valley floor, meadow, dry slope, rock, summit
const BANDS: RGB[] = [hex(0xa9c47c), hex(0xb7cb84), hex(0xc8d08f), hex(0xd8cf98), hex(0xd6c49b), hex(0xc9bba3), hex(0xe0d9c8)]
const THICKET = hex(0x7d9a5c)
const SEA = hex(0x7fb0c6)
const SEA_SHALLOW = hex(0xa4cbd8)
const INK_MINOR = 'rgba(110, 84, 48, 0.32)'
const INK_MAJOR = 'rgba(100, 74, 40, 0.55)'
const INK_SHORE = 'rgba(58, 108, 134, 0.9)'
const INK_STREAM = '#4f86a3'

const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0))
  return t * t * (3 - 2 * t)
}

/** Marching squares: the segments where `g` crosses `level`, skipping cells where `skip` says so. */
function contour(path: Path2D, g: Float32Array, n: number, cell: number, half: number, level: number, skip?: Uint8Array) {
  const at = (ix: number, iz: number, jx: number, jz: number, a: number, b: number): [number, number] => {
    const t = (level - a) / (b - a || 1)
    return [-half + (ix + (jx - ix) * t) * cell, -half + (iz + (jz - iz) * t) * cell]
  }
  for (let iz = 0; iz < n - 1; iz++) {
    for (let ix = 0; ix < n - 1; ix++) {
      const i = iz * n + ix
      if (skip && skip[i]) continue
      const a = g[i], b = g[i + 1], c = g[i + n + 1], d = g[i + n]
      const k = (a >= level ? 1 : 0) | (b >= level ? 2 : 0) | (c >= level ? 4 : 0) | (d >= level ? 8 : 0)
      if (k === 0 || k === 15) continue
      const top = () => at(ix, iz, ix + 1, iz, a, b)
      const right = () => at(ix + 1, iz, ix + 1, iz + 1, b, c)
      const bottom = () => at(ix, iz + 1, ix + 1, iz + 1, d, c)
      const left = () => at(ix, iz, ix, iz + 1, a, d)
      const seg = (p: [number, number], q: [number, number]) => {
        path.moveTo(p[0], p[1])
        path.lineTo(q[0], q[1])
      }
      switch (k) {
        case 1: case 14: seg(left(), top()); break
        case 2: case 13: seg(top(), right()); break
        case 3: case 12: seg(left(), right()); break
        case 4: case 11: seg(right(), bottom()); break
        case 5: seg(left(), top()); seg(right(), bottom()); break
        case 6: case 9: seg(top(), bottom()); break
        case 7: case 8: seg(left(), bottom()); break
        case 10: seg(top(), right()); seg(left(), bottom()); break
      }
    }
  }
}

export function getMapLayers(valley: Valley): MapLayers {
  const hit = cache.get(valley)
  if (hit) return hit
  const t = valley.map
  const n = t.segments + 1
  const cell = t.size / t.segments
  const half = t.size / 2
  const h = new Float32Array(n * n)
  // a light blur of the heights: contours and shading without the terrain's per-cell noise
  for (let iz = 0; iz < n; iz++) {
    for (let ix = 0; ix < n; ix++) {
      let sum = 0
      let w = 0
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const jx = ix + dx, jz = iz + dz
          if (jx < 0 || jz < 0 || jx >= n || jz >= n) continue
          const k = dx === 0 && dz === 0 ? 4 : dx === 0 || dz === 0 ? 2 : 1
          sum += t.heights[jz * n + jx] * k
          w += k
        }
      }
      h[iz * n + ix] = sum / w
    }
  }
  // water depth (level − ground, −2 where dry), thicket mask, hillshade: all on the map grid
  const wet = new Float32Array(n * n)
  const thick = new Float32Array(n * n)
  const shade = new Float32Array(n * n)
  const under = new Uint8Array(n * n) // cells wholly under water: no contours there
  for (let iz = 0; iz < n; iz++) {
    for (let ix = 0; ix < n; ix++) {
      const i = iz * n + ix
      const x = -half + ix * cell
      const z = -half + iz * cell
      const lvl = valley.field.water(x, z)
      wet[i] = lvl === -Infinity ? -2 : Math.max(-2, Math.min(8, lvl - t.heights[i]))
      thick[i] = isScrub(valley.field, x, z) ? 1 : 0
      const hl = h[iz * n + Math.max(ix - 1, 0)]
      const hr = h[iz * n + Math.min(ix + 1, n - 1)]
      const hu = h[Math.max(iz - 1, 0) * n + ix]
      const hd = h[Math.min(iz + 1, n - 1) * n + ix]
      const dx = ((hr - hl) / (2 * cell)) * 2.2
      const dz = ((hd - hu) / (2 * cell)) * 2.2
      const dot = (dx * 0.6 + dz * 0.6 + 0.55) / Math.hypot(dx, dz, 1) // light from the north-west
      shade[i] = 0.84 + clamp01((dot + 0.2) / 1.3) * 0.26
    }
  }
  // the thicket mask blurred (rounded patches, not squares of map cells)
  for (let pass = 0; pass < 2; pass++) {
    const b = new Float32Array(n * n)
    for (let iz = 0; iz < n; iz++) {
      for (let ix = 0; ix < n; ix++) {
        let sum = 0
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) sum += thick[Math.min(n - 1, Math.max(0, iz + dz)) * n + Math.min(n - 1, Math.max(0, ix + dx))]
        b[iz * n + ix] = sum / 9
      }
    }
    thick.set(b)
  }
  for (let iz = 0; iz < n - 1; iz++) {
    for (let ix = 0; ix < n - 1; ix++) {
      const i = iz * n + ix
      under[i] = wet[i] > 0 && wet[i + 1] > 0 && wet[i + n] > 0 && wet[i + n + 1] > 0 ? 1 : 0
    }
  }

  // ---- the land: flat bands, thickets, shading, water ----
  const base = document.createElement('canvas')
  base.width = base.height = MAP_RES
  const bctx = base.getContext('2d')!
  const img = bctx.createImageData(MAP_RES, MAP_RES)
  const px = img.data
  const range = t.maxHeight - t.minHeight || 1
  const bilinear = (g: Float32Array, fx: number, fz: number) => {
    const x0 = Math.min(n - 2, Math.floor(fx))
    const z0 = Math.min(n - 2, Math.floor(fz))
    const u = fx - x0
    const v = fz - z0
    const i = z0 * n + x0
    return (g[i] * (1 - u) + g[i + 1] * u) * (1 - v) + (g[i + n] * (1 - u) + g[i + n + 1] * u) * v
  }
  const nb = BANDS.length
  for (let py = 0; py < MAP_RES; py++) {
    const fz = (py / (MAP_RES - 1)) * (n - 1)
    for (let pxl = 0; pxl < MAP_RES; pxl++) {
      const fx = (pxl / (MAP_RES - 1)) * (n - 1)
      const hh = bilinear(h, fx, fz)
      const rel = clamp01((hh - t.minHeight) / range)
      // soft steps between the bands (a flat tint with rounded edges, not a gradient)
      const f = rel * (nb - 1)
      const b0 = Math.min(nb - 2, Math.floor(f))
      let c = mix(BANDS[b0], BANDS[b0 + 1], smooth(0.35, 0.65, f - b0))
      const th = smooth(0.35, 0.65, bilinear(thick, fx, fz))
      if (th > 0) c = mix(c, THICKET, th * 0.85)
      const sh = bilinear(shade, fx, fz)
      c = [c[0] * sh, c[1] * sh, c[2] * sh]
      const w = bilinear(wet, fx, fz)
      const wt = smooth(-0.15, 0.15, w)
      if (wt > 0) c = mix(c, w < 1.2 ? mix(SEA_SHALLOW, SEA, smooth(0, 1.2, w)) : SEA, wt)
      const p = (py * MAP_RES + pxl) * 4
      px[p] = c[0]
      px[p + 1] = c[1]
      px[p + 2] = c[2]
      px[p + 3] = 255
    }
  }
  bctx.putImageData(img, 0, 0)

  // ---- the lines, in world coordinates ----
  const minor = new Path2D()
  const major = new Path2D()
  const stepM = range > 500 ? 40 : 20
  const lo = Math.ceil(t.minHeight / stepM) * stepM
  for (let lv = lo; lv < t.maxHeight; lv += stepM) {
    contour(Math.round(lv / stepM) % 5 === 0 ? major : minor, h, n, cell, half, lv, under)
  }
  const shore = new Path2D()
  contour(shore, wet, n, cell, half, 0)
  const streams = new Path2D()
  const rivers = new Path2D()
  for (const r of valley.field.rivers.reaches) {
    const path = r.river ? rivers : streams
    let on = false
    for (let k = 0; k < r.n; k++) {
      if (!r.wet[k]) {
        on = false
        continue
      }
      if (on) path.lineTo(r.x[k], r.z[k])
      else path.moveTo(r.x[k], r.z[k])
      on = true
    }
  }
  const layers = { base, minor, major, shore, streams, rivers }
  cache.set(valley, layers)
  return layers
}

/**
 * Draws the land and its lines. The context is in screen px; `k` px per metre, (cx, cz) the world point at the
 * screen centre (w × h px).
 */
export function drawMapLand(ctx: CanvasRenderingContext2D, valley: Valley, L: MapLayers, k: number, cx: number, cz: number, w: number, h: number) {
  const half = valley.map.size / 2
  ctx.save()
  ctx.translate(w / 2 - cx * k, h / 2 - cz * k)
  ctx.scale(k, k)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(L.base, -half, -half, half * 2, half * 2)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  // line widths in screen px: divide by the scale
  ctx.strokeStyle = INK_MINOR
  ctx.lineWidth = 0.8 / k
  ctx.stroke(L.minor)
  ctx.strokeStyle = INK_MAJOR
  ctx.lineWidth = 1.3 / k
  ctx.stroke(L.major)
  ctx.strokeStyle = INK_STREAM
  ctx.lineWidth = 1.8 / k
  ctx.stroke(L.streams)
  ctx.lineWidth = Math.max(3.2 / k, 14)
  ctx.stroke(L.rivers)
  ctx.strokeStyle = INK_SHORE
  ctx.lineWidth = 1.6 / k
  ctx.stroke(L.shore)
  ctx.restore()
}

/** Side of the fog overlay in px (the map grid is 257: the edges are rounded up to this). */
export const FOG_RES = 768

/**
 * The fog as an overlay (alpha only): unseen = parchment, far = half faded, near = clear. The two masks are blurred
 * on the map grid and then sharpened with a smoothstep at the finer resolution, so the edges are round and soft
 * instead of a staircase of map cells.
 */
export function renderFog(valley: Valley, fog: Uint8Array, out: ImageData) {
  const n = valley.map.segments + 1
  const mask = (pred: (f: number) => boolean) => {
    const a = new Float32Array(n * n)
    for (let i = 0; i < n * n; i++) a[i] = pred(fog[i]) ? 1 : 0
    // two box blurs (3×3): diagonal edges stop being staircases
    for (let pass = 0; pass < 2; pass++) {
      const b = new Float32Array(n * n)
      for (let iz = 0; iz < n; iz++) {
        for (let ix = 0; ix < n; ix++) {
          let sum = 0
          let w = 0
          for (let dz = -1; dz <= 1; dz++) {
            for (let dx = -1; dx <= 1; dx++) {
              const jx = Math.min(n - 1, Math.max(0, ix + dx))
              const jz = Math.min(n - 1, Math.max(0, iz + dz))
              sum += a[jz * n + jx]
              w++
            }
          }
          b[iz * n + ix] = sum / w
        }
      }
      a.set(b)
    }
    return a
  }
  const unseen = mask((f) => f === FOG_UNSEEN)
  const notNear = mask((f) => f === FOG_UNSEEN || f === FOG_FAR)
  const d = out.data
  const R = out.width
  const at = (g: Float32Array, fx: number, fz: number) => {
    const x0 = Math.min(n - 2, Math.floor(fx))
    const z0 = Math.min(n - 2, Math.floor(fz))
    const u = fx - x0
    const v = fz - z0
    const i = z0 * n + x0
    return (g[i] * (1 - u) + g[i + 1] * u) * (1 - v) + (g[i + n] * (1 - u) + g[i + n + 1] * u) * v
  }
  for (let py = 0; py < R; py++) {
    const fz = (py / (R - 1)) * (n - 1)
    for (let px = 0; px < R; px++) {
      const fx = (px / (R - 1)) * (n - 1)
      const a = Math.max(smooth(0.4, 0.6, at(unseen, fx, fz)), 0.47 * smooth(0.4, 0.6, at(notNear, fx, fz)))
      const p = (py * R + px) * 4
      d[p] = PARCHMENT[0]
      d[p + 1] = PARCHMENT[1]
      d[p + 2] = PARCHMENT[2]
      d[p + 3] = a * 255
    }
  }
}

const ECO_COLOR: Record<Ecotope, RGB> = {
  water: hex(0x4f8fc0),
  riverside: hex(0x7fc4b0),
  bog: hex(0x8a7a4a),
  scrub: hex(0x6a4a2a),
  meadow: hex(0xd8d070),
  edge: hex(0xa0c060),
  beech: hex(0x5a9a3a),
  birch: hex(0xb0d890),
  conifer: hex(0x1f5a35),
  alpine: hex(0xc8c0a8),
  scree: hex(0x9a948a),
  outcrop: hex(0x5a5550),
}

/** Debug (?debug=1, G on the map): the ecotope of every map cell, ignoring the fog. */
export function renderEcology(valley: Valley, out: ImageData) {
  const t = valley.map
  const n = t.segments + 1
  const cell = t.size / t.segments
  const site = createSite()
  for (let iz = 0; iz < n; iz++) {
    for (let ix = 0; ix < n; ix++) {
      const x = -t.size / 2 + ix * cell
      const z = -t.size / 2 + iz * cell
      const c = ECO_COLOR[valley.ecology.classify(valley.ecology.site(x, z, site), x, z)]
      const p = (iz * n + ix) * 4
      out.data[p] = c[0]
      out.data[p + 1] = c[1]
      out.data[p + 2] = c[2]
      out.data[p + 3] = 255
    }
  }
}
