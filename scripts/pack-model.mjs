/**
 * Packs a downloaded glTF model for the game: keeps only the named clips, drops the animation tracks that never
 * leave the rest pose, then prune, dedup, resample, quantize and meshopt-compress it into one .glb.
 *   node scripts/pack-model.mjs <in.gltf> <out.glb> <Clip1,Clip2,...>
 *   e.g. node scripts/pack-model.mjs ~/Downloads/Deer.gltf public/assets/animals/deer.glb Idle,Eating,Walk,Gallop
 * Dev dependencies: @gltf-transform/core, @gltf-transform/functions, @gltf-transform/extensions, meshoptimizer.
 */
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { prune, dedup, resample, quantize, meshopt } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer'
const [src, out, keep] = process.argv.slice(2)
await MeshoptEncoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
const doc = await io.read(src)
const names = keep.split(',')
for (const a of [...doc.getRoot().listAnimations()]) if (!names.includes(a.getName())) a.dispose()
// tracks that never leave the rest pose (most scale and translation tracks) are dropped
for (const a of doc.getRoot().listAnimations()) for (const c of [...a.listChannels()]) {
  const path = c.getTargetPath(), n = c.getTargetNode()
  if (path === 'rotation' || path === 'weights' || !n) continue
  const rest = path === 'scale' ? n.getScale() : n.getTranslation()
  const o = c.getSampler().getOutput().getArray()
  let d = 0
  for (let i = 0; i < o.length; i++) d = Math.max(d, Math.abs(o[i] - rest[i % 3]))
  if (d < 1e-3) { c.getSampler()?.dispose(); c.dispose() }
}
await doc.transform(prune(), dedup(), resample(), quantize(), meshopt({ encoder: MeshoptEncoder, level: 'high' }))
await io.write(out, doc)
