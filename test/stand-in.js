/* Puts a fake in place of an app module for a test.
 *
 * Modules import each other's default-export objects, so a test cannot swap
 * which object a module sees; it swaps that object's members instead. The
 * target's own members are replaced by the fake's (methods forward to the fake,
 * so `this` inside them is the fake) and the returned function puts the
 * originals back.
 */
export function standIn(target, fake) {
  const original = Object.getOwnPropertyDescriptors(target);
  for (const key of Object.keys(target)) delete target[key];
  for (const key of Object.keys(fake)) {
    target[key] = typeof fake[key] === "function"
      ? function (...args) { return fake[key].apply(fake, args); }
      : fake[key];
  }
  return function restore() {
    for (const key of Object.keys(target)) delete target[key];
    Object.defineProperties(target, original);
  };
}

/** Puts a silent, loaded piano (with `overrides`) in place of the sampled one, and Web Audio for it to play on. Returns the undo. */
export function readyPiano(overrides) {
  const quiet = () => {};
  const restore = standIn(globalThis.MTT.audioPiano, Object.assign({ preload: quiet, unlock: quiet, isReady: () => true, hasFailed: () => false, cancel: quiet,
    note: quiet, chord: quiet, sequence: quiet, sequenceRhythm: quiet, sequencePair: quiet, sequenceAt: quiet, events: quiet }, overrides));
  globalThis.AudioContext = class {};
  return function undo() {
    globalThis.MTT.audio.cancel();
    restore();
    delete globalThis.AudioContext;
  };
}
