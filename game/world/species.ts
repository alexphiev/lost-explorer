import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { makeRng } from '@/game/core/rng'
import lowPineData from './trees/pine.json'
import lowBirchData from './trees/birch.json'
import lowRoundData from './trees/round.json'
import autumnData from './trees/stylized.json'

/**
 * Low-poly models for every species in flora.ts, painted with vertex colours (trunk, foliage), in the same order as
 * CONIFERS / BROADLEAVES / ROCKS / SHRUBS. Each has a cheap far version. Shapes are jittered with a fixed seed so
 * crowns are not perfect spheres and cones.
 */
type Geo = THREE.BufferGeometry
export interface Model {
  near: Geo
  far: Geo | null
}

function paint(geo: Geo, hex: string, y = 0, x = 0, z = 0, jitter = 0, seed = 'x'): Geo {
  const g = geo.index ? geo.toNonIndexed() : geo
  g.translate(x, y, z)
  if (jitter > 0) {
    // lumpy: move each corner a little (same corner, same move: no cracks)
    const rng = makeRng('species', seed)
    const pos = g.attributes.position
    const moves = new Map<string, [number, number, number]>()
    for (let i = 0; i < pos.count; i++) {
      const k = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`
      let m = moves.get(k)
      if (!m) {
        m = [(rng() - 0.5) * jitter, (rng() - 0.5) * jitter, (rng() - 0.5) * jitter]
        moves.set(k, m)
      }
      pos.setXYZ(i, pos.getX(i) + m[0], pos.getY(i) + m[1], pos.getZ(i) + m[2])
    }
  }
  const c = new THREE.Color(hex)
  const n = g.attributes.position.count
  const col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.deleteAttribute('uv')
  g.deleteAttribute('normal')
  return g
}

/** a downloaded low-poly tree, baked to vertex colours by scripts/bake-tree.mjs (66–206 triangles): near and far alike */
function baked(d: { position: number[]; color: number[] }): Model {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(d.position, 3))
  const col = new Float32Array(d.color.length)
  const c = new THREE.Color()
  for (let i = 0; i < col.length; i += 3) {
    c.setRGB(d.color[i] / 255, d.color[i + 1] / 255, d.color[i + 2] / 255, THREE.SRGBColorSpace)
    col.set([c.r, c.g, c.b], i)
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.computeVertexNormals()
  return { near: g, far: g }
}

const merge = (parts: Geo[]) => {
  const g = mergeGeometries(parts)
  g.computeVertexNormals()
  return g
}
const trunk = (r0: number, r1: number, h: number, hex: string, sides = 5) => paint(new THREE.CylinderGeometry(r1, r0, h, sides), hex, h / 2)
const cone = (r: number, h: number, y: number, hex: string, sides = 7, j = 0, seed = 'c') => paint(new THREE.ConeGeometry(r, h, sides), hex, y, 0, 0, j, seed)
const blob = (r: number, y: number, hex: string, x = 0, z = 0, sy = 1, j = 0.25, seed = 'b', detail = 0) => {
  const g = new THREE.IcosahedronGeometry(r, detail)
  g.scale(1, sy, 1)
  return paint(g, hex, y, x, z, j * r, seed)
}
const branch = (len: number, y: number, yaw: number, tilt: number, hex: string) => {
  const g = new THREE.CylinderGeometry(0.05, 0.1, len, 4)
  g.translate(0, len / 2, 0)
  g.rotateZ(tilt)
  g.rotateY(yaw)
  return paint(g, hex, y)
}

export function makeSpecies() {
  // ---- conifers (~8 m) ----
  const spruce: Model = {
    near: merge([
      trunk(0.26, 0.14, 2.2, '#4e3626'),
      cone(1.9, 2.8, 2.6, '#24452a', 8, 0.25, 's1'),
      cone(1.55, 2.6, 4.0, '#2a4d2e', 8, 0.2, 's2'),
      cone(1.15, 2.3, 5.4, '#2e5332', 7, 0.18, 's3'),
      cone(0.75, 2.0, 6.7, '#335a36', 7, 0.12, 's4'),
      cone(0.35, 1.4, 7.8, '#386039', 6, 0, 's5'),
    ]),
    far: merge([trunk(0.26, 0.2, 2.2, '#4e3626', 4), cone(1.8, 7.2, 4.6, '#2a4d2e', 5)]),
  }
  const fir: Model = {
    near: merge([
      trunk(0.3, 0.16, 2.4, '#5a4434'),
      cone(2.4, 2.2, 2.6, '#2f5544', 9, 0.3, 'f1'),
      cone(2.0, 2.0, 3.9, '#33594a', 9, 0.25, 'f2'),
      cone(1.5, 1.9, 5.1, '#37604e', 8, 0.2, 'f3'),
      cone(0.9, 1.8, 6.3, '#3b6552', 7, 0.1, 'f4'),
      cone(0.4, 1.3, 7.3, '#3f6a56', 6),
    ]),
    far: merge([trunk(0.3, 0.2, 2.4, '#5a4434', 4), cone(2.3, 6.6, 4.4, '#33594a', 5)]),
  }
  const pine: Model = {
    near: merge([
      trunk(0.28, 0.16, 6.4, '#8a5a3a', 6),
      blob(1.5, 6.6, '#3f6234', 0.3, 0.2, 0.55, 0.35, 'p1'),
      blob(1.1, 7.3, '#46693a', -0.7, -0.3, 0.55, 0.35, 'p2'),
      blob(0.9, 6.0, '#3b5d31', 0.9, -0.6, 0.5, 0.35, 'p3'),
      branch(1.2, 5.6, 0.8, 1.0, '#7a4e32'),
    ]),
    far: merge([trunk(0.28, 0.2, 6.2, '#8a5a3a', 4), blob(1.8, 6.7, '#3f6234', 0, 0, 0.6, 0)]),
  }
  const larch: Model = {
    near: merge([
      trunk(0.24, 0.12, 2.0, '#6a4a34'),
      cone(1.5, 3.0, 2.8, '#7f9c4c', 7, 0.3, 'l1'),
      cone(1.15, 2.8, 4.4, '#88a552', 7, 0.25, 'l2'),
      cone(0.75, 2.5, 5.9, '#90ad58', 6, 0.15, 'l3'),
      cone(0.35, 1.6, 7.2, '#98b45e', 5),
    ]),
    far: merge([trunk(0.24, 0.2, 2, '#6a4a34', 4), cone(1.5, 6.6, 4.4, '#88a552', 5)]),
  }
  const dead: Model = {
    near: merge([
      trunk(0.3, 0.08, 7.5, '#6f665c', 5),
      branch(1.6, 3.2, 0.3, 1.1, '#6f665c'),
      branch(1.3, 4.4, 2.4, 0.9, '#6f665c'),
      branch(1.0, 5.4, 4.2, 1.2, '#6f665c'),
      branch(0.8, 6.3, 1.4, 0.8, '#6f665c'),
    ]),
    far: trunk(0.3, 0.1, 7.5, '#6f665c', 4),
  }
  const dwarfPine: Model = {
    near: merge([
      trunk(0.2, 0.1, 0.8, '#5a3e2a', 4),
      blob(1.6, 1.2, '#2f4e2a', 0, 0, 0.55, 0.35, 'd1'),
      blob(1.2, 1.5, '#365630', 1.0, 0.4, 0.6, 0.35, 'd2'),
      blob(1.1, 1.0, '#2b4826', -0.9, -0.5, 0.5, 0.35, 'd3'),
    ]),
    far: blob(1.9, 1.2, '#2f4e2a', 0, 0, 0.5, 0),
  }

  // ---- broadleaves (~6–7 m) ----
  const beech: Model = {
    near: merge([
      trunk(0.32, 0.2, 3.4, '#8a857a', 6),
      branch(1.4, 2.6, 0.5, 0.7, '#8a857a'),
      blob(2.2, 4.6, '#5b8c3a', 0, 0, 0.85, 0.3, 'be1', 1),
      blob(1.6, 5.6, '#66973f', 0.9, 0.5, 0.85, 0.3, 'be2'),
      blob(1.5, 4.4, '#548535', -1.2, -0.4, 0.8, 0.3, 'be3'),
      blob(1.3, 5.1, '#5f9139', 0.3, -1.3, 0.8, 0.3, 'be4'),
    ]),
    far: merge([trunk(0.32, 0.25, 3.4, '#8a857a', 4), blob(2.6, 4.9, '#5b8c3a', 0, 0, 0.85, 0)]),
  }
  const oak: Model = {
    near: merge([
      trunk(0.5, 0.3, 2.6, '#5e4a36', 6),
      branch(2.0, 2.2, 0.4, 1.0, '#5e4a36'),
      branch(1.8, 2.4, 3.0, 1.1, '#5e4a36'),
      blob(2.4, 4.2, '#4a7330', 0, 0, 0.7, 0.35, 'o1', 1),
      blob(1.8, 4.0, '#527c34', 1.8, 0.6, 0.65, 0.35, 'o2'),
      blob(1.7, 4.3, '#456c2c', -1.7, -0.5, 0.65, 0.35, 'o3'),
      blob(1.4, 5.1, '#4e7832', 0.2, 1.4, 0.7, 0.35, 'o4'),
    ]),
    far: merge([trunk(0.5, 0.35, 2.6, '#5e4a36', 4), blob(3.0, 4.3, '#4a7330', 0, 0, 0.65, 0)]),
  }
  const birch: Model = {
    near: merge([
      trunk(0.17, 0.09, 6.0, '#e6e2d8', 6),
      paint(new THREE.CylinderGeometry(0.18, 0.18, 0.16, 6), '#2e2a26', 1.4),
      paint(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 6), '#2e2a26', 2.6),
      paint(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 6), '#2e2a26', 3.7),
      blob(1.2, 5.4, '#8db455', 0, 0, 1.3, 0.3, 'bi1'),
      blob(0.9, 4.4, '#97bd5c', 0.6, 0.3, 1.2, 0.3, 'bi2'),
      blob(0.8, 6.3, '#86ae50', -0.4, -0.2, 1.2, 0.3, 'bi3'),
    ]),
    far: merge([trunk(0.17, 0.12, 6, '#e6e2d8', 4), blob(1.4, 5.2, '#8db455', 0, 0, 1.4, 0)]),
  }
  const alder: Model = {
    near: merge([
      trunk(0.24, 0.14, 3.0, '#4a4038', 5),
      blob(1.6, 4.6, '#3e6a35', 0, 0, 1.25, 0.3, 'a1'),
      blob(1.1, 5.6, '#44723a', 0.5, 0.3, 1.1, 0.3, 'a2'),
      blob(1.0, 3.8, '#3a6431', -0.6, -0.2, 1.1, 0.3, 'a3'),
    ]),
    far: merge([trunk(0.24, 0.18, 3, '#4a4038', 4), blob(1.8, 4.7, '#3e6a35', 0, 0, 1.3, 0)]),
  }
  const willow: Model = {
    near: merge([
      trunk(0.4, 0.22, 2.4, '#6a5e50', 6),
      blob(2.0, 3.6, '#93ad6c', 0, 0, 0.9, 0.35, 'w1'),
      // drooping skirts
      cone(2.4, 2.6, 2.7, '#8aa564', 9, 0.3, 'w2'),
      blob(1.3, 4.5, '#9cb576', 0.6, 0.2, 0.8, 0.3, 'w3'),
    ]),
    far: merge([trunk(0.4, 0.3, 2.4, '#6a5e50', 4), blob(2.4, 3.4, '#8aa564', 0, 0, 0.9, 0)]),
  }

  // ---- rocks (coloured per instance by the rock material) ----
  const boulder: Model = { near: lumpy(new THREE.DodecahedronGeometry(1, 0), 0.25, 'r1'), far: new THREE.DodecahedronGeometry(1, 0) }
  const slab: Model = { near: lumpy(new THREE.BoxGeometry(2, 0.6, 1.4).rotateY(0.3), 0.2, 'r2'), far: new THREE.BoxGeometry(2, 0.6, 1.4) }
  const stone: Model = { near: lumpy(new THREE.OctahedronGeometry(0.6, 0), 0.25, 'r3'), far: null }
  const block: Model = { near: lumpy(new THREE.IcosahedronGeometry(1, 0).scale(1.2, 0.9, 1), 0.2, 'r4'), far: new THREE.IcosahedronGeometry(1, 0).scale(1.2, 0.9, 1) }

  // ---- shrubs (~1–2 m) ----
  const hazel: Model = {
    near: merge([
      branch(1.4, 0, 0.3, 0.25, '#6a5a44'),
      branch(1.3, 0, 2.4, 0.3, '#6a5a44'),
      blob(0.9, 1.4, '#5a8a3a', 0.2, 0.1, 0.9, 0.35, 'h1'),
      blob(0.8, 1.2, '#649343', -0.6, 0.3, 0.9, 0.35, 'h2'),
      blob(0.7, 1.7, '#558336', 0.3, -0.6, 0.9, 0.35, 'h3'),
    ]),
    far: null,
  }
  const juniper: Model = { near: merge([cone(0.55, 1.9, 0.95, '#35574a', 6, 0.15, 'j1'), cone(0.45, 1.4, 0.7, '#3a5d4e', 6, 0.15, 'j2').translate(0.35, 0, 0.1)]), far: null }
  const bramble: Model = {
    near: merge([
      blob(0.7, 0.45, '#3d5a2c', 0, 0, 0.6, 0.4, 'br1'),
      blob(0.6, 0.4, '#42612f', 0.7, 0.2, 0.55, 0.4, 'br2'),
      blob(0.55, 0.35, '#395528', -0.6, -0.3, 0.55, 0.4, 'br3'),
      blob(0.06, 0.75, '#2a1830', 0.2, 0.3, 1, 0, 'bb1'),
      blob(0.06, 0.6, '#2a1830', -0.4, 0.1, 1, 0, 'bb2'),
    ]),
    far: null,
  }
  const willowShrub: Model = { near: merge([blob(0.8, 0.9, '#8aa870', 0, 0, 1.2, 0.35, 'ws1'), blob(0.7, 0.8, '#94b07a', 0.6, 0.2, 1.1, 0.35, 'ws2')]), far: null }
  const dwarfBirch: Model = { near: merge([blob(0.6, 0.45, '#7a9a50', 0, 0, 0.7, 0.4, 'db1'), blob(0.5, 0.4, '#86a458', 0.5, 0.2, 0.7, 0.4, 'db2')]), far: null }
  const youngSpruce: Model = { near: merge([trunk(0.12, 0.06, 0.8, '#4e3626', 4), cone(1.1, 2.4, 1.6, '#2c5030', 7, 0.15, 'y1'), cone(0.7, 1.8, 2.6, '#315634', 6, 0.1, 'y2')]), far: null }

  const all = {
    conifers: [spruce, fir, pine, larch, dead, dwarfPine, baked(lowPineData)],
    broadleaves: [beech, oak, birch, alder, willow, baked(lowBirchData), baked(lowRoundData), baked(autumnData)],
    rocks: [boulder, slab, stone, block],
    shrubs: [hazel, juniper, bramble, willowShrub, dwarfBirch, youngSpruce],
  }
  for (const list of Object.values(all)) for (const m of list) for (const g of [m.near, m.far]) if (g && !g.attributes.normal) g.computeVertexNormals()
  return all
}

function lumpy(geo: Geo, j: number, seed: string): Geo {
  const g = geo.index ? geo.toNonIndexed() : geo
  const rng = makeRng('rock', seed)
  const pos = g.attributes.position
  const moves = new Map<string, number>()
  for (let i = 0; i < pos.count; i++) {
    const k = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`
    let m = moves.get(k)
    if (m === undefined) {
      m = 1 + (rng() - 0.5) * j * 2
      moves.set(k, m)
    }
    pos.setXYZ(i, pos.getX(i) * m, pos.getY(i) * m, pos.getZ(i) * m)
  }
  g.deleteAttribute('uv')
  g.computeVertexNormals()
  return g
}
