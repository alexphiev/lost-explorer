import * as THREE from 'three/webgpu'
import { extend } from '@react-three/fiber'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
extend(THREE as any) // register three/webgpu classes as JSX elements

export function createRenderer(forceWebGL = false) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return async (props: any) => {
    const renderer = new THREE.WebGPURenderer({
      ...props,
      antialias: true,
      powerPreference: 'high-performance',
      // far water and shores flickered against the ground (depth precision over 900 m with a 0.1 m near plane);
      // a reversed depth buffer keeps precision far away (falls back to the default where unsupported)
      reversedDepthBuffer: true,
      forceWebGL, // safety net: same renderer, WebGL2 backend
    })
    await renderer.init()
    renderer.toneMapping = THREE.AgXToneMapping
    renderer.toneMappingExposure = 1.05
    return renderer
  }
}
