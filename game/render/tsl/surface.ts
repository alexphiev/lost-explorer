import * as THREE from 'three/webgpu'
import { abs, cameraPosition, float, Fn, fwidth, If, max, mix, mx_noise_float, normalWorld, positionWorld, sin, smoothstep, vec3 } from 'three/tsl'
import { withHillShadow } from './hillShadow'

/**
 * Procedural "texture" for flat-shaded low-poly surfaces: a brightness/hue variation computed on the GPU
 * from the world position (no image textures, nothing to download). Node materials multiply `colorNode`
 * with the vertex colours and instance colours, so this is a factor around 1.
 */
export function surfaceVariation(amount = 1, scale = 1) {
  const p = positionWorld.xz.mul(scale)
  const patches = mx_noise_float(p.mul(0.07)) // ~15 m: lighter / darker patches
  const clumps = mx_noise_float(p.mul(0.55)) // ~2 m: clumps
  const grain = mx_noise_float(positionWorld.mul(3.2 * scale)) // ~30 cm: grain, also on vertical faces
  const v = patches.mul(0.09).add(clumps.mul(0.06)).add(grain.mul(0.05)).mul(amount)
  // a touch of warm/cool shift with the large patches so it doesn't read as plain grey noise
  return vec3(v.add(1).add(patches.mul(0.02 * amount)), v.add(1), v.add(1).sub(patches.mul(0.03 * amount)))
}

/**
 * Terrain: variation + horizontal rock strata on steep faces + grass speckles on flat ground, and near the camera
 * (fading out between 12 and 40 m, so far ground never shimmers) a light ground texture: fine grass grain, bare soil
 * patches tinted toward brown, anti-aliased cracks on rock. Those three noise lookups are skipped entirely beyond the
 * fade (a branch), so far pixels pay nothing.
 */
export function terrainMaterial() {
  const mat = new THREE.MeshLambertNodeMaterial({ vertexColors: true, flatShading: true })
  const steep = smoothstep(0.25, 0.5, float(1).sub(normalWorld.y))
  const flat = float(1).sub(steep)
  const strata = sin(positionWorld.y.mul(2.2).add(mx_noise_float(positionWorld.xz.mul(0.3)).mul(2.5))).mul(0.07).mul(steep)
  const speck = smoothstep(0.55, 0.8, mx_noise_float(positionWorld.xz.mul(4.0))).mul(0.08).mul(flat)
  const base = surfaceVariation(1.2).add(strata).sub(speck)
  const near = float(1).sub(smoothstep(12, 40, positionWorld.distance(cameraPosition)))
  // the pixel's footprint in metres, taken outside the branch (WGSL allows derivatives only in uniform control flow)
  const footprint = fwidth(positionWorld).length()
  // a factor around 1 (the colour node multiplies the vertex colours)
  const detail = Fn(() => {
    const k = vec3(1, 1, 1).toVar()
    If(near.greaterThan(0.001), () => {
      // ~12 cm grain: blades and the shadow between them
      const grain = mx_noise_float(positionWorld.xz.mul(8.5)).mul(0.07).mul(flat)
      // bare soil showing through in patches (~1 m): toward a warm brown, not just darker green
      const soil = smoothstep(0.42, 0.68, mx_noise_float(positionWorld.xz.mul(0.85).add(17.3))).mul(flat).mul(0.6)
      // thin dark cracks on rock faces, their width kept at least a pixel wide (no shimmer)
      const n = mx_noise_float(positionWorld.mul(1.4))
      const crack = float(1).sub(smoothstep(0.0, max(0.05, footprint.mul(2.1)), abs(n))).mul(0.14).mul(steep)
      const tint = mix(vec3(1, 1, 1), vec3(1.05, 0.82, 0.62), soil)
      k.assign(mix(vec3(1, 1, 1), tint.mul(grain.add(1).sub(crack)), near))
    })
    return k
  })()
  mat.colorNode = base.mul(detail)
  return withHillShadow(mat)
}

/** Lambert with the procedural variation (rocks, wood). */
export function texturedLambert(amount = 1, scale = 1, vertexColors = false) {
  const mat = new THREE.MeshLambertNodeMaterial({ vertexColors, flatShading: true })
  mat.colorNode = surfaceVariation(amount, scale)
  return withHillShadow(mat)
}
