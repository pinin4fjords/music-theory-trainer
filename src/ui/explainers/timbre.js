// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/explainers/timbre.js - Timbre: one tune on each instrument, under the lab on harmonics.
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
    <p>Every instrument here plays the same tune, moved by octaves to where it is at home. Only the timpani differ, as a pair of them is tuned to two notes at a time. What changes is the <b>timbre</b>: the mix of harmonics in each note, and how the note starts and dies away.</p>
    <p>Compare two from one family, then two from different families. Which pair is easier to tell apart?</p></div>`);
  card.appendChild(instrumentSounds.list({ C, audio: A }, sounds.families(LAST_GRADE)));
  host.appendChild(card);
}

explainers.register("timbre", build);

export default { build };
