// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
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
  const restore = standIn(globalThis.MTT.audioSampler, Object.assign({ preload: quiet, unlock: quiet, isReady: () => true, hasFailed: () => false, cancel: quiet,
    note: quiet, events: quiet }, overrides));
  globalThis.AudioContext = class {};
  return function undo() {
    globalThis.MTT.audio.cancel();
    restore();
    delete globalThis.AudioContext;
  };
}

const { audioInput } = globalThis.MTT;
const realMic = { isAvailable: audioInput.isAvailable, startPitchDetection: audioInput.startPitchDetection, startOnsetDetection: audioInput.startOnsetDetection };

/**
 * Puts a microphone in place that hears only what a test passes to `onPitch`
 * (singing) or `onFrame` (claps), set once the app opens it. It counts the
 * times it is `opened` and `stopped`; `restore` puts the real one back.
 */
export function fakeMic() {
  const mic = { onPitch: null, onFrame: null, opened: 0, stopped: 0, restore: () => { Object.assign(audioInput, realMic); } };
  const openInto = (listener) => async (hear) => {
    mic.opened++;
    mic[listener] = hear;
    return () => { mic.stopped++; };
  };
  Object.assign(audioInput, { isAvailable: () => true, startPitchDetection: openInto("onPitch"), startOnsetDetection: openInto("onFrame") });
  return mic;
}
