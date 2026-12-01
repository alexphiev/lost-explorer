'use client'
import { useEffect, useMemo, useRef } from 'react'
import { runStore } from '@/game/state/run'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Instance } from '@/game/core/placement'
import { heightAt, type Terrain } from '@/game/core/terrain'
import { makeRng } from '@/game/core/rng'
import type { Line, Traces as TracesData } from '@/game/core/traces'
import * as THREE from 'three/webgpu'
import { useFrame } from '@react-three/fiber'
import { BallCollider, CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier'
import type { Anchor } from '@/game/core/placement'
import type { ClueKind, GoalKind } from '@/game/core/goals'

const WOOD = '#6b4a2e'
const DARK_WOOD = '#4a3220'
const STONE = '#8d877c'

function Stones({ ring = false }: { ring?: boolean }) {
  return (
    <>
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2
        return (
          <mesh key={i} position={[Math.cos(a) * 0.8, 0.12, Math.sin(a) * 0.8]} castShadow>
            <dodecahedronGeometry args={[0.22, 0]} />
            <meshLambertMaterial color={ring ? '#4a4540' : STONE} flatShading />
          </mesh>
        )
      })}
      {ring && (
        <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.6, 10]} />
          <meshLambertMaterial color="#2b2622" />
        </mesh>
      )}
    </>
  )
}

/** Small placeholder props for the clues on the way (cairn, signpost, old fire…). */
export function ClueProp({ kind, at, broken }: { kind: ClueKind; at: Anchor; broken?: boolean }) {
  // `rotation` is the bearing it points to: local +x turned toward it
  return (
    <group position={[at.x, at.y, at.z]} rotation={[0, at.rotation, 0]}>
      {kind === 'cairn' ? (
        <RigidBody type="fixed" colliders="hull">
          {[0.75, 0.6, 0.45, 0.32].map((r, i) => (
            <mesh key={i} position={[i === 3 ? 0.12 : 0, 0.3 + i * 0.5, 0]} castShadow receiveShadow>
              <dodecahedronGeometry args={[r, 0]} />
              <meshLambertMaterial color={STONE} flatShading />
            </mesh>
          ))}
        </RigidBody>
      ) : kind === 'notice' ? (
        <TrailClosed />
      ) : kind === 'signpost' ? (
        <>
          <mesh position={[0, 1.1, 0]} castShadow>
            <boxGeometry args={[0.14, 2.2, 0.14]} />
            <meshLambertMaterial color={DARK_WOOD} />
          </mesh>
          <mesh position={[0.55, 1.85, 0]} castShadow>
            <boxGeometry args={[1.1, 0.26, 0.05]} />
            <meshLambertMaterial color={WOOD} />
          </mesh>
          <CylinderCollider args={[1.1, 0.1]} position={[0, 1.1, 0]} />
        </>
      ) : kind === 'firepit' ? (
        <Stones ring />
      ) : kind === 'waymark' ? (
        <Waymark broken={broken} />
      ) : kind === 'embers' ? (
        <>
          <Stones ring />
          <NightGlow position={[0, 0.25, 0]} color="#ff5a1f" size={0.3} light={10} />
        </>
      ) : kind === 'lantern' ? (
        <>
          <mesh position={[0, 1.3, 0]} castShadow>
            <boxGeometry args={[0.12, 2.6, 0.12]} />
            <meshLambertMaterial color={DARK_WOOD} />
          </mesh>
          <mesh position={[0.35, 2.5, 0]}>
            <boxGeometry args={[0.7, 0.08, 0.08]} />
            <meshLambertMaterial color={DARK_WOOD} />
          </mesh>
          <mesh position={[0.62, 2.25, 0]}>
            <boxGeometry args={[0.18, 0.28, 0.18]} />
            <meshLambertMaterial color="#3a3a36" />
          </mesh>
          <NightGlow position={[0.62, 2.22, 0]} color="#ffcf6a" size={0.12} light={8} />
        </>
      ) : kind === 'fireflies' ? (
        <Fireflies at={{ x: 0, y: 0, z: 0, rotation: 0 }} />
      ) : kind === 'blaze' ? (
        <>
          <mesh position={[0, 2, 0]} castShadow>
            <cylinderGeometry args={[0.28, 0.35, 4, 7]} />
            <meshLambertMaterial color="#5a4632" flatShading />
          </mesh>
          <mesh position={[0.34, 1.5, 0]} rotation={[0, Math.PI / 2, 0]}>
            <planeGeometry args={[0.3, 0.5]} />
            <meshLambertMaterial color="#e8d2a6" />
          </mesh>
          <CylinderCollider args={[2, 0.32]} position={[0, 2, 0]} />
        </>
      ) : kind === 'falseblaze' ? (
        // his fake: a blaze far too fresh (pale wood, chips still at the foot)
        <>
          <mesh position={[0, 2, 0]} castShadow>
            <cylinderGeometry args={[0.28, 0.35, 4, 7]} />
            <meshLambertMaterial color="#5a4632" flatShading />
          </mesh>
          <mesh position={[0.345, 1.45, 0]} rotation={[0, Math.PI / 2, 0]}>
            <planeGeometry args={[0.36, 0.6]} />
            <meshLambertMaterial color="#fbf0cf" />
          </mesh>
          {[0, 1, 2, 3].map((i) => (
            <mesh key={i} position={[0.5 + (i % 2) * 0.2, 0.03, -0.2 + i * 0.15]} rotation={[0, i, 0]}>
              <boxGeometry args={[0.12, 0.03, 0.07]} />
              <meshLambertMaterial color="#f1e2b8" />
            </mesh>
          ))}
          <CylinderCollider args={[2, 0.32]} position={[0, 2, 0]} />
        </>
      ) : kind === 'backtrack' ? (
        // his prints walk off sideways (local −z) and stop dead on a slab
        <>
          {Array.from({ length: 9 }, (_, i) => (
            <mesh key={i} position={[(i % 2 ? 0.14 : -0.14), 0.02, -0.4 - i * 0.55]} rotation={[0, 0, 0]}>
              <boxGeometry args={[0.13, 0.03, 0.3]} />
              <meshLambertMaterial color="#3b2f25" />
            </mesh>
          ))}
          <mesh position={[0, 0.12, -6.2]} rotation={[0, 0.3, 0]} castShadow receiveShadow>
            <boxGeometry args={[2.4, 0.3, 1.8]} />
            <meshLambertMaterial color="#8d877c" flatShading />
          </mesh>
          <CuboidCollider args={[1.2, 0.15, 0.9]} position={[0, 0.12, -6.2]} rotation={[0, 0.3, 0]} />
        </>
      ) : kind === 'photo' ? (
        // the spot of the old photo: a split rock and a bent pine
        <>
          {[-1, 1].map((sd) => (
            <mesh key={sd} position={[0, 1.1, sd * 1.05]} rotation={[0, 0, sd * 0.08]} castShadow receiveShadow>
              <dodecahedronGeometry args={[1.3, 0]} />
              <meshLambertMaterial color="#857f74" flatShading />
            </mesh>
          ))}
          <CuboidCollider args={[1.2, 1.1, 2.2]} position={[0, 1.1, 0]} />
          <group position={[-2.5, 0, 2.5]} rotation={[0.25, 0, 0.35]}>
            <mesh position={[0, 2.5, 0]} castShadow>
              <cylinderGeometry args={[0.18, 0.3, 5, 6]} />
              <meshLambertMaterial color="#5a4330" flatShading />
            </mesh>
            <mesh position={[0, 5.6, 0]} castShadow>
              <coneGeometry args={[1.4, 3, 7]} />
              <meshLambertMaterial color="#35502e" flatShading />
            </mesh>
          </group>
          <CylinderCollider args={[2.5, 0.3]} position={[-2.5, 2.5, 2.5]} />
        </>
      ) : (
        // the others are small finds: a stake with a faded red rag marks them
        <>
          <mesh position={[0, 0.6, 0]} rotation={[0, 0, 0.12]} castShadow>
            <cylinderGeometry args={[0.04, 0.05, 1.2, 5]} />
            <meshLambertMaterial color={DARK_WOOD} />
          </mesh>
          <mesh position={[0.15, 1.05, 0]} castShadow>
            <boxGeometry args={[0.3, 0.16, 0.02]} />
            <meshLambertMaterial color="#a03a2a" />
          </mesh>
          <mesh position={[0.4, 0.1, 0.2]} castShadow>
            <boxGeometry args={[0.35, 0.18, 0.22]} />
            <meshLambertMaterial color={kind === 'oar' || kind === 'saw' ? '#7d6a55' : '#6a5038'} />
          </mesh>
        </>
      )}
    </group>
  )
}

/** The place that ends the level, other than the village (houses, see Village.tsx). */
export function GoalProp({ kind, at }: { kind: Exclude<GoalKind, 'village'>; at: Anchor }) {
  return (
    <RigidBody type="fixed" colliders={false} position={[at.x, at.y, at.z]} rotation={[0, at.rotation, 0]}>
      {kind === 'house' ? (
        <AbandonedHouse />
      ) : kind === 'home' ? (
        <HisCabin />
      ) : kind === 'boat' ? (
        // hull along local z, beached on the bank
        <group position={[0, 0.25, 0]} rotation={[0, 0, 0.08]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[1.5, 0.5, 4.2]} />
            <meshLambertMaterial color="#7a4e2a" flatShading />
          </mesh>
          <mesh position={[0, 0.05, 2.4]} rotation={[0, Math.PI / 4, 0]} castShadow>
            <boxGeometry args={[1.05, 0.5, 1.05]} />
            <meshLambertMaterial color="#7a4e2a" flatShading />
          </mesh>
          <mesh position={[0, 0.27, 0]}>
            <boxGeometry args={[1.2, 0.05, 3.8]} />
            <meshLambertMaterial color="#3e2a18" />
          </mesh>
          <mesh position={[0, 0.35, 0.3]}>
            <boxGeometry args={[1.3, 0.08, 0.3]} />
            <meshLambertMaterial color={WOOD} />
          </mesh>
          <mesh position={[0.3, 0.42, 0]} rotation={[0, 0.15, 0]}>
            <boxGeometry args={[0.08, 0.06, 2.6]} />
            <meshLambertMaterial color="#c2a274" />
          </mesh>
          <CuboidCollider args={[0.75, 0.3, 2.3]} />
          {/* a lantern at the bow */}
          <NightGlow position={[0, 0.9, 1.9]} size={0.15} light={8} />
        </group>
      ) : kind === 'cave' ? (
        // rock mass toward the cliff (local −z), the opening and the old camp facing out
        <>
          {[[-4, 2.5, -7, 4], [4, 2.8, -7, 4.2], [0, 5, -8, 4.5], [-6, 1.5, -4, 2.5], [6, 1.6, -4, 2.6]].map(([x, y, z, r], i) => (
            <mesh key={i} position={[x, y, z]} castShadow receiveShadow>
              <dodecahedronGeometry args={[r, 0]} />
              <meshLambertMaterial color={i % 2 ? '#7d776c' : STONE} flatShading />
            </mesh>
          ))}
          <mesh position={[0, 1.6, -4.6]}>
            <sphereGeometry args={[2.2, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshBasicMaterial color="#120d09" />
          </mesh>
          <group position={[0, 0, -1]}>
            <Stones ring />
          </group>
          <mesh position={[1.8, 0.12, -2.4]} rotation={[0, 0.4, 0]} castShadow>
            <boxGeometry args={[0.7, 0.22, 1.9]} />
            <meshLambertMaterial color="#5d6b4a" />
          </mesh>
          <CuboidCollider args={[7, 4, 3]} position={[0, 3, -8.5]} />
          {/* the old fire is lit again: it glows under the cliff at night */}
          <NightGlow position={[0, 0.4, -1]} color="#ff7a2a" size={0.35} light={14} />
        </>
      ) : (
        // cabin (woods) or hut (lake shore, on stilts with a jetty toward local +z)
        <>
          <group position={[0, kind === 'hut' ? 0.8 : 0, 0]}>
            <mesh position={[0, 1.4, 0]} castShadow receiveShadow>
              <boxGeometry args={[4.5, 2.8, 3.6]} />
              <meshLambertMaterial color={kind === 'hut' ? '#7d6a55' : '#6b4a2e'} flatShading />
            </mesh>
            <mesh position={[0, 3.4, 0]} rotation={[0, 0, Math.PI / 4]} castShadow>
              <boxGeometry args={[2.9, 2.9, 3.9]} />
              <meshLambertMaterial color={kind === 'hut' ? '#5b5f55' : '#3e5228'} flatShading />
            </mesh>
            <mesh position={[0, 1, 1.81]}>
              <planeGeometry args={[0.9, 1.9]} />
              <meshLambertMaterial color="#2a1c10" />
            </mesh>
          </group>
          {kind === 'hut' ? (
            <>
              {[[-2, -1.6], [2, -1.6], [-2, 1.6], [2, 1.6]].map(([x, z], i) => (
                <mesh key={i} position={[x, 0.4, z]}>
                  <cylinderGeometry args={[0.12, 0.12, 1.6, 5]} />
                  <meshLambertMaterial color={DARK_WOOD} />
                </mesh>
              ))}
              <mesh position={[0, 0.75, 5.5]} castShadow receiveShadow>
                <boxGeometry args={[1.4, 0.12, 8]} />
                <meshLambertMaterial color={WOOD} />
              </mesh>
            </>
          ) : (
            [0, 1, 2].map((i) => (
              <mesh key={i} position={[2.75, 0.2 + i * 0.35, -0.5]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.17, 0.17, 2.4, 6]} />
                <meshLambertMaterial color="#8a6a46" flatShading />
              </mesh>
            ))
          )}
          <CuboidCollider args={[2.25, 2, 1.8]} position={[0, 2, 0]} />
          {/* a lamp in the window at night */}
          <NightGlow position={[1.2, (kind === 'hut' ? 0.8 : 0) + 1.6, 1.85]} size={0.18} light={8} />
        </>
      )}
    </RigidBody>
  )
}

/**
 * Level 6: the cabin he built with his own hands (logs, a sod roof, a stone chimney that smokes), his garden, a
 * water barrel, tools in a row, a fire ring, and him, sitting on the step. Door toward local +z.
 */
function HisCabin() {
  return (
    <>
      {/* log walls: stacked round logs */}
      {Array.from({ length: 7 }, (_, i) => (
        <group key={i} position={[0, 0.17 + i * 0.32, 0]}>
          {[-1.7, 1.7].map((z) => (
            <mesh key={z} position={[0, 0, z]} rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
              <cylinderGeometry args={[0.17, 0.17, 4.8, 6]} />
              <meshLambertMaterial color={i % 2 ? '#7a5634' : '#6c4b2d'} flatShading />
            </mesh>
          ))}
          {[-2.2, 2.2].map((x) => (
            <mesh key={x} position={[x, 0.16, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[0.17, 0.17, 3.9, 6]} />
              <meshLambertMaterial color={i % 2 ? '#6c4b2d' : '#7a5634'} flatShading />
            </mesh>
          ))}
        </group>
      ))}
      <mesh position={[0, 1.1, 0]}>
        <boxGeometry args={[4.2, 2.2, 3.2]} />
        <meshLambertMaterial color="#3a2a1c" />
      </mesh>
      {/* sod roof, two slopes */}
      {[-1, 1].map((sd) => (
        <mesh key={sd} position={[sd * 1.25, 2.85, 0]} rotation={[0, 0, -sd * 0.5]} castShadow receiveShadow>
          <boxGeometry args={[2.9, 0.3, 4.2]} />
          <meshLambertMaterial color="#56662f" flatShading />
        </mesh>
      ))}
      {/* stone chimney and its smoke */}
      <mesh position={[1.6, 3, -1.3]} castShadow>
        <boxGeometry args={[0.7, 2.4, 0.7]} />
        <meshLambertMaterial color={STONE} flatShading />
      </mesh>
      <Smoke position={[1.6, 4.3, -1.3]} />
      {/* door, a bench-step, and him sitting on it */}
      <mesh position={[0, 0.95, 1.89]}>
        <planeGeometry args={[0.9, 1.8]} />
        <meshLambertMaterial color="#2a1c10" />
      </mesh>
      <mesh position={[0, 0.2, 2.25]} castShadow receiveShadow>
        <boxGeometry args={[1.6, 0.4, 0.6]} />
        <meshLambertMaterial color="#8a6a46" />
      </mesh>
      <Brother position={[0.3, 0.4, 2.3]} />
      {/* tools hung in a neat row on the wall */}
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} position={[-1.9 + i * 0.32, 1.3, 1.92]} rotation={[0, 0, 0.05 * (i - 1.5)]}>
          <boxGeometry args={[0.06, 1.1, 0.05]} />
          <meshLambertMaterial color={i === 2 ? '#9a9a9a' : '#5a4330'} />
        </mesh>
      ))}
      {/* water barrel, woodpile */}
      <mesh position={[2.75, 0.5, 1.3]} castShadow>
        <cylinderGeometry args={[0.45, 0.45, 1, 8]} />
        <meshLambertMaterial color="#5a4330" flatShading />
      </mesh>
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[-2.85, 0.2 + i * 0.33, -0.4]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.16, 0.16, 2.2, 6]} />
          <meshLambertMaterial color="#8a6a46" flatShading />
        </mesh>
      ))}
      {/* his garden: rows of greens behind a low fence */}
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} position={[4.6 + i * 0.75, 0.15, 3]} receiveShadow>
          <boxGeometry args={[0.45, 0.3, 3.2]} />
          <meshLambertMaterial color={i % 2 ? '#4f7a2e' : '#5d8a35'} flatShading />
        </mesh>
      ))}
      {/* his fire ring in front, lit at night */}
      <group position={[-1.5, 0, 5]}>
        <Stones ring />
        <NightGlow position={[0, 0.3, 0]} color="#ff7a2a" size={0.3} light={12} />
      </group>
      <CuboidCollider args={[2.4, 1.6, 1.9]} position={[0, 1.6, 0]} />
      <CuboidCollider args={[0.8, 0.2, 0.3]} position={[0, 0.2, 2.25]} />
    </>
  )
}

/** Him: a thin man in a dark green jacket, sitting, an axe across his knees. Low-poly like the explorer. */
function Brother({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      {/* thighs forward, shins down */}
      {[-0.13, 0.13].map((x) => (
        <group key={x}>
          <mesh position={[x, 0.08, 0.25]} castShadow>
            <boxGeometry args={[0.16, 0.16, 0.5]} />
            <meshLambertMaterial color="#4a4a3a" />
          </mesh>
          <mesh position={[x, -0.18, 0.5]} castShadow>
            <boxGeometry args={[0.15, 0.45, 0.15]} />
            <meshLambertMaterial color="#4a4a3a" />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 0.42, 0]} castShadow>
        <boxGeometry args={[0.42, 0.6, 0.24]} />
        <meshLambertMaterial color="#3d5a3a" />
      </mesh>
      <mesh position={[0, 0.86, 0.02]} castShadow>
        <sphereGeometry args={[0.13, 8, 6]} />
        <meshLambertMaterial color="#d9ad86" />
      </mesh>
      {/* beard and a wool hat */}
      <mesh position={[0, 0.79, 0.09]}>
        <boxGeometry args={[0.18, 0.1, 0.08]} />
        <meshLambertMaterial color="#5a4330" />
      </mesh>
      <mesh position={[0, 0.96, 0.01]}>
        <sphereGeometry args={[0.135, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshLambertMaterial color="#7a3a2a" />
      </mesh>
      {/* arms resting on the knees, the axe across them */}
      {[-0.25, 0.25].map((x) => (
        <mesh key={x} position={[x, 0.32, 0.22]} rotation={[1.1, 0, 0]} castShadow>
          <boxGeometry args={[0.11, 0.45, 0.11]} />
          <meshLambertMaterial color="#3d5a3a" />
        </mesh>
      ))}
      <mesh position={[0, 0.2, 0.42]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.025, 0.025, 0.8, 5]} />
        <meshLambertMaterial color="#8a6a46" />
      </mesh>
      <mesh position={[0.42, 0.2, 0.42]}>
        <boxGeometry args={[0.08, 0.2, 0.05]} />
        <meshLambertMaterial color="#8a8a8a" />
      </mesh>
    </group>
  )
}

/** A thin column of woodsmoke: a few soft puffs rising and fading, looping (visible from afar by day). */
function Smoke({ position }: { position: [number, number, number] }) {
  const group = useRef<THREE.Group>(null)
  const mat = useMemo(() => new THREE.MeshLambertMaterial({ color: '#d8d4cc', transparent: true, opacity: 0.35, depthWrite: false }), [])
  const geo = useMemo(() => new THREE.IcosahedronGeometry(1, 0), [])
  useEffect(
    () => () => {
      mat.dispose()
      geo.dispose()
    },
    [mat, geo],
  )
  useFrame(({ clock }) => {
    const g = group.current
    if (!g) return
    const t = clock.elapsedTime
    g.children.forEach((c, i) => {
      const k = (t * 0.06 + i / g.children.length) % 1
      c.position.set(Math.sin(i * 2.1 + t * 0.3) * 0.4 + k * 4, k * 26, Math.cos(i * 1.7) * 0.4)
      // grows as it rises, then thins away to nothing before the puff starts again at the chimney
      c.scale.setScalar((0.5 + k * 3.5) * Math.min(1, (1 - k) / 0.2))
    })
  })
  return (
    <group ref={group} position={position}>
      {Array.from({ length: 10 }, (_, i) => (
        <mesh key={i} material={mat} geometry={geo} />
      ))}
    </group>
  )
}

/** Your camp: a small tent and, when there is wood around, a fire whose light flickers. */
export function CampProp({ at, fire }: { at: Anchor; fire: boolean }) {
  const light = useRef<THREE.PointLight>(null)
  const flame = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    const f = 0.85 + Math.sin(t * 9) * 0.08 + Math.sin(t * 23) * 0.05
    if (light.current) light.current.intensity = 18 * f
    if (flame.current) flame.current.scale.y = 0.8 + f * 0.4
  })
  return (
    <group position={[at.x, at.y, at.z]} rotation={[0, at.rotation, 0]}>
      <mesh position={[0, 0.75, -1.8]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[1.5, 1.5, 4]} />
        <meshLambertMaterial color="#c9833f" flatShading />
      </mesh>
      {fire && (
        <group position={[0, 0, 0.8]}>
          <Stones ring />
          {[0, 1.2, 2.4].map((a) => (
            <mesh key={a} position={[0, 0.12, 0]} rotation={[0, a, Math.PI / 2.4]}>
              <cylinderGeometry args={[0.06, 0.06, 0.8, 5]} />
              <meshLambertMaterial color="#4a3220" />
            </mesh>
          ))}
          <mesh ref={flame} position={[0, 0.4, 0]}>
            <coneGeometry args={[0.22, 0.6, 6]} />
            <meshBasicMaterial color="#ffb347" />
          </mesh>
          <pointLight ref={light} position={[0, 0.8, 0]} color="#ff9a3c" intensity={18} distance={18} decay={2} />
        </group>
      )}
    </group>
  )
}

/**
 * A light that only shows at night (runStore.night): a small unfogged glowing ball that grows with distance so it
 * stays visible far away, plus a little real light on what is around it.
 */
export function NightGlow({ position, color = '#ffd27a', size = 0.25, light = 6 }: { position: [number, number, number]; color?: string; size?: number; light?: number }) {
  const ball = useRef<THREE.Mesh>(null)
  const lamp = useRef<THREE.PointLight>(null)
  const mat = useMemo(() => {
    const m = new THREE.MeshBasicMaterial({ color })
    m.fog = false
    m.toneMapped = false
    return m
  }, [color])
  useEffect(() => () => mat.dispose(), [mat])
  useFrame(({ camera, clock }) => {
    const b = ball.current
    if (!b) return
    const on = runStore.getState().night > 0
    b.visible = on
    if (lamp.current) lamp.current.visible = on
    if (!on) return
    b.getWorldPosition(tmp)
    const d = tmp.distanceTo(camera.position)
    // ~constant on-screen size beyond 40 m, and a slow flicker
    b.scale.setScalar(Math.max(1, d / 40) * (0.92 + Math.sin(clock.elapsedTime * 7 + position[0]) * 0.08))
  })
  return (
    <group position={position}>
      <mesh ref={ball} material={mat} visible={false}>
        <sphereGeometry args={[size, 8, 6]} />
      </mesh>
      {light > 0 && <pointLight ref={lamp} color={color} intensity={light} distance={14} decay={2} visible={false} />}
    </group>
  )
}
const tmp = new THREE.Vector3()

/** Fireflies: a few dots drifting low, at night only. */
export function Fireflies({ at }: { at: Anchor }) {
  const group = useRef<THREE.Group>(null)
  const mat = useMemo(() => {
    const m = new THREE.MeshBasicMaterial({ color: '#d8ff7a' })
    m.toneMapped = false
    return m
  }, [])
  useEffect(() => () => mat.dispose(), [mat])
  const seeds = useMemo(() => Array.from({ length: 14 }, (_, i) => [Math.sin(i * 12.9) * 6, Math.cos(i * 7.3) * 6, i * 1.7] as const), [])
  useFrame(({ clock }) => {
    const g = group.current
    if (!g) return
    g.visible = runStore.getState().night > 0
    if (!g.visible) return
    const t = clock.elapsedTime
    g.children.forEach((c, i) => {
      const [x, z, p] = seeds[i]
      c.position.set(x + Math.sin(t * 0.4 + p) * 1.5, 0.6 + Math.sin(t * 0.9 + p) * 0.4, z + Math.cos(t * 0.33 + p) * 1.5)
      c.scale.setScalar(0.5 + 0.5 * Math.max(0, Math.sin(t * 2.5 + p * 3)))
    })
  })
  return (
    <group ref={group} position={[at.x, at.y, at.z]} visible={false}>
      {seeds.map((_, i) => (
        <mesh key={i} material={mat}>
          <sphereGeometry args={[0.06, 5, 4]} />
        </mesh>
      ))}
    </group>
  )
}

/** The North Star: one bright star always due north, at night (orientation without a compass). */
export function NorthStar() {
  const ball = useRef<THREE.Mesh>(null)
  const mat = useMemo(() => {
    const m = new THREE.MeshBasicMaterial({ color: '#f4f6ff' })
    m.fog = false
    m.toneMapped = false
    return m
  }, [])
  useEffect(() => () => mat.dispose(), [mat])
  useFrame(({ camera }) => {
    const b = ball.current
    if (!b) return
    b.visible = runStore.getState().night > 0
    // far away, north (−z), ~40° up, following the camera so it never gets closer
    b.position.set(camera.position.x, camera.position.y + 520, camera.position.z - 620)
  })
  return (
    <mesh ref={ball} material={mat} visible={false} frustumCulled={false}>
      <sphereGeometry args={[3.2, 8, 6]} />
    </mesh>
  )
}

/** Berry bushes: leafy blobs, with red berries until you eat them. */
export function BerryBushes({ bushes, eaten }: { bushes: Instance[]; eaten: number[] }) {
  const leaves = useRef<THREE.InstancedMesh>(null)
  const berries = useRef<THREE.InstancedMesh>(null)
  const full = useMemo(() => bushes.filter((_, i) => !eaten.includes(i)), [bushes, eaten])
  useEffect(() => {
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const v = new THREE.Vector3()
    const s = new THREE.Vector3()
    bushes.forEach((b, i) => {
      leaves.current?.setMatrixAt(i, m.compose(v.set(b.x, b.y + 0.45 * b.scale, b.z), q, s.set(1.1 * b.scale, 0.8 * b.scale, 1.1 * b.scale)))
    })
    full.forEach((b, i) => {
      berries.current?.setMatrixAt(i, m.compose(v.set(b.x, b.y + 0.55 * b.scale, b.z), q, s.setScalar(b.scale)))
    })
    if (leaves.current) leaves.current.instanceMatrix.needsUpdate = true
    if (berries.current) berries.current.instanceMatrix.needsUpdate = true
  }, [bushes, full])
  const berryGeo = useMemo(() => {
    // a cluster of red dots on the bush surface
    const parts: THREE.BufferGeometry[] = []
    for (let k = 0; k < 9; k++) {
      const a = k * 2.4
      const y = Math.sin(k * 1.7) * 0.3
      const r = Math.sqrt(1 - y * y) * 1.05
      parts.push(new THREE.SphereGeometry(0.09, 5, 4).translate(Math.cos(a) * r, y, Math.sin(a) * r))
    }
    return mergeGeometries(parts)
  }, [])
  useEffect(() => () => berryGeo.dispose(), [berryGeo])
  if (bushes.length === 0) return null
  return (
    <>
      <instancedMesh ref={leaves} args={[undefined, undefined, bushes.length]} castShadow receiveShadow>
        <icosahedronGeometry args={[1, 0]} />
        <meshLambertMaterial color="#3f6b2e" flatShading />
      </instancedMesh>
      {full.length > 0 && (
        <instancedMesh key={full.length} ref={berries} args={[berryGeo, undefined, full.length]}>
          <meshLambertMaterial color="#c0213a" />
        </instancedMesh>
      )}
    </>
  )
}

/** A tall dead tree on a summit: something to aim for from far away. */
export function SummitTree({ x, y, z }: { x: number; y: number; z: number }) {
  return (
    <group position={[x, y - 0.5, z]}>
      <mesh position={[0, 7, 0]} castShadow>
        <cylinderGeometry args={[0.25, 0.55, 14, 6]} />
        <meshLambertMaterial color="#5b5047" flatShading />
      </mesh>
      {[
        [9, 0.9, 1.1],
        [11, -1.0, 2.3],
        [12.5, 0.7, 4.1],
      ].map(([h, tilt, yaw], i) => (
        <mesh key={i} position={[0, h, 0]} rotation={[0, yaw, tilt]} castShadow>
          <cylinderGeometry args={[0.08, 0.15, 3.2, 4]} />
          <meshLambertMaterial color="#5b5047" />
        </mesh>
      ))}
      <CylinderCollider args={[7, 0.45]} position={[0, 7, 0]} />
    </group>
  )
}

/**
 * A GR trail post (local +x = the way on): a wooden post with the red and white GR mark, an arrow board pointing
 * along the trail, and a few boot prints leaving it in that direction.
 */
const ARROW_HEAD = (() => {
  const sh = new THREE.Shape()
  sh.moveTo(0, -0.13)
  sh.lineTo(0.2, 0)
  sh.lineTo(0, 0.13)
  sh.closePath()
  return new THREE.ExtrudeGeometry(sh, { depth: 0.045, bevelEnabled: false }).translate(0, 0, -0.0225)
})()
function Waymark({ broken }: { broken?: boolean }) {
  return (
    <>
      <mesh position={[0, 0.75, 0]} castShadow>
        <boxGeometry args={[0.14, 1.5, 0.14]} />
        <meshLambertMaterial color="#7a5a3a" />
      </mesh>
      {/* GR mark: white over red, on both faces */}
      <mesh position={[0, 1.3, 0]}>
        <boxGeometry args={[0.15, 0.06, 0.15]} />
        <meshLambertMaterial color="#f2f2ee" />
      </mesh>
      <mesh position={[0, 1.22, 0]}>
        <boxGeometry args={[0.15, 0.06, 0.15]} />
        <meshLambertMaterial color="#c8202a" />
      </mesh>
      {/* arrow board pointing the way on; on a broken post, snapped off and lying in the grass, pointing nowhere useful */}
      {broken && (
        <mesh position={[0.08, 1.0, 0]}>
          <boxGeometry args={[0.06, 0.12, 0.05]} />
          <meshLambertMaterial color="#d8d6cc" />
        </mesh>
      )}
      <group position={broken ? [-0.55, 0.03, 0.45] : [0.28, 1.0, 0]} rotation={broken ? [-Math.PI / 2, 0, 2.3] : [0, 0, 0]}>
        <mesh>
          <boxGeometry args={[0.42, 0.16, 0.04]} />
          <meshLambertMaterial color="#f2f2ee" />
        </mesh>
        {/* a flat arrowhead in the board's plane: a 3-sided cone read as pointing elsewhere from other angles */}
        <mesh position={[0.21, 0, 0]} geometry={ARROW_HEAD}>
          <meshLambertMaterial color="#c8202a" />
        </mesh>
        <mesh position={[0, 0, 0.022]}>
          <boxGeometry args={[0.3, 0.05, 0.005]} />
          <meshLambertMaterial color="#c8202a" />
        </mesh>
        <mesh position={[0, 0, -0.022]}>
          <boxGeometry args={[0.3, 0.05, 0.005]} />
          <meshLambertMaterial color="#c8202a" />
        </mesh>
      </group>
      {/* boot prints leaving the post: kept within ~1.6 m so they stay on the ground on slopes (none by a broken one) */}
      {!broken && [0, 1, 2].map((k) => (
        <mesh key={k} position={[0.5 + k * 0.55, 0.04, k % 2 ? 0.14 : -0.14]} rotation={[-Math.PI / 2, 0, -Math.PI / 2]}>
          <circleGeometry args={[0.1, 8]} />
          <meshLambertMaterial color="#4a3a28" transparent opacity={0.55} depthWrite={false} polygonOffset polygonOffsetFactor={-2} />
        </mesh>
      ))}
      <CylinderCollider args={[0.75, 0.1]} position={[0, 0.75, 0]} />
    </>
  )
}

const STONE_GREYS = ['#8f8a80', '#a29d93', '#7d786f', '#96918a']

/** Dry stones along a line (walls, the ruin): one merged mesh, low-poly blocks following the ground. */
function stonesAlong(terrain: Terrain, lines: Line[], height: number, seed: string): THREE.BufferGeometry | null {
  const parts: THREE.BufferGeometry[] = []
  const rng = makeRng('stones', seed)
  for (const l of lines) {
    const len = Math.hypot(l.x1 - l.x0, l.z1 - l.z0)
    const a = Math.atan2(l.z1 - l.z0, l.x1 - l.x0)
    for (let d = 0; d < len; d += 0.55) {
      // gaps where the wall has fallen
      if (wallGap(d, len)) continue
      const x = l.x0 + Math.cos(a) * d
      const z = l.z0 + Math.sin(a) * d
      const y = heightAt(terrain, x, z)
      const rows = Math.max(1, Math.round(height / 0.3 - rng() * 1.2))
      for (let r = 0; r < rows; r++) {
        const g = new THREE.BoxGeometry(0.5 + rng() * 0.25, 0.26 + rng() * 0.1, 0.45 + rng() * 0.15)
        g.rotateY(-a + (rng() - 0.5) * 0.4)
        g.translate(x + (rng() - 0.5) * 0.1, y + 0.13 + r * 0.29, z + (rng() - 0.5) * 0.1)
        const c = new THREE.Color(STONE_GREYS[Math.floor(rng() * STONE_GREYS.length)])
        const col = new Float32Array(g.attributes.position.count * 3)
        for (let i = 0; i < col.length; i += 3) col.set([c.r, c.g, c.b], i)
        g.setAttribute('color', new THREE.BufferAttribute(col, 3))
        g.deleteAttribute('uv')
        parts.push(g.toNonIndexed())
        g.dispose()
      }
    }
  }
  if (!parts.length) return null
  const geo = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  geo.computeVertexNormals()
  return geo
}
/** Same gaps as stonesAlong: true where the wall has fallen. */
const wallGap = (d: number, len: number) => Math.sin(d * 0.21 + len) > 0.85
/** Wall colliders: short pieces that follow the ground and leave the fallen gaps open. */
function wallPieces(terrain: Terrain, lines: Line[]) {
  const out: { x: number; y: number; z: number; half: number; yaw: number; pitch: number }[] = []
  for (const l of lines) {
    const len = Math.hypot(l.x1 - l.x0, l.z1 - l.z0)
    const a = Math.atan2(l.z1 - l.z0, l.x1 - l.x0)
    let start = -1
    const close = (d0: number, d1: number) => {
      if (d1 - d0 < 0.5) return
      const at = (d: number) => ({ x: l.x0 + Math.cos(a) * d, z: l.z0 + Math.sin(a) * d })
      const p0 = at(d0)
      const p1 = at(d1)
      const y0 = heightAt(terrain, p0.x, p0.z)
      const y1 = heightAt(terrain, p1.x, p1.z)
      out.push({ x: (p0.x + p1.x) / 2, y: (y0 + y1) / 2, z: (p0.z + p1.z) / 2, half: (d1 - d0) / 2, yaw: -a, pitch: Math.atan2(y1 - y0, d1 - d0) })
    }
    for (let d = 0; d < len; d += 0.55) {
      if (wallGap(d, len)) {
        if (start >= 0) close(start, d)
        start = -1
        continue
      }
      if (start < 0) start = d
      else if (d - start >= 3.3) {
        close(start, d)
        start = d
      }
    }
    if (start >= 0) close(start, len)
  }
  return out
}

/** Walls, fences, a ruined hut and woodpiles: people lived and worked here once. */
export function Traces({ traces, terrain }: { traces: TracesData; terrain: Terrain }) {
  const lines = useMemo(() => {
    const lines: Line[] = [...traces.walls]
    // the ruin: four low walls, a doorway, one side mostly fallen
    for (const r of traces.ruins) {
      const c = Math.cos(r.rotation)
      const s = Math.sin(r.rotation)
      const p = (u: number, v: number) => ({ x: r.x + u * c - v * s, z: r.z + u * s + v * c })
      const k = [p(-2.6, -2), p(2.6, -2), p(2.6, 2), p(-2.6, 2)]
      lines.push({ x0: k[0].x, z0: k[0].z, x1: k[1].x, z1: k[1].z })
      lines.push({ x0: k[1].x, z0: k[1].z, x1: k[2].x, z1: k[2].z })
      const door = p(-0.4, 2)
      lines.push({ x0: k[2].x, z0: k[2].z, x1: door.x, z1: door.z })
      lines.push({ x0: k[3].x, z0: k[3].z, x1: k[0].x, z1: k[0].z })
    }
    return lines
  }, [traces])
  const geo = useMemo(() => stonesAlong(terrain, lines, 0.8, 'walls'), [terrain, lines])
  const pieces = useMemo(() => wallPieces(terrain, lines), [terrain, lines])
  useEffect(() => () => geo?.dispose(), [geo])
  return (
    <>
      {geo && (
        <mesh geometry={geo} castShadow receiveShadow>
          <meshLambertMaterial vertexColors flatShading />
        </mesh>
      )}
      <RigidBody type="fixed" colliders={false}>
        {pieces.map((p, i) => (
          <CuboidCollider key={i} args={[p.half, 0.45, 0.3]} position={[p.x, p.y + 0.35, p.z]} rotation={[0, p.yaw, p.pitch]} />
        ))}
      </RigidBody>
      {traces.fences.map((l, i) => (
        <Fence key={i} line={l} terrain={terrain} />
      ))}
      {traces.woodpiles.map((w, i) => (
        <RigidBody key={i} type="fixed" colliders={false} position={[w.x, w.y, w.z]} rotation={[0, w.rotation, 0]}>
          {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => {
            const row = k < 4 ? 0 : k < 7 ? 1 : 2
            const col = row === 0 ? k : row === 1 ? k - 4 : k - 7
            return (
              <mesh key={k} position={[0, 0.17 + row * 0.3, (col - (row === 0 ? 1.5 : row === 1 ? 1 : 0.5)) * 0.32]} rotation={[0, 0, Math.PI / 2]} castShadow>
                <cylinderGeometry args={[0.15, 0.15, 2, 6]} />
                <meshLambertMaterial color={k % 3 ? '#7a5a3a' : '#8a6a46'} flatShading />
              </mesh>
            )
          })}
          <CuboidCollider args={[1, 0.5, 0.7]} position={[0, 0.5, 0]} />
        </RigidBody>
      ))}
    </>
  )
}

function Fence({ line, terrain }: { line: Line; terrain: Terrain }) {
  const len = Math.hypot(line.x1 - line.x0, line.z1 - line.z0)
  const a = Math.atan2(line.z1 - line.z0, line.x1 - line.x0)
  const posts = Math.floor(len / 2.6)
  return (
    <>
      {Array.from({ length: posts + 1 }, (_, k) => {
        const x = line.x0 + Math.cos(a) * k * 2.6
        const z = line.z0 + Math.sin(a) * k * 2.6
        const y = heightAt(terrain, x, z)
        const lean = Math.sin(k * 1.7) * 0.12
        const x1 = line.x0 + Math.cos(a) * (k + 1) * 2.6
        const z1 = line.z0 + Math.sin(a) * (k + 1) * 2.6
        const y1 = heightAt(terrain, x1, z1)
        const rail = k < posts && Math.sin(k * 2.3) > -0.6
        return (
          <group key={k}>
            <group position={[x, y, z]} rotation={[0, -a, lean]}>
              <mesh position={[0, 0.55, 0]} castShadow>
                <boxGeometry args={[0.1, 1.1, 0.1]} />
                <meshLambertMaterial color="#6e5a44" />
              </mesh>
            </group>
            {rail && (
              <group position={[(x + x1) / 2, (y + y1) / 2, (z + z1) / 2]} rotation={[0, -a, Math.atan2(y1 - y, 2.6)]}>
                <mesh position={[0, 0.8, 0]}>
                  <boxGeometry args={[Math.hypot(2.6, y1 - y), 0.06, 0.04]} />
                  <meshLambertMaterial color="#7d6850" />
                </mesh>
                <mesh position={[0, 0.45, 0]}>
                  <boxGeometry args={[Math.hypot(2.6, y1 - y), 0.06, 0.04]} />
                  <meshLambertMaterial color="#7d6850" />
                </mesh>
              </group>
            )}
          </group>
        )
      })}
    </>
  )
}

/** A painted GR mark between two posts: on a trunk, on a rock's side, or on a small stone by the trail. */
export interface GrMarkSpot {
  kind: 'tree' | 'rock' | 'stone'
  x: number
  y: number
  z: number
  /** distance from the centre to the painted surface */
  r: number
  /** height of the mark above `y` */
  h: number
  /** radians around Y: the direction the painted face looks */
  face: number
  /** a turn sign: the bands bend up toward the new way (1 right, −1 left, as the walker sees it) */
  turn?: number
}

/** White over red, the GR's mark, painted on whatever stands by the trail (lit like everything else). */
export function GrMarks({ spots }: { spots: GrMarkSpot[] }) {
  return (
    <>
      {spots.map((m, i) => (
        <group key={i} position={[m.x, m.y, m.z]} rotation={[0, m.face, 0]}>
          {m.kind === 'stone' && (
            <mesh position={[0, 0.12, 0]} scale={[1, 0.7, 1]} castShadow receiveShadow>
              <dodecahedronGeometry args={[0.34, 0]} />
              <meshLambertMaterial color="#8f8a80" flatShading />
            </mesh>
          )}
          <group position={[0, m.h, m.r]}>
            <mesh position={[0, 0.035, 0]}>
              <boxGeometry args={[0.2, 0.06, 0.02]} />
              <meshLambertMaterial color="#f2f2ee" />
            </mesh>
            <mesh position={[0, -0.035, 0]}>
              <boxGeometry args={[0.2, 0.06, 0.02]} />
              <meshLambertMaterial color="#c8202a" />
            </mesh>
            {m.turn && (
              // the turn sign: the two bands bend up at the side of the new way
              <>
                <mesh position={[m.turn * 0.07, 0.15, 0]}>
                  <boxGeometry args={[0.06, 0.2, 0.02]} />
                  <meshLambertMaterial color="#f2f2ee" />
                </mesh>
                <mesh position={[m.turn * 0.13, 0.12, 0]}>
                  <boxGeometry args={[0.06, 0.25, 0.02]} />
                  <meshLambertMaterial color="#c8202a" />
                </mesh>
              </>
            )}
          </group>
        </group>
      ))}
    </>
  )
}

/**
 * Level 1's end: a stone house, roof half caved in, door open toward local +z. Inside, what he left: a rolled
 * sleeping bag, a mess tin, a photo on the wall, and on the table his compass on a sheet of paper. You can walk in.
 */
const GABLE = (() => {
  const sh = new THREE.Shape()
  sh.moveTo(-3, 0)
  sh.lineTo(0, 1.4)
  sh.lineTo(3, 0)
  sh.closePath()
  return new THREE.ExtrudeGeometry(sh, { depth: 0.45, bevelEnabled: false })
})()

function AbandonedHouse() {
  const wall = '#8b857a'
  const W = 6
  const D = 5
  const H = 2.6
  const T = 0.45
  return (
    <>
      {/* walls: back, sides, front split around the door */}
      {[
        [0, H / 2, -D / 2, W, H, T],
        [-W / 2, H / 2, 0, T, H, D],
        [W / 2, H / 2, 0, T, H, D],
        [-1.85, H / 2, D / 2, 2.3, H, T],
        [1.85, H / 2, D / 2, 2.3, H, T],
        [0, H - 0.35, D / 2, 1.4, 0.7, T],
      ].map(([x, y, z, w, h, d], i) => (
        <group key={i}>
          <mesh position={[x, y, z]} castShadow receiveShadow>
            <boxGeometry args={[w, h, d]} />
            <meshLambertMaterial color={i % 2 ? wall : '#938d82'} flatShading />
          </mesh>
          <CuboidCollider args={[w / 2, h / 2, d / 2]} position={[x, y, z]} />
        </group>
      ))}
      {/* a stone plinth: no gap under the walls on sloping ground */}
      <mesh position={[0, -0.4, 0]} receiveShadow>
        <boxGeometry args={[W + 0.3, 0.9, D + 0.3]} />
        <meshLambertMaterial color="#7d776c" flatShading />
      </mesh>
      {/* gables: triangles on the front and back walls (the front one above the door) */}
      {[-D / 2, D / 2].map((z, i) => (
        <mesh key={i} position={[0, H, z - T / 2]} geometry={GABLE}>
          <meshLambertMaterial color={wall} flatShading />
        </mesh>
      ))}
      {/* one slope still on, the other fallen in */}
      <mesh position={[-1.55, H + 0.75, 0]} rotation={[0, 0, 0.46]} castShadow receiveShadow>
        <boxGeometry args={[3.5, 0.14, D + 0.6]} />
        <meshLambertMaterial color="#5b4636" flatShading />
      </mesh>
      <mesh position={[2.1, 0.9, 0.4]} rotation={[0.15, 0.1, -0.95]} castShadow receiveShadow>
        <boxGeometry args={[2.4, 0.12, 3.2]} />
        <meshLambertMaterial color="#4c3a2c" flatShading />
      </mesh>
      <mesh position={[1.5, 2.9, -0.8]} rotation={[0, 0, -0.46]} castShadow>
        <boxGeometry args={[0.16, 0.16, D]} />
        <meshLambertMaterial color={WOOD} />
      </mesh>
      {/* a dark window on the side */}
      <mesh position={[-W / 2 - 0.23, 1.5, -0.8]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[0.8, 0.7]} />
        <meshLambertMaterial color="#1a140e" />
      </mesh>
      {/* inside: the table, his compass on a sheet of paper */}
      <group position={[-0.9, 0, -1.2]}>
        <mesh position={[0, 0.72, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.3, 0.07, 0.8]} />
          <meshLambertMaterial color={WOOD} />
        </mesh>
        {[[-0.58, -0.33], [0.58, -0.33], [-0.58, 0.33], [0.58, 0.33]].map(([x, z], i) => (
          <mesh key={i} position={[x, 0.36, z]}>
            <boxGeometry args={[0.07, 0.72, 0.07]} />
            <meshLambertMaterial color={WOOD} />
          </mesh>
        ))}
        <mesh position={[0.1, 0.765, 0.05]} rotation={[0, 0.2, 0]}>
          <boxGeometry args={[0.3, 0.004, 0.42]} />
          <meshLambertMaterial color="#efe9da" />
        </mesh>
        <mesh position={[0.12, 0.78, 0.0]}>
          <cylinderGeometry args={[0.06, 0.06, 0.025, 14]} />
          <meshLambertMaterial color="#2f4a3a" />
        </mesh>
      </group>
      {/* a rolled sleeping bag and a mess tin by the back wall, a photo pinned above */}
      <mesh position={[1.6, 0.2, -1.9]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.2, 0.2, 0.9, 10]} />
        <meshLambertMaterial color="#3f5e74" />
      </mesh>
      <mesh position={[0.9, 0.06, -1.95]}>
        <cylinderGeometry args={[0.09, 0.08, 0.12, 10]} />
        <meshLambertMaterial color="#9aa0a3" />
      </mesh>
      <mesh position={[-0.9, 1.55, -D / 2 + T / 2 + 0.01]}>
        <planeGeometry args={[0.18, 0.13]} />
        <meshLambertMaterial color="#d9cfb6" />
      </mesh>
    </>
  )
}

/** Where the GR is closed: a rockfall across the trail, a barrier with red and white tape, a board with a notice. */
function TrailClosed() {
  return (
    <>
      {[[-1.6, 0.5, -2.2, 0.9], [0.4, 0.7, -2.8, 1.2], [2.2, 0.45, -2, 0.8], [-0.4, 0.35, -1.6, 0.6]].map(([x, y, z, r], i) => (
        <group key={i}>
          <mesh position={[x, y, z]} castShadow receiveShadow>
            <dodecahedronGeometry args={[r, 0]} />
            <meshLambertMaterial color={i % 2 ? '#7d776c' : STONE} flatShading />
          </mesh>
          <BallCollider args={[r * 0.85]} position={[x, y, z]} />
        </group>
      ))}
      {[-1.5, 1.5].map((x, i) => (
        <mesh key={i} position={[x, 0.55, 0]} castShadow>
          <boxGeometry args={[0.09, 1.1, 0.09]} />
          <meshLambertMaterial color={WOOD} />
        </mesh>
      ))}
      {[0, 1, 2, 3, 4, 5].map((k) => (
        <mesh key={k} position={[-1.25 + k * 0.5, 0.9, 0]}>
          <boxGeometry args={[0.5, 0.07, 0.02]} />
          <meshLambertMaterial color={k % 2 ? '#c8202a' : '#f2f2ee'} />
        </mesh>
      ))}
      {/* the board, and the notice pinned on it */}
      <mesh position={[2.3, 0.75, 0.3]} castShadow>
        <boxGeometry args={[0.08, 1.5, 0.08]} />
        <meshLambertMaterial color={WOOD} />
      </mesh>
      <mesh position={[2.3, 1.35, 0.36]}>
        <boxGeometry args={[0.8, 0.55, 0.04]} />
        <meshLambertMaterial color="#7a5a3a" />
      </mesh>
      <mesh position={[2.3, 1.35, 0.385]}>
        <planeGeometry args={[0.3, 0.42]} />
        <meshLambertMaterial color="#ece6d6" />
      </mesh>
      <CuboidCollider args={[1.6, 0.6, 0.3]} position={[0, 0.6, 0]} />
    </>
  )
}

/** Inside level 1's ruin: a cold hearth, his camping stove, and (until taken) the fire steel under it. */
export function RuinCamp({ at, steel }: { at: { x: number; y: number; z: number; rotation: number }; steel: boolean }) {
  return (
    <group position={[at.x, at.y, at.z]} rotation={[0, at.rotation, 0]}>
      <group position={[-0.8, 0, -0.6]}>
        <Stones ring />
      </group>
      {/* the stove: burner, legs, a pot on it */}
      <group position={[0.6, 0, 0.2]}>
        <mesh position={[0, 0.07, 0]}>
          <cylinderGeometry args={[0.09, 0.11, 0.1, 10]} />
          <meshLambertMaterial color="#3d6fa8" />
        </mesh>
        <mesh position={[0, 0.17, 0]}>
          <cylinderGeometry args={[0.12, 0.12, 0.1, 12]} />
          <meshLambertMaterial color="#a7abad" />
        </mesh>
      </group>
      {steel && (
        // a fire steel: a dark rod and its striker, on the ground by the stove
        <group position={[0.85, 0.02, 0.35]} rotation={[0, 0.7, 0]}>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.015, 0.015, 0.13, 6]} />
            <meshLambertMaterial color="#2b2b2b" />
          </mesh>
          <mesh position={[0, 0, 0.05]}>
            <boxGeometry args={[0.07, 0.01, 0.025]} />
            <meshLambertMaterial color="#c8c8c8" />
          </mesh>
        </group>
      )}
    </group>
  )
}
