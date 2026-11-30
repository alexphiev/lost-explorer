import * as THREE from 'three/webgpu'
import { attribute, clamp, cos, float, positionLocal, sin, smoothstep, time, uniform, vec2, vec3 } from 'three/tsl'
import { surfaceVariation } from './surface'
import { withHillShadow } from './hillShadow'

/**
 * Lambert material whose vertices sway in the wind.
 * `height`: geometry height at which sway reaches full `strength` (metres).
 * The base (y ≤ 0 in the raw geometry) stays still. Phase follows world position
 * (instancing is applied before positionNode), so gusts travel across the forest.
 */
export function windMaterial(strength: number, height: number) {
  const mat = new THREE.MeshLambertNodeMaterial({ vertexColors: true, flatShading: true })
  const rawY = attribute<'vec3'>('position', 'vec3').y
  const bend = clamp(rawY.div(height), 0, 1).pow(2)
  const x = positionLocal.x
  const z = positionLocal.z
  const gust = sin(time.mul(1.1).add(x.mul(0.035)).add(z.mul(0.02)))
    .mul(0.65)
    .add(sin(time.mul(2.7).add(x.mul(0.13)).add(z.mul(0.09))).mul(0.25))
    .add(0.25)
  const offset = gust.mul(bend).mul(float(strength))
  mat.positionNode = positionLocal.add(vec3(offset, 0, offset.mul(0.45)))
  mat.colorNode = surfaceVariation(0.8, 1.5) // leaves and grass are never one flat colour
  return withHillShadow(mat)
}

/** Where the player's body is (tile-local) and how fast they move: plants bend away from it. */
export const brushPlayer = uniform(new THREE.Vector3(0, -1000, 0))
export const brushSpeed = uniform(0)

/** Small plants (grass, flowers, ferns, shrubs): sway in the wind and bend away from the player's legs. */
export function plantMaterial(strength: number, height: number, reach = 1.1) {
  const mat = windMaterial(strength, height)
  const rawY = attribute<'vec3'>('position', 'vec3').y
  const bend = clamp(rawY.div(height), 0, 1)
  const off = vec2(positionLocal.x.sub(brushPlayer.x), positionLocal.z.sub(brushPlayer.z))
  const d = off.length().add(0.01)
  const near = smoothstep(reach, 0.1, d).mul(smoothstep(2, 0, positionLocal.y.sub(brushPlayer.y).abs()))
  const away = off.div(d).mul(near.mul(bend).mul(height * 0.6))
  mat.positionNode = (mat.positionNode as typeof positionLocal).add(vec3(away.x, near.mul(bend).mul(-height * 0.25), away.y))
  return mat
}

/**
 * Bushes and small trees pushed by the player: each plant tilts as one piece around its root, away from the body,
 * a little more at the top (branches flex), with a light rustle while you move. Needs the per-instance `origin`
 * attribute (root x, y, z, scale: see Vegetation `withOrigins`). Per-vertex distance bending (as for grass) made
 * them stretch like rubber.
 */
export function shrubMaterial(strength: number, height: number, reach: number, maxTilt: number) {
  const mat = windMaterial(strength, height)
  const o = attribute<'vec4'>('origin', 'vec4')
  const rel = positionLocal.sub(o.xyz)
  const off = vec2(o.x.sub(brushPlayer.x), o.z.sub(brushPlayer.z))
  const d = off.length().add(0.01)
  const dir = off.div(d)
  const r = o.w.mul(reach).add(0.5) // bigger plants are touched from farther
  // full push when the body is at the crown's edge; fades right at the root (no flipping) and with height difference
  const push = smoothstep(r, r.mul(0.45), d)
    .mul(smoothstep(0.05, 0.45, d))
    .mul(smoothstep(2.5, 0, o.y.sub(brushPlayer.y).abs()))
  const flex = clamp(rel.y.div(o.w.mul(height)), 0, 1)
  const rustle = sin(time.mul(8).add(o.x.mul(1.7)).add(o.z.mul(2.3))).mul(brushSpeed.mul(0.015)).mul(push)
  // larger plants are stiffer
  const ang = push.mul(maxTilt).mul(flex.mul(0.4).add(0.6)).div(o.w.mul(0.5).add(0.5)).add(rustle)
  const along = rel.x.mul(dir.x).add(rel.z.mul(dir.y))
  const c = cos(ang)
  const s = sin(ang)
  const dAlong = along.mul(c).add(rel.y.mul(s)).sub(along)
  const dY = rel.y.mul(c).sub(along.mul(s)).sub(rel.y)
  mat.positionNode = (mat.positionNode as typeof positionLocal).add(vec3(dir.x.mul(dAlong), dY, dir.y.mul(dAlong)))
  return mat
}
