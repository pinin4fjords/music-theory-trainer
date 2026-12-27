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
 * takes them, and the picks at `spec.given` cannot be changed. getModel() is { picks }.
 * getStaffSpec() is { systems }, a StaffSpec for each line of music.
 * `restore` is a snapshot() to take up again, and `restored` whether it was fit to.
 */
import M from "./music.js";
import N from "./notation.js";
import harmonyCheck from "./harmony-check.js";
import partLayout from "./part-layout.js";
import editorParts from "./editor-parts.js";

const { svgEl, make } = editorParts;
const POSITIONS = ["Root position", "First inversion", "Second inversion", "Third inversion"];
const LETTERS = ["a", "b", "c", "d"];
const HEAD_HALF = 6;
const BOX = { width: 36, height: 20 };
const FIGURE_BOX = 28; // wide, as figures are shorter than numerals
// How many bars go on a line: the most whose notes have room.
const BARS = [4, 2];
const HEADER_PX = 110;
const NOTE_PX = 30;

const copy = (pick) => pick && { name: pick.name, inversion: pick.inversion, seventh: pick.seventh, ...(pick.suspension && { suspension: pick.suspension }) };
const same = (a, b) => JSON.stringify(copy(a)) === JSON.stringify(copy(b));

const entryIn = (menu, name) => menu.find((c) => c.name === name);
const allows = (menu, { name, inversion, seventh }) => {
  const entry = entryIn(menu, name);
  return !!entry && (seventh ? entry.sevenths || [] : entry.positions || [0, 1, 2]).includes(inversion);
};

// Whether a saved pick is one this question lets slot `i` have.
const isPick = ({ menu, figures }, pick, i) => !!pick && typeof pick === "object" && typeof pick.seventh === "boolean"
  && (figures ? figures[i].some((option) => same(option.pick, pick)) : !pick.suspension && allows(menu, pick));

// The picks of a snapshot, or null if it is not an answer to this question.
function restorable({ spec, picks, restore }) {
  const saved = restore && restore.picks;
  const fits = Array.isArray(saved) && saved.length === picks.length
    && saved.every((pick, i) => (spec.given.includes(i) ? isPick(spec, pick, i) && same(pick, picks[i]) : pick === null || isPick(spec, pick, i)));
  return fits ? saved : null;
}

function create(options) {
  const { spec, onChange } = options;
  const { menu, given, slots } = spec;
  const saved = restorable(options);
  const seed = () => options.picks.map(copy);
  const first = slots.findIndex((_, i) => !given.includes(i));
  let picks = saved ? saved.map(copy) : seed();
  let active = first;
  let marks = null;
  let drawn = [];
  let bars = 0;
  let locked = false;
  let focusWhenDrawn = false;

  const el = document.createElement("div");
  el.className = "staff-editor chord-editor";
  make("p", "staff-editor-help muted", el).textContent = options.spec.figures
    ? "Select a numbered box, then choose the figures for the bass note under it. Figures joined by a dash are a suspension: the first falls to the second. Keys: 1, 2, 3 and so on for the choices in turn, ← → to move."
    : "Select a numbered box, then choose its chord. Keys: 1 to 7 for the chord, A B C D for its position, S for a 7th, ← → to move.";
  const stage = make("div", "staff-editor-stage", el);
  const surface = make("div", "chord-systems", stage);
  surface.setAttribute("role", "group");
  surface.setAttribute("aria-label", options.label || "Choosing chords");
  const controls = make("div", "staff-editor-controls", el);

  const button = (text, aria, fn) => editorParts.button(controls, text, aria, fn);
  // Where the bass is given, a chord is chosen by its figures over that note.
  const figured = spec.figures || null;
  const figuresBox = figured ? make("div", "figure-choices", controls) : null;
  const { textOf } = harmonyCheck;
  const figuresAt = (i) => figured[i].find(({ pick }) => same(pick, picks[i]));
  const markOf = (i) => (figured ? textOf(figuresAt(i)) : harmonyCheck.labelOf(picks[i], menu));
  const nameButtons = figured ? [] : menu.map(({ name, degree }) => [name, button(name, `Chord ${name}, on the ${degree === 1 ? "1st" : M.ordinal(degree)} degree`, () => choose(name))]);
  const positionButtons = figured ? [] : LETTERS.map((letter, inversion) => button(letter, POSITIONS[inversion], () => turn(inversion)));
  const seventhButton = figured ? null : button("7", "Add or take away the 7th", toggleSeventh);
  const moves = [button("◀", "Previous chord", () => step(-1)), button("▶", "Next chord", () => step(1))];
  button("✕", "Remove chord", () => set(null));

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
    if (figured) {
      const nth = /^\d$/.test(key) && figured[active][(Number(key) + 9) % 10];
      if (nth) { e.preventDefault(); set(nth.pick); }
      if (nth || !["arrowleft", "arrowright", "delete", "backspace"].includes(key)) return;
    }
    const on = menu.filter(({ degree }) => String(degree) === key).map(({ name }) => name);
    const now = picks[active] ? on.indexOf(picks[active].name) : -1;
    const act = on.length ? () => choose(on[(now + 1) % on.length])
      : LETTERS.includes(key) ? () => turn(LETTERS.indexOf(key))
        : { arrowleft: () => step(-1), arrowright: () => step(1), s: toggleSeventh, delete: () => set(null), backspace: () => set(null) }[key];
    if (!act) return;
    e.preventDefault();
    act();
  }

  function onClick(e) {
    const system = drawn.find(({ host }) => host.contains(e.target));
    if (!system || locked) return;
    const box = system.layout.svg.getBoundingClientRect();
    if (!box.width) return;
    const x = (e.clientX - box.left) * (system.layout.width / box.width);
    let nearest = system.first;
    for (let i = system.first; i <= system.last; i++) if (Math.abs(xOf(system, i) - x) < Math.abs(xOf(system, nearest) - x)) nearest = i;
    select(nearest);
  }

  // --- Drawing ------------------------------------------------------------------

  const bass = () => harmonyCheck.placeBass(spec, picks);
  const layoutOf = (perLine, texts = []) => partLayout.underMelody({ ...options, slots }, bass(), { bars: perLine, texts });

  function barsThatFit() {
    const width = stage.clientWidth;
    if (!width) return BARS[0]; // not on the page yet
    const most = (perLine) => Math.max(...layoutOf(perLine).map(({ spec: { staves } }) => staves[0].notes.length));
    return BARS.find((perLine) => most(perLine) * NOTE_PX + HEADER_PX <= width) || BARS[BARS.length - 1];
  }

  const xOf = ({ first: from, layout }, i) => layout.staves[1].voices[0].columnX[i - from] + HEAD_HALF;
  const reasonAt = (i) => (marks && marks.slots[i]) || "";

  function slotLabel(i) {
    const over = M.spokenAccidentals(slots[i].notes.map((n) => N.noteName(n)).join(" "));
    const reason = reasonAt(i);
    return `Chord ${i + 1}, bar ${slots[i].bar + 1}, under ${over}: ${picks[i] ? (figured ? `figured ${markOf(i)}` : markOf(i)) : "empty"}${reason ? ` (${reason})` : ""}`;
  }

  function drawSlot(system, i) {
    const { layout } = system;
    const x = xOf(system, i);
    const y = editorParts.betweenStaves(layout.staves);
    const fixed = isGiven(i);
    const slot = svgEl("g", { class: `part-slot chord-slot${picks[i] ? "" : " empty"}${reasonAt(i) ? " wrong" : ""}${fixed ? " fixed" : ""}`, role: fixed ? "img" : "button", "aria-label": slotLabel(i), "data-at": i });
    const width = figured ? FIGURE_BOX : BOX.width;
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
    if (figured) showFigures(pick);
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
    figured[active].forEach((option) => {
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
  const getModel = () => ({ picks: picks.map(copy) });

  showActive();
  if (N.isReady()) render();
  else N.load().then(render, () => { surface.textContent = options.label || ""; });

  // Lines are broken again when the space for them changes.
  const refit = () => { if (drawn.length && barsThatFit() !== bars) render(); };
  const resize = typeof ResizeObserver === "function" ? new ResizeObserver(refit) : null;
  if (resize) resize.observe(stage);

  return {
    el,
    getNotes,
    getModel,
    snapshot: getModel,
    restored: !!saved,
    getStaffSpec: () => ({ systems: layoutOf(bars || BARS[1], picks.map((pick) => (pick ? harmonyCheck.labelOf({ ...pick, suspension: undefined }, menu) : ""))).map((system) => system.spec) }),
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
      picks = seed();
      active = first;
      changed();
    },
    destroy() {
      locked = true;
      refit();
      controls.querySelectorAll("button").forEach((b) => { b.disabled = true; });
      el.classList.add("locked");
      showActive();
      stage.removeEventListener("keydown", onKeydown);
      stage.removeEventListener("click", onClick);
      if (resize) resize.disconnect();
    },
  };
}

const api = { create };

export default api;
