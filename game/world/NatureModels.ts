import { useEffect, useState } from 'react'
import * as THREE from 'three/webgpu'
import { texture, uv } from 'three/tsl'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { windMaterial, shrubMaterial } from '@/game/render/tsl/wind'
import { withHillShadow } from '@/game/render/tsl/hillShadow'
import type { Model } from './species'

/**
 * Perf spike: downloaded nature models (Quaternius Stylized Nature, CC0) with their own textures (bark, leaf cards,
 * rock) in place of the procedural near models. Packed with `scripts/pack-static.mjs` into public/assets/nature;
 * textures downscaled to 512² in public/assets/nature/tex. Each model is baked once into one geometry (one group
 * per material) scaled to the procedural model's height, so instancing, chunks and wind stay as they are. The far
 * tier keeps the cheap procedural models. Off: `USE_NATURE_MODELS = false`.
 */
export const USE_NATURE_MODELS = false

/** species (same order as species.ts) → model file; null keeps the procedural one */
const MAP = {
  conifers: ['PineTree_2', 'PineTree_1', 'PineTree_4', 'PineTree_5', 'DeadTree_1', 'PineTree_3'],
  broadleaves: ['NormalTree_1', 'NormalTree_2', 'BirchTree_2', 'NormalTree_3', 'BirchTree_1'],
  rocks: ['Rock_2', 'Rock_1', 'Rock_3', 'Rock_4'],
  shrubs: ['Bush_Large', null, null, null, null, null],
  bush: 'Bush',
} as const

export interface NatureModel {
  geo: THREE.BufferGeometry
  /** one per geometry group (bark, leaves) or a single one */
  mat: THREE.Material | THREE.Material[]
}
export interface NatureSet {
  conifers: (NatureModel | null)[]
  broadleaves: (NatureModel | null)[]
  rocks: (NatureModel | null)[]
  shrubs: (NatureModel | null)[]
  bush: NatureModel | null
}

const texLoader = new THREE.TextureLoader()
const textures = new Map<string, THREE.Texture>()
function tex(name: string) {
  let t = textures.get(name)
  if (!t) {
    const file = name.endsWith('Leaves') ? `${name}.png` : `${name}.jpg`
    t = texLoader.load(`/assets/nature/tex/${file}`)
    t.colorSpace = THREE.SRGBColorSpace
    t.flipY = false // glTF UVs
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.anisotropy = 4
    textures.set(name, t)
  }
  return t
}

/** a material per texture name and kind of plant (shared by every species that uses it) */
const materials = new Map<string, THREE.Material>()
function materialFor(texName: string, kind: 'tree' | 'shrub' | 'rock') {
  const key = `${kind}:${texName}`
  let m = materials.get(key)
  if (m) return m
  const map = tex(texName)
  const leaves = texName.endsWith('Leaves')
  let mat: THREE.NodeMaterial
  if (kind === 'rock') mat = withHillShadow(new THREE.MeshLambertNodeMaterial({ flatShading: true }))
  else if (kind === 'shrub') mat = shrubMaterial(0.1, 2, 1.1, 0.42)
  else mat = windMaterial(leaves ? 0.45 : 0.3, 7)
  mat.vertexColors = false
  ;(mat as THREE.MeshLambertNodeMaterial).flatShading = !leaves
  const t = texture(map, uv())
  mat.colorNode = t.rgb
  if (leaves) {
    mat.opacityNode = t.a
    mat.alphaTest = 0.5
    mat.side = THREE.DoubleSide
  }
  materials.set(key, mat)
  m = mat
  return m
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)

/** one geometry (position, normal, uv; a group per material) standing on y = 0, `height` tall */
async function bake(name: string, height: number, kind: 'tree' | 'shrub' | 'rock'): Promise<NatureModel> {
  const gltf = await loader.loadAsync(`/assets/nature/${name}.glb`)
  gltf.scene.updateMatrixWorld(true)
  const byMat = new Map<string, THREE.BufferGeometry[]>()
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const mats = ([] as THREE.Material[]).concat(mesh.material)
    const src = mesh.geometry
    const groups = src.groups.length ? src.groups : [{ start: 0, count: src.index ? src.index.count : src.attributes.position.count, materialIndex: 0 }]
    for (const gr of groups) {
      let g = new THREE.BufferGeometry()
      for (const a of ['position', 'normal', 'uv']) if (src.attributes[a]) g.setAttribute(a, src.attributes[a])
      if (src.index) g.setIndex(src.index)
      g = g.toNonIndexed()
      // keep only this group's triangles
      const from = gr.start
      const n = gr.count
      const part = new THREE.BufferGeometry()
      for (const [k, a] of Object.entries(g.attributes)) {
        const attr = a as THREE.BufferAttribute
        const arr = new Float32Array(n * attr.itemSize)
        // getX/Y/Z decode quantized (normalized integer) attributes; getComponent would return the raw integers
        const get = [attr.getX, attr.getY, attr.getZ, attr.getW]
        for (let i = 0; i < n; i++) for (let c = 0; c < attr.itemSize; c++) arr[i * attr.itemSize + c] = get[c].call(attr, from + i)
        part.setAttribute(k, new THREE.BufferAttribute(arr, attr.itemSize))
      }
      if (!part.attributes.uv) part.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2))
      part.applyMatrix4(mesh.matrixWorld)
      const matName = mats[gr.materialIndex ?? 0]?.name || 'Rock'
      const list = byMat.get(matName) ?? []
      list.push(part)
      byMat.set(matName, list)
    }
  })
  const names = [...byMat.keys()].sort() // Bark before Leaves
  const geo = mergeGeometries(names.map((k) => mergeGeometries(byMat.get(k)!)), names.length > 1)
  geo.computeBoundingBox()
  const box = geo.boundingBox!
  const s = height / Math.max(0.01, box.max.y - Math.max(0, box.min.y))
  geo.scale(s, s, s)
  if (!geo.attributes.normal) geo.computeVertexNormals()
  geo.computeBoundingSphere()
  const ms = names.map((k) => materialFor(k === 'Rock' ? 'Rocks' : k, kind))
  return { geo, mat: ms.length > 1 ? ms : ms[0] }
}

const heightOf = (g: THREE.BufferGeometry) => {
  if (!g.boundingBox) g.computeBoundingBox()
  return g.boundingBox!.max.y - Math.max(0, g.boundingBox!.min.y)
}

/** loads every model once (in the background); null until ready (the procedural models show meanwhile) */
export function useNatureModels(species: { conifers: Model[]; broadleaves: Model[]; rocks: Model[]; shrubs: Model[] }, bush: THREE.BufferGeometry) {
  const [set, setSet] = useState<NatureSet | null>(null)
  useEffect(() => {
    if (!USE_NATURE_MODELS) return
    let alive = true
    const list = <K extends 'conifers' | 'broadleaves' | 'rocks' | 'shrubs'>(k: K, kind: 'tree' | 'shrub' | 'rock') =>
      Promise.all(MAP[k].map((name, i) => (name ? bake(name, heightOf(species[k][i].near), kind) : Promise.resolve(null))))
    Promise.all([list('conifers', 'tree'), list('broadleaves', 'tree'), list('rocks', 'rock'), list('shrubs', 'shrub'), bake(MAP.bush, heightOf(bush), 'shrub')])
      .then(([conifers, broadleaves, rocks, shrubs, b]) => {
        if (alive) setSet({ conifers, broadleaves, rocks, shrubs, bush: b })
      })
      .catch((e) => console.warn('nature models: keeping the procedural ones', e))
    return () => {
      alive = false
    }
  }, [species, bush])
  return set
}
