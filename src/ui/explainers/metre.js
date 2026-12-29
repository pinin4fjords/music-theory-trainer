// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/explainers/metre.js - "Bars and beats": each time signature written plainly and in real music, six
 * quavers grouped two ways, an upbeat, a bar to fill, and notes squeezed into a beat.
 *
 * Registers the "metre" page builder: build(host, env) appends the page to
 * `host` (see ui/views/explainer.js).
 */
import RM from "../../rhythm-model.js";
import staffSound from "../../staff-sound.js";
import excerpts from "../../content/aural/excerpts.js";
import stress from "../../content/stress.js";
import examples from "../../content/metre-examples.js";
import shorthand from "../../content/example-shorthand.js";
import playableStaff from "../playable-staff.js";
import printedScore from "../printed-score.js";
import explainers from "./registry.js";

const { METRES } = examples;
const { line, treble, bass, grand, inKey } = shorthand;
const QUAVER_SEC = 0.3;
const EVEN = 0.7; // how loud notes are when none should stand out

// Two bars of the same quavers over a bass note for each beat, the lowest on beat 1.
const SIXES = [
  { sig: "3/4", beats: [2, 2, 2], low: "C4:q E4:q E4:q", says: "Three beats of two quavers." },
  { sig: "6/8", beats: [3, 3], low: "C4:q. E4:q.", says: "Two beats of three quavers." },
].map((six) => {
  const events = Array.from({ length: 12 }, () => ({ duration: "8", dots: 0 }));
  const model = { timeSignature: six.sig, events, barlines: [5] };
  const low = line(`${six.low} ${six.low}`);
  return { ...six, spec: { clef: "treble", timeSignature: six.sig, barlines: model.barlines, beams: RM.barBeams(model), endBar: "none",
    voices: [line(Array(12).fill("G4:8").join(" ")), low], lower: [{ barlines: [low.length / 2 - 1] }] } };
});

const UPBEAT = {
  beats: [2, 2, 2], beatSec: 0.42,
  spec: { ...grand(
    treble(line("C4:q F4:h A4:q G4:h Bb4:q C5:h E4:q F4:h"), { timeSignature: "3/4", barlines: [0, 2, 4, 6], endBar: "final", ...inKey("F", "major") }),
    bass(line("-:q F3:q A3+C4:q A3+C4:q C3:q G3+Bb3:q G3+Bb3:q C3:q G3+Bb3:q G3+Bb3:q F3:q A3+C4:q"), { timeSignature: "3/4", barlines: [0, 3, 6, 9], endBar: "final", ...inKey("F", "major") }),
  ) },
};

// The `follow` for a stave as it is written, with every note as loud as `vel` if it is given.
const followSpec = (spec, beatSec, vel = undefined) => ({
  sound: staffSound.soundOf(spec).map((event) => ({ ...event, ...(vel && { vel }) })), starts: staffSound.startsOf(spec), beatSec,
});

const FILLERS = [["w", 0], ["h", 1], ["h", 0], ["q", 1], ["q", 0], ["8", 0], ["16", 0]].map(([duration, dots]) => ({ duration, dots }));

// A plain beat, then a beat split. `split` is [how many notes, their value, what they fill].
const SPLITS = [
  { id: "even", label: "Two quavers", sig: "2/4", beat: "q", split: [2, "8"], says: "Two quavers fill a crotchet beat. No number is needed." },
  { id: "triplet", label: "Triplet", sig: "2/4", beat: "q", split: [3, "8", 2], says: "A <b>triplet</b>: three quavers in the time of two." },
  { id: "duplet", label: "Duplet", sig: "6/8", beat: "q.", split: [2, "8", 3], says: "A <b>duplet</b>: two quavers in the time of three, so it belongs in compound time." },
  { id: "quintuplet", label: "Quintuplet", sig: "2/4", beat: "q", split: [5, "16", 4], says: "A <b>quintuplet</b>: five semiquavers in the time of four." },
  { id: "sextuplet", label: "Sextuplet", sig: "2/4", beat: "q", split: [6, "16", 4], says: "A <b>sextuplet</b>: six semiquavers in the time of four." },
];

/** Two beats, each followed by one split: { model }. */
function splitRow({ sig, beat, split }) {
  const [count, duration, occupied] = split;
  const whole = RM.parseValue(beat);
  const parts = Array.from({ length: count }, () => ({ duration, dots: 0 }));
  const events = [{ dots: 0, ...whole }, ...parts, { dots: 0, ...whole }, ...parts];
  const groups = [[1, count], [count + 2, 2 * count + 1]];
  const timed = { timeSignature: sig, events, ...(occupied && { tuplets: groups.map((g) => [...g, occupied]) }) };
  const model = { ...timed, beams: groups, barlines: RM.expectedBarlines(timed) };
  return { model };
}

/** What is left of a bar holding `events`, in ticks. */
const roomIn = (sig, events) => RM.metre(sig).bar - RM.totalTicks({ timeSignature: sig, events });

function roomText(ticks) {
  const semis = ticks / RM.valueTicks("16", 0);
  const [n, name] = semis % 2 ? [semis, "semiquaver"] : [semis / 2, "quaver"];
  return `Room for ${n} ${n === 1 ? name : `more ${name}s`}.`;
}

function build(host, env) {
  const { C, M, N, A, playBtn, controls, lessonCard, more } = env;
  A.preload();
  const high = M.spelled("B", 0, 4), low = M.spelled("E", 0, 4), lowest = M.spelled("C", 0, 4);
  const written = ({ events, ...marks }) => N.staffHTML({ clef: "treble", ...marks, notes: events.map((e) => ({ ...high, ...e })) });

  let metre = examples.byMetre("3/4");

  // Staves under a count of one bar, whose numbers light in turn as the music plays. With
  // `quavers`, the count also numbers the quavers inside each beat.
  function counted() {
    const el = C.el(`<div class="metre-music"><div class="beat-count" aria-hidden="true"></div><div class="metre-staves"></div></div>`);
    const [count, staves] = el.children;
    let beats = [];
    function show(html, lengths, quavers = false) {
      beats = lengths;
      staves.innerHTML = html;
      let n = 0;
      const box = (length, i) => `<span class="beat" style="flex-grow:${length}"><b>${i + 1}</b>${quavers ? `<span class="quavers">${Array.from({ length }, () => `<i>${++n}</i>`).join("")}</span>` : ""}</span>`;
      count.innerHTML = `${quavers ? `<span class="count-names"><span>Beats</span><span>Quavers</span></span>` : ""}${lengths.map(box).join("")}`;
    }
    function light(marks, starts, first, beatSec) {
      const numbers = [...count.querySelectorAll(marks)];
      numbers.forEach((number) => number.classList.remove("now"));
      if (numbers.length) starts.forEach((at, i) => A.after(() => numbers.forEach((number, k) => number.classList.toggle("now", k === (first + i) % numbers.length)), at * beatSec * 1000));
    }
    function play(follow, bars, upbeat = 0) {
      playableStaff.play(A, el, follow);
      light(".beat", examples.beatStarts(beats, bars), upbeat, follow.beatSec);
      light("i", examples.beatStarts(beats.flatMap((length) => Array(length).fill(1)), bars), 0, follow.beatSec);
    }
    return { el, show, play };
  }

  host.appendChild(lessonCard(`<p>The bottom number names a note: 4 is a crotchet, 8 a quaver, 2 a minim. The top number says how many fill a bar. To hear where a bar starts, listen for the low bass note on beat 1, played extra strongly in the first example.</p>`));
  const musicCard = host.appendChild(C.el(`<div class="card"><h2 class="card-title">Hear a time signature</h2></div>`));
  const metres = C.choiceRow(METRES.map(({ metre: sig }) => sig), "Time signature", (i) => { metre = METRES[i]; showMusic(); startBar(); playMusic(); });
  const music = counted();
  const says = C.el(`<p class="iv-display" aria-live="polite"></p>`);
  const musicControls = controls();
  musicControls.append(playBtn("Hear it", () => playMusic()), playBtn("Just the beat", () => playMusic(true)));
  const real = C.el(`<div class="metre-real"><h3>In real music</h3></div>`);
  const realMusic = counted();
  const realSays = C.el(`<p></p>`);
  const credit = C.el(`<div></div>`);
  const realControls = controls();
  realControls.append(playBtn("Hear the real music", () => playExample(realMusic, metre.real)));
  real.append(realSays, realControls, realMusic.el, credit);
  musicCard.append(metres.el, says, musicControls, music.el, real);

  const showExample = (place, example) => place.show(printedScore.melodyHtml(examples.specsOf(example, metre.beats)), metre.beats, examples.countsQuavers(metre));
  const playExample = (place, example, onlyBeat = false) =>
    place.play(examples.followOf(example, metre.beats, onlyBeat), excerpts.bars(example));
  const playMusic = (onlyBeat = false) => playExample(music, metre.written, onlyBeat);
  function showMusic() {
    metres.press(METRES.indexOf(metre));
    says.textContent = metre.written.says;
    showExample(music, metre.written);
    real.hidden = !metre.real;
    if (!metre.real) return;
    showExample(realMusic, metre.real);
    realSays.textContent = metre.real.says;
    credit.innerHTML = excerpts.credit(metre.real);
  }

  const sixCard = host.appendChild(C.el(`<div class="card"><h2 class="card-title">Six quavers, two ways</h2><p>Every bar here holds six quavers. The bass notes and the beams show how they group.</p></div>`));
  SIXES.forEach(({ sig, beats, spec, says: about }) => {
    const six = counted();
    six.show(`<div class="staff-wrap">${N.staffHTML(spec)}</div>`, beats, true);
    const row = controls();
    row.append(playBtn(`Hear ${sig}`, () => six.play(followSpec(spec, 2 * QUAVER_SEC, EVEN), 2)));
    sixCard.append(six.el, C.el(`<p>${about}</p>`), row);
  });

  const upCard = host.appendChild(C.el(`<div class="card"><h2 class="card-title">Starting before beat 1</h2><p>An <b>upbeat</b> comes before the first strong beat. The last bar is shorter to make up for it. Here the upbeat is beat 3, so count 3, then 1.</p></div>`));
  const up = counted();
  up.show(`<div class="staff-wrap">${N.staffHTML(UPBEAT.spec)}</div>`, UPBEAT.beats);
  const upControls = controls();
  upControls.append(playBtn("Hear the upbeat", () => up.play(followSpec(UPBEAT.spec, UPBEAT.beatSec), 4, UPBEAT.beats.length - 1)));
  upCard.append(up.el, upControls);

  const fillCard = host.appendChild(C.el(`<div class="card"><h2 class="card-title"></h2><p class="muted text-small">When you hear it, low notes mark the beats.</p></div>`));
  const bar = C.el(`<div class="staff-wrap fill-bar"></div>`);
  const room = C.el(`<p class="iv-display" role="status"></p>`);
  const values = controls();
  values.setAttribute("role", "group");
  values.setAttribute("aria-label", "Add a note");
  let filled = [];
  const fillers = FILLERS.map((value) => values.appendChild(C.button(RM.valueName(value), () => { if (fits(value)) { filled.push(value); showBar(); } }, { className: "ghost" })));
  const hearBar = playBtn("Hear it", playBar);
  const undo = C.button("Undo", () => { if (!filled.length) return; A.cancel(); filled.pop(); showBar(); }, { className: "ghost" });
  const clear = C.button("Start again", () => { if (!filled.length) return; A.cancel(); startBar(); }, { className: "ghost" });
  const barControls = controls();
  barControls.append(hearBar, undo, clear);
  fillCard.append(values, bar, room, barControls);

  function fits({ duration, dots }) { return RM.valueTicks(duration, dots) <= roomIn(metre.metre, filled); }
  // The learner's notes over a short low one on each beat of the bar, the lowest on beat 1.
  function playBar() {
    if (!filled.length) return;
    const follow = followSpec({ notes: filled.map((v) => ({ ...high, ...v })) }, 2 * QUAVER_SEC, EVEN);
    const { beats } = metre;
    const pulse = examples.beatStarts(beats, 1).map((at) => ({ at, beats: 0.5, notes: [at ? low : lowest], vel: stress.at(beats, at) === "bar" ? EVEN : 0.5 }));
    playableStaff.play(A, bar, { ...follow, sound: [...pulse, ...follow.sound] });
  }
  function startBar() { filled = []; showBar(); }
  function showBar() {
    const { metre: sig } = metre;
    fillCard.querySelector("h2").textContent = `Fill a bar of ${sig}`;
    const left = roomIn(sig, filled);
    const model = { timeSignature: sig, events: filled, barlines: [] };
    bar.hidden = !filled.length;
    bar.innerHTML = filled.length ? written({ ...model, beams: (RM.metre(sig).quaverGroups ? RM.widestBeams : RM.barBeams)(model) }) : "";
    fillers.forEach((b, i) => C.setUsable(b, fits(FILLERS[i])));
    [hearBar, undo, clear].forEach((b) => C.setUsable(b, filled.length > 0));
    const grouping = RM.checkGrouping(model);
    room.textContent = left ? roomText(left) : grouping.message || "The bar is full.";
  }

  const splitCard = host.appendChild(C.el(`<div class="card"><h2 class="card-title">Squeeze a beat</h2><p class="muted text-small">The low notes keep the beat. Hear what the upper notes do against it.</p></div>`));
  let split = SPLITS[1];
  const splits = C.choiceRow(SPLITS.map(({ label }) => label), "How the beat is split", (i) => { split = SPLITS[i]; showSplit(); playSplit(); });
  const splitStaff = C.el(`<div class="staff-wrap"></div>`);
  const splitSays = C.el(`<p class="iv-display" aria-live="polite"></p>`);
  const splitControls = controls();
  splitControls.append(playBtn("Hear it", playSplit));
  splitCard.append(splits.el, splitStaff, splitControls, splitSays);

  // The split notes over the beat, two beats to a bar.
  function splitSpec() {
    const { model: { events, ...marks } } = splitRow(split);
    const beats = Array.from({ length: 4 }, () => ({ ...low, dots: 0, ...RM.parseValue(split.beat) }));
    return { clef: "treble", ...marks, voices: [events.map((e) => ({ ...high, ...e })), beats], lower: [{ barlines: [1] }] };
  }
  function showSplit() {
    splits.press(SPLITS.indexOf(split));
    splitStaff.innerHTML = N.staffHTML(splitSpec());
    splitSays.innerHTML = split.says;
  }
  function playSplit() {
    playableStaff.play(A, splitStaff, followSpec(splitSpec(), 2 * QUAVER_SEC, EVEN));
  }

  host.appendChild(more(`
        <p><b>Simple or compound.</b> If the beat splits into two, the time is <b>simple</b>. If it splits into three, it is <b>compound</b>, and the beat is a dotted note. A top number of 6, 9 or 12 means compound time, with two, three or four beats. In <b>irregular</b> time, such as 5/8 and 7/8, beats of two and three quavers are mixed.</p>
        <p><b>What beams are for.</b> They group short notes so that you can see the beats. That is why 3/4 and 6/8 look different even with the same six quavers.</p>`));

  showMusic();
  showBar();
  showSplit();
}

explainers.register("metre", build);

export default { build, SPLITS, SIXES, UPBEAT, splitRow };
