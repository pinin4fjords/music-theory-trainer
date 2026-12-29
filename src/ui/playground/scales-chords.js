// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/playground/scales-chords.js - build/see/hear a scale, interval or triad.
 *
 * Pick a root and a structure; the staff, the audio and the on-screen keyboard
 * all update together. Switch clef, mark a scale's semitones, and show degree names. Notes played on its
 * keys, the floating piano or a connected keyboard are named, and in Build they become the notes on the staff. Every control
 * is a real form control or button, so it is fully keyboard-operable.
 *
 * Default export: the module's API object.
 */
import playableStaff from "../playable-staff.js";
import staffEditor from "../../staff-editor.js";
import keyboardWidget from "../keyboard.js";
import pianoCapture from "../quiz/piano-capture.js";
import helpers from "../../content/helpers.js";

const PG_ROOTS = ["C", "C#", "Db", "D", "D#", "Eb", "E", "F", "F#", "G", "G#", "Ab", "A", "Bb", "B"];
const MELODIC_DOWN = "melodicMinorDesc";
const CHROMATIC = "chromatic";
const PG_SCALES = [
  ["major", "major"], ["naturalMinor", "natural minor"], ["harmonicMinor", "harmonic minor"],
  ["melodicMinorAsc", "melodic minor going up"], [MELODIC_DOWN, "melodic minor going down"],
  [CHROMATIC, "chromatic"], ["dorian", "Dorian mode"], ["phrygian", "Phrygian mode"],
  ["lydian", "Lydian mode"], ["mixolydian", "Mixolydian mode"], ["locrian", "Locrian mode"],
];
const PG_INTERVALS = [
  [2, "minor", "minor 2nd"], [2, "major", "major 2nd"], [3, "minor", "minor 3rd"], [3, "major", "major 3rd"],
  [4, "perfect", "perfect 4th"], [4, "augmented", "augmented 4th"], [5, "diminished", "diminished 5th"],
  [5, "perfect", "perfect 5th"], [6, "minor", "minor 6th"], [6, "major", "major 6th"],
  [7, "minor", "minor 7th"], [7, "major", "major 7th"], [8, "perfect", "perfect octave"],
];
const PG_QUALITIES = ["major", "minor", "diminished", "augmented"];

const PG_RANGES = {
  treble: ["A3", "C6"], bass: ["C2", "E4"], alto: ["D3", "F5"], tenor: ["C3", "E5"],
};

// The keys shown for each clef.
const PG_KEYS = { treble: [60, 84], bass: [36, 72], alto: [48, 84], tenor: [41, 77] };

// Persisted across navigations (module scope). `buildNotes`
// is the free-compose staff's state (spelled notes sounding together).
const pg = {
  kind: "scale", root: "C", scale: "major", interval: 7, quality: "major",
  inversion: 0, clef: "treble", degrees: false, semitones: true,
  buildNotes: [{ letter: "C", accidental: 0, octave: 4 }, { letter: "E", accidental: 0, octave: 4 }, { letter: "G", accidental: 0, octave: 4 }],
};

function render(view, ctx) {
  const C = ctx.C;
  const M = ctx.music;
  const N = ctx.notation;
  const A = ctx.audio;
  const playBtn = (label, fn) => C.playButton(label, () => { try { fn(); } catch { /* ignore */ } });
  const rangeFor = (clef) => ({ minMidi: M.noteToMidi(PG_RANGES[clef][0]), maxMidi: M.noteToMidi(PG_RANGES[clef][1]) });

  view.appendChild(C.el(`<p class="muted">Build a scale, interval or triad - see it on the staff, hear it, and find it on the keyboard. Or pick <b>Build</b> to place notes on the staff yourself.</p>`));

  const panel = C.el(`<div class="card pg-panel"></div>`);
  const kindRow = C.el(`<div class="seg" role="group" aria-label="What to build"></div>`);
  [["scale", "Scale"], ["interval", "Interval"], ["triad", "Triad"], ["build", "Build"]].forEach(([k, label]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.classList.toggle("on", pg.kind === k);
    b.setAttribute("aria-pressed", pg.kind === k ? "true" : "false");
    b.addEventListener("click", () => { pg.kind = k; ctx.router.refresh(); });
    kindRow.appendChild(b);
  });
  panel.appendChild(kindRow);

  const opts = C.el(`<div class="pg-opts"></div>`);
  if (pg.kind !== "build") {
    opts.appendChild(C.selectField("pg-root", "Root", PG_ROOTS.map((r) => [r, M.prettyAccidentals(r)]), pg.root, (val) => { pg.root = val; rebuild(); }));
  }
  if (pg.kind === "scale") {
    opts.appendChild(C.selectField("pg-type", "Type", PG_SCALES, pg.scale, (val) => { pg.scale = val; rebuild(); }));
  } else if (pg.kind === "interval") {
    opts.appendChild(C.selectField("pg-interval", "Interval", PG_INTERVALS.map((iv, i) => [String(i), iv[2]]), String(pg.interval),
      (val) => { pg.interval = parseInt(val, 10); rebuild(); }));
  } else if (pg.kind === "triad") {
    opts.appendChild(C.selectField("pg-quality", "Quality", PG_QUALITIES.map((q) => [q, q]), pg.quality, (val) => { pg.quality = val; rebuild(); }));
    opts.appendChild(C.selectField("pg-position", "Position", [["0", "root position"], ["1", "first inversion"], ["2", "second inversion"]],
      String(pg.inversion), (val) => { pg.inversion = parseInt(val, 10); rebuild(); }));
  }
  opts.appendChild(C.selectField("pg-clef", "Clef", [["treble", "treble"], ["bass", "bass"], ["alto", "alto"], ["tenor", "tenor"]], pg.clef, (val) => { pg.clef = val; showKeys(); rebuild(); }));
  panel.appendChild(opts);

  if (pg.kind === "scale") {
    [["semitones", "mark the semitones"], ["degrees", "show technical degree names"]].forEach(([option, label]) => {
      const tog = C.el(`<label class="pg-toggle"><input type="checkbox" ${pg[option] ? "checked" : ""}> ${label}</label>`);
      tog.querySelector("input").addEventListener("change", (e) => { pg[option] = e.target.checked; rebuild(); });
      panel.appendChild(tog);
    });
  }
  view.appendChild(panel);

  const stage = C.el(`<div class="card" id="pg-stage"></div>`);
  view.appendChild(stage);
  const kb = C.el(`<div class="card pg-kb" id="pg-kb"></div>`);
  let keyboard = null;
  showKeys();
  view.appendChild(kb);

  // The scale, interval or triad shown, or the editor of the notes built.
  let shown = [];
  let editor = null;
  const played = C.el(`<p class="pg-played" aria-live="polite"></p>`);
  rebuild();
  const stopFollowing = pianoCapture.followPiano(ctx, C, {
    host: kb,
    text: pg.kind === "build" ? "Play a note on your piano, or several together, to write and name them."
      : `Play on your piano to check each note against the ${pg.kind}. To write what you play, choose <b>Build</b>.`,
    play(struck, held) {
      if (editor) editor.play(held); else played.innerHTML = struck.map(nameAgainstShown).join(" · ");
    },
    floating: {
      hint: pg.kind === "build" ? "Tap a key to add or remove that note." : `Tap a key to check it against the ${pg.kind}.`,
      play: tapped,
    },
  });
  kb.appendChild(played);

  function showKeys() {
    const [from, to] = PG_KEYS[pg.clef];
    const old = keyboard;
    keyboard = keyboardWidget.create({ label: "Keyboard", sound: true, onPress: tapped, from, to });
    if (old) old.el.replaceWith(keyboard.el);
    else kb.appendChild(keyboard.el);
  }

  function tapped(midi) {
    if (editor) editor.toggle(midi); else played.innerHTML = nameAgainstShown(midi);
  }

  // A played note as what is on the staff would spell it, and whether it belongs there.
  function nameAgainstShown(midi) {
    const own = shown.find((n) => M.pcOf(M.spelledToMidi(n)) === M.pcOf(midi));
    const form = pg.kind === "scale" && { melodicMinorAsc: "ascending", [MELODIC_DOWN]: "descending" }[pg.scale];
    const place = form ? `the ${form} form of this scale` : `this ${pg.kind}`;
    const name = M.spelledName(own || M.midiToSpelled(midi, shown.some((n) => n.accidental < 0)));
    return `<b>${name}</b> is ${own ? "" : "not "}in ${place}`;
  }

  function scaleNotes() {
    if (pg.scale === CHROMATIC) return helpers.harmonicChromatic(M.parseSpelled(pg.root, 4));
    return pg.scale === MELODIC_DOWN ? M.scale(pg.root, "naturalMinor").reverse() : M.scale(pg.root, pg.scale);
  }

  // A 7th degree a tone below the tonic does not lead to it.
  function degreeName(degree) {
    const [first, last] = [shown[0], shown[shown.length - 1]].map((n) => M.spelledToMidi(n));
    const tonic = Math.max(first, last);
    const leads = shown.some((n) => M.spelledToMidi(n) === tonic - 1);
    return degree === 7 && !leads ? "subtonic" : M.degreeName(degree);
  }

  // [first, last, label] of each step of a semitone in a seven-note scale.
  function semitoneSteps(notes) {
    return notes.slice(1).flatMap((n, i) => (Math.abs(M.spelledToMidi(n) - M.spelledToMidi(notes[i])) === 1 ? [[i, i + 1, "S"]] : []));
  }

  function onStave(notes) { return helpers.centreOn(notes, pg.clef); }

  function pgBuild() {
    if (pg.kind === "scale") {
      const notes = onStave(scaleNotes());
      return { columns: notes, flat: notes, chord: false };
    }
    if (pg.kind === "interval") {
      const root = M.parseSpelled(pg.root, 4);
      const [num, qual] = PG_INTERVALS[pg.interval];
      const pair = onStave([root, M.transpose(root, num, qual)]);
      return { columns: pair, flat: pair, chord: false };
    }
    const notes = M.chordTriad(M.parseSpelled(pg.root, 4), pg.quality);
    for (let i = 0; i < pg.inversion; i++) {
      const low = notes.shift();
      notes.push(M.spelled(low.letter, low.accidental, low.octave + 1));
    }
    const chord = onStave(notes);
    return { columns: [chord], flat: chord, chord: true };
  }

  function rebuild() {
    if (pg.kind === "build") { rebuildBuild(); return; }
    const built = pgBuild();
    shown = built.flat;
    played.textContent = "";
    const sevenNotes = pg.kind === "scale" && pg.scale !== CHROMATIC;
    const spec = { clef: pg.clef, notes: built.columns, ...(sevenNotes && pg.semitones && { brackets: semitoneSteps(built.flat) }) };
    C.clear(stage);
    stage.appendChild(playableStaff.node(ctx, N.staffHTML(spec), {
      label: built.chord ? "Play chord" : "Play",
      follow: built.chord ? { sound: [{ at: 0, beats: 1.1, notes: built.flat, isChord: true }], beatSec: 1 } : playableStaff.evenly(built.flat),
    }));

    if (sevenNotes) {
      const down = pg.scale === MELODIC_DOWN;
      const chips = built.flat.map((n, i) => {
        const degree = (down ? 7 - i : i) % 7 + 1;
        return `<span class="deg-chip"><b>${M.spelledName(n)}</b> ${degree}${pg.degrees ? ` ${degreeName(degree)}` : ""}</span>`;
      }).join("");
      stage.appendChild(C.el(`<div class="deg-row">${chips}</div>`));
      if (pg.semitones) stage.appendChild(C.el(`<p class="muted text-small"><b>S</b> marks a semitone. ${pg.scale === "harmonicMinor" ? "From 6 to 7 is a tone and a half. Every other step is a tone." : "Every other step is a tone."}</p>`));
    } else if (pg.kind === "scale") {
      stage.appendChild(C.el(`<p class="muted text-small">Every step is a semitone. Each line and space has one or two notes, never three. Other correct spellings are possible.</p>`));
    }

    const row = C.el(`<div class="explainer-controls"></div>`);
    if (built.chord) row.appendChild(playBtn("Arpeggiate", () => A.sequence(built.flat, 0.28, 0.34)));
    if (pg.kind === "interval") row.appendChild(playBtn("Together", () => A.chord(built.flat)));
    if (row.children.length) stage.appendChild(row);

    const midis = built.flat.map((n) => M.spelledToMidi(n));
    keyboard.highlight(midis);
    requestAnimationFrame(() => { if (keyboard.el.isConnected) keyboard.centreOn(Math.min(...midis), Math.max(...midis)); });
  }

  function rebuildBuild() {
    C.clear(stage);
    const caption = C.el(`<div class="deg-row" aria-live="polite" style="margin:8px 0"></div>`);
    editor = staffEditor.create({
      foldHelp: true,
      clef: pg.clef,
      columns: [pg.buildNotes],
      range: rangeFor(pg.clef),
      spell: M.spellTogether,
      label: "Free staff - shape your own notes",
      onChange: onBuildChange,
    });
    stage.appendChild(editor.el);

    const row = C.el(`<div class="explainer-controls"></div>`);
    row.appendChild(playBtn("Play in turn", () => A.sequence(M.byPitch(editor.getNotes()))));
    row.appendChild(playBtn("Play together", () => A.chord(editor.getNotes())));
    stage.appendChild(row);
    stage.appendChild(caption);

    function onBuildChange(notes) {
      // Persist so the pad survives a clef change / navigation, and describe it.
      pg.buildNotes = notes;
      describeBuild(notes, caption);
      keyboard.highlight((notes.map((n) => M.spelledToMidi(n))));
    }
    onBuildChange(editor.getNotes());
  }

  // Live description of the built notes: the interval when there are two, the
  // triad when they make one in any order, otherwise the note names alone.
  function describeBuild(notes, caption) {
    const sorted = M.byPitch(notes);
    const names = sorted.map((n) => M.spelledName(n)).join(" - ");
    let detail = "";
    if (sorted.length === 2) {
      detail = M.interval(sorted[0], sorted[1]).name;
    } else if (sorted.length > 2) {
      const triad = M.triadOf(sorted);
      if (triad) detail = `${triad.quality} triad, ${M.CHORD_POSITIONS[triad.inversion].words}`;
      else if (sorted.length === 3) detail = "not a triad (stack the notes in 3rds)";
    }
    caption.innerHTML = `<span class="deg-chip"><b>${names}</b>${detail ? " · " + detail : ""}</span>`;
  }

  return stopFollowing;
}

const api = { render };

export default api;
