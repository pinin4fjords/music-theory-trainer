// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/playground/find-interval.js - "Find the interval": a note and an interval
 * at the learner's grade, whose other note the player finds on the keys.
 *
 * A key gives only pitch, so any spelling of the right key counts, and the
 * staff then shows the one the interval's name asks for.
 *
 * Default export: the module's API object.
 */
import M from "../../music.js";
import curriculum from "../../core/curriculum-manifest.js";
import rngApi from "../../core/rng.js";
import intervals from "../../content/generators/intervals.js";
import keyboardWidget from "../keyboard.js";
import playableStaff from "../playable-staff.js";
import pianoCapture from "../quiz/piano-capture.js";

const OCTAVE = 12;
const REACH = 2 * OCTAVE + 1; // the widest interval asked for, an augmented 15th
const PHONE_VIEW = 8; // semitones a phone shows whole, wherever they start
const TOGETHER_MS = 700; // after the key's own sound
const FIRST_QUALITY = 3; // the first grade to name an interval by more than its number
const GRADE_BELOW = 5; // the first grade also asked to count down

// The seed that orders the intervals, the place reached and the run of first
// tries, kept while the app is open.
let turn = null;

const pretty = M.prettyName;
const named = (name) => `${M.aOrAn(name)} <b>${name}</b>`;
const pair = ({ given, wanted }) => M.byPitch([given, wanted]);

/** The interval to find at place `at`: { grade, given, wanted, name, way, scale }. */
function challenge(seed, at, grade) {
  const rng = rngApi.create(`${seed}:${at}`);
  const { low, high, key, mode } = intervals.intervalPair(rng, grade);
  const below = grade >= GRADE_BELOW && rng.bool(0.3);
  const iv = M.interval(low, high);
  const byNumber = grade < FIRST_QUALITY;
  return {
    grade,
    given: below ? high : low,
    wanted: below ? low : high,
    name: byNumber ? M.ordinal(iv.number) : iv.name,
    way: below ? "below" : "above",
    scale: byNumber ? { name: `${M.prettyName(M.parseSpelled(key))} ${mode === "minor" ? "harmonic minor" : mode}`, notes: M.keyScale(key, mode) } : null,
  };
}

/** What a wrong key makes with the note given. */
function missText({ grade, given, wanted, name, way, scale }, midi) {
  const from = M.spelledToMidi(given), to = M.spelledToMidi(wanted);
  const start = `the lit ${pretty(given)}`;
  const up = way === "above" ? 1 : -1;
  const reach = up * (midi - from);
  if (!reach) return `That is ${start}, the note you start from.`;
  if (reach < 0) return `That is ${way === "above" ? "below" : "above"} ${start}. Look ${way} it.`;
  if ((midi - to) % OCTAVE === 0) return `Right note, wrong octave. ${reach > up * (to - from) ? "Look nearer to" : "Look further from"} ${start}.`;
  if (scale) {
    const steps = scale.notes.findIndex((n) => M.pcOf(M.spelledToMidi(n)) === M.pcOf(midi));
    if (steps < 0) return `That key is not in ${scale.name}. Go up its scale, counting ${pretty(given)} as 1.`;
    const number = steps + 1 + 7 * Math.floor(reach / OCTAVE);
    return `That is ${pretty(scale.notes[steps])}, ${named(M.ordinal(number))} ${way}. Count ${pretty(given)} as 1.`;
  }
  const [played] = M.spellTogether([midi], [given]);
  const made = M.interval(...M.byPitch([given, played])).name;
  // An interval the grade does not name is only counted.
  const taught = curriculum.WRITTEN_SCOPE[Math.min(grade, 5)].intervals.includes(made);
  return `That is ${pretty(played)}${taught ? `, ${named(made)}` : ""}: ${M.semitoneCount(reach)}. ${M.capitalise(named(name))} is ${M.semitoneCount(to - from)}.`;
}

/** A note for each letter from the lower note to the higher, in the scale if there is one, numbered. */
function counted({ given, wanted, scale }) {
  const inScale = (n) => (scale ? { ...scale.notes.find(({ letter }) => letter === n.letter), octave: n.octave } : n);
  return M.numbered(M.lettersUpTo(...pair({ given, wanted })).map(inScale));
}

/** What the answer is, and what else the same two keys could be. */
function answerText({ given, wanted, way, name, scale }) {
  const notes = pair({ given, wanted });
  const iv = M.interval(...notes);
  if (scale) return `${pretty(wanted)} is ${named(name)} ${way} ${pretty(given)}. Counting up ${scale.name}, ${pretty(given)} is 1 and ${pretty(wanted)} is ${iv.number}.`;
  const said = `${pretty(wanted)} is ${named(name)} ${way} ${pretty(given)}: ${M.semitoneCount(iv.semitones)}.`;
  const [low, high] = M.spellTogether(notes.map(M.spelledToMidi));
  const other = M.interval(low, high);
  if (other.number === iv.number) return said;
  return `${said} Written as ${pretty(low)} and ${pretty(high)}, the same keys make ${named(other.name)}. Only the spelling tells them apart.`;
}

function render(view, ctx) {
  const { C, audio, notation: N } = ctx;
  const grade = ctx.playGrade ?? ctx.store.settings().grade;
  if (!turn) turn = { seed: ctx.rng.create(ctx.seed).seed, at: 0, run: 0, done: false };
  let asked, tried, found, keyboard;

  view.appendChild(C.el(`<p class="muted">Find each interval on the keys. Take as many tries as you like: nothing here is marked.</p>`));
  const card = view.appendChild(C.el(`<div class="card"><h2 class="card-title" tabindex="-1"></h2><div class="find-keys"></div>
    <p class="iv-display" role="status"></p><div class="staff-wrap" hidden></div><div class="explainer-controls"></div></div>`));
  const [title, keys, status, staff, controls] = ["h2", ".find-keys", ".iv-display", ".staff-wrap", ".explainer-controls"].map((s) => card.querySelector(s));
  const hear = C.playButton("Hear it", () => playableStaff.play(audio, staff, playableStaff.ends(counted(asked).length, playableStaff.evenly(pair(asked)))));
  const next = C.button("Next interval", () => { audio.cancel(); ask(); C.focus(title); });
  const show = C.button("Show me", () => { turn.run = 0; reveal(); }, { className: "ghost" });
  controls.append(hear, next, show);
  const stopFollowing = pianoCapture.followPiano(ctx, C, {
    host: card,
    text: "Or play it on your piano.",
    // The note given may be held down with the answer.
    play: (struck) => {
      const others = struck.filter((midi) => midi !== M.spelledToMidi(asked.given));
      if (others.length < 2) answer(others.length ? others[0] : struck[0]);
      else if (!found) status.innerHTML = `Play one note at a time. You can hold the lit ${pretty(asked.given)} down with it.`;
    },
    floating: { hint: "Tap a key to answer.", play: answer },
  });
  view.appendChild(C.button("How big is an interval?", () => ctx.router.navigate("explore", "keyboard"), { className: "ghost" }));
  ask();
  return stopFollowing;

  function ask() {
    const last = asked;
    if (turn.done) turn.at++;
    turn.done = false;
    asked = challenge(turn.seed, turn.at, grade);
    while (last && M.sameSpelling(asked.given, last.given) && M.sameSpelling(asked.wanted, last.wanted)) {
      asked = challenge(turn.seed, ++turn.at, grade);
    }
    tried = false;
    found = false;
    const { given, name, way, scale } = asked;
    title.innerHTML = `${scale ? `In ${scale.name}, find` : "Find"} the ${name} ${way} ${pretty(given)}`;
    status.innerHTML = `${pretty(given)} is lit. Tap the other note.`;
    staff.hidden = true;
    hear.hidden = next.hidden = true;
    show.hidden = false;
    const from = M.spelledToMidi(given);
    const reaching = (n) => (way === "above" ? [from, from + n] : [from - n, from]);
    const { from: lowest, to: highest } = pianoCapture.keyboardRange(reaching(REACH));
    keyboard = keyboardWidget.create({ from: lowest, to: highest, sound: true, label: "Keyboard", onTap: answer });
    keys.replaceChildren(keyboard.el);
    keyboard.highlight([from]);
    keyboard.centreOn(...reaching(PHONE_VIEW));
  }

  function answer(midi) {
    if (found) return;
    if (midi !== M.spelledToMidi(asked.wanted)) {
      if (midi !== M.spelledToMidi(asked.given)) { tried = true; turn.run = 0; }
      status.innerHTML = missText(asked, midi);
      return;
    }
    if (!tried) turn.run++;
    reveal(tried ? "Found it. " : turn.run > 1 ? `Yes, ${turn.run} in a row. ` : "Yes. ");
    audio.after(() => audio.chord(pair(asked)), TOGETHER_MS);
  }

  function reveal(said = "") {
    found = turn.done = true;
    const [low, high] = pair(asked).map((n) => M.spelledToMidi(n));
    keyboard.highlight([low, high]);
    keyboard.centreOn(low, high);
    const steps = counted(asked);
    if (asked.scale) keyboard.mark(steps.map((n) => [M.spelledToMidi(n), n.text]));
    else keyboard.span(low, high);
    status.innerHTML = said + answerText(asked);
    staff.innerHTML = N.staffHTML({ clef: "treble", notes: steps });
    staff.hidden = false;
    hear.hidden = next.hidden = false;
    show.hidden = true;
    C.focus(next, { preventScroll: true });
    C.scrollToShow(status, next, title);
  }
}

const api = { counted, render, challenge, missText, answerText };

export default api;
