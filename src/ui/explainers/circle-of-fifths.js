// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/explainers/circle-of-fifths.js - The circle of fifths: a clickable wheel of the twelve keys with signature, relative minor and playback.
 *
 * Registers the "circle-of-fifths" page builder: build(host, env) appends the page to
 * `host`; env carries the shared components, music/notation/audio APIs and
 * page-building helpers (see ui/views/explainer.js).
 *
 * The registry is ui/explainers/registry.js; ui/views/explainer.js imports
 * this file so the registration runs.
 */
import explainers from "./registry.js";
import playableStaff from "../playable-staff.js";

function build(host, env) {
  const { C, M, N, A, playBtn, controls, lessonCard, more } = env;
  host.appendChild(lessonCard(`<p>Each step clockwise goes up a <b>perfect 5th</b>, adding a sharp or taking away a flat. Tap a key to see its signature and hear it.</p>`));
  const keys = ["C", "G", "D", "A", "E", "B", "F#", "Db", "Ab", "Eb", "Bb", "F"];
  const card = C.el(`<div class="card center"></div>`);
  const wheel = C.el(`<div class="cof-wheel" role="group" aria-label="Circle of fifths"></div>`);
  keys.forEach((key, i) => {
    const ang = (i * 30 - 90) * Math.PI / 180;
    const x = 150 + 118 * Math.cos(ang), y = 150 + 118 * Math.sin(ang);
    const btn = document.createElement("button");
    btn.className = "cof-key";
    btn.type = "button";
    btn.style.left = x + "px";
    btn.style.top = y + "px";
    btn.dataset.key = key;
    btn.textContent = M.prettyAccidentals(key);
    btn.setAttribute("aria-label", M.spokenAccidentals(key));
    btn.addEventListener("click", () => selectCofKey(key));
    wheel.appendChild(btn);
  });
  card.appendChild(wheel);
  const infoEl = C.el(`<div class="cof-info" role="region" aria-live="polite"></div>`);
  card.appendChild(infoEl);
  host.appendChild(card);
  host.appendChild(lessonCard(`
        <p><b>Relative minors.</b> Every major key shares its signature with a minor key a <b>minor 3rd below</b> - its <i>relative minor</i> (A minor lives inside C major). One signature, two keys: the same notes, a different home note.</p>
        <p><b>Using it.</b> Keys next to each other on the wheel differ by just one accidental, so they're closely related - which is why pieces modulate to their neighbours (especially the dominant, one step clockwise) so smoothly.</p>`));
  host.appendChild(more(`
        <p><b>The order never changes.</b> Sharps are always added as F♯ C♯ G♯ D♯ A♯ E♯ B♯, and flats as B♭ E♭ A♭ D♭ G♭ C♭ F♭. Each order is a run of 5ths too, up for sharps and down for flats.</p>
        <p><b>Where the two sides meet.</b> F♯ major (6 sharps) uses the same piano keys as G♭ major (6 flats). They are <b>enharmonic</b> spellings of one sound.</p>`));
  selectCofKey("C");

  function selectCofKey(key) {
    [...wheel.querySelectorAll(".cof-key")].forEach((b) => {
      const on = b.dataset.key === key;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    const sig = M.keySignature(key, "major");
    const desc = sig.count === 0 ? "no sharps or flats"
      : `${M.sigCount(sig)} (${sig.accidentals.map((l) => l + (sig.type === "sharp" ? "♯" : "♭")).join(" ")})`;
    const relMinor = M.spelledName(M.scale(key, "major")[5]);
    infoEl.innerHTML = `<h2 class="card-title" style="margin-bottom:4px">${M.prettyAccidentals(key)} major</h2>`
      + `<p class="muted" style="margin:0 0 10px">${desc} · relative minor: <b>${relMinor} minor</b></p>`;
    const notes = M.scale(key, "major");
    infoEl.appendChild(playableStaff.node({ C, audio: A }, N.staffHTML({ clef: "treble", keySignature: sig, notes }), {
      label: "Hear the scale", play: () => A.sequence(notes),
    }));
    const row = controls();
    row.appendChild(playBtn("Hear the tonic chord", () => A.chord(M.triad(key, "major", 1))));
    infoEl.appendChild(row);
  }
}

explainers.register("circle-of-fifths", build);

export default { build };
