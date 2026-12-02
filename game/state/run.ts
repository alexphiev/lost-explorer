import { create } from 'zustand'

export interface PlayerAudio {
  /** 0 on the ground, 1 climbing, 2 swimming, 3 other (fallen, mantling) */
  mode: number
  speed: number
  /** gait / stroke cycle, 0..1 (one footstep at 0 and one at 0.5) */
  phase: number
  grounded: boolean
  /** 0..1 water around the legs */
  wade: number
  /** standing on rock or scree rather than grass and earth */
  rock: boolean
  /** forest floor (leaves, needles): a softer, crunchier step */
  litter: boolean
}

interface Run {
  /** Player position in the 3D tile (local coordinates). Mutated in place every frame (never via setState). */
  playerPosition: { x: number; y: number; z: number }
  /** Energy lost to cold water in the current 3D scene. Mutated in place every frame (never via setState). */
  coldLoss: number
  /** Energy spent by effort (walking, running, climbing, swimming) in the current visit. Mutated in place by the frame loop. */
  fatigue: number
  /** reserve (stamina ceiling) worn this visit by effort and hunger, see travel STAMINA */
  reserveLoss: number
  /** Health lost to falls in the current 3D scene. Mutated in place by the frame loop (never via setState). */
  injury: number
  /** What the sounds need from the player, written by the frame loop (never via setState). */
  audio: PlayerAudio
  /** where the camera looks, horizontal unit vector (written by the frame loop): clues must be seen to be found */
  view: { x: number; z: number }
  /** where the explorer's body faces (horizontal unit vector, written by the frame loop): the map's cone */
  facing: { x: number; z: number }
  /** 1 in the dark (set by the scene once a second): falls are likelier */
  night: number
  /** performance.now() when the current 3D scene started (0 = none) */
  sceneEnteredAt: number
  /** his rope is in your pack (carried from level 2): falls hurt half as much */
  rope: boolean
  /** his head torch is on (T, carried from level 3) */
  torch: boolean
  /** looking through his binoculars (B held, carried from level 5) */
  zoom: boolean
  /** E does something here (climb a tree, look around from a rock or a tree top); written by the frame loop */
  canAct: string
}

export const useRun = create<Run>(() => ({ playerPosition: { x: 0, y: 0, z: 0 }, coldLoss: 0, injury: 0, fatigue: 0, reserveLoss: 0, view: { x: 0, z: -1 }, facing: { x: 0, z: -1 }, night: 0, sceneEnteredAt: 0, rope: false, torch: false, zoom: false, canAct: '', audio: { mode: 0, speed: 0, phase: 0, grounded: true, wade: 0, rock: false, litter: false } }))
export const runStore = useRun
