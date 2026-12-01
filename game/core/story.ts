/**
 * Volume 1's story state and its few lines of text (docs/story.md): what you carry from level to level (his
 * objects), and the two choices (the radio in level 4, the compass in level 6). Pure data, saved by state/save.ts.
 */

export interface Story {
  /** item ids kept from the levels won: his objects (compass, rope, torch, tent, binoculars) and side finds (firesteel) */
  kept: string[]
  /** level 4's radio: you gave his last position to the rescuers, or switched it off */
  radio?: 'told' | 'silent'
  /** level 6: you gave his compass back, or kept it (volume 2 starts from it) */
  compass?: 'gave' | 'kept'
}

/** What each carried object does in the levels after the one it was found in. */
export const GEAR: Record<string, string> = {
  compass: 'the compass strip and his bearing',
  firesteel: 'camps with wood get a fire',
  rope: 'falls hurt half as much',
  torch: 'T: a light in the dark',
  tent: 'camps are warmer, even without a fire',
  binoculars: 'hold B to look far',
}

export const RADIO = {
  ask: 'The voice repeats the call. The handset is on its hook. You know where he was two days ago, and which way he went.',
  told: { label: 'Answer: give them his last position', line: 'You give them the ruin, the ridge, the cabin, the way he was heading. “Thank you. We’ll send a crew when the weather allows.” You switch it off. It doesn’t feel like you thought it would.' },
  silent: { label: 'Switch it off', line: 'You turn the knob until the voice is gone. The cabin is very quiet. It is between the two of you now.' },
}

export const ENDING = {
  meeting: [
    'He: “You read the note.”',
    'You: “I did.”',
    'He: “And you came anyway.” Almost a smile. “You always did.”',
    'He is thin, calm, well. He doesn’t explain and you don’t ask. You ask him to come back, once.',
    'He: “No.”',
  ],
  helicopter: 'Far down the valley a helicopter beats the air, low, searching. He watches it, then looks at you. He understands. He says nothing about it.',
  quiet: 'The valley is quiet: the stream, his fire, a jay somewhere.',
  ask: 'His compass is in your pocket.',
  gave: { label: 'Give him back his compass', line: 'He turns it in his hands, sets the bezel to a new bearing and keeps it. “If I ever change my mind.”' },
  kept: { label: 'Keep it', line: 'He looks at it in your hand. “Keep it. You’ll need it to get home.”' },
  fire: 'You show him the fire steel from the ruin. He laughs, the first time. That night you sit by his fire, without many words, until it burns down.',
  noFire: 'He doesn’t ask you to stay. At dusk you walk down alone, and you don’t look back until the trees close behind you.',
  end: 'End of volume 1. Volume 2: the way home.',
}
