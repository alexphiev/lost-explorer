'use client'
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three/webgpu'
import { SkyMesh } from 'three/addons/objects/SkyMesh.js'
import { cameraPosition, dot, float, mix, mx_cell_noise_float, mx_worley_noise_float, positionWorld, smoothstep, step, uniform, vec3 } from 'three/tsl'
import { runStore } from '@/game/state/run'
import { atmosphereFog } from '@/game/render/tsl/atmosphere'
import { createSunState, sunState } from './sunState'

const DISTANCE = 150
const SHADOW_HALF = 45 // metres: the shadow map covers 90 m around the player
const SHADOW_MAP = 2048
const TEXEL = (SHADOW_HALF * 2) / SHADOW_MAP
/** how dark shadows get (1 = full): softer, the sky's light still reaches into them */
const SHADOW_STRENGTH = 0.62
const lx = new THREE.Vector3()
const ly = new THREE.Vector3()
const lz = new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0)
const snapped = new THREE.Vector3()
const SRGB = THREE.SRGBColorSpace

/** Shared mutable fog inputs, updated every frame by <Daylight>. */
export const SUN_DIR = new THREE.Vector3(0.72, 0.47, -0.55).normalize()
export const HAZE_COOL_COLOR = new THREE.Color('#b7c8d8')
export const HAZE_WARM_COLOR = new THREE.Color('#f3cf9e')

const state = createSunState()

/** the sun's height in the sky (−0.2..1), for the stars */
const SUN_UP = uniform(0)

/** Hemisphere light, sun/moon directional light (shadow follows the player), sky and fog colours driven by the game hour. */
export default function Daylight({ getHour }: { getHour: () => number }) {
  const sun = useRef<THREE.DirectionalLight>(null)
  const hemi = useRef<THREE.HemisphereLight>(null)

  const sky = useMemo(() => {
    const s = new SkyMesh()
    s.scale.setScalar(5000)
    s.frustumCulled = false
    // the sky is drawn at the far plane: keep the haze off it, or it turns uniformly white
    s.material.fog = false
    // drawn first and behind everything without a depth test: its z = w trick puts it at the far plane only with a
    // standard depth buffer, and we use a reversed one (see renderer.ts)
    s.material.depthTest = false
    s.renderOrder = -1
    // clear mountain air: blue sky, visible sun disc, a few clouds
    s.turbidity.value = 2.4
    s.rayleigh.value = 1.1
    // a tight forward-scattering lobe: a small glow hugging the sun, not a wide white haze around it
    s.mieCoefficient.value = 0.0025
    s.mieDirectionalG.value = 0.93
    s.cloudCoverage.value = 0.38
    // the scattering model outputs very bright HDR values that AgX tone mapping washes to white:
    // scale the sky down (and a touch of saturation) so the blue survives; more saturation turned the zenith violet
    const raw = s.material.colorNode as unknown as ReturnType<typeof vec3>
    const lum = dot(raw, vec3(0.2126, 0.7152, 0.0722))
    const sky = mix(vec3(lum), raw, 1.08).mul(0.5)
    // near the sun: compress the excess brightness and warm it, so the halo reads golden instead of a white blur
    // (the disc itself stays far brighter than 1: a small crisp white core)
    const excess = lum.mul(0.5).sub(1.2).max(0)
    const soft = sky.div(excess.mul(0.25).add(1))
    const day = mix(soft, soft.mul(vec3(1.0, 0.86, 0.62)), excess.div(excess.add(2)).mul(0.5))
    // stars at night: a small round point in ~7 % of the cells of a fine grid on the sky, fading in as the sun goes
    // well under the horizon, and only above it
    const dir = positionWorld.sub(cameraPosition).normalize()
    const cells = dir.mul(170)
    // jitter 0.6: each star's centre stays ≥ 0.2 cell from its cell's faces, more than its radius, so the cell
    // that decides whether it shines is always the one it sits in (no star sliced at a cell boundary)
    const star = step(0.93, mx_cell_noise_float(cells)).mul(float(1).sub(smoothstep(0.04, 0.16, mx_worley_noise_float(cells, 0.6))))
    const night = float(1).sub(smoothstep(-0.18, -0.02, SUN_UP))
    const bright = mx_cell_noise_float(cells.add(31.7)).mul(0.6).add(0.4)
    s.material.colorNode = day.add(vec3(star.mul(bright).mul(night).mul(smoothstep(0.02, 0.2, dir.y)).mul(0.9)))
    s.cloudDensity.value = 0.35
    s.cloudElevation.value = 0.6
    return s
  }, [])

  useEffect(() => {
    const l = sun.current
    if (!l) return
    l.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP)
    l.shadow.intensity = SHADOW_STRENGTH
    const cam = l.shadow.camera
    cam.left = -SHADOW_HALF
    cam.right = SHADOW_HALF
    cam.top = SHADOW_HALF
    cam.bottom = -SHADOW_HALF
    cam.near = 1
    cam.far = 400
    cam.updateProjectionMatrix()
  }, [])

  useFrame(() => {
    const l = sun.current
    const hl = hemi.current
    if (!l || !hl) return
    const s = sunState(getHour(), state)

    // the shadow camera follows the player in whole shadow-map texels (in the light's own frame), so shadow edges
    // don't crawl and shimmer at every step; only the sun's slow turn moves them
    const p = runStore.getState().playerPosition
    lz.set(s.dirX, s.dirY, s.dirZ)
    lx.crossVectors(UP, lz)
    if (lx.lengthSq() < 1e-6) lx.set(1, 0, 0)
    lx.normalize()
    ly.crossVectors(lz, lx)
    const u = p.x * lx.x + p.y * lx.y + p.z * lx.z
    const v = p.x * ly.x + p.y * ly.y + p.z * ly.z
    snapped.set(p.x, p.y, p.z).addScaledVector(lx, Math.round(u / TEXEL) * TEXEL - u).addScaledVector(ly, Math.round(v / TEXEL) * TEXEL - v)
    l.target.position.copy(snapped)
    l.position.set(snapped.x + s.dirX * DISTANCE, snapped.y + s.dirY * DISTANCE, snapped.z + s.dirZ * DISTANCE)
    l.target.updateMatrixWorld()
    l.color.setRGB(s.sunR, s.sunG, s.sunB, SRGB)
    l.intensity = s.sunIntensity

    hl.color.setRGB(s.skyR, s.skyG, s.skyB, SRGB)
    hl.groundColor.setRGB(s.groundR, s.groundG, s.groundB, SRGB)
    hl.intensity = s.hemiIntensity

    // Sky: true sun, but keep it from sinking deep so the night sky stays a faint dark blue, not black
    sky.sunPosition.value.set(s.sunX, Math.max(s.sunY, -0.2), s.sunZ).normalize()
    SUN_UP.value = sky.sunPosition.value.y

    SUN_DIR.set(s.dirX, s.dirY, s.dirZ)
    HAZE_COOL_COLOR.setRGB(s.hazeCoolR, s.hazeCoolG, s.hazeCoolB, SRGB)
    HAZE_WARM_COLOR.setRGB(s.hazeWarmR, s.hazeWarmG, s.hazeWarmB, SRGB)
  })

  return (
    <>
      <hemisphereLight ref={hemi} args={['#b4cbe3', '#7a6545', 1.7]} />
      <directionalLight ref={sun} color="#ffd29a" intensity={2.8} castShadow shadow-bias={-0.0004} shadow-normalBias={0.06} />
      <primitive object={sky} />
    </>
  )
}

/** Sets scene.fogNode to the haze driven by Daylight's shared SUN_DIR / haze colours. */
export function DaylightFog({ mistHeight }: { mistHeight: number }) {
  const scene = useThree((st) => st.scene)
  useEffect(() => {
    scene.fogNode = atmosphereFog(SUN_DIR, mistHeight, HAZE_COOL_COLOR, HAZE_WARM_COLOR)
    return () => {
      scene.fogNode = null
    }
  }, [scene, mistHeight])
  return null
}
