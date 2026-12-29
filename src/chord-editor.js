// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* chord-editor.js - choosing chords to go with a melody.
 *
 * The melody is on the upper stave with a box under each place that takes a chord. The
 * learner gives each a numeral, a position (a to d) and, where the chord may have one, a
 * 7th, and the bass note that follows is written on the lower stave.
 *   - click or tap     a box selects it, as does the music above or below it
 *   - Left / Right     the place before or after
 *   - 1 to 7           the chord on that degree. Again, for the other triad on it if there is one
 *   - A / B / C / D    root position, first, second or third inversion
 *   - S                add or take away the 7th
 *   - Delete           take the chord away
 * Buttons under the stave do the same.
 *
 * Where `spec` has `figuring`, buttons above the music change to writing a bass with figures instead, and
 * what is written each way is kept. The learner puts a note under each place, then chooses its figures
 * from those of the chords that can stand on it.
 *   - click or tap     on the lower stave writes a note, or selects the one there
 *   - Up / Down        move the note a line or space, or write one
 *   - S / F / N        sharpen, flatten, make natural
 *   - 1, 2, 3...       the figures, in the order they are offered
 *
 * It has the parts of staff-editor.js's interface that ui/quiz/build.js uses.
 *
 * Default export: the module's API object.
 *   create({ home, timeSignature, spec, picks, onChange?, label?, restore? }) ->
 *     { el, getNotes, getModel, snapshot, restored, getStaffSpec, setMarks, play,
 *       takesChord, focusFirst, reset, destroy }
 * Where `spec` gives the bass, its `figures` list for each slot the chords there are over its bass note, as
 * { pick, figures }. The learner then chooses among those by their figures, or with the keys 1, 2, 3...
 * and 0 for the tenth. A choice with a suspension has it in its pick, as in harmony-check.js.
 * `spec` and `picks` are as in harmony-check.js, with slots as part-layout.js underMelody()
 * takes them, and the picks at `spec.given` cannot be changed. getModel() is { picks }, with `bass`, the note
 * under each slot or null, if the learner is writing it. snapshot() has what is written the other way in `other` too,
 * and is that alone if nothing is written in this one.
 * getStaffSpec() is { systems }, a StaffSpec for each line of music.
 * `restore` is a snapshot() to take up again, and `restored` whether it was fit to.
 */
import M from "./music.js";
import N from "./notation.js";
import harmonyCheck from "./harmony-check.js";
import partLayout from "./part-layout.js";
import editorParts from "./editor-parts.js";

const { svgEl, make, isNote } = editorParts;
const POSITIONS = ["Root position", "First inversion", "Second inversion", "Third inversion"];
const LETTERS = ["a", "b", "c", "d"];
const HEAD_HALF = 6;
const BOX = { width: 36, height: 20 };
const FIGURE_BOX = 28; // wide, as figures are shorter than numerals
// The width a line of music needs: its clef and signatures, and each note.
const HEADER_PX = 110;
const NOTE_PX = 30;
const SHORT_LINE = 2; // bars, before there is a page to fit
const NAMED = "chords";
const WRITTEN = "bass";
const WAYS = [[NAMED, "Name chords", "Answer by naming chords"], [WRITTEN, "Figured bass", "Answer with a figured bass"]];
// How far a bass may be written, and where the first note goes.
const [LOWEST, HIGHEST, FIRST_NOTE] = [M.spelled("C", 0, 2), M.spelled("E", 0, 4), M.spelled("C", 0, 3)];
const HELP = {
  given: "Select a numbered box, then choose the figures for the bass note under it. Figures joined by a dash are a suspension: the first falls to the second. Keys: 1, 2, 3 and so on for the choices in turn, ← → to move.",
  [NAMED]: "Select a numbered box, then choose its chord. Keys: 1 to 7 for the chord, A B C D for its position, S for a 7th, ← → to move.",
  [WRITTEN]: "Click or tap the lower stave to write a bass note, then choose its figures. Without any it is a root position triad, 5 3. Keys: ↑ ↓ for the note, S F N for its sign, 1, 2, 3 and so on for the figures, ← → to move.",
};

const copy = (pick) => pick && { name: pick.name, inversion: pick.inversion, seventh: pick.seventh, ...(pick.suspension && { suspension: pick.suspension }) };
const same = (a, b) => JSON.stringify(copy(a)) === JSON.stringify(copy(b));

const entryIn = (menu, name) => menu.find((c) => c.name === name);
const allows = (menu, { name, inversion, seventh }) => {
  const entry = entryIn(menu, name);
  return !!entry && harmonyCheck.positionsOf(entry, seventh).includes(inversion);
};

// Whether a saved pick is one this question lets slot `i` have.
const isPick = ({ menu, figures }, pick, i) => !!pick && typeof pick === "object" && typeof pick.seventh === "boolean"
  && (figures ? figures[i].some((option) => same(option.pick, pick)) : !pick.suspension && allows(menu, pick));

const wayOf = (answer) => (answer.bass ? WRITTEN : NAMED);
const copyOf = ({ picks, bass }) => ({ picks: picks.map(copy), ...(bass && { bass: bass.map((n) => n && M.spelled(n.letter, n.accidental, n.octave)) }) });

// What the question has written already, in either way of answering.
const seedFor = ({ spec, picks }, way) => copyOf({ picks, bass: way === WRITTEN ? harmonyCheck.placeBass(spec, picks) : undefined });

// Whether a saved { picks, bass? } is an answer to this question.
function fits({ spec, picks }, saved) {
  const isList = (list) => Array.isArray(list) && list.length === picks.length;
  if (!saved || !isList(saved.picks)) return false;
  const { bass } = saved;
  if (bass) {
    const start = seedFor({ spec, picks }, WRITTEN).bass;
    if (!spec.figuring || !isList(bass) || !bass.every((n, i) => (start[i] ? isNote(n) && M.sameSpelling(n, start[i]) : n === null || isNote(n)))) return false;
  }
  const by = harmonyCheck.specFor(spec, saved);
  return saved.picks.every((pick, i) => (spec.given.includes(i) ? isPick(by, pick, i) && same(pick, picks[i]) : pick === null || isPick(by, pick, i)));
}

// A snapshot as { answer, other }, or null if it is not an answer to this question.
function restorable(options) {
  const { restore } = options;
  if (!fits(options, restore)) return null;
  const { other } = restore;
  return { answer: copyOf(restore), other: fits(options, other) && wayOf(other) !== wayOf(restore) ? copyOf(other) : null };
}

function create(options) {
  const { spec, onChange } = options;
  const { menu, given, slots } = spec;
  const sig = M.keySignature(options.home.key, options.home.mode);
  const saved = restorable(options);
  const first = slots.findIndex((_, i) => !given.includes(i));
  // `bass` is the learner's own, where they are writing one, and `other` what is written the other way.
  let { picks, bass: written } = saved ? saved.answer : seedFor(options, NAMED);
  let other = saved && saved.other;
  let active = first;
  let marks = null;
  let drawn = [];
  let bars = 0;
  let locked = false;
  let focusWhenDrawn = false;

  const el = document.createElement("div");
  el.className = "staff-editor chord-editor";
  const help = make("p", "staff-editor-help muted", el);
  const showWay = spec.figuring ? editorParts.choiceOfWay(el, "How to answer", WAYS, answerBy) : () => {};
  const stage = make("div", "staff-editor-stage", el);
  const surface = make("div", "chord-systems", stage);
  surface.setAttribute("role", "group");
  surface.setAttribute("aria-label", options.label || "Choosing chords");
  const controls = make("div", "staff-editor-controls", el);

  const button = (text, aria, fn) => editorParts.button(controls, text, aria, fn);
  // Over a bass, given or the learner's own, a chord is chosen by its figures.
  const isFigured = () => !!spec.figures || !!written;
  const choicesAt = (i) => (written ? harmonyCheck.figuresOver(spec, written[i]) : spec.figures[i]);
  const { textOf } = harmonyCheck;
  const figuresAt = (i) => choicesAt(i).find(({ pick }) => same(pick, picks[i]));
  const markOf = (i) => (isFigured() ? textOf(figuresAt(i)) : harmonyCheck.labelOf(picks[i], menu));
  let figuresBox;
  let nameButtons;
  let positionButtons;
  let seventhButton;
  let moves;

  function makeControls() {
    controls.innerHTML = "";
    const figured = isFigured();
    figuresBox = figured ? make("div", "figure-choices", controls) : null;
    nameButtons = figured ? [] : menu.map(({ name, degree }) => [name, button(name, `Chord ${name}, on the ${degree === 1 ? "1st" : M.ordinal(degree)} degree`, () => choose(name))]);
    positionButtons = figured ? [] : LETTERS.map((letter, inversion) => button(letter, POSITIONS[inversion], () => turn(inversion)));
    seventhButton = figured ? null : button("7", "Add or take away the 7th", toggleSeventh);
    moves = [button("◀", "Previous chord", () => step(-1)), button("▶", "Next chord", () => step(1))];
    if (written) editorParts.noteButtons(controls, nudge, bend);
    button("✕", written ? "Remove note" : "Remove chord", remove);
    help.textContent = HELP[spec.figures ? "given" : wayOf(current())];
  }

  stage.addEventListener("keydown", onKeydown);
  stage.addEventListener("click", onClick);

  // --- Choosing -----------------------------------------------------------------

  const isGiven = (i) => given.includes(i);

  function select(i) {
    if (locked || i < 0 || i >= slots.length || isGiven(i)) return;
    active = i;
    showActive();
    focusActive();
  }
  function step(by) {
    let i = active + by;
    while (isGiven(i)) i += by;
    select(i);
  }

  function changed() {
    marks = null; // they describe the answer that was checked, not this edit
    render();
    focusActive();
    if (onChange) onChange(getNotes());
  }
  function set(pick) {
    if (locked || same(pick, picks[active])) return;
    picks[active] = copy(pick);
    changed();
  }
  function remove() {
    if (!written) { set(null); return; }
    if (locked || !written[active]) return;
    written[active] = null;
    picks[active] = null;
    changed();
  }

  const isInReach = (n) => M.diatonic(n) >= M.diatonic(LOWEST) && M.diatonic(n) <= M.diatonic(HIGHEST);
  // A note keeps the figures it had, if they make a chord there too. Otherwise it has none, which is a chord
  // unless its 3rd or 5th needs a sign.
  function write(n) {
    if (locked || !isInReach(n)) return;
    const figures = picks[active] && markOf(active);
    written[active] = n;
    const choices = choicesAt(active);
    const kept = choices.find((option) => textOf(option) === figures) || choices.find((option) => !option.figures.length);
    picks[active] = kept ? copy(kept.pick) : null;
    changed();
  }
  function nudge(way) {
    const n = written[active];
    const near = n || written.slice(0, active).reverse().find(Boolean) || FIRST_NOTE;
    write(M.stepInKey(near, n ? way : 0, sig));
  }
  function bend(by) {
    if (written[active]) write(editorParts.bent(written[active], by));
  }

  function answerBy(way) {
    if (locked || way === wayOf(current())) return;
    const next = other || seedFor(options, way);
    other = isBegun(current()) ? current() : null;
    ({ picks, bass: written } = next);
    marks = null;
    makeControls();
    render();
    showActive();
    // A look at the other way is not yet an answer in it.
    if (onChange && isBegun(next)) onChange(getNotes());
  }
  const current = () => ({ picks, bass: written });
  const isBegun = (answer) => slots.some((_, i) => !isGiven(i) && (answer.picks[i] || (answer.bass && answer.bass[i])));

  const choose = (name) => set({ name, inversion: 0, seventh: false });
  function turn(inversion) {
    const pick = picks[active] && { ...picks[active], inversion };
    if (pick && allows(menu, pick)) set(pick);
  }
  function toggleSeventh() {
    const pick = picks[active];
    if (!pick || !entryIn(menu, pick.name).sevenths) return;
    const next = { ...pick, seventh: !pick.seventh };
    set(allows(menu, next) ? next : { ...next, inversion: 0 });
  }

  function onKeydown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || locked) return;
    const key = e.key.toLowerCase();
    const moving = { arrowleft: () => step(-1), arrowright: () => step(1), delete: remove, backspace: remove };
    if (isFigured()) {
      const nth = /^\d$/.test(key) && choicesAt(active)[(Number(key) + 9) % 10];
      const noting = written ? { arrowup: () => nudge(1), arrowdown: () => nudge(-1), s: () => bend(1), f: () => bend(-1), n: () => bend(0) } : {};
      const does = nth ? () => set(nth.pick) : { ...moving, ...noting }[key];
      if (does) { e.preventDefault(); does(); }
      return;
    }
    const on = menu.filter(({ degree }) => String(degree) === key).map(({ name }) => name);
    const now = picks[active] ? on.indexOf(picks[active].name) : -1;
    const act = on.length ? () => choose(on[(now + 1) % on.length])
      : LETTERS.includes(key) ? () => turn(LETTERS.indexOf(key))
        : { ...moving, s: toggleSeventh }[key];
    if (!act) return;
    e.preventDefault();
    act();
  }

  function onClick(e) {
    const system = drawn.find(({ host }) => host.contains(e.target));
    if (!system || locked) return;
    const point = editorParts.pointAt(e, system.layout);
    if (!point) return;
    const { x, y } = point;
    let nearest = system.first;
    for (let i = system.first; i <= system.last; i++) if (Math.abs(xOf(system, i) - x) < Math.abs(xOf(system, nearest) - x)) nearest = i;
    select(nearest);
    if (!written || active !== nearest || e.target.closest(".chord-slot")) return;
    const { staves } = system.layout;
    const lower = staves[1];
    if (y < editorParts.betweenStaves(staves)) return;
    const n = written[active];
    const isOnNote = n && Math.abs(lower.yForDiatonic(M.diatonic(n)) - y) / editorParts.stepSize(lower) < editorParts.pressReach(editorParts.isTouch(e));
    if (!isOnNote) write(M.noteInKey(lower.diatonicAt(y), sig));
  }

  // --- Drawing ------------------------------------------------------------------

  const bass = () => written || harmonyCheck.placeBass(spec, picks);
  const layoutOf = (perLine, printed = {}) => partLayout.underMelody({ ...options, slots }, bass(), { bars: perLine, ...printed });

  const barsThatFit = () => editorParts.barsThatFit(stage, (perLine) =>
    HEADER_PX + NOTE_PX * Math.max(...layoutOf(perLine).map(({ spec: { staves } }) => staves[0].notes.length)));

  const xOf = ({ first: from, layout }, i) => layout.staves[1].voices[0].columnX[i - from] + HEAD_HALF;
  const reasonAt = (i) => (marks && marks.slots[i]) || "";

  function slotLabel(i) {
    const over = M.spokenAccidentals(slots[i].notes.map((n) => N.noteName(n)).join(" "));
    const reason = reasonAt(i);
    const own = written && written[i] ? `bass ${M.spokenAccidentals(N.noteName(written[i]))}, ` : "";
    const chosen = !picks[i] ? (own ? "no figures" : "empty") : isFigured() ? `figured ${markOf(i)}` : markOf(i);
    return `Chord ${i + 1}, bar ${slots[i].bar + 1}, under ${over}: ${own}${chosen}${reason ? ` (${reason})` : ""}`;
  }

  function drawSlot(system, i) {
    const { layout } = system;
    const x = xOf(system, i);
    const y = editorParts.betweenStaves(layout.staves);
    const fixed = isGiven(i);
    const slot = svgEl("g", { class: `part-slot chord-slot${picks[i] ? "" : " empty"}${reasonAt(i) ? " wrong" : ""}${fixed ? " fixed" : ""}`, role: fixed ? "img" : "button", "aria-label": slotLabel(i), "data-at": i });
    const width = isFigured() ? FIGURE_BOX : BOX.width;
    slot.appendChild(svgEl("rect", { class: "part-box", x: x - width / 2, y: y - BOX.height / 2, width, height: BOX.height, rx: 5 }));
    slot.appendChild(svgEl("text", { class: "chord-mark", x, y: y + 4, "text-anchor": "middle", "aria-hidden": "true" }, picks[i] ? markOf(i) : String(i + 1)));
    if (reasonAt(i)) slot.appendChild(svgEl("text", { class: "validity-mark", x, y: y - BOX.height / 2 - 2, "text-anchor": "middle", "aria-hidden": "true" }, "✗"));
    layout.svg.appendChild(slot);
  }

  function render() {
    if (!N.isReady()) return;
    bars = barsThatFit();
    surface.innerHTML = "";
    drawn = layoutOf(bars).map(({ first: from, last, spec: system }) => {
      const host = make("div", "staff staff-system", surface);
      const layout = N.render(host, system);
      layout.svg.removeAttribute("aria-hidden");
      return { first: from, last, host, layout };
    });
    drawn.forEach((system) => { for (let i = system.first; i <= system.last; i++) drawSlot(system, i); });
    showActive();
    if (focusWhenDrawn) { focusWhenDrawn = false; focusActive(); }
  }

  const slotEl = (i) => /** @type {SVGGElement | null} */ (surface.querySelector(`.chord-slot[data-at="${i}"]`));

  // One box takes the Tab key; the arrow keys go to the others.
  function showActive() {
    surface.querySelectorAll(".chord-slot:not(.fixed)").forEach((slot) => {
      const isActive = slot === slotEl(active) && !locked;
      slot.classList.toggle("active", isActive);
      slot.setAttribute("tabindex", isActive ? "0" : "-1");
    });
    const pick = picks[active];
    const press = (b, on) => b.setAttribute("aria-pressed", String(on));
    if (figuresBox) showFigures(pick);
    showWay(wayOf(current()));
    nameButtons.forEach(([name, b]) => press(b, !!pick && pick.name === name));
    positionButtons.forEach((b, inversion) => {
      press(b, !!pick && pick.inversion === inversion);
      b.disabled = locked || !pick || !allows(menu, { ...pick, inversion });
    });
    if (seventhButton) {
      press(seventhButton, !!pick && pick.seventh);
      seventhButton.disabled = locked || !pick || !entryIn(menu, pick.name).sevenths;
    }
    const free = slots.flatMap((_, i) => (isGiven(i) ? [] : [i]));
    moves[0].disabled = locked || active === free[0];
    moves[1].disabled = locked || active === free[free.length - 1];
  }

  function showFigures(chosen) {
    figuresBox.innerHTML = "";
    const choices = choicesAt(active);
    if (written && !choices.length) {
      make("span", "muted text-small", figuresBox).textContent = written[active] ? `None of the chords offered here has ${M.spelledName(written[active])} in the bass.` : "Write a bass note to choose its figures.";
    }
    choices.forEach((option) => {
      const text = textOf(option);
      const b = editorParts.button(figuresBox, text, option.held ? `Suspension ${text}` : option.figures.length ? `Figures ${text}` : "5 3, or no figure", () => set(option.pick));
      b.setAttribute("aria-pressed", String(same(option.pick, chosen)));
      b.disabled = locked;
    });
  }

  function focusActive() {
    if (!drawn.length) { focusWhenDrawn = true; return; }
    const node = slotEl(active);
    if (node) node.focus({ preventScroll: true });
  }

  const getNotes = () => bass().filter(Boolean);
  const getModel = () => copyOf(current());
  // The names of the chords, and the figures of a bass.
  const printedAnswer = () => ({
    texts: picks.map((pick) => (pick ? harmonyCheck.labelOf({ ...pick, suspension: undefined }, menu) : "")),
    ...(isFigured() && { figures: picks.map((pick, i) => (pick ? figuresAt(i).figures : [])) }),
  });

  makeControls();
  showActive();
  if (N.isReady()) render();
  else N.load().then(render, () => { surface.textContent = options.label || ""; });

  // Lines are broken again when the space for them changes.
  const refit = () => { if (drawn.length && barsThatFit() !== bars) render(); };
  const stopRefitting = editorParts.onRoomChange(stage, refit);

  return {
    el,
    getNotes,
    getModel,
    snapshot() {
      if (!other) return getModel();
      return isBegun(current()) ? { ...getModel(), other: copyOf(other) } : copyOf(other);
    },
    restored: !!saved,
    getStaffSpec: () => ({ systems: layoutOf(bars || SHORT_LINE, printedAnswer()).map((system) => system.spec) }),
    play() {},
    takesChord: false,
    setMarks(next) {
      marks = next;
      render();
    },
    focusFirst() {
      active = first;
      showActive();
      focusActive();
    },
    reset() {
      if (locked) return;
      ({ picks, bass: written } = seedFor(options, wayOf(current())));
      active = first;
      changed();
    },
    destroy() {
      locked = true;
      refit();
      el.querySelectorAll("button").forEach((b) => { b.disabled = true; });
      el.classList.add("locked");
      showActive();
      stage.removeEventListener("keydown", onKeydown);
      stage.removeEventListener("click", onClick);
      stopRefitting();
    },
  };
}

const api = { create };

export default api;
