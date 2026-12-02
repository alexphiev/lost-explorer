import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import * as THREE from 'three/webgpu'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'

/**
 * Downloaded animals (Quaternius, CC0): a skinned glTF with its own clips (idle, eating, walk, gallop), packed with
 * `scripts/pack-model.mjs` (meshopt, ~115 KB gzipped each). Each animal is a clone of the loaded model (shared
 * geometry and materials, its own skeleton and mixer). The procedural models stay as the fallback while loading and
 * behind `USE_MODELS`.
 */
export const USE_MODELS = true

export type ModelKind = 'deer' | 'fox'
interface ModelDef {
  url: string
  /** height of the whole model (antlers / ears included), metres */
  height: number
  /** eyes from the head bone: forward and up, metres; half the gap between them */
  eyes: [number, number, number]
  shadow: boolean
}
export const MODELS: Record<ModelKind, ModelDef> = {
  deer: { url: '/assets/animals/deer.glb', height: 2.2, eyes: [0.1, 0.02, 0.06], shadow: true },
  fox: { url: '/assets/animals/fox.glb', height: 0.55, eyes: [0.05, 0.02, 0.025], shadow: true },
}

const withMeshopt = (l: GLTFLoader) => {
  l.setMeshoptDecoder(MeshoptDecoder)
}
export function preloadModels() {
  for (const k of Object.keys(MODELS) as ModelKind[]) useLoader.preload(GLTFLoader, MODELS[k].url, withMeshopt)
}

/** once per loaded model: Lambert instead of the standard material (our look), and the scale to its height */
const prepared = new WeakMap<GLTF, number>()
function prepare(gltf: GLTF, height: number) {
  const known = prepared.get(gltf)
  if (known !== undefined) return known
  const swapped = new Map<THREE.Material, THREE.Material>()
  gltf.scene.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const src = m.material as THREE.MeshStandardMaterial
    let lam = swapped.get(src)
    if (!lam) {
      lam = new THREE.MeshLambertMaterial({ color: src.color, vertexColors: src.vertexColors, flatShading: true })
      swapped.set(src, lam)
    }
    m.material = lam
  })
  const box = new THREE.Box3().setFromObject(gltf.scene, true)
  const s = height / Math.max(0.01, box.max.y - box.min.y)
  prepared.set(gltf, s)
  return s
}

/** what the animal is doing (the behaviour lives in Animals.tsx) */
export interface ModelState {
  x: number
  z: number
  yaw: number
  /** 0 graze, 1 alert, 2 flee */
  state: number
  speed: number
  /** head height 0 (grazing) .. 1 (up) */
  head: number
  scale: number
}

const CLIPS = ['Idle', 'Eating', 'Walk', 'Gallop'] as const
const eyePos = new THREE.Vector3()

export function AnimalModel({
  kind,
  d,
  y,
  walkSpeed,
  eyes,
  onFrame,
}: {
  kind: ModelKind
  d: ModelState
  /** ground height under the animal */
  y: (x: number, z: number) => number
  /** the speed at which the walk clip looks right (the gallop plays as is) */
  walkSpeed: number
  /** the eyeshine group (placed on the head each frame) */
  eyes: React.RefObject<THREE.Group | null>
  /** after the model moved this frame (the eyeshine check) */
  onFrame: (camera: THREE.Camera) => void
}) {
  const def = MODELS[kind]
  const gltf = useLoader(GLTFLoader, def.url, withMeshopt)
  const base = prepare(gltf, def.height)
  const { scene, mixer, actions, head } = useMemo(() => {
    const scene = clone(gltf.scene)
    scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = def.shadow
    })
    const mixer = new THREE.AnimationMixer(scene)
    const actions = CLIPS.map((n) => {
      const clip = gltf.animations.find((a) => a.name === n)
      return clip ? mixer.clipAction(clip) : null
    })
    return { scene, mixer, actions, head: scene.getObjectByName('Head') ?? null }
  }, [gltf, def.shadow])
  const current = useRef(-1)
  useEffect(() => () => void mixer.stopAllAction(), [mixer])

  useFrame(({ camera }, rawDt) => {
    // which clip: gallop when fleeing, walk when moving, eating with the head down, else idle
    const want = d.state === 2 ? 3 : d.speed > 0.05 ? 2 : d.head < 0.5 ? 1 : 0
    if (want !== current.current) {
      const prev = current.current >= 0 ? actions[current.current] : null
      const next = actions[want]
      if (next) {
        next.reset().setEffectiveWeight(1).fadeIn(0.25).play()
        prev?.fadeOut(0.25)
      }
      current.current = want
    }
    const a = actions[want]
    if (a) a.timeScale = want === 2 ? Math.max(0.5, d.speed / walkSpeed) : 1
    mixer.update(Math.min(rawDt, 0.05))

    scene.position.set(d.x, y(d.x, d.z), d.z)
    scene.rotation.y = d.yaw
    scene.scale.setScalar(base * d.scale)

    const e = eyes.current
    if (e && head) {
      scene.updateMatrixWorld(true)
      head.getWorldPosition(eyePos)
      const [fwd, up] = def.eyes
      e.position.set(eyePos.x + Math.sin(d.yaw) * fwd * d.scale, eyePos.y + up * d.scale, eyePos.z + Math.cos(d.yaw) * fwd * d.scale)
      e.rotation.y = d.yaw
    }
    onFrame(camera)
  })

  return <primitive object={scene} />
}
