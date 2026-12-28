/* ui/card-pictures.js - the drawing of its own idea on each Explainers & labs
 * and Playground card.
 *
 * Each is decorative, as the card's title and blurb say the same in words.
 * Distances that stand for pitch are drawn to scale. Music signs come from the
 * Bravura font, which notation.js loads for anything marked .music-glyph.
 *
 * Default export: the module's API object.
 *   html(id) -> the picture for a card, as an HTML string
 *   ids()    -> every id with a picture
 */
import music from "../music.js";
import notation from "../notation.js";

const WIDTH = 240, HEIGHT = 80;
const round = (n) => Math.round(n * 100) / 100;
const times = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join("");

// Classes: cp-line for the setting, cp-key for the idea, cp-ink for other marks.
const line = (x1, y1, x2, y2, cls = "cp-line") => `<line class="${cls}" x1="${round(x1)}" y1="${round(y1)}" x2="${round(x2)}" y2="${round(y2)}"/>`;
const path = (d, cls = "cp-line") => `<path class="${cls}" d="${d}"/>`;
const dot = (x, y, r = 4, cls = "cp-ink") => `<circle class="${cls}" cx="${round(x)}" cy="${round(y)}" r="${r}"/>`;
const label = (x, y, text) => `<text class="cp-label" x="${round(x)}" y="${round(y)}" text-anchor="middle">${text}</text>`;
/** An arch from one x to another, rising `height` above `y`. */
const hop = (from, to, y, height, cls = "cp-key") => path(`M${round(from)} ${y}Q${round((from + to) / 2)} ${y - 2 * height} ${round(to)} ${y}`, cls);
/** A curve from x1 to x2 at the height yAt(t), where t runs from 0 to 1. */
function curve(x1, x2, yAt, cls) {
  const steps = 160;
  return path(Array.from({ length: steps + 1 }, (_, i) => `${i ? "L" : "M"}${round(x1 + ((x2 - x1) * i) / steps)} ${round(yAt(i / steps))}`).join(""), cls);
}

// A stave whose lines are SPACE apart. A step is a line or a space, counted up from the bottom line.
const SPACE = 8, BOTTOM = 56;
const stepY = (step) => BOTTOM - (step * SPACE) / 2;
const stave = times(5, (i) => line(8, stepY(i * 2), WIDTH - 8, stepY(i * 2), "cp-stave"));
const barline = (x) => line(x, stepY(8), x, stepY(0), "cp-stave");

// SMuFL code points. A clef's baseline is the line it names.
const SIGNS = {
  treble: "\uE050", bass: "\uE062", c: "\uE05C",
  semibreveHead: "\uE0A2", crotchetHead: "\uE0A4",
  semibreve: "\uE1D2", minim: "\uE1D3", crotchet: "\uE1D5",
};
const sign = (name, x, y, cls = "cp-ink", scale = 1) =>
  `<text class="music-glyph-sign ${cls}" transform="translate(${round(x)} ${round(y)}) scale(${scale})">${SIGNS[name]}</text>`;
const trebleClef = sign("treble", 12, stepY(2));
/** A notehead with any ledger line it needs. */
function head(x, step, cls, name = "crotchetHead") {
  const ledger = step === -2 || step === 10 ? line(x - 4, stepY(step), x + (name === "crotchetHead" ? 13.5 : 17.5), stepY(step), "cp-stave") : "";
  return ledger + sign(name, x, stepY(step), cls);
}

/** Semitones above the tonic of each note of a scale, up to the octave. */
function semitones(type) {
  const midis = music.scale("A", type).map(music.spelledToMidi);
  return midis.map((midi) => midi - midis[0]);
}

const PICTURES = {
  // The bridge stands two-thirds of the way along, which sounds a 5th above the whole string.
  monochord() {
    const start = 24, end = 216, bridge = start + ((end - start) * 2) / 3, y = 32;
    const bow = (dy) => path(`M${start} ${y}Q${(start + bridge) / 2} ${y + dy} ${bridge} ${y}`, "cp-key");
    return `<rect class="cp-line" x="12" y="46" width="216" height="26" rx="4"/>${line(bridge, y, end, y)}${bow(-22)}${bow(22)}`
      + `<polygon class="cp-ink" points="${bridge - 6},46 ${bridge + 6},46 ${bridge},${y}"/>${dot(start, y, 3.5)}${dot(end, y, 3.5)}`;
  },

  // One string vibrating whole, in halves and in thirds.
  "harmonic-series": () => [1, 2, 3].map((parts, row) => {
    const y = 14 + row * 26;
    const loops = (way, cls) => curve(24, 216, (t) => y - way * 10 * Math.sin(Math.PI * parts * t), cls);
    return loops(-1, "cp-line") + loops(1, "cp-key") + times(parts + 1, (i) => dot(24 + (192 * i) / parts, y, 3));
  }).join(""),

  // Two close tones together, swelling and fading.
  consonance() {
    const swell = (t) => 30 * Math.cos(3 * Math.PI * t);
    const edge = (way) => curve(12, 228, (t) => 40 - way * Math.abs(swell(t)), "cp-line cp-dash");
    return curve(12, 228, (t) => 40 - swell(t) * Math.sin(48 * Math.PI * t), "cp-key cp-fine") + edge(1) + edge(-1);
  },

  // Octaves are equal steps to the ear, and wider and wider ones in hertz.
  cents() {
    const heard = (i) => 30 + 60 * i;
    const hertz = [110, 220, 440, 880];
    const measured = (f) => 30 + (180 * (f - 110)) / 770;
    return line(30, 24, 210, 24) + line(30, 58, 210, 58)
      + times(3, (i) => hop(heard(i), heard(i + 1), 24, 14))
      + hertz.map((f, i) => line(heard(i), 24, measured(f), 58) + dot(heard(i), 24, 3) + dot(measured(f), 58, 3) + label(measured(f), 74, f)).join("");
  },

  // Harmonics 2 to 6, and the place of the missing first.
  timbre: () => line(20, 70, 220, 70) + times(6, (i) => {
    const height = 48 / (i + 1) + 12;
    return `<rect class="${i ? "cp-key-fill" : "cp-line cp-dash"}" x="${30 + i * 32}" y="${round(70 - height)}" width="18" height="${round(height)}"/>`;
  }),

  streaming() {
    const at = (steps) => steps.map((step, i) => [24 + i * 27.4, 72 - step * 6]);
    const upper = at([7, 8, 10, 9, 7, 8, 6, 8]), lower = at([4, 2, 1, 3, 4, 2, 3, 1]);
    const joined = (points, cls) => path(`M${points.map(([x, y]) => `${round(x)} ${y}`).join("L")}`, cls);
    return joined(lower, "cp-line cp-dash") + lower.map(([x, y]) => `<rect class="cp-mark" x="${round(x - 3)}" y="${y - 3}" width="6" height="6"/>`).join("")
      + joined(upper, "cp-key") + upper.map(([x, y]) => dot(x, y, 4.5, "cp-key-fill")).join("");
  },

  // Consecutive 5ths: F and C to G and D.
  "break-the-rules": () => stave + trebleClef
    + [[1, 2], [5, 6]].map(([from, to]) => head(80, from, "cp-ink", "semibreveHead") + head(160, to, "cp-ink", "semibreveHead")
      + line(99, stepY(from) - 0.5, 155, stepY(to) + 0.5, "cp-key")).join(""),

  "circle-of-fifths"() {
    const at = (radius, hour) => [120 + radius * Math.sin((hour * Math.PI) / 6), 45 - radius * Math.cos((hour * Math.PI) / 6)];
    const named = (hour, letter) => { const [x, y] = at(38, hour); return label(x, y + 4, letter); };
    return `<circle class="cp-line" cx="120" cy="45" r="27"/>`
      + path(`M${at(27, 0).map(round).join(" ")}A27 27 0 0 1 ${at(27, 1).map(round).join(" ")}`, "cp-key")
      + times(12, (hour) => { const [x, y] = at(27, hour); return dot(x, y, 3.5, hour > 1 ? "cp-ink" : "cp-key-fill"); })
      + named(0, "C") + named(1, "G") + named(11, "F");
  },

  // A major 3rd up from the same note: 400 cents on a piano, about 386 when pure.
  temperament() {
    const end = (cents) => 20 + cents / 2;
    const pure = end(1200 * Math.log2(5 / 4)), piano = end(400);
    const third = (to, y) => line(20, y, to, y, "cp-bar") + line(20, y - 7, 20, y + 7, "cp-bar") + line(to, y - 7, to, y + 7, "cp-bar");
    return `<rect class="cp-key-fill" x="${round(pure)}" y="23" width="${round(piano - pure)}" height="34"/>`
      + label(120, 14, "piano 3rd") + third(piano, 26) + third(pure, 54) + label(120, 74, "pure 3rd");
  },

  // Natural, harmonic and melodic (rising) minor, with the raised notes and the gap marked.
  "three-minors"() {
    const x = (semis) => 24 + semis * 16;
    const natural = semitones("naturalMinor");
    return ["naturalMinor", "harmonicMinor", "melodicMinorAsc"].map((type, row) => {
      const notes = semitones(type), y = 18 + row * 24;
      return line(x(0), y, x(12), y)
        + notes.map((n, i) => (i && n - notes[i - 1] > 2 ? hop(x(notes[i - 1]), x(n), y - 4, 6) : "")).join("")
        + notes.map((n, i) => (n === natural[i] ? dot(x(n), y, 4) : dot(x(n), y, 5, "cp-key-fill"))).join("");
    }).join("");
  },

  // The same white notes from C (major), D (Dorian) and E (Phrygian), each to its octave.
  modes() {
    const octave = semitones("major");
    const notes = octave.concat(octave.slice(1, 3).map((n) => n + 12));
    const x = (n) => 24 + n * 12;
    return notes.map((n, i) => label(x(n), 15, music.LETTERS[i % 7]) + dot(x(n), 24, 3.5)).join("")
      + times(3, (i) => {
        const y = 40 + i * 14;
        return path(`M${x(notes[i])} ${y - 5}V${y}H${x(notes[i + 7])}V${y - 5}`, i === 1 ? "cp-key" : "cp-line");
      });
  },

  // Four semitones, C to E.
  keyboard() {
    const scale = 0.75, left = 52;
    const centres = [13.5, 24.5, 35.5, 46.5, 57.5].map((x) => left + x * scale);
    return `<g transform="translate(${left} 23) scale(${scale})">${notation.keyboardHTML([60, 64])}</g>`
      + times(4, (i) => hop(centres[i], centres[i + 1], 20, 9));
  },

  // G, then B, then D.
  "build-triads": () => stave + trebleClef + times(3, (i) =>
    times(i + 1, (n) => head(70 + i * 55, 2 + n * 2, n === i ? "cp-key-fill" : "cp-ink", "semibreveHead"))),

  // Middle C in the treble, bass, alto and tenor clefs.
  "four-clefs": () => stave + [["treble", 2, -2], ["bass", 6, 10], ["c", 4, 4], ["c", 6, 6]].map(([clef, names, middleC], i) => {
    const left = 8 + i * 56;
    return sign(clef, left + 6, stepY(names)) + head(left + 34, middleC, "cp-key-fill") + barline(left + 56);
  }).join(""),

  // A semibreve lasts as long as two minims or four crotchets.
  "note-values": () => ["semibreve", "minim", "crotchet"].map((value, row) => {
    const count = 2 ** row, y = 20 + row * 25, length = 208 / count;
    return times(count, (i) => sign(value, 16 + i * length, y, "cp-ink", 0.58) + line(34 + i * length, y, 8 + (i + 1) * length, y, "cp-key"));
  }).join(""),

  // Six equal pulses, in threes and in twos.
  metre: () => [3, 2].map((size, row) => {
    const y = 20 + row * 36, x = (i) => 32 + i * 35;
    return times(6, (i) => (i % size ? dot(x(i), y, 4) : dot(x(i), y, 8, "cp-key-fill")))
      + times(6 / size, (group) => path(`M${x(group * size) - 8} ${y + 11}V${y + 16}H${x(group * size + size - 1) + 8}V${y + 11}`));
  }).join(""),

  "finish-tune": () => stave + trebleClef
    + [4, 5, 6, 3].map((step, i) => sign("crotchet", 46 + i * 23, stepY(step))).join("") + barline(142)
    + [4, 2, 1, 2].map((step, i) => `<circle class="cp-key cp-dash" cx="${158 + i * 19}" cy="${stepY(step)}" r="5.5"/>`).join("")
    + barline(WIDTH - 8),

  // One note, then two, then three.
  "call-response"() {
    const tune = [2, 4, 3];
    return stave + trebleClef + [46, 86, 148].map((left, turn) =>
      tune.slice(0, turn + 1).map((step, i) => head(left + i * 23, step, i === turn ? "cp-key-fill" : "cp-ink")).join("")
      + barline([74, 136, WIDTH - 8][turn])).join("");
  },

  // A voice settling on a note.
  "sing-in-tune": () => line(12, 32, 228, 32, "cp-line cp-dash") + line(12, 48, 228, 48, "cp-line cp-dash")
    + curve(16, 224, (t) => 40 + 32 * Math.exp(-5 * t) * Math.cos(9 * t) + 2 * Math.sin(50 * t) * t, "cp-key"),

  "mystery-piece": () => line(16, 54, 224, 54)
    + [1600, 1700, 1800, 1900].map((year, i) => line(36 + i * 56, 48, 36 + i * 56, 60) + label(36 + i * 56, 74, year)).join("")
    + sign("crotchet", 104, 34) + `<text class="cp-label cp-key-fill" transform="translate(126 36) scale(3)">?</text>`,

  // The scale of C major and its tonic triad.
  "scales-chords": () => stave + trebleClef
    + times(8, (i) => head(42 + i * 18, i - 2, "cp-ink")) + barline(192)
    + [-2, 0, 2].map((step) => head(206, step, "cp-key-fill")).join(""),
};

function ids() { return Object.keys(PICTURES); }

function html(id) {
  return `<svg class="card-picture music-glyph" viewBox="0 0 ${WIDTH} ${HEIGHT}" aria-hidden="true">${PICTURES[id]()}</svg>`;
}

const api = { html, ids };

export default api;
