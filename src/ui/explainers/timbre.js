// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/explainers/timbre.js - Timbre: one tune on each instrument, above the lab on harmonics.
 *
 * Registers the "timbre" page builder: build(host, env) appends the card to
 * `host` (see ui/views/explainer.js).
 */
import explainers from "./registry.js";
import instrumentSounds from "../instrument-sounds.js";
import sounds from "../../content/instrument-sounds.js";

const LAST_GRADE = 8;

function build(host, { C, A }) {
  const card = C.el(`<div class="card"><h2 class="card-title">One tune, many instruments</h2>
    <p>Play the tune on two instruments. The tune is the same, but the <b>timbre</b>, or tone colour, isn't.</p></div>`);
  card.appendChild(instrumentSounds.list({ C, audio: A }, sounds.families(LAST_GRADE)));
  card.appendChild(C.el(`<p class="muted text-small">Each instrument plays it in an octave that suits it. The timpani are tuned to two notes, so they have a part of their own.</p>`));
  host.querySelector("h1").after(card);
}

explainers.register("timbre", build);

export default { build };
