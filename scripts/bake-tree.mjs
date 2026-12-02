/**
 * Bakes a downloaded low-poly tree (one mesh, one palette texture) into vertex colours for species.ts: samples the
 * palette at each vertex's UV, centres the trunk on the origin, base at y = 0, scaled to the given height (m).
 *   node scripts/bake-tree.mjs <in.glb> <out.json> <height>
 */
import fs from 'node:fs'
import { NodeIO } from '@gltf-transform/core'
import sharp from 'sharp'
const [src, out, height] = process.argv.slice(2)
const doc = await new NodeIO().read(src)
const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0]
const pos = prim.getAttribute('POSITION')
const uv = prim.getAttribute('TEXCOORD_0')
const idx = prim.getIndices()
const img = prim.getMaterial().getBaseColorTexture()
const { data, info } = await sharp(Buffer.from(img.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
const [minX, minY, minZ] = pos.getMin([])
const [maxX, maxY, maxZ] = pos.getMax([])
const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2
const s = Number(height) / (maxY - minY)
const p = [], c = [], v = [], t = []
for (let i = 0; i < idx.getCount(); i++) {
  const k = idx.getScalar(i)
  pos.getElement(k, v)
  uv.getElement(k, t)
  p.push(+((v[0] - cx) * s).toFixed(3), +((v[1] - minY) * s).toFixed(3), +((v[2] - cz) * s).toFixed(3))
  const px = Math.min(info.width - 1, Math.max(0, Math.floor(t[0] * info.width)))
  const py = Math.min(info.height - 1, Math.max(0, Math.floor(t[1] * info.height)))
  const o = (py * info.width + px) * 4
  c.push(data[o], data[o + 1], data[o + 2])
}
fs.writeFileSync(out, JSON.stringify({ position: p, color: c }))
console.log(out, idx.getCount() / 3, 'triangles')
