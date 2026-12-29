// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/explainers/metre.js - "Bars and beats": a row of quavers in any time
 * signature, a bar to fill, and notes squeezed into a beat, above the metre lab.
 *
 * Registers the "metre" page builder: build(host, env) appends the page to
 * `host` (see ui/views/explainer.js).
 */
import RM from "../../rhythm-model.js";
import explainers from "./registry.js";

const QUAVER = RM.valueTicks("8", 0);
const QUAVER_SEC = 0.3;
const LOUD = { bar: 1, beat: 0.7, off: 0.35 };

// `beats` is how many quavers each beat of a bar has, and `bars` how many to write.
const METRES = [
  { sig: "2/4", beats: [2, 2], bars: 3, says: "Two crotchet beats in a bar. Each splits into two quavers." },
  { sig: "3/4", beats: [2, 2, 2], bars: 2, says: "Three crotchet beats in a bar. Each splits into two quavers. Compare 6/8, which has six quavers too." },
  { sig: "4/4", beats: [2, 2, 2, 2], bars: 2, says: "Four crotchet beats in a bar. Each splits into two quavers." },
  { sig: "2/2", beats: [4, 4], bars: 2, says: "Two minim beats in a bar. It holds as much as 4/4, but you count two, not four." },
  { sig: "3/8", beats: [1, 1, 1], bars: 4, says: "Three quaver beats in a bar. A full bar of quavers goes under one beam." },
  { sig: "6/8", beats: [3, 3], bars: 2, says: "Two dotted crotchet beats in a bar. Each splits into three quavers. Compare 3/4, which has six quavers too." },
  { sig: "9/8", beats: [3, 3, 3], bars: 2, says: "Three dotted crotchet beats in a bar. Each splits into three quavers." },
  { sig: "12/8", beats: [3, 3, 3, 3], bars: 1, says: "Four dotted crotchet beats in a bar. Each splits into three quavers." },
  { sig: "5/8", beats: [3, 2], bars: 2, says: "Five quavers in a bar, here grouped 3+2, so one beat is longer than the other. 2+3 is possible too." },
  { sig: "7/8", beats: [2, 2, 3], bars: 2, says: "Seven quavers in a bar, here grouped 2+2+3. Other orders are possible." },
];
const FIRST = METRES.find(({ sig }) => sig === "3/4");

const FILLERS = [["w", 0], ["h", 1], ["h", 0], ["q", 1], ["q", 0], ["8", 0], ["16", 0]].map(([duration, dots]) => ({ duration, dots }));

// A plain beat, then a beat split. `split` is [how many notes, their value, what they fill].
const SPLITS = [
  { id: "even", label: "Two quavers", sig: "2/4", beat: "q", split: [2, "8"], says: "Two quavers fill a crotchet beat. No number is needed." },
  { id: "triplet", label: "Triplet", sig: "2/4", beat: "q", split: [3, "8", 2], says: "A <b>triplet</b>: three quavers in the time of two." },
  { id: "duplet", label: "Duplet", sig: "6/8", beat: "q.", split: [2, "8", 3], says: "A <b>duplet</b>: two quavers in the time of three, so it belongs in compound time." },
  { id: "quintuplet", label: "Quintuplet", sig: "2/4", beat: "q", split: [5, "16", 4], says: "A <b>quintuplet</b>: five semiquavers in the time of four." },
  { id: "sextuplet", label: "Sextuplet", sig: "2/4", beat: "q", split: [6, "16", 4], says: "A <b>sextuplet</b>: six semiquavers in the time of four." },
];

/** The row of quavers in a metre: a rhythm model and, for each quaver, its beat number, if it starts one, and loudness. */
function row({ sig, beats, bars }, upbeat) {
  const size = beats.reduce((a, b) => a + b);
  const events = Array.from({ length: size * bars }, () => ({ duration: "8", dots: 0 }));
  const barlines = RM.expectedBarlines({ timeSignature: sig, events }, upbeat ? QUAVER : 0);
  const starts = beats.map((_, i) => beats.slice(0, i).reduce((a, b) => a + b, 0));
  const placed = events.map((_, i) => {
    const at = (i - (upbeat ? 1 : 0) + size) % size;
    const beat = starts.indexOf(at);
    return { beat: beat < 0 ? null : beat + 1, vel: at === 0 ? LOUD.bar : beat < 0 ? LOUD.off : LOUD.beat };
  });
  const model = { timeSignature: sig, events, barlines };
  const beams = RM.metre(sig).quaverGroups ? groupBeams(placed, barlines) : RM.barBeams(model);
  return { model: { ...model, beams }, placed };
}

// A beam over each beat of unequal length.
function groupBeams(placed, barlines) {
  const from = placed.flatMap(({ beat }, i) => (i === 0 || beat || barlines.includes(i - 1) ? [i] : []));
  return from.map((start, k) => [start, (from[k + 1] ?? placed.length) - 1]).filter(([a, b]) => b > a);
}

/** Two beats, each followed by one split: { model, at }, with `at` in quavers. */
function splitRow({ sig, beat, split }) {
  const [count, duration, occupied] = split;
  const whole = RM.parseValue(beat);
  const parts = Array.from({ length: count }, () => ({ duration, dots: 0 }));
  const events = [{ dots: 0, ...whole }, ...parts, { dots: 0, ...whole }, ...parts];
  const groups = [[1, count], [count + 2, 2 * count + 1]];
  const timed = { timeSignature: sig, events, ...(occupied && { tuplets: groups.map((g) => [...g, occupied]) }) };
  const model = { ...timed, beams: groups, barlines: RM.expectedBarlines(timed) };
  return { model, at: RM.spans(model).map(([start, end]) => [start / QUAVER, end / QUAVER]) };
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
  const high = M.spelled("B", 0, 4), low = M.spelled("E", 0, 4);
  const written = ({ events, ...marks }, extra = (_i) => ({})) => N.staffHTML({ clef: "treble", ...marks,
    notes: events.map((e, i) => ({ ...high, ...e, ...extra(i) })) });
  const lab = host.querySelector(".music-lab");
  const add = (node) => host.insertBefore(node, lab);

  let metre = FIRST;
  let upbeat = false;

  add(lessonCard(`<p>Pick a time signature. The quavers stay the same speed, but the bar lines, beams and strong beats move.</p>`));
  const rowCard = add(C.el(`<div class="card"><h2 class="card-title">One row of quavers</h2></div>`));
  const metres = C.choiceRow(METRES.map(({ sig }) => sig), "Time signature", (i) => { metre = METRES[i]; showRow(); startBar(); playRow(); });
  const staff = C.el(`<div class="staff-wrap"></div>`);
  const says = C.el(`<p class="iv-display" aria-live="polite"></p>`);
  const rowControls = controls();
  const upbeatBox = C.el(`<label class="pg-toggle"><input type="checkbox"> start with an upbeat</label>`);
  upbeatBox.querySelector("input").addEventListener("change", (e) => { upbeat = e.target.checked; showRow(); playRow(); });
  rowControls.append(playBtn("Hear it", playRow));
  rowCard.append(metres.el, staff, rowControls, upbeatBox, says);

  function showRow() {
    metres.press(METRES.indexOf(metre));
    const { model, placed } = row(metre, upbeat);
    staff.innerHTML = written(model, (i) => (placed[i].beat ? { text: String(placed[i].beat) } : {}));
    says.innerHTML = metre.says + (upbeat ? " The <b>upbeat</b> comes before the first strong beat, and the last bar is shorter to make up for it." : "");
  }
  function playRow() {
    A.events(row(metre, upbeat).placed.map(({ vel }, i) => ({ at: i, beats: 1, notes: [high], vel })), QUAVER_SEC);
  }

  const fillCard = add(C.el(`<div class="card"><h2 class="card-title"></h2></div>`));
  const bar = C.el(`<div class="staff-wrap"></div>`);
  const room = C.el(`<p class="iv-display" role="status"></p>`);
  const values = controls();
  values.setAttribute("role", "group");
  values.setAttribute("aria-label", "Add a note");
  let filled = [];
  const fillers = FILLERS.map((value) => values.appendChild(C.button(RM.valueName(value), () => { if (fits(value)) { filled.push(value); showBar(); } }, { className: "ghost" })));
  const hearBar = playBtn("Hear it", () => filled.length && A.sequenceRhythm(filled.map(() => high), filled.map((v) => RM.valueTicks(v.duration, v.dots) / QUAVER), QUAVER_SEC));
  const undo = C.button("Undo", () => { if (!filled.length) return; A.cancel(); filled.pop(); showBar(); }, { className: "ghost" });
  const clear = C.button("Start again", () => { if (!filled.length) return; A.cancel(); startBar(); }, { className: "ghost" });
  const barControls = controls();
  barControls.append(hearBar, undo, clear);
  fillCard.append(values, bar, room, barControls);

  function fits({ duration, dots }) { return RM.valueTicks(duration, dots) <= roomIn(metre.sig, filled); }
  function startBar() { filled = []; showBar(); }
  function showBar() {
    const { sig } = metre;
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

  const splitCard = add(C.el(`<div class="card"><h2 class="card-title">Squeeze a beat</h2><p class="muted text-small">The low notes keep the beat. Hear what the upper notes do against it.</p></div>`));
  let split = SPLITS[1];
  const splits = C.choiceRow(SPLITS.map(({ label }) => label), "How the beat is split", (i) => { split = SPLITS[i]; showSplit(); playSplit(); });
  const splitStaff = C.el(`<div class="staff-wrap"></div>`);
  const splitSays = C.el(`<p class="iv-display" aria-live="polite"></p>`);
  const splitControls = controls();
  splitControls.append(playBtn("Hear it", playSplit));
  splitCard.append(splits.el, splitStaff, splitControls, splitSays);

  function showSplit() {
    splits.press(SPLITS.indexOf(split));
    splitStaff.innerHTML = written(splitRow(split).model);
    splitSays.innerHTML = split.says;
  }
  function playSplit() {
    const { model, at } = splitRow(split);
    const { beat, bar: barTicks } = RM.metre(split.sig);
    const beats = Array.from({ length: Math.round(RM.totalTicks(model) / beat) }, (_, i) => ({
      at: i * beat / QUAVER, beats: beat / QUAVER, notes: [low], vel: (i * beat) % barTicks === 0 ? LOUD.beat : LOUD.off,
    }));
    A.events([...beats, ...at.map(([start, end]) => ({ at: start, beats: end - start, notes: [high], vel: LOUD.beat }))], QUAVER_SEC);
  }

  host.appendChild(more(`
        <p><b>Reading the two numbers.</b> The bottom number names a note: 2 for a minim, 4 for a crotchet, 8 for a quaver. The top number says how many of them fill a bar. So 3/4 holds three crotchets and 6/8 holds six quavers.</p>
        <p><b>Simple or compound.</b> If the beat splits into two, the time is <b>simple</b>. If it splits into three, it is <b>compound</b>, and the beat is a dotted note. A top number of 6, 9 or 12 means compound time, with two, three or four beats.</p>
        <p><b>What beams are for.</b> They group short notes so that you can see the beats. That is why 3/4 and 6/8 look different even with the same six quavers.</p>`));

  showRow();
  showBar();
  showSplit();
}

explainers.register("metre", build);

export default { build, METRES, SPLITS, row, splitRow, roomText };
