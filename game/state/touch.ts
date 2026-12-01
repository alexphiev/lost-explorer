/**
 * On-screen controls (phones and tablets): the joystick and the held buttons write here, the frame loop reads it
 * alongside the keyboard. Mutated in place, never through React state.
 */
export const touchInput = { forward: false, backward: false, leftward: false, rightward: false, run: false, jump: false }

/** Let go of everything (controls unmounted, window left): nothing stays pushed. */
export function releaseTouch() {
  touchInput.forward = touchInput.backward = touchInput.leftward = touchInput.rightward = false
  touchInput.run = touchInput.jump = false
}

/** A touch screen without a mouse: show the on-screen controls, hide the keyboard help. */
export function isTouchDevice(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
}

/** One-shot actions reuse the keyboard handlers: a synthetic key press (E, C, R, M, T, N; B held). */
export function pressKey(key: string, type: 'keydown' | 'keyup' = 'keydown') {
  window.dispatchEvent(new KeyboardEvent(type, { key }))
}
