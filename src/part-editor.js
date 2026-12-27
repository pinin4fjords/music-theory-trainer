/* part-editor.js - writing chords in four parts on two staves, for voices or for keyboard.
 *
 * The learner fills in the three upper parts of each chord over a given bass: tenor, alto and
 * soprano, or the lower, middle and top notes of a keyboard player's right hand. One
 * part of one chord is selected at a time, ringed on the stave; where nothing is written
 * yet the part's initial stands in a dashed box.
 *   - click or tap       a note or box selects it. Anywhere else in a chord writes there:
 *                        the selected part, or if that has its note, one still empty on
 *                        the same stave. Notes tapped on one stave go to its parts
 *                        by height, whichever came first
 *   - Up / Down          move the note a line or space, or write one in an empty part
 *   - Left / Right       the same part in the chord before or after
 *   - Shift+Up / Down    the part above or below in the same chord
 *   - S / F / N          sharpen, flatten, make natural
 *   - Delete             take the note away
 * Buttons under the stave do the same, with a letter to choose each part. A note takes the key signature's sharp or flat.
 *
 * It has the parts of staff-editor.js's interface that ui/quiz/build.js uses.
 *
 * Default export: the module's API object.
 *   create({ home, chords, given, lengths, extra?, styles?, onChange?, label?, restore? }) ->
 *     { el, getNotes, getModel, snapshot, restored, getStaffSpec, setMarks, play, takesChord,
 *       focusFirst, reset, destroy }
 * `chords` are the notes at the start, from the bass up, null for an empty part. The bass
 * and the first `given` chords cannot be changed. `home` is { key, mode }, and `lengths`
 * and `extra` are as part-layout.js inVoices() takes them. `styles` lists what the chords may be
 * written for (voice-leading.js STYLES), "voices" if it is left out. Where there are two, buttons above
 * the stave choose, and what is written for each is kept. getModel() is { chords, style }, and snapshot()
 * has what is written for the other in `others` too.
 * getStaffSpec() is { systems }, a StaffSpec for each line of music.
 * `restore` is a snapshot() to take up again, and `restored` whether it was fit to.
 */
import M from "./music.js";
import N from "./notation.js";
import VL from "./voice-leading.js";
import partLayout from "./part-layout.js";
import editorParts from "./editor-parts.js";

const { svgEl, make } = editorParts;
const [BASS, TENOR, ALTO, SOPRANO] = [0, 1, 2, 3];
const WRITTEN = [SOPRANO, ALTO, TENOR];
const UPPER_STAVE = 0;
const LOWER_STAVE = 1;
// For each style, its button, where an empty part's box sits, clear of its neighbours, and the
// note Up or Down writes first.
const byPart = (tenor, alto, soprano) => ({ [TENOR]: M.spelled(...tenor), [ALTO]: M.spelled(...alto), [SOPRANO]: M.spelled(...soprano) });
const STYLES = {
  voices: { title: "Voices", box: byPart(["D", 0, 4], ["C", 0, 4], ["A", 0, 5]), firstNote: byPart(["B", 0, 3], ["F", 0, 4], ["C", 0, 5]) },
  keyboard: { title: "Keyboard", box: byPart(["E", 0, 4], ["C", 0, 5], ["A", 0, 5]), firstNote: byPart(["E", 0, 4], ["G", 0, 4], ["C", 0, 5]) },
};
// How far past a voice's range a note may be written, in steps, so that the range is a
// rule to learn and not a wall.
const LEEWAY = 3;
const HEAD_HALF = 6;
// The width a line of music needs: its clefs and signatures, and each chord.
const HEADER_PX = 130;
const CHORD_PX = 46;
// The parts of each stave, the highest first, and where each part is drawn: its stave, its voice there,
// and the parts it shares that voice with.
const PLACES = Object.fromEntries(Object.entries(partLayout.VOICES).map(([style, staves]) => [style,
  Object.fromEntries(staves.flatMap((voices, stave) => voices.flatMap((sharing, voice) => sharing.map((part) => [part, { stave, voice, sharing }]))))]));

const DEFAULT_STYLES = ["voices"];
const copy = (n) => n && M.spelled(n.letter, n.accidental, n.octave);

const isNote = (n) => !!n && M.LETTERS.includes(n.letter) && Number.isInteger(n.accidental) && Math.abs(n.accidental) <= 2 && Number.isInteger(n.octave);

// A snapshot as { chords, style, others }, or null if it is not an answer to this question. `others` has the
// chords written for each style that was not showing.
function restorable({ chords, given = 0, restore, styles = DEFAULT_STYLES }) {
  const isGiven = (at, part) => part === BASS || at < given;
  const fits = (saved) => Array.isArray(saved) && saved.length === chords.length && saved.every((notes, at) => Array.isArray(notes) && notes.length === chords[at].length
    && notes.every((n, part) => (isGiven(at, part) ? isNote(n) && M.sameSpelling(n, chords[at][part]) : n === null || isNote(n))));
  const style = (restore && restore.style) || styles[0];
  if (!restore || !fits(restore.chords) || !styles.includes(style)) return null;
  return { chords: restore.chords, style, others: Object.fromEntries(Object.entries(restore.others || {}).filter(([s, list]) => styles.includes(s) && fits(list))) };
}

function create(options) {
  const { home, given = 0, lengths, extra, onChange, styles = DEFAULT_STYLES } = options;
  const sig = M.keySignature(home.key, home.mode);
  const seed = () => options.chords.map((notes) => notes.map(copy));
  const saved = restorable(options);
  let chords = saved ? saved.chords.map((notes) => notes.map(copy)) : seed();
  let style = saved ? saved.style : styles[0];
  // What is written for each style that is not showing.
  const kept = saved ? { ...saved.others } : {};
  let active = { at: given, part: SOPRANO };
  let marks = null;
  let drawn = []; // each line of music, as { first, last, host, layout }
  let bars = 0;
  let locked = false;
  let focusWhenDrawn = false;
  let coarse = editorParts.prefersTouch();

  const el = document.createElement("div");
  el.className = "staff-editor part-editor";
  const help = make("p", "staff-editor-help muted", el);
  const styleBox = styles.length > 1 ? make("div", "score-editor-parts part-styles", el) : null;
  const stage = make("div", "staff-editor-stage staff-wrap", el);
  const surface = make("div", "part-systems", stage);
  surface.setAttribute("role", "group");
  surface.setAttribute("aria-label", options.label || "Four-part writing");
  const controls = make("div", "staff-editor-controls", el);

  const helpText = () => (coarse
    ? "Tap in a chord to write the ringed part. Tap a note or a letter to select it, then ▲ ▼ move it and ♯ ♮ ♭ change its sign."
    : "Click in a chord to write the ringed part, or use ↑ ↓. ← → move between chords, Shift+↑ ↓ between parts. S sharpens, F flattens, N makes natural, Delete removes.");
  help.textContent = helpText();

  const button = (content, aria, fn) => editorParts.button(controls, content, aria, fn);
  const styleButtons = styleBox ? styles.map((s) => [s, editorParts.button(styleBox, STYLES[s].title, `Write for ${s}`, () => writeFor(s))]) : [];
  if (styleBox) {
    styleBox.setAttribute("role", "group");
    styleBox.setAttribute("aria-label", "What to write for");
  }
  const rangeOf = (part) => VL.STYLES[style].parts[part];
  const label = (part) => M.capitalise(rangeOf(part).name);
  const partButtons = WRITTEN.map((part) => [part, button("", "", () => select(active.at, part))]);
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
    const touch = editorParts.isTouch(e);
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

  function writeFor(next) {
    if (locked || next === style) return;
    kept[style] = chords;
    chords = (kept[next] || seed()).map((notes) => notes.map(copy));
    delete kept[next];
    style = next;
    redraw();
    // A look at the other layout is not yet an answer in it.
    if (onChange && isBegun(chords)) onChange(getNotes());
  }
  const isBegun = (list) => list.some((notes, at) => at >= given && WRITTEN.some((part) => notes[part]));

  function fits(d, part) {
    const { low, high } = rangeOf(part);
    return d >= M.diatonic(low) - LEEWAY && d <= M.diatonic(high) + LEEWAY;
  }

  function write(n) {
    if (locked || !fits(M.diatonic(n), active.part)) return;
    chords[active.at][active.part] = n;
    changed();
  }

  function redraw() {
    marks = null; // they describe the answer that was checked, not this edit
    render();
  }

  function changed() {
    redraw();
    focusActive();
    if (onChange) onChange(getNotes());
  }

  function nudge(way) {
    const n = note();
    write(M.noteInKey(M.diatonic(n || STYLES[style].firstNote[active.part]) + (n ? way : 0), sig));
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

  const placeOf = (part) => PLACES[style][part];
  const partsOn = (stave) => WRITTEN.filter((p) => placeOf(p).stave === stave);
  const systemOf = (at) => drawn.find(({ first, last }) => first <= at && at <= last);
  // Voices on one stave are drawn side by side where their notes would collide.
  function xOf(at, part = SOPRANO) {
    const { stave, voice } = placeOf(part);
    const { first, layout } = systemOf(at);
    return layout.staves[stave].voices[voice].columnX[at - first] + HEAD_HALF;
  }
  const yOf = (at, part, n) => systemOf(at).layout.staves[placeOf(part).stave].yForDiatonic(M.diatonic(n));
  const slotY = (at, part) => yOf(at, part, chords[at][part] || STYLES[style].box[part]);

  // Gives the notes that some of a chord's parts have to those parts by height.
  function putInOrder(at, parts) {
    const filled = parts.filter((p) => chords[at][p]);
    const byHeight = filled.map((p) => chords[at][p]).sort((a, b) => M.diatonic(b) - M.diatonic(a));
    filled.forEach((p, i) => { chords[at][p] = byHeight[i]; });
  }

  function onClick(e) {
    const system = drawn.find(({ host }) => host.contains(e.target));
    if (!system || locked) return;
    const { layout } = system;
    const point = editorParts.pointAt(e, layout);
    if (!point) return;
    const { x, y } = point;
    const nearest = (list, distance) => list.reduce((a, b) => (distance(b) < distance(a) ? b : a));
    const inSystem = chords.flatMap((_, i) => (i >= system.first && i <= system.last ? [i] : []));
    const at = nearest(inSystem, (i) => Math.abs(xOf(i) - x));
    if (at < given) return;
    const step = layout.staves[0].yForDiatonic(0) - layout.staves[0].yForDiatonic(1);
    const gap = (part) => Math.abs(slotY(at, part) - y) / step;
    const hit = nearest(WRITTEN, gap);
    if (gap(hit) < editorParts.pressReach(coarse) + (chords[at][hit] ? 0 : 1)) {
      select(at, hit);
      return;
    }
    const [upper, lower] = layout.staves;
    const isUpper = y < editorParts.betweenStaves(layout.staves);
    const onStave = partsOn(isUpper ? UPPER_STAVE : LOWER_STAVE);
    if (!onStave.length) return;
    const free = onStave.filter((p) => !chords[at][p]);
    const wanted = onStave.includes(active.part) ? active.part : onStave[0];
    const part = chords[at][wanted] && free.length ? free[0] : wanted;
    const n = M.noteInKey((isUpper ? upper : lower).diatonicAt(y), sig);
    const isNew = !chords[at][part];
    active = { at, part };
    if (!fits(M.diatonic(n), part)) { focusActive(); return; }
    chords[at][part] = n;
    if (isNew) {
      putInOrder(at, onStave);
      active = { at, part: onStave.find((p) => chords[at][p] === n) };
    }
    changed();
  }

  // --- Piano ------------------------------------------------------------------

  // A piano gives no spelling: a note of the key if there is one, else a natural or sharp.
  function spell(midi, part) {
    const { low, high } = rangeOf(part);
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
    // Moved by octaves into reach, the notes of one hand may have changed places.
    if (style === "keyboard") putInOrder(active.at, WRITTEN);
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

  const systemsOf = (perLine) => partLayout.inSystems(home, chords, lengths, { ...extra, style }, perLine);
  const barlines = (extra && extra.barlines) || [];
  const barsThatFit = () => editorParts.barsThatFit(stage, (perLine) =>
    HEADER_PX + CHORD_PX * Math.max(...systemsOf(perLine).map(({ first, last }) => last - first + 1)));
  const reasonAt = (at, part) => (marks && marks.parts[`${at}-${part}`]) || "";
  function headOf(at, part) {
    const { stave, voice, sharing } = placeOf(part);
    const { first, layout } = systemOf(at);
    const nth = partLayout.together(chords[at], sharing).findIndex(([p]) => p === part);
    return layout.staves[stave].voices[voice].heads[at - first][nth];
  }

  function slotLabel(at, part) {
    const n = chords[at][part];
    const reason = reasonAt(at, part);
    return `${label(part)}, chord ${at + 1}${barlines.length ? ` (bar ${partLayout.barOf(barlines, at)})` : ""}: ${n ? M.spokenAccidentals(N.noteName(n)) : "empty"}${reason ? ` (${reason})` : ""}`;
  }

  function drawSlot(at, part) {
    const [x, y] = [xOf(at, part), slotY(at, part)];
    const slot = svgEl("g", { class: `part-slot${chords[at][part] ? "" : " empty"}`, role: "button", "aria-label": slotLabel(at, part), "data-at": at, "data-part": part });
    slot.appendChild(svgEl("rect", { class: "part-box", x: x - 10, y: y - 9, width: 20, height: 18, rx: 5 }));
    if (!chords[at][part]) slot.appendChild(svgEl("text", { class: "part-mark", x, y: y + 4, "text-anchor": "middle", "aria-hidden": "true" }, label(part)[0]));
    systemOf(at).layout.svg.appendChild(slot);
  }

  function drawMarks() {
    marks.links.forEach(([at, part]) => {
      const [from, to] = [chords[at][part], chords[at + 1][part]];
      const { last, layout } = systemOf(at);
      if (at === last) return; // the next chord is on another line
      layout.svg.appendChild(svgEl("line", { class: "part-link", x1: xOf(at, part) + 9, y1: yOf(at, part, from), x2: xOf(at + 1, part) - 9, y2: yOf(at, part, to), "aria-hidden": "true" }));
    });
    Object.keys(marks.parts).forEach((k) => {
      const [at, part] = k.split("-").map(Number);
      const head = headOf(at, part);
      if (head) head.classList.add("part-wrong");
      systemOf(at).layout.svg.appendChild(svgEl("text", { class: "validity-mark", x: xOf(at, part) + 10, y: slotY(at, part) + 4, "aria-hidden": "true" }, "✗"));
    });
  }

  function render() {
    if (!N.isReady()) return;
    bars = barsThatFit();
    surface.innerHTML = "";
    drawn = systemsOf(bars).map(({ first, last, spec }) => {
      const host = make("div", "staff", surface);
      const layout = N.render(host, spec);
      layout.svg.removeAttribute("aria-hidden");
      return { first, last, host, layout };
    });
    chords.forEach((_, at) => WRITTEN.concat(BASS).forEach((part) => {
      if (at >= given && part !== BASS) drawSlot(at, part);
      else if (headOf(at, part)) headOf(at, part).closest(".vf-stavenote").classList.add("fixed-note");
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
    partButtons.forEach(([part, b]) => {
      b.textContent = label(part)[0];
      b.setAttribute("aria-label", `Write the ${rangeOf(part).name}`);
      b.setAttribute("aria-pressed", String(part === active.part));
    });
    styleButtons.forEach(([s, b]) => b.setAttribute("aria-pressed", String(s === style)));
  }

  function focusActive() {
    if (!drawn.length) { focusWhenDrawn = true; return; }
    const node = slotEl(active);
    if (node) node.focus({ preventScroll: true });
  }

  const getNotes = () => chords.flat().filter(Boolean).map(copy);
  const getModel = () => ({ chords: chords.map((notes) => notes.map(copy)), style });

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
    snapshot: () => ({ ...getModel(), ...(Object.values(kept).some(isBegun) && { others: kept }) }),
    restored: !!saved,
    getStaffSpec: () => ({ systems: systemsOf(partLayout.barsPerLine(barlines)).map(({ spec }) => spec) }),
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
      refit();
      stopRefitting();
      el.querySelectorAll("button").forEach((b) => { b.disabled = true; });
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
