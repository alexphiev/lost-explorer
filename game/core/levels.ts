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
  /** journal line on arrival, instead of the goal's own (the story: a place he passed through) */
  found?: string
  /** the level's main object, his, kept for the next levels (see game/core/story.ts GEAR) */
  reward?: { id: string; text: string }
  /** a last line under the end screen (level 1: a far howl) */
  after?: string
  /** the clues' journal lines told as his traces, by kind (`{dir}` = where it points) */
  texts?: Partial<Record<ClueKind, string>>
  /** the end screen asks one thing (story.ts): the radio (level 4), the ending (level 6) */
  choice?: 'radio' | 'ending'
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
      // the GR runs to a closure (closed for the search) at ~600–800 m; the level ends off the trail, at an abandoned house
      goal: 'house',
      distance: [600, 800],
      clues: [],
      trail: true,
      compass: false,
      sides: [{ id: 'firesteel', name: 'Fire steel' }],
      intro: 'You follow the GR, as planned. Find its red and white marks.',
      reward: { id: 'compass', text: 'His compass. Its bezel is set to a bearing, as if he meant to follow it.' },
      after: 'Night falls on the house. Far off, over the next valley, a long howl. Then another.',
      // a clear morning, no time limit: learn to walk, climb and read the land
      time: { start: 8.5 },
    },
  },
  {
    id: 2,
    name: 'Cold Water',
    seed: 'bearing-02-cold-water',
    blurb: 'A wide, wet river plain: meanders, ponds and alder woods. His bearing leads to the big river.',
    spec: {
      geography: 'lowland',
      goal: 'boat',
      distance: [900, 1500],
      // a cairn after the first obstacles confirms the line (§8 "a landmark on the line"); his traces on it
      clues: ['cairn', 'tin', 'cairn', 'fireflies', 'line'],
      texts: {
        cairn: 'A small cairn, the stones freshly stacked, right on the bearing. He checked his line here. You are on it too. It goes on {dir}.',
        tin: 'A bait tin, empty, pushed under a root: the brand you both used as boys. He went on {dir}.',
        fireflies: 'Fireflies drift low over the bank, where the reeds are trodden flat: he waited here for the dark. The trodden reeds go {dir}.',
        line: 'His fishing line snagged on a branch, the float still on it. He never left good line behind unless he was in a hurry. The bank leads {dir}.',
      },
      found: 'A rowing boat tied to an alder. Not his: his mooring stake beside it is empty, the mud still wet. Under the bench, a coil of rope tied with his knot, left for whoever came next.',
      reward: { id: 'rope', text: 'His rope. Steep ground is less dangerous with it: falls hurt half as much.' },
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
    blurb: 'Cliffs and scree. He crossed the river and climbed. The rope is on your pack.',
    spec: {
      goal: 'cave',
      distance: [800, 1000],
      // the first misleading trace, taught plainly (§11): never two in a row, the next one is true
      clues: ['cairn', 'backtrack', 'cairn', 'piton'],
      intro: 'Across the river his trail climbs into the cliffs. The rope is on your pack. Look for the cairns he rebuilt.',
      texts: {
        cairn: 'A cairn he rebuilt: the top stones are clean, no lichen on them. It points {dir}.',
        piton: 'A new piton beside an old rusted one, a sling still clipped: he roped down here. With your rope, so can you. The ledge goes {dir}.',
      },
      found: 'Under the cliff, the shepherds’ hollow. His fire ring, cold for a day or two, a bed of fir branches. On a ledge, wrapped in a plastic bag, a head torch with new batteries. He kept the old ones.',
      reward: { id: 'torch', text: 'His head torch. T switches it on in the dark.' },
      // high noon: hard light, short shadows, cairns plain on the ridges; storms build in the afternoon
      time: { start: 12, limitMin: 40, end: 'The afternoon storm swallows the ridge. You did not make it.' },
    },
  },
  {
    id: 4,
    name: 'Thornwood',
    seed: 'bearing-04-thornwood',
    blurb: 'Below the ridge, a wood of thorns. Someone cut a way through not long ago.',
    spec: {
      goal: 'cabin',
      distance: [850, 1050],
      clues: ['blaze', 'falseblaze', 'saw'],
      intro: 'Below the ridge, a wood of thorns. Someone cut a way through not long ago. Old foresters marked their trees.',
      texts: {
        blaze: 'An old forester’s blaze, grey and grown over, facing {dir}. Around it the thorns are cut back with a blade, recently.',
        saw: 'His folding saw, left open on a stump, the teeth clean. A cut through the thorns opens {dir}.',
      },
      found: 'A low forester’s cabin in a clearing. Ash in the stove, a day old. On the table, a radio crackles: “…mountain rescue… still searching for a man missing on the GR since the 12th… anyone with information…”',
      reward: { id: 'tent', text: 'A small tent rolled under the bunk, his. Your camps are warmer with it, even without a fire.' },
      choice: 'radio',
      // late afternoon: a low sun slanting through the thorns
      time: { start: 16.5, limitMin: 40, end: 'Scratched, worn out and still in the thorns. You did not make it.' },
    },
  },
  {
    id: 5,
    name: 'Long Lakes',
    seed: 'bearing-05-long-lakes',
    blurb: 'The water decides your path. At night, a lantern shows the way.',
    spec: {
      goal: 'hut',
      distance: [900, 1150],
      clues: ['buoy', 'lantern', 'oar'],
      intro: 'Lakes as far as you can see, and night coming. Last night he must have seen your fire.',
      texts: {
        buoy: 'A net buoy tied to a stake in the grass: a mark, his. The shore leads {dir}.',
        lantern: 'A storm lantern on a branch, still burning, full of oil. Not forgotten: he saw your fire last night and left a light so you wouldn’t drown in the lakes. The way goes {dir}.',
        oar: 'A broken oar in the reeds; the boat it came from went on without it, {dir}.',
      },
      found: 'A fishing hut on stilts. The stove still warm, a mug rinsed and turned upside down. Hours, not days. On the shelf, in plain sight, binoculars.',
      reward: { id: 'binoculars', text: 'His binoculars. Hold B to look far: smoke, a roof, a figure.' },
      // blue hour, then night on the lakes: the lantern and the hut's lamp guide you
      time: { start: 21, limitMin: 45, end: 'Cold and lost among the lakes, you give up for the night. You did not make it.' },
    },
  },
  {
    id: 6,
    name: 'Last Smoke',
    seed: 'bearing-06-last-smoke',
    blurb: 'Before dawn, the last valley. Watch the dark for a glow, then the sky for smoke.',
    spec: {
      goal: 'home',
      distance: [1000, 1250],
      clues: ['firepit', 'embers', 'photo'],
      intro: 'Before dawn. The ashes were warm last night: he can’t be far. Look for a glow, then for smoke.',
      texts: {
        firepit: 'A ring of stones, the ash under a flat rock still warm. His boots in the frost, walking {dir}.',
        embers: 'Embers glowing under the ash, banked for the morning: he slept here. Fresh prints in the dew, {dir}.',
      },
      choice: 'ending',
      // before dawn: embers glow in the dark, then daylight shows the village smoke. Time runs fast toward sunrise
      time: { start: 5.5, scale: 4, limitMin: 45, end: 'The sun is high and his trail has gone cold. You did not find him today.' },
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
