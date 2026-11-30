import type * as THREE from 'three/webgpu'
import {
  cameraPosition,
  densityFogFactor,
  dot,
  exponentialHeightFogFactor,
  float,
  fog,
  max,
  mix,
  positionWorld,
  uniform,
} from 'three/tsl'

export const HAZE_COOL = '#b7c8d8'
export const HAZE_WARM = '#f3cf9e'

/**
 * Distance haze tinted warm when looking toward the sun, cool away from it,
 * plus a soft mist pooled in the valleys below `mistHeight`.
 * The vector/colours are wrapped in uniforms: mutate them per frame to update the fog.
 */
export function atmosphereFog(
  sunDirection: THREE.Vector3,
  mistHeight: number,
  hazeCool: THREE.Color,
  hazeWarm: THREE.Color,
) {
  const viewDir = positionWorld.sub(cameraPosition).normalize()
  const toSun = max(dot(viewDir, uniform(sunDirection)), 0).pow(5)
  const haze = mix(uniform(hazeCool), uniform(hazeWarm), toSun)
  const distance = densityFogFactor(0.0027)
  // valley mist: grows with how deep below `mistHeight` and how far away a point is. Was 50× denser: anything a few
  // metres down turned fully white from 200 m (a hard-edged white blob over every hollow; lakes vanished in it).
  // Now ~30 m down and ~800 m away gives a light veil, never more than 35 %
  const mist = (exponentialHeightFogFactor(float(0.00003), float(mistHeight)) as ReturnType<typeof densityFogFactor>).mul(0.35)
  return fog(haze, max(distance, mist))
}
