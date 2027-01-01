// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* click.js - a short click with no pitch, for counting in.
 *
 * Default export: the module's API object.
 *   play(ctx, output, when, level) -> sounds one at `when` on ctx's clock.
 *                                     `level` is its loudness, from 0 to 1
 *   stop()                         -> silences every click sounding or still to come
 */

const LENGTH_SEC = 0.05;
const FADE_SEC = 0.008;
// Centred where small speakers are strong, and wide enough not to ring at one pitch.
const BAND = { frequency: 2200, Q: 0.7 };

const noises = new WeakMap(); // one buffer for each context
const sounding = new Set(); // sources that have not yet ended

function noise(ctx) {
  if (!noises.has(ctx)) {
    const buffer = ctx.createBuffer(1, Math.ceil(LENGTH_SEC * ctx.sampleRate), ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = (Math.random() * 2 - 1) * Math.exp(-i / (FADE_SEC * ctx.sampleRate));
    }
    noises.set(ctx, buffer);
  }
  return noises.get(ctx);
}

function play(ctx, output, when, level) {
  const source = ctx.createBufferSource();
  source.buffer = noise(ctx);
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = BAND.frequency;
  band.Q.value = BAND.Q;
  const gain = ctx.createGain();
  gain.gain.value = level;
  source.connect(band);
  band.connect(gain);
  gain.connect(output);
  source.onended = () => sounding.delete(source);
  source.start(when);
  sounding.add(source);
}

function stop() {
  sounding.forEach((source) => source.stop());
  sounding.clear();
}

const api = { play, stop };

export default api;
