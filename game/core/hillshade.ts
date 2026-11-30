import type { Terrain } from './terrain'

/**
 * Shadows of the hills themselves, over the whole valley: for each point of a grid (every `stride` terrain
 * vertices), march toward the sun over the heightmap and see whether a ridge hides it. Soft edges (wider
 * the farther the ridge). The sun barely moves during a level (real time), so this is recomputed only now and
 * then, never per frame. Pure TS.
 *
 * `dir` points toward the sun. Writes 0 (in a hill's shadow) … 255 (lit) into `out` (side² bytes, row-major,
 * row = z), for rows [row0, row1).
 */
export function hillLight(t: Terrain, dir: { x: number; y: number; z: number }, stride: number, out: Uint8Array, row0 = 0, row1?: number) {
  const n = t.segments + 1
  const side = Math.floor((n - 1) / stride) + 1
  const last = row1 ?? side
  const cell = t.size / t.segments
  const hl = Math.hypot(dir.x, dir.z)
  if (dir.y <= 0.02 || hl < 1e-4) {
    // sun at or under the horizon (night: the light is weak anyway), or straight overhead: nothing to hide
    out.fill(255, row0 * side, last * side)
    return
  }
  const ux = dir.x / hl
  const uz = dir.z / hl
  const rise = dir.y / hl // metres up per metre toward the sun
  const H = t.heights
  const at = (fx: number, fz: number) => {
    // bilinear height at fractional vertex coordinates
    const ix = Math.floor(fx)
    const iz = Math.floor(fz)
    const ax = fx - ix
    const az = fz - iz
    const i = iz * n + ix
    return (H[i] * (1 - ax) + H[i + 1] * ax) * (1 - az) + (H[i + n] * (1 - ax) + H[i + n + 1] * ax) * az
  }
  for (let r = row0; r < last; r++) {
    for (let c = 0; c < side; c++) {
      const ix = c * stride
      const iz = r * stride
      const h0 = H[iz * n + ix] + 1.5
      let margin = Infinity
      for (let d = 6; d < 1600; d = d * 1.06 + 3) {
        const fx = ix + (ux * d) / cell
        const fz = iz + (uz * d) / cell
        if (fx < 0 || fz < 0 || fx >= n - 1 || fz >= n - 1) break
        const ray = h0 + d * rise
        if (ray > t.maxHeight) break
        // how far above the ground the sun ray passes, against a penumbra that widens with distance
        const m = (ray - at(fx, fz)) / (1.5 + d * 0.025)
        if (m < margin) {
          margin = m
          if (margin < -1) break
        }
      }
      const lit = Math.max(0, Math.min(1, 0.5 + margin * 0.5))
      out[r * side + c] = Math.round(lit * 255)
    }
  }
}

export const hillSide = (t: Terrain, stride: number) => Math.floor(t.segments / stride) + 1
