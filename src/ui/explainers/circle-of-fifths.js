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
    btn.addEventListener("click", () => { selectCofKey(key); infoEl.querySelector(".audio-btn").click(); });
    wheel.appendChild(btn);
  });
  card.appendChild(wheel);
  const infoEl = C.el(`<div class="cof-info" role="region" aria-live="polite"></div>`);
  card.appendChild(infoEl);
  host.appendChild(card);

  const noteOf = (name) => M.parseSpelled(name.slice(0, -1), Number(name.slice(-1)));
  // Four bars that move from C major to G major, over one chord to a bar.
  const tune = ["E4", "G4", "C5", "G4", "A4", "G4", "F4", "E4", "D4", "E4", "F#4", "A4"].map((n) => ({ ...noteOf(n), duration: "q" }))
    .concat({ ...noteOf("G4"), duration: "w" });
  const melody = tune.map((note, i) => ({ at: i, beats: note.duration === "w" ? 4 : 1, notes: [note], vel: 0.8 }));
  const chords = [["C3", "E3", "G3"], ["F2", "C3", "A3"], ["D3", "F#3", "C4"], ["G2", "D3", "B3"]]
    .map((notes, i) => ({ at: i * 4, beats: 4, notes: notes.map(noteOf), vel: 0.45 }));
  const next = host.appendChild(C.el(`<div class="card"><h2 class="card-title">Moving next door</h2><p>This tune starts in C and ends in G, the next key clockwise. Only one note has to change: F becomes <b>F♯</b>. That is why pieces so often move to a neighbour.</p></div>`));
  next.appendChild(playableStaff.node({ C, audio: A }, N.staffHTML({ clef: "treble", timeSignature: "4/4", notes: tune.slice(0, 8), barlines: [3] })
    + N.staffHTML({ clef: "treble", metre: "4/4", notes: tune.slice(8), barlines: [3], brackets: [[2, 2, "F♯"]] }), {
    name: "Hear it: a tune moving from C to G", play: () => A.events([...melody, ...chords], 0.5), follow: { sound: melody, beatSec: 0.5 },
  }));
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
    const relative = M.scale(key, "major")[5];
    const minor = `${M.spelledName(relative)} minor`;
    const scaleOf = (notes, name) => playableStaff.node({ C, audio: A }, N.staffHTML({ clef: "treble", keySignature: sig, notes }), {
      label: `Hear ${name}`, follow: playableStaff.evenly(notes),
    });
    const name = `${M.prettyAccidentals(key)} major`;
    infoEl.innerHTML = `<h2 class="card-title" style="margin-bottom:4px">${name}</h2><p class="muted" style="margin:0 0 10px">${desc}</p>`;
    infoEl.appendChild(scaleOf(M.scale(key, "major"), name));
    infoEl.appendChild(C.el(`<p>Its <b>relative minor</b>, <b>${minor}</b>, has the same signature and notes. Only the home note differs.</p>`));
    infoEl.appendChild(scaleOf(M.scale(M.spelledName(relative, { unicode: false }), "naturalMinor", 4), minor));
    const row = controls();
    row.appendChild(playBtn("Hear the tonic chord", () => A.chord(M.triad(key, "major", 1))));
    infoEl.appendChild(row);
  }
}

explainers.register("circle-of-fifths", build);

export default { build };
