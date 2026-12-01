import type { ClueKind, GoalKind } from './goals'
import type { Geography } from './terrain'

/** How a valley ends and how the map hints at it. */
export interface LevelSpec {
  goal: GoalKind
  /** metres from the start, as the crow flies */
  distance: [number, number]
  /** clues laid along a walkable route, start → goal; each points to the next one, the last to the goal */
  clues: ClueKind[]
  /** a waymarked hiking trail (GR) crosses the map to the goal: its posts are the clues (replaces `clues`) */
  trail?: boolean
  /** journal line at the start, instead of the goal's own */
  intro?: string
  /** the kind of land (default: a mountain valley) */
  geography?: Geography
  /** the clock: when the level starts, how fast time runs, and when it is lost */
  time?: LevelTime
  /** false: no compass yet (level 1: you find his at the end) */
  compass?: boolean
  /**
   * The goal lies on a compass bearing from the start (his compass's bezel): the spot is chosen so the straight
   * line crosses as many different obstacles as possible (water, thickets, steep ground, bogs). `intro` may use
   * {bezel}. For a boat goal (the spot is a bank of the big river); otherwise ignored.
   */
  bearing?: boolean
  /** side quests: what can be found on the way (not needed to finish), by item id */
  sides?: { id: string; name: string }[]
}

/**
 * Time runs in real time by default (the light barely moves during a level); each level picks its own hour
 * instead. A few run faster on purpose (a race against dusk or dawn).
 */
export interface LevelTime {
  /** game hour at the start (0..24) */
  start: number
  /** game seconds per real second (1 = real time) */
  scale?: number
  /** real minutes before the level is lost (none: only exhaustion ends it) */
  limitMin?: number
  /** journal line when time runs out */
  end?: string
}
export const DEFAULT_TIME: LevelTime = { start: 10 }

/** Free valleys (?seed=): the original rule, a village with smoke and no clues. */
export const DEFAULT_SPEC: LevelSpec = { goal: 'village', distance: [900, 1200], clues: [], time: { start: 10, limitMin: 45, end: 'The afternoon wears on and your strength with it. You did not make it.' } }

/** The campaign: fixed valleys, unlocked one after the other. */
export interface Level {
  id: number
  name: string
  seed: string
  blurb: string
  spec: LevelSpec
}

// Difficulty curve: distance grows, clues get fewer and smaller, the goal stops being visible from afar.
export const LEVELS: Level[] = [
  {
    id: 1,
    name: 'First Light',
    seed: 'bearing-01-first-light',
    blurb: 'A long-distance trail, red and white marks, a valley. You follow the GR, as planned.',
    spec: {
      // the GR runs to a closure (rockfall) at ~600–800 m; the level ends off the trail, at an abandoned house
      goal: 'house',
      distance: [600, 800],
      clues: [],
      trail: true,
      compass: false,
      sides: [{ id: 'firesteel', name: 'Fire steel' }],
      intro: 'You follow the GR, as planned. Find its red and white marks.',
      // a clear morning, no time limit: learn to walk, climb and read the land
      time: { start: 8.5 },
    },
  },
  {
    id: 2,
    name: 'Cold Water',
    seed: 'bearing-02-cold-water',
    blurb: 'A wide, wet river plain: meanders, ponds and alder woods. Somewhere on the big river, a fisherman left his boat.',
    spec: {
      geography: 'lowland',
      goal: 'boat',
      distance: [900, 1500],
      clues: ['tin', 'fireflies', 'line'],
      // his compass's bezel: the boat is on that bearing, the straight line is never walkable for long
      bearing: true,
      intro: 'His compass, the bezel set to {bezel}°. He meant to follow that bearing. So do you: straight lines are never easy here.',
      // golden hour over the river, then dusk: the fireflies only show once it is dark
      time: { start: 19, scale: 4, limitMin: 40, end: 'Deep night on the cold river plain. You can’t go on. You did not make it.' },
    },
  },
  {
    id: 3,
    name: 'Broken Ridge',
    seed: 'bearing-03-broken-ridge',
    blurb: 'Cliffs and scree. Climb high and look for the shepherds’ cairns.',
    spec: {
      goal: 'cave',
      distance: [800, 1000],
      clues: ['cairn', 'cairn', 'piton'],
      // high noon: hard light, short shadows, cairns plain on the ridges; storms build in the afternoon
      time: { start: 12, limitMin: 40, end: 'The afternoon storm swallows the ridge. You did not make it.' },
    },
  },
  {
    id: 4,
    name: 'Thornwood',
    seed: 'bearing-04-thornwood',
    blurb: 'Scrub closes the easy ways. Foresters marked their trees.',
    spec: {
      goal: 'cabin',
      distance: [850, 1050],
      clues: ['blaze', 'saw'],
      // late afternoon: a low sun slanting through the thorns
      time: { start: 16.5, limitMin: 40, end: 'Scratched, worn out and still in the thorns. You did not make it.' },
    },
  },
  {
    id: 5,
    name: 'Long Lakes',
    seed: 'bearing-05-long-lakes',
    blurb: 'The water decides your path. At night, a lantern shows the way to the fisherman.',
    spec: {
      goal: 'hut',
      distance: [900, 1150],
      clues: ['buoy', 'lantern', 'oar'],
      // blue hour, then night on the lakes: the lantern and the hut's lamp guide you
      time: { start: 21, limitMin: 45, end: 'Cold and lost among the lakes, you give up for the night. You did not make it.' },
    },
  },
  {
    id: 6,
    name: 'Last Smoke',
    seed: 'bearing-06-last-smoke',
    blurb: 'Far, and almost nothing to go on by day. Watch the dark for a glow.',
    spec: {
      goal: 'village',
      distance: [1000, 1250],
      clues: ['firepit', 'embers'],
      // before dawn: embers glow in the dark, then daylight shows the village smoke. Time runs fast toward sunrise
      time: { start: 5.5, scale: 4, limitMin: 45, end: 'The sun is high and the trail has gone cold. You did not make it.' },
    },
  },
]

export const levelById = (id: number): Level | undefined => LEVELS.find((l) => l.id === id)

/**
 * End-of-level completion: 0 % when the level is lost. Otherwise reaching the end is half, the rest shared
 * between the categories the level has (side quests 30, his traces 20, renormalised when one is empty). Traces
 * come grouped: `of` > 1 counts several (two boot prints), `found` how many of them.
 */
export function completion(spec: LevelSpec, items: string[], traces: { name: string; found: number; of: number }[], won: boolean) {
  const sides = (spec.sides ?? []).map((s) => ({ name: s.name, found: items.includes(s.id) ? 1 : 0, of: 1 }))
  const parts = [
    { w: 30, l: sides },
    { w: 20, l: traces },
  ].filter((p) => p.l.length)
  const wSum = parts.reduce((a, p) => a + p.w, 0)
  const ratio = (l: { found: number; of: number }[]) => l.reduce((a, x) => a + x.found, 0) / l.reduce((a, x) => a + x.of, 0)
  const rest = parts.reduce((a, p) => a + (wSum ? (50 * p.w * ratio(p.l)) / wSum : 0), 0)
  const percent = won ? Math.round(50 + (parts.length ? rest : 50)) : 0
  return { sides, traces, percent }
}
