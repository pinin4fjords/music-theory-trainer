/* part-editor.js - writing chords in four parts on two staves.
 *
 * The learner fills in the tenor, alto and soprano of each chord over a given bass. One
 * part of one chord is selected at a time, ringed on the stave; where nothing is written
 * yet the part's initial stands in a dashed box.
 *   - click or tap       a note or box selects it. Anywhere else in a chord writes there:
 *                        the selected part, or if that has its note, one still empty on
 *                        the same stave. Two notes tapped on the treble stave go to the
 *                        soprano and alto by height, whichever came first
 *   - Up / Down          move the note a line or space, or write one in an empty part
 *   - Left / Right       the same part in the chord before or after
 *   - Shift+Up / Down    the part above or below in the same chord
 *   - S / F / N          sharpen, flatten, make natural
 *   - Delete             take the note away
 * Buttons under the stave do the same, with S, A and T to choose the part. A note takes the key signature's sharp or flat.
 *
 * It has the parts of staff-editor.js's interface that ui/quiz/build.js uses.
 *
 * Default export: the module's API object.
 *   create({ home, chords, given, lengths, extra?, onChange?, label?, restore? }) ->
 *     { el, getNotes, getModel, snapshot, restored, getStaffSpec, setMarks, play, takesChord,
 *       focusFirst, reset, destroy }
 * `chords` are the notes at the start, from the bass up, null for an empty part. The bass
 * and the first `given` chords cannot be changed. `home` is { key, mode }, and `lengths`
 * and `extra` are as part-layout.js inVoices() takes them. getModel() is { chords }.
 * `restore` is a snapshot() to take up again, and `restored` whether it was fit to.
 */
import M from "./music.js";
import N from "./notation.js";
import VL from "./voice-leading.js";
import partLayout from "./part-layout.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const [BASS, TENOR, ALTO, SOPRANO] = [0, 1, 2, 3];
const WRITTEN = [SOPRANO, ALTO, TENOR];
// Where each part is drawn: its stave, and its voice there.
const DRAWN = { [BASS]: [1, 1], [TENOR]: [1, 0], [ALTO]: [0, 1], [SOPRANO]: [0, 0] };
// Where an empty part's box sits, clear of its neighbour, and the note Up or Down writes first.
const BOX = { [TENOR]: M.spelled("D", 0, 4), [ALTO]: M.spelled("C", 0, 4), [SOPRANO]: M.spelled("A", 0, 5) };
const FIRST_NOTE = { [TENOR]: M.spelled("B", 0, 3), [ALTO]: M.spelled("F", 0, 4), [SOPRANO]: M.spelled("C", 0, 5) };
// How far past a voice's range a note may be written, in steps, so that the range is a
// rule to learn and not a wall.
const LEEWAY = 3;
const PRESS_REACH = { touch: 1.5, mouse: 0.75 };
const HEAD_HALF = 6;

const label = (part) => M.capitalise(VL.PARTS[part].name);
const copy = (n) => n && M.spelled(n.letter, n.accidental, n.octave);

function svgEl(name, attributes, text) {
  const node = document.createElementNS(SVG_NS, name);
  Object.entries(attributes).forEach(([k, v]) => node.setAttribute(k, String(v)));
  if (text) node.textContent = text;
  return node;
}

const isNote = (n) => !!n && M.LETTERS.includes(n.letter) && Number.isInteger(n.accidental) && Math.abs(n.accidental) <= 2 && Number.isInteger(n.octave);

// The chords of a snapshot, or null if it is not an answer to this question.
function restorable({ chords, given = 0, restore }) {
  const saved = restore && restore.chords;
  const isGiven = (at, part) => part === BASS || at < given;
  const fits = Array.isArray(saved) && saved.length === chords.length && saved.every((notes, at) => Array.isArray(notes) && notes.length === chords[at].length
    && notes.every((n, part) => (isGiven(at, part) ? isNote(n) && M.sameSpelling(n, chords[at][part]) : n === null || isNote(n))));
  return fits ? saved : null;
}

function create(options) {
  const { home, given = 0, lengths, extra, onChange } = options;
  const sig = M.keySignature(home.key, home.mode);
  const seed = () => options.chords.map((notes) => notes.map(copy));
  const saved = restorable(options);
  let chords = saved ? saved.map((notes) => notes.map(copy)) : seed();
  let active = { at: given, part: SOPRANO };
  let marks = null;
  let layout = null;
  let locked = false;
  let focusWhenDrawn = false;
  let coarse = typeof globalThis.matchMedia === "function" && globalThis.matchMedia("(pointer: coarse)").matches;

  const make = (tag, className, parent) => {
    const node = document.createElement(tag);
    node.className = className;
    parent.appendChild(node);
    return node;
  };
  const el = document.createElement("div");
  el.className = "staff-editor part-editor";
  const help = make("p", "staff-editor-help muted", el);
  const stage = make("div", "staff-editor-stage staff-wrap", el);
  const surface = make("div", "staff", stage);
  surface.setAttribute("role", "group");
  surface.setAttribute("aria-label", options.label || "Four-part writing");
  const controls = make("div", "staff-editor-controls", el);

  const helpText = () => (coarse
    ? "Tap in a chord to write the ringed part. Tap a note or a letter to select it, then ▲ ▼ move it and ♯ ♮ ♭ change its sign."
    : "Click in a chord to write the ringed part, or use ↑ ↓. ← → move between chords, Shift+↑ ↓ between parts. S sharpens, F flattens, N makes natural, Delete removes.");
  help.textContent = helpText();

  function button(content, aria, fn) {
    const b = make("button", "staff-editor-btn", controls);
    b.setAttribute("type", "button");
    b.innerHTML = content;
    b.setAttribute("aria-label", aria);
    b.addEventListener("click", fn);
    return b;
  }
  const partButtons = WRITTEN.map((part) => [part, button(label(part)[0], `Write the ${VL.PARTS[part].name}`, () => select(active.at, part))]);
  button("◀", "Previous chord", () => select(active.at - 1, active.part));
  button("▶", "Next chord", () => select(active.at + 1, active.part));
  button("▲", "Move up a line or space", () => nudge(1));
  button("▼", "Move down a line or space", () => nudge(-1));
  button(N.glyph("sharp", { fallback: "♯" }), "Sharpen", () => bend(1));
  button(N.glyph("natural", { fallback: "♮" }), "Natural", () => bend(0));
  button(N.glyph("flat", { fallback: "♭" }), "Flatten", () => bend(-1));
  button("✕", "Remove note", remove);

  stage.addEventListener("keydown", onKeydown);
  stage.addEventListener("click", onClick);
  stage.addEventListener("pointerdown", onPointerDown);

  function onPointerDown(e) {
    const touch = e.pointerType === "touch" || e.pointerType === "pen";
    if (touch === coarse) return;
    coarse = touch;
    help.textContent = helpText();
  }

  const note = () => chords[active.at][active.part];

  function select(at, part) {
    if (locked || at < given || at >= chords.length || !WRITTEN.includes(part)) return;
    active = { at, part };
    showActive();
    focusActive();
  }

  function fits(d, part) {
    const { low, high } = VL.PARTS[part];
    return d >= M.diatonic(low) - LEEWAY && d <= M.diatonic(high) + LEEWAY;
  }

  function write(n) {
    if (locked || !fits(M.diatonic(n), active.part)) return;
    chords[active.at][active.part] = n;
    changed();
  }

  function changed() {
    marks = null; // they describe the answer that was checked, not this edit
    render();
    focusActive();
    if (onChange) onChange(getNotes());
  }

  function nudge(way) {
    const n = note();
    write(M.noteInKey(M.diatonic(n || FIRST_NOTE[active.part]) + (n ? way : 0), sig));
  }

  function bend(by) {
    const n = note();
    if (n) write(M.spelled(n.letter, by ? Math.max(-2, Math.min(2, n.accidental + by)) : 0, n.octave));
  }

  function remove() {
    if (locked || !note()) return;
    chords[active.at][active.part] = null;
    changed();
  }

  function onKeydown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || locked) return;
    const vertical = { ArrowUp: 1, ArrowDown: -1 }[e.key];
    const across = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    const act = vertical ? () => (e.shiftKey ? select(active.at, active.part + vertical) : nudge(vertical))
      : across ? () => select(active.at + across, active.part)
        : { s: () => bend(1), f: () => bend(-1), n: () => bend(0), delete: remove, backspace: remove }[e.key.toLowerCase()];
    if (!act) return;
    e.preventDefault();
    act();
  }

  // The two parts on a stave are drawn side by side where their notes would collide.
  const xOf = (at, part = SOPRANO) => layout.staves[DRAWN[part][0]].voices[DRAWN[part][1]].columnX[at] + HEAD_HALF;
  const yOf = (part, n) => layout.staves[DRAWN[part][0]].yForDiatonic(M.diatonic(n));
  const slotY = (at, part) => yOf(part, chords[at][part] || BOX[part]);

  function onClick(e) {
    if (!layout || locked) return;
    const box = layout.svg.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const x = (e.clientX - box.left) * (layout.width / box.width);
    const y = (e.clientY - box.top) * (layout.height / box.height);
    const nearest = (list, distance) => list.reduce((a, b) => (distance(b) < distance(a) ? b : a));
    const at = nearest(chords.map((_, i) => i), (i) => Math.abs(xOf(i) - x));
    if (at < given) return;
    const step = layout.staves[0].yForDiatonic(0) - layout.staves[0].yForDiatonic(1);
    const gap = (part) => Math.abs(slotY(at, part) - y) / step;
    const hit = nearest(WRITTEN, gap);
    if (gap(hit) < (coarse ? PRESS_REACH.touch : PRESS_REACH.mouse) + (chords[at][hit] ? 0 : 1)) {
      select(at, hit);
      return;
    }
    const [upper, lower] = layout.staves;
    const between = (upper.yForDiatonic(N.topLine("treble") - 8) + lower.topY) / 2;
    const onStave = y < between ? [SOPRANO, ALTO] : [TENOR];
    const free = onStave.filter((p) => !chords[at][p]);
    const wanted = onStave.includes(active.part) ? active.part : onStave[0];
    const part = chords[at][wanted] && free.length ? free[0] : wanted;
    const n = M.noteInKey((y < between ? upper : lower).diatonicAt(y), sig);
    const isNew = !chords[at][part];
    active = { at, part };
    if (!fits(M.diatonic(n), part)) { focusActive(); return; }
    chords[at][part] = n;
    const [top, inner] = [chords[at][SOPRANO], chords[at][ALTO]];
    if (part !== TENOR && isNew && top && inner && M.diatonic(inner) > M.diatonic(top)) {
      [chords[at][SOPRANO], chords[at][ALTO]] = [inner, top];
      active = { at, part: part === ALTO ? SOPRANO : ALTO };
    }
    changed();
  }

  // --- Piano ------------------------------------------------------------------

  // A piano gives no spelling: a note of the key if there is one, else a natural or sharp.
  function spell(midi, part) {
    const { low, high } = VL.PARTS[part];
    let pitch = midi;
    while (pitch < M.spelledToMidi(low)) pitch += 12;
    while (pitch > M.spelledToMidi(high)) pitch -= 12;
    const names = M.spellingsOf(pitch);
    return names.find((n) => M.inKeySignature(sig, n)) || names.find((n) => n.accidental === 0) || names.find((n) => n.accidental === 1);
  }

  // Notes struck together go to neighbouring parts by height, the selected part among them,
  // and then the next empty part is selected.
  function play(midis) {
    if (locked || !midis.length) return;
    const played = [...new Set(midis)].sort((a, b) => b - a).slice(0, WRITTEN.length);
    const from = Math.min(WRITTEN.indexOf(active.part), WRITTEN.length - played.length);
    played.forEach((midi, i) => { chords[active.at][WRITTEN[from + i]] = spell(midi, WRITTEN[from + i]); });
    active = nextEmpty() || active;
    changed();
  }

  // The next part with nothing in it, from the selected one on.
  function nextEmpty() {
    const slots = chords.flatMap((_, at) => (at < given ? [] : WRITTEN.map((part) => ({ at, part }))));
    const here = slots.findIndex((s) => s.at === active.at && s.part === active.part);
    return slots.slice(here).concat(slots.slice(0, here)).find((s) => !chords[s.at][s.part]);
  }

  // --- Drawing ------------------------------------------------------------------

  const staffSpec = () => partLayout.inVoices(home, chords, lengths, extra);
  const reasonAt = (at, part) => (marks && marks.parts[`${at}-${part}`]) || "";
  const heads = (at, part) => {
    const [stave, voice] = DRAWN[part];
    return layout.staves[stave].voices[voice].heads[at];
  };

  function slotLabel(at, part) {
    const n = chords[at][part];
    const reason = reasonAt(at, part);
    return `${label(part)}, chord ${at + 1}: ${n ? M.spokenAccidentals(N.noteName(n)) : "empty"}${reason ? ` (${reason})` : ""}`;
  }

  function drawSlot(at, part) {
    const [x, y] = [xOf(at, part), slotY(at, part)];
    const slot = svgEl("g", { class: `part-slot${chords[at][part] ? "" : " empty"}`, role: "button", "aria-label": slotLabel(at, part), "data-at": at, "data-part": part });
    slot.appendChild(svgEl("rect", { class: "part-box", x: x - 10, y: y - 9, width: 20, height: 18, rx: 5 }));
    if (!chords[at][part]) slot.appendChild(svgEl("text", { class: "part-mark", x, y: y + 4, "text-anchor": "middle", "aria-hidden": "true" }, label(part)[0]));
    layout.svg.appendChild(slot);
  }

  function drawMarks() {
    marks.links.forEach(([at, part]) => {
      const [from, to] = [chords[at][part], chords[at + 1][part]];
      layout.svg.appendChild(svgEl("line", { class: "part-link", x1: xOf(at, part) + 9, y1: yOf(part, from), x2: xOf(at + 1, part) - 9, y2: yOf(part, to), "aria-hidden": "true" }));
    });
    Object.keys(marks.parts).forEach((k) => {
      const [at, part] = k.split("-").map(Number);
      heads(at, part).forEach((head) => head && head.classList.add("part-wrong"));
      layout.svg.appendChild(svgEl("text", { class: "validity-mark", x: xOf(at, part) + 10, y: slotY(at, part) + 4, "aria-hidden": "true" }, "✗"));
    });
  }

  function render() {
    if (!N.isReady()) return;
    layout = N.render(surface, staffSpec());
    layout.svg.removeAttribute("aria-hidden");
    chords.forEach((_, at) => WRITTEN.concat(BASS).forEach((part) => {
      if (at >= given && part !== BASS) drawSlot(at, part);
      else heads(at, part).forEach((head) => head && head.closest(".vf-stavenote").classList.add("fixed-note"));
    }));
    if (marks) drawMarks();
    showActive();
    if (focusWhenDrawn) { focusWhenDrawn = false; focusActive(); }
  }

  const slotEl = ({ at, part }) => /** @type {SVGGElement | null} */ (surface.querySelector(`.part-slot[data-at="${at}"][data-part="${part}"]`));

  // One slot takes the Tab key; the arrow keys go to the others.
  function showActive() {
    surface.querySelectorAll(".part-slot").forEach((slot) => {
      const isActive = slot === slotEl(active);
      slot.classList.toggle("active", isActive && !locked);
      slot.setAttribute("tabindex", isActive && !locked ? "0" : "-1");
    });
    partButtons.forEach(([part, b]) => b.setAttribute("aria-pressed", String(part === active.part)));
  }

  function focusActive() {
    if (!layout) { focusWhenDrawn = true; return; }
    const node = slotEl(active);
    if (node) node.focus({ preventScroll: true });
  }

  const getNotes = () => chords.flat().filter(Boolean).map(copy);
  const getModel = () => ({ chords: chords.map((notes) => notes.map(copy)) });

  showActive();
  if (N.isReady()) render();
  else N.load().then(render, () => { surface.textContent = options.label || ""; });

  return {
    el,
    getNotes,
    getModel,
    snapshot: getModel,
    restored: !!saved,
    getStaffSpec: staffSpec,
    play,
    takesChord: false,
    setMarks(next) {
      marks = next;
      render();
    },
    focusFirst() {
      active = { at: given, part: SOPRANO };
      showActive();
      focusActive();
    },
    reset() {
      if (locked) return;
      chords = seed();
      active = { at: given, part: SOPRANO };
      changed();
    },
    destroy() {
      locked = true;
      controls.querySelectorAll("button").forEach((b) => { b.disabled = true; });
      el.classList.add("locked");
      showActive();
      stage.removeEventListener("keydown", onKeydown);
      stage.removeEventListener("click", onClick);
      stage.removeEventListener("pointerdown", onPointerDown);
    },
  };
}

const api = { create };

export default api;
