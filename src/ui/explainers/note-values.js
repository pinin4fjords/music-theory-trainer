// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/explainers/note-values.js - "How long notes last": a bar of each note value on
 * staves lined up in time, then what a dot adds, and the rests.
 *
 * Registers the "note-values" page builder: build(host, env) appends the page to
 * `host`; env carries the shared components, music/notation/audio APIs and
 * page-building helpers (see ui/views/explainer.js).
 *
 * The registry is ui/explainers/registry.js; ui/views/explainer.js imports
 * this file so the registration runs.
 */
import RM from "../../rhythm-model.js";
import staffSound from "../../staff-sound.js";
import drawing from "../drawing.js";
import playableStaff from "../playable-staff.js";
import explainers from "./registry.js";

const { times, line, dot, sign, staveLines, timeDigit, svg } = drawing;

const BEAT_SEC = 0.6;
const BEATS = 4;
const BEAT_LOUDNESS = 0.3;

const VALUES = [
  { name: "semibreve", count: 1, says: "fills the bar" },
  { name: "minim", count: 2, says: "2 fill the bar, 2 beats each" },
  { name: "crotchet", count: 4, says: "4 fill the bar, 1 beat each" },
  { name: "quaver", count: 8, tails: 1, says: "8 fill the bar, 2 to a beat" },
  { name: "semiquaver", count: 16, tails: 2, says: "16 fill the bar, 4 to a beat" },
];

// A bar of 4/4 as drawn: stave spaces are SPACE units, and the notes sit in the
// second space up, at places that stand for their time.
const WIDTH = 340, HEIGHT = 78;
const SPACE = 8, BOTTOM = 48;
const NOTE_Y = BOTTOM - 1.5 * SPACE;
const FIRST = 70, END = WIDTH - 4;
const STEM_TOP = NOTE_Y - 26, STEM_X = 8.9;
const NOTES_TO_A_BEAM = 4;
const placeOf = (i, count) => FIRST + ((END - FIRST) * i) / count;

// The class that playable-staff.js lights.
const sounding = (note) => `<g class="staff-sounding">${note}</g>`;

function beamedNotes({ count, tails }) {
  const size = NOTES_TO_A_BEAM;
  const stem = (i) => placeOf(i, count) + STEM_X;
  return times(count, (i) => sounding(sign("crotchetHead", placeOf(i, count), NOTE_Y) + line(stem(i), NOTE_Y - 1, stem(i), STEM_TOP, "nv-stem")))
    + times(count / size, (g) => times(tails, (t) =>
      line(stem(g * size) - 0.5, STEM_TOP + 2 + t * 6, stem(g * size + size - 1) + 0.5, STEM_TOP + 2 + t * 6, "nv-beam")));
}

const headed = (name, x) => sign(name === "semibreve" ? "semibreveHead" : name, x, NOTE_Y);

/** One bar filled with a value, so that bars above one another line up in time. */
function barOf(value) {
  const notes = value.tails ? beamedNotes(value)
    : times(value.count, (i) => sounding(headed(value.name, placeOf(i, value.count))));
  const beats = times(BEATS, (i) => `<text class="nv-beat" x="${placeOf(i, BEATS) + STEM_X / 2}" y="${HEIGHT - 4}">${i + 1}</text>`);
  return svg("nv-stave", WIDTH, HEIGHT, staveLines(0, END, BOTTOM, SPACE) + line(END, BOTTOM, END, BOTTOM - 4 * SPACE, "cp-stave")
    + sign("treble clef", 4, BOTTOM - SPACE) + timeDigit(4, 34, BOTTOM - 3 * SPACE, "cp-ink", 1) + timeDigit(4, 34, BOTTOM - SPACE, "cp-ink", 1) + notes + beats);
}

// A semibreve rest hangs from the fourth line, and a minim rest sits on the third.
const REST_SIGNS = { semibreve: ["semibreveRest", 3], minim: ["minimRest", 2] };
const REST_WIDTH = 110;

/** A value and then its rest, on a stave. */
function restBeside({ name, dotted = false }) {
  const rest = 70;
  const [restSign, lineUp] = REST_SIGNS[name] || [`${name} rest`, 2];
  return svg("nv-rest", REST_WIDTH, 60, staveLines(0, REST_WIDTH, BOTTOM, SPACE) + headed(name, 18)
    + sign(restSign, rest, BOTTOM - lineUp * SPACE)
    + (dotted ? dot(18 + 15, NOTE_Y, 1.8) + dot(rest + 14, NOTE_Y - SPACE, 1.8) : ""));
}

const DOTTED = [
  { label: "Dotted minim", sig: "3/4", dotted: ["h."], says: "A minim is 2 beats. The dot adds a crotchet, half as much again, making 3." },
  { label: "Dotted crotchet", sig: "2/4", dotted: ["q.", "8"], says: "A crotchet is 1 beat. The dot adds a quaver, half as much again, making 1½. One more quaver fills 2 beats." },
  { label: "Dotted quaver", sig: "2/4", dotted: ["8.", "16", "8.", "16"], says: "A quaver is half a beat. The dot adds a semiquaver, half as much again, making ¾. One more semiquaver fills the beat." },
];

/** A dotted rhythm, then the same one written with ties in place of dots. */
function dottedBars({ sig, dotted }) {
  const written = dotted.map((v) => ({ dots: 0, ...RM.parseValue(v) }));
  const plain = written.flatMap(({ duration, dots }) => {
    const base = { duration, dots: 0 };
    return dots ? [{ ...base, tied: true }, RM.valueOfTicks(RM.valueTicks(duration, 0) / 2)] : [base];
  });
  const all = [...written, ...plain];
  const model = { timeSignature: sig, events: all.map(({ duration, dots = 0 }) => ({ duration, dots })), barlines: [dotted.length - 1] };
  return { ...model, beams: RM.barBeams(model), ties: all.map(({ tied }) => !!tied) };
}

function build(host, env) {
  const { C, M, N, A, playBtn, controls, lessonCard } = env;
  A.preload();
  const note = M.spelled("A", 0, 4);
  const low = M.spelled("A", 0, 2);
  /** A tune over a quiet crotchet beat. */
  const overBeat = (tune) => {
    const { at, beats } = tune.at(-1);
    const pulse = Array.from({ length: Math.round(at + beats) }, (_, i) => ({ at: i, beats: 0.5, notes: [low], vel: BEAT_LOUDNESS }));
    return { sound: [...pulse, ...tune.map((event) => ({ ...event, vel: 0.8 }))], beatSec: BEAT_SEC };
  };
  host.appendChild(lessonCard(`<p>Each of these five bars lasts the same time. Each note value is half as long as the one above it, so twice as many fit.</p>`));

  const card = host.appendChild(C.el(`<div class="card"><h2 class="card-title">One bar, five ways</h2><p class="muted text-small">Tap a stave to hear it over a quiet beat. Notes above one another start together.</p></div>`));
  VALUES.forEach((value) => {
    const { name, count, says } = value;
    const row = C.el(`<button type="button" class="nv-row"><span class="nv-label"><b>${M.capitalise(name)}</b> <span>${says}</span></span>${barOf(value)}</button>`);
    const tune = Array.from({ length: count }, (_, i) => ({ at: (i * BEATS) / count, beats: BEATS / count, notes: [note] }));
    const play = () => playableStaff.play(A, row, { ...overBeat(tune), starts: tune.map(({ at }) => at) });
    const place = card.appendChild(C.el("<div></div>"));
    row.addEventListener("click", () => C.playOrOffer(place, play));
    place.appendChild(row);
  });

  const dotCard = host.appendChild(C.el(`<div class="card"><h2 class="card-title">What a dot adds</h2></div>`));
  let chosen = DOTTED[1];
  const pick = C.choiceRow(DOTTED.map((d) => d.label), "Dotted note", (i) => { chosen = DOTTED[i]; showDotted(); playDotted(); });
  const staff = C.el(`<div class="staff-wrap"></div>`);
  const says = C.el(`<p class="iv-display" aria-live="polite"></p>`);
  const row = controls();
  row.append(playBtn("Hear it", playDotted));
  dotCard.append(pick.el, staff, says, row);

  function dottedSpec() {
    const { events, ties, ...marks } = dottedBars(chosen);
    return { clef: "treble", ...marks, notes: events.map((e, i) => ({ ...note, ...e, ...(ties[i] && { tieToNext: true }) })) };
  }
  function showDotted() {
    pick.press(DOTTED.indexOf(chosen));
    staff.innerHTML = N.staffHTML(dottedSpec());
    says.innerHTML = `${chosen.says} The second bar sounds the same. A curved line is a <b>tie</b>: play the first note and hold it through the second.`;
  }
  function playDotted() {
    const spec = dottedSpec();
    playableStaff.play(A, staff, { ...overBeat(staffSound.soundOf(spec)), starts: staffSound.startsOf(spec) });
  }
  showDotted();

  const rests = [...VALUES, { name: "crotchet", dotted: true }]
    .map((value) => `<li>${restBeside(value)}<span>${value.dotted ? "Dotted crotchet" : M.capitalise(value.name)}</span></li>`).join("");
  host.appendChild(C.el(`<div class="card"><h2 class="card-title">Rests</h2><p class="muted text-small">Each value has a rest, a silence of the same length. The semibreve rest hangs from a line, and the minim rest sits on one.</p><ul class="nv-rests">${rests}</ul></div>`));
}

explainers.register("note-values", build);

export default { build, VALUES, DOTTED, barOf, dottedBars };
