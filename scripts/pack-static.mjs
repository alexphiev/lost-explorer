/**
 * Packs downloaded static models (trees, rocks, bushes) for the game: drops their textures (the game loads one shared
 * texture per material name from public/assets/nature/tex), then prune, dedup, quantize and meshopt into one .glb.
 *   node scripts/pack-static.mjs <out-dir> <in1.gltf|glb> [in2 ...]
 */
import path from 'node:path'
import { NodeIO, PropertyType } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { prune, dedup, quantize, meshopt } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer'
const [outDir, ...inputs] = process.argv.slice(2)
await MeshoptEncoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
for (const src of inputs) {
  const doc = await io.read(src)
  for (const t of [...doc.getRoot().listTextures()]) t.dispose()
  // keep the UVs (no texture uses them once dropped) and the materials apart (without textures they look identical)
  await doc.transform(prune({ keepAttributes: true }), dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.MESH] }), quantize(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }))
  const out = path.join(outDir, path.basename(src).replace(/\.(gltf|glb)$/, '.glb'))
  await io.write(out, doc)
}
