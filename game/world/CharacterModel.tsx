import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import * as THREE from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

/**
 * The explorer as a downloaded model (Quaternius "Adventurer", CC0, flat colours, ~6.8k triangles) with its own
 * clips: Idle, Walk, Run (packed with scripts/pack-model.mjs, ~190 KB gzipped). It only stands in on foot: climbing,
 * mantling, swimming and falls keep the procedural explorer and its IK poses (Player.tsx swaps them). Off:
 * `USE_CHARACTER_MODEL = false`.
 */
export const USE_CHARACTER_MODEL = true
const URL = '/assets/adventurer.glb'
/** the clips' natural speeds (m/s): the playback rate follows the real speed around them */
const WALK_CLIP_SPEED = 1.6
const RUN_CLIP_SPEED = 5.5

const withMeshopt = (l: GLTFLoader) => {
  l.setMeshoptDecoder(MeshoptDecoder)
}
export const preloadCharacter = () => useLoader.preload(GLTFLoader, URL, withMeshopt)

export function CharacterModel({
  state,
  procedural,
}: {
  /** Player's state: mode and last horizontal speed */
  state: React.RefObject<{ mode: string; prevHv: number; airTime: number }>
  /** the procedural explorer's body: hidden while this model stands in */
  procedural: React.RefObject<THREE.Group | null>
}) {
  const gltf = useLoader(GLTFLoader, URL, withMeshopt)
  const { scene, mixer, actions } = useMemo(() => {
    const scene = gltf.scene
    const lams = new Map<THREE.Material, THREE.Material>()
    scene.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      m.castShadow = true
      const src = m.material as THREE.MeshStandardMaterial
      let lam = lams.get(src)
      if (!lam) {
        lam = new THREE.MeshLambertMaterial({ color: src.color, flatShading: true })
        lams.set(src, lam)
      }
      m.material = lam
    })
    const mixer = new THREE.AnimationMixer(scene)
    const clip = (n: string) => {
      const c = gltf.animations.find((a) => a.name === n)
      return c ? mixer.clipAction(c) : null
    }
    return { scene, mixer, actions: [clip('Idle_Neutral') ?? clip('Idle'), clip('Walk'), clip('Run')] }
  }, [gltf])
  const current = useRef(-1)
  useEffect(
    () => () => {
      mixer.stopAllAction()
      if (procedural.current) procedural.current.visible = true
    },
    [mixer, procedural],
  )

  useFrame((_, rawDt) => {
    const g = state.current
    if (!g) return
    scene.visible = g.mode === 'ground'
    if (procedural.current) procedural.current.visible = !scene.visible
    if (!scene.visible) return
    const v = g.prevHv
    // in the air a moment: keep the last clip (no jump clip in this pack)
    const want = g.airTime > 0.25 && current.current >= 0 ? current.current : v > 3.6 ? 2 : v > 0.25 ? 1 : 0
    if (want !== current.current) {
      const next = actions[want]
      if (next) {
        next.reset().fadeIn(0.2).play()
        if (current.current >= 0) actions[current.current]?.fadeOut(0.2)
      }
      current.current = want
    }
    const a = actions[want]
    if (a) a.timeScale = want === 1 ? THREE.MathUtils.clamp(v / WALK_CLIP_SPEED, 0.6, 1.8) : want === 2 ? THREE.MathUtils.clamp(v / RUN_CLIP_SPEED, 0.7, 1.4) : 1
    mixer.update(Math.min(rawDt, 0.05))
  })

  // feet at -1.0 in the player's root group (see Player.tsx)
  return <primitive object={scene} position={[0, -1, 0]} />
}
