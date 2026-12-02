/** What ends a level (a sign of civilisation) and the clues that lead to it. */
export type GoalKind = 'village' | 'house' | 'cabin' | 'boat' | 'cave' | 'hut' | 'home'

export type ClueKind =
  | 'track' | 'signpost' | 'fence' | 'line' | 'footprints' | 'tin' | 'cairn' | 'piton' | 'blaze' | 'saw' | 'oar' | 'buoy' | 'firepit'
  // clues of light: only at night
  | 'lantern' | 'fireflies' | 'embers'
  // a long-distance trail's posts (GR: red and white marks)
  | 'waymark'
  // where the GR is closed (level 1): a barrier and a board with a missing-person notice
  | 'notice'
  // his misleading traces (levels 3–4): each tells on itself once you look (docs/story.md §11)
  | 'backtrack' | 'falseblaze'
  // level 6: the spot where the old photo of the two brothers was taken
  | 'photo'

export interface GoalDef {
  name: string
  /** shown in the journal when the level starts: what you are looking for, never where */
  intro: string
  /** journal line when you reach it */
  found: string
  /** seen from afar on the map (a village), or only once you are close (a small cabin) */
  visibleFar: boolean
  /** chimneys: smoke can be spotted from a viewpoint or on the way */
  smoke: boolean
  /** what you see of it at night, from afar */
  light: string
  /** metres: how close you must get to finish the level (on the map, or by pressing M in 3D) */
  reach: number
  /** a handwritten note found there (shown on the end screen, line by line) */
  note?: string[]
  /** the explorer's answer, one line under the note */
  reply?: string
}

export const GOALS: Record<GoalKind, GoalDef> = {
  village: {
    name: 'Village',
    intro: 'Valleys drain toward people. Somewhere downhill there must be a village.',
    found: 'Rooftops, a barking dog, a road. You made it to the village!',
    visibleFar: true,
    smoke: true,
    light: 'the lit windows of houses',
    reach: 120,
  },
  house: {
    name: 'Abandoned house',
    intro: 'You follow the GR, as planned.',
    found: 'A stone house with a caved-in roof. Inside, a rolled sleeping bag, a clean mess tin, a photo pinned to the wall: two boys at the start of this same trail. On the table, his compass, on a sheet of paper.',
    visibleFar: false,
    smoke: false,
    light: '',
    reach: 4,
    note: ["If you're the one reading this:", "don't look for me.", "I'm not lost. I left.", 'Go home. I mean it.'],
    reply: 'No. Not this time.',
  },
  cabin: {
    name: "Forester's cabin",
    intro: 'Foresters worked these woods once. Their cabin can’t be far, hidden somewhere in the thorns.',
    found: 'A low cabin in a clearing, a woodpile under the eaves, a radio on the table. It still works. You are saved!',
    visibleFar: false,
    smoke: false,
    light: 'a lamp in a cabin window',
    reach: 30,
  },
  boat: {
    name: 'Moored boat',
    intro: 'Fishermen come up the big river in summer. Find the river, find a boat.',
    found: 'A rowing boat tied to an alder, oars inside. Downstream, the river leads home. You are saved!',
    visibleFar: false,
    smoke: false,
    light: 'a lantern swinging on a boat',
    reach: 30,
  },
  cave: {
    name: "Shepherds' cave",
    intro: 'Shepherds used to shelter under these cliffs. Look for the marks they left.',
    found: 'Under the cliff, a hollow with an old fire ring and a bedroll. A map scratched on the rock shows the trail down. You are saved!',
    visibleFar: false,
    smoke: false,
    light: 'the glow of a fire under the cliffs',
    reach: 30,
  },
  home: {
    name: 'His cabin',
    intro: 'He is close now. Look for smoke.',
    found: 'A cabin of logs and branches, a vegetable patch, a water barrel, tools hung in a neat row. Smoke from the chimney. He is sitting on the step, an axe across his knees. He saw you coming a long way off.',
    visibleFar: false,
    smoke: true,
    light: 'a fire by a cabin',
    reach: 8,
  },
  hut: {
    name: 'Fishing hut',
    intro: 'Somebody fishes these lakes: a hut must stand on one of the shores.',
    found: 'A hut on stilts and a little jetty, nets drying, a boat engine under a tarp. You are saved!',
    visibleFar: false,
    smoke: false,
    light: 'a lamp on a hut by the water',
    reach: 30,
  },
}

export interface ClueDef {
  name: string
  /** journal line; `{dir}` = compass direction it points to */
  text: string
  /** big enough to spot from a viewpoint (a cairn on a ridge); small clues must be passed close by */
  far: boolean
  /** only shows at night (a light): far ones are seen from up to ~900 m in line of sight, near ones (fireflies) up close */
  night?: boolean
  /** the same without a compass (level 1: you have none yet): what you see, never which way it points */
  blind?: string
  /** a text on the thing itself (a notice, a carving): shown whole when you stand by it, never summed up */
  written?: string[]
}

export const CLUES: Record<ClueKind, ClueDef> = {
  track: { name: 'Logging track', text: 'Old ruts in the grass: a logging track, long unused, runs off to the {dir}.', far: false },
  signpost: { name: 'Signpost', text: 'A weathered signpost. Its only arm, half rotten, points {dir}.', far: false },
  fence: { name: 'Broken fence', text: 'A sagging wire fence. Pastures can’t be far, somewhere {dir}.', far: false },
  line: { name: 'Fishing line', text: 'A fishing line snagged on a branch, a float still on it. Someone came this way, heading {dir}.', far: false },
  footprints: { name: 'Boot prints', text: 'Boot prints dried in the mud, walking {dir}.', blind: 'Boot prints dried in the mud, a line of them, leaving the trail.', far: false },
  tin: { name: 'Bait tin', text: 'An empty bait tin, rusted through. A faint path leads {dir}.', far: false },
  cairn: { name: 'Cairn', text: 'A cairn, stones piled with care. Its top stone points {dir}.', far: true },
  piton: { name: 'Rusty piton', text: 'A rusty piton driven into the rock, an old rope frayed to nothing. The ledge continues {dir}.', far: false },
  blaze: { name: 'Blazed tree', text: 'Axe marks on a trunk, grown over but plain: a forester’s blaze, facing {dir}.', far: false },
  saw: { name: 'Rusted saw', text: 'A rusted saw hangs on a stump. A cut through the thorns opens {dir}.', far: false },
  oar: { name: 'Lost oar', text: 'A broken oar washed into the reeds. The shore curves away {dir}.', far: false },
  buoy: { name: 'Net buoy', text: 'A faded net buoy tangled in the grass, carried here from the {dir}.', far: false },
  firepit: { name: 'Old fire', text: 'A ring of blackened stones, ash still dry under a flat rock. Footprints leave {dir}.', far: false },
  waymark: { name: 'GR trail post', text: 'A trail post with the red and white mark of the GR. Its arrow points {dir}.', blind: 'A trail post with the red and white mark of the GR. Its arrow shows the way on.', far: false },
  notice: {
    name: 'Trail closed',
    text: 'A barrier across the GR, and a board with a missing-person notice pinned to it. The face in the photo is your brother’s. You copy the search area onto your map.',
    blind: 'A barrier across the GR, and a board with a missing-person notice pinned to it. The face in the photo is your brother’s. You copy the search area onto your map.',
    written: ['MISSING', 'Last seen on this trail,', 'heading for the old farm house,', 'off the path.', '', 'Search area:', 'see the map.', '', 'The GR is closed', 'while the search goes on.'],
    far: false,
  },
  backtrack: {
    name: 'Prints that stop',
    text: 'His prints stop dead on a slab, as if he flew off. Look closer: the last ones are deep at the heel and short-spaced. He walked back in his own steps. He knows someone follows. His real way goes {dir}.',
    far: false,
  },
  falseblaze: {
    name: 'A blaze too fresh',
    text: 'A fresh blaze, pale wood, sap still wet. Too fresh: the foresters’ blazes are all grey. He cut this one today, to send you the wrong way. The grey blazes go on {dir}.',
    far: false,
  },
  photo: {
    name: 'The photo’s spot',
    text: 'You know this place. That split rock, that bent pine, older now: the photo was taken here, two boys at the start of a long walk. Somewhere {dir}, an axe rings.',
    far: false,
  },
  lantern: { name: 'Lantern', text: 'A storm lantern hangs from a branch, still burning. Someone left it to mark the way {dir}.', far: true, night: true },
  fireflies: { name: 'Fireflies', text: 'Fireflies drift low over the water, a pale trail of them following the stream {dir}.', far: false, night: true },
  embers: { name: 'Glowing embers', text: 'A red glow in the dark: embers of a fire, banked for the night. Fresh boot prints lead {dir}.', far: true, night: true },
}
