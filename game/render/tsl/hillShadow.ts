import * as THREE from 'three/webgpu'
import { Fn, positionWorld, texture, uniform, vec2 } from 'three/tsl'

/**
 * The hills' own shadows (game/core/hillshade.ts), as a texture over the whole valley, multiplied into the sun's
 * shadow of every material that uses `withHillShadow`. One shared texture, refilled by the Terrain when the sun
 * has moved.
 */
const blank = new Uint8Array([255])
export const hillTexture = new THREE.DataTexture(blank, 1, 1, THREE.RedFormat, THREE.UnsignedByteType)
hillTexture.magFilter = THREE.LinearFilter
hillTexture.minFilter = THREE.LinearFilter
hillTexture.needsUpdate = true
/** world size covered by the texture (metres, centred on the tile's origin) */
export const hillSize = uniform(3000)
/** samples per side: sample k sits at uv k/(side−1), texel k's centre at (k+0.5)/side */
const hillSideU = uniform(1)

/** Replace the texture's data (side × side bytes). */
export function setHillData(data: Uint8Array, side: number, size: number) {
  const img = hillTexture.image as { data: Uint8Array; width: number; height: number }
  if (img.width !== side) {
    // a new size needs a new GPU texture
    hillTexture.image = { data, width: side, height: side }
    hillTexture.dispose()
  } else img.data = data
  hillSize.value = size
  hillSideU.value = side
  hillTexture.needsUpdate = true
}

const hillLit = Fn(() => {
  const uv = positionWorld.xz.div(hillSize).add(0.5).mul(hillSideU.sub(1)).add(0.5).div(hillSideU)
  return texture(hillTexture, vec2(uv.x, uv.y)).r
})

/** Darken the sun's light where a hill hides it (the sky's light still reaches in). */
export function withHillShadow<M extends THREE.NodeMaterial>(mat: M): M {
  // three calls it with the sun's shadow factor node (typed too narrowly as a no-argument function)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ;(mat as any).receivedShadowNode = (shadow: any) => shadow.mul(hillLit())
  return mat
}
