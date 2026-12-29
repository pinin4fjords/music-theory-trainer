// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/explainers/note-values.js - "How long notes last": a bar of each note value on
 * staves lined up in time, then what a dot adds.
 *
 * Registers the "note-values" page builder: build(host, env) appends the page to
 * `host`; env carries the shared components, music/notation/audio APIs and
 * page-building helpers (see ui/views/explainer.js).
 *
 * The registry is ui/explainers/registry.js; ui/views/explainer.js imports
 * this file so the registration runs.
 */
import RM from "../../rhythm-model.js";
import drawing from "../drawing.js";
import explainers from "./registry.js";

const { times, line, sign, staveLines, timeDigit, svg } = drawing;

const BEAT_SEC = 0.6;
const BEATS = 4;

const VALUES = [
  { name: "semibreve", count: 1, says: "fills the bar" },
  { name: "minim", count: 2, says: "2 fill the bar, 2 beats each" },
  { name: "crotchet", count: 4, says: "4 fill the bar, 1 beat each" },
  { name: "quaver", count: 8, tails: 1, says: "8 fill the bar, 2 to a beat" },
  { name: "semiquaver", count: 16, tails: 2, says: "16 fill the bar, 4 to a beat" },
];

// A bar of 4/4 as drawn: stave spaces are SPACE units, and the notes sit in the
// second space up, at places that stand for their time.
const WIDTH = 340, HEIGHT = 66;
const SPACE = 8, BOTTOM = 48;
const NOTE_Y = BOTTOM - 1.5 * SPACE;
const FIRST = 70, END = WIDTH - 4;
const STEM_TOP = NOTE_Y - 26, STEM_X = 8.9;
const NOTES_TO_A_BEAM = 4;
const placeOf = (i, count) => FIRST + ((END - FIRST) * i) / count;

function beamedNotes({ count, tails }) {
  const size = NOTES_TO_A_BEAM;
  const stem = (i) => placeOf(i, count) + STEM_X;
  return times(count, (i) => sign("crotchetHead", placeOf(i, count), NOTE_Y) + line(stem(i), NOTE_Y - 1, stem(i), STEM_TOP, "nv-stem"))
    + times(count / size, (g) => times(tails, (t) =>
      line(stem(g * size) - 0.5, STEM_TOP + 2 + t * 6, stem(g * size + size - 1) + 0.5, STEM_TOP + 2 + t * 6, "nv-beam")));
}

/** One bar filled with a value, so that bars above one another line up in time. */
function barOf(value) {
  const notes = value.tails ? beamedNotes(value)
    : times(value.count, (i) => sign(value.name === "semibreve" ? "semibreveHead" : value.name, placeOf(i, value.count), NOTE_Y));
  return svg("nv-stave", WIDTH, HEIGHT, staveLines(0, END, BOTTOM, SPACE) + line(END, BOTTOM, END, BOTTOM - 4 * SPACE, "cp-stave")
    + sign("treble clef", 4, BOTTOM - SPACE) + timeDigit(4, 34, BOTTOM - 3 * SPACE, "cp-ink", 1) + timeDigit(4, 34, BOTTOM - SPACE, "cp-ink", 1) + notes);
}

// `plain` writes each dotted value as two notes, to be tied.
const DOTTED = [
  { label: "Dotted minim", sig: "3/4", dotted: ["h."], plain: ["h", "q"], says: "A minim is 2 beats. The dot adds a crotchet, half as much again, making 3." },
  { label: "Dotted crotchet", sig: "2/4", dotted: ["q.", "8"], plain: ["q", "8", "8"], says: "A crotchet is 1 beat. The dot adds a quaver, half as much again, making 1½. One more quaver fills 2 beats." },
  { label: "Dotted quaver", sig: "2/4", dotted: ["8.", "16", "8.", "16"], plain: ["8", "16", "16", "8", "16", "16"], says: "A quaver is half a beat. The dot adds a semiquaver, half as much again, making ¾. One more semiquaver fills the beat." },
];

/** A dotted rhythm, then the same one written with ties in place of dots. */
function dottedBars({ sig, dotted, plain }) {
  const values = [...dotted, ...plain].map(RM.parseValue);
  const model = { timeSignature: sig, events: values.map((v) => ({ dots: 0, ...v })), barlines: [dotted.length - 1] };
  // The note after each undotted one carries the length of its dot.
  const tied = plain.map((value, i) => dotted.includes(`${value}.`) && plain[i + 1] !== undefined && value !== plain[i + 1]);
  return { ...model, beams: RM.barBeams(model), ties: [...dotted.map(() => false), ...tied] };
}

function build(host, env) {
  const { C, M, N, A, playBtn, controls, lessonCard, more } = env;
  A.preload();
  const note = M.spelled("A", 0, 4);
  host.appendChild(lessonCard(`<p>Each of these five bars lasts the same time. Each note value is half as long as the one above it, so twice as many fit.</p>`));

  const card = host.appendChild(C.el(`<div class="card"><h2 class="card-title">One bar, five ways</h2><p class="muted text-small">Tap a stave to hear it. Notes above one another start together.</p></div>`));
  VALUES.forEach((value) => {
    const { name, count, says } = value;
    const length = (BEATS * BEAT_SEC) / count;
    const row = C.el(`<button type="button" class="nv-row"><span class="nv-label"><b>${M.capitalise(name)}</b> <span>${says}</span></span>${barOf(value)}</button>`);
    const play = () => A.sequence(Array(count).fill(note), length, length * 0.92);
    const place = card.appendChild(C.el("<div></div>"));
    row.addEventListener("click", () => { if (A.isEnabled()) play(); else C.offerSound(place, { onOn: play }); });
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

  function showDotted() {
    const { events, ties, ...marks } = dottedBars(chosen);
    pick.press(DOTTED.indexOf(chosen));
    staff.innerHTML = N.staffHTML({ clef: "treble", ...marks, notes: events.map((e, i) => ({ ...note, ...e, ...(ties[i] && { tieToNext: true }) })) });
    says.innerHTML = `${chosen.says} The second bar sounds the same. Its curved line is a <b>tie</b>, which joins two notes of the same pitch into one long note.`;
  }
  function playDotted() {
    const lengths = chosen.dotted.map((v) => { const { duration, dots } = { dots: 0, ...RM.parseValue(v) }; return RM.valueTicks(duration, dots) / RM.TICKS_PER_CROTCHET; });
    A.sequenceRhythm([...lengths, ...lengths].map(() => note), [...lengths, ...lengths], BEAT_SEC);
  }
  showDotted();

  const rests = VALUES.map(({ name }) => `<li>${N.glyphBeside(`${name} rest`)} ${name} rest</li>`).join("");
  host.appendChild(more(`<p>Each value has a <b>rest</b>, a silence of the same length:</p><ul class="nv-rests">${rests}</ul><p>A dot adds half as much to a rest too. ${N.glyphBeside("dotted crotchet rest")} A dotted crotchet rest is 1½ beats of silence.</p>`, "Rests"));
}

explainers.register("note-values", build);

export default { build, VALUES, DOTTED, barOf, dottedBars };
