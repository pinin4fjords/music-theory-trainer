// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/picture-icons.js - the small square drawings beside lessons, strands and exams.
 *
 * Each shows what its subject looks like in music, and no two lessons of a
 * grade share one. All are decorative, as the words beside them say the same.
 *
 * Default export: the module's API object.
 *   html(name)    -> a drawing by name, as an HTML string
 *   forTopic(id)  -> the drawing for a theory or aural topic
 *   forStrand(id) -> the drawing for a strand of core/strands.js
 *   names(), STRANDS, nameFor(topicId) -> for the tests
 */
import drawing from "./drawing.js";

const { round, times, line, path, dot, hop, sign, timeDigits } = drawing;
const SIZE = 48;

const word = (x, y, text, size = 12, cls = "cp-ink") =>
  `<text class="${cls}" text-anchor="middle" transform="translate(${x} ${y}) scale(${round(size / 12)})">${text}</text>`;

// A stave across the icon. A step is a line or a space, counted up from the bottom line.
const SPACE = 6, BOTTOM = 36, SCALE = SPACE / 8;
const stepY = (step) => BOTTOM - (step * SPACE) / 2;
const roman = (x, y, text, size, cls = "cp-ink") => word(x, y, text, size, `cp-roman ${cls}`);
const stave = times(5, (i) => line(3, stepY(i * 2), SIZE - 3, stepY(i * 2), "cp-stave"));
const onStave = (name, x, step, cls) => sign(name, x, stepY(step), cls, SCALE);
const barline = (x) => line(x, stepY(8), x, stepY(0), "cp-ink-line");

/** Semibreve heads stacked in 3rds around the middle of the icon. */
const stack = (x, y, count, cls, top = cls) => times(count, (i) => sign("semibreveHead", x, y - i * SPACE, i === count - 1 ? top : cls, SCALE));
/** Two beamed quavers. */
function beamed(x, y, gap, cls, stroke, rise = 0) {
  const stem = (i) => x + i * gap + 6.6, top = (i) => y - 19 - i * rise;
  return times(2, (i) => sign("crotchetHead", x + i * gap, y - i * rise, cls, SCALE) + line(stem(i), y - i * rise - 1, stem(i), top(i), stroke))
    + path(`M${round(stem(0))} ${top(0)}L${round(stem(1))} ${top(1)}v3.5L${round(stem(0))} ${top(0) + 3.5}Z`, cls);
}
const joined = (points, cls) => path(`M${points.map((p) => p.join(" ")).join("L")}`, cls);
const beads = (points, cls, r = 3) => points.map(([x, y]) => dot(x, y, r, cls)).join("");

const timeSignature = (top, bottom) => stave + times(2, (i) => {
  const number = [top, bottom][i], width = 10.5 * String(number).length;
  return timeDigits(number, 24 - width / 2, i ? 30 : 18, i ? "cp-ink" : "cp-key-fill", SCALE);
});
const movingKey = (from, to) => `<circle class="cp-line" cx="12.5" cy="31" r="9.5"/><circle class="cp-key" cx="35.5" cy="31" r="9.5"/>`
  + word(12.5, 35.3, from) + word(35.5, 35.3, to) + hop(13, 34, 16, 5) + path("M29.5 9.5L34.5 16L27 17", "cp-key");
/** Voices moving together, with one of them picked out. */
const voices = (count, picked) => times(count, (i) => {
  const middle = 24 + (i - (count - 1) / 2) * (count === 2 ? 19 : 15);
  const points = [[6, middle + 2], [18, middle - 3], [30, middle + 1], [42, middle - 3]].map(([x, y]) => (i % 2 ? [x, 2 * middle - y] : [x, y]));
  return joined(points, i === picked ? "cp-key" : "cp-line") + beads(points, i === picked ? "cp-key-fill" : "cp-mark", i === picked ? 3.5 : 2.5);
});
const pencil = `<g transform="translate(23 34) rotate(45)">${path("M0 0L-4 -8V-25A2 2 0 0 1 -2 -27H2A2 2 0 0 1 4 -25V-8Z", "cp-pencil")}${path("M-4 -8H4M-4 -21H4", "cp-key")}</g>`;
const lens = `<circle class="cp-lens" cx="27" cy="23" r="11"/>`;

const DRAWINGS = {
  // Reading and writing notes
  notes: () => stave + onStave("sharp", 12, 4) + onStave("crotchet", 23, 4, "cp-key-fill"),
  stems: () => stave + onStave("crotchet", 9, 1) + onStave("crotchetDown", 29, 7, "cp-key-fill"),
  "ledger-lines": () => times(3, (i) => line(3, 8 + i * SPACE, 45, 8 + i * SPACE, "cp-stave"))
    + times(3, (i) => line(15, 26 + i * SPACE, 33, 26 + i * SPACE, "cp-key")) + sign("semibreveHead", 19, 38, "cp-ink", SCALE),
  "same-pitch": () => sign("treble", 3, 29, "cp-ink", 0.7) + sign("bass", 27, 19, "cp-ink", 0.7)
    + line(24, 39, 40, 39) + sign("semibreveHead", 27, 39, "cp-key-fill", SCALE),
  "short-notes": () => sign("demisemiquaver", 14, 40, "cp-key-fill", 1.1),
  "alto-clef": () => stave + onStave("c", 7, 4, "cp-key-fill") + onStave("semibreveHead", 30, 4),
  clefs: () => sign("treble", 2, 28, "cp-ink", 0.62) + sign("c", 19, 24, "cp-key-fill", 0.5) + sign("bass", 34, 20, "cp-ink", 0.5),
  "double-accidentals": () => sign("doubleSharp", 5, 24, "cp-key-fill", 1.35) + sign("doubleFlat", 25, 29, "cp-ink", 1.05),
  transposition: () => stave + onStave("semibreveHead", 6, 1) + onStave("semibreveHead", 31, 6, "cp-key-fill")
    + line(17, 28, 27, 20, "cp-key") + path("M21 19.5L27.5 19.5L26.5 26", "cp-key"),
  passage: () => stave + onStave("crotchetHead", 6, 2) + lens + onStave("crotchetHead", 19, 4) + onStave("crotchetHead", 28, 5)
    + line(35, 31, 43, 40, "cp-key cp-thick"),
  score: () => times(3, (row) => times(5, (i) => line(8, 5 + row * 14 + i * 2.5, 45, 5 + row * 14 + i * 2.5, "cp-stave cp-thin")))
    + path("M8 5V43M4 4H3V44H4", "cp-ink-line") + line(45, 5, 45, 43)
    + [[14, 12], [22, 10], [30, 7], [20, 27], [34, 24], [14, 40], [30, 38]].map(([x, y], i) => dot(x, y, 2.4, i < 3 ? "cp-key-fill" : "cp-ink")).join(""),

  // Rhythm
  rhythm: () => sign("crotchet", 5, 36, "cp-ink", SCALE) + beamed(20, 36, 14, "cp-key-fill", "cp-key"),
  "whole-bar-rest": () => stave + barline(3) + barline(45) + onStave("semibreveRest", 20, 6, "cp-key-fill"),
  "time-3-4": () => timeSignature(3, 4),
  "time-2-2": () => timeSignature(2, 2),
  "time-6-8": () => timeSignature(6, 8),
  "time-5-8": () => timeSignature(5, 8),
  upbeat: () => stave + onStave("crotchet", 5, 1, "cp-key-fill") + barline(19) + onStave("crotchet", 23, 4) + onStave("crotchet", 34, 3),
  duplet: () => beamed(9, 41, 19, "cp-ink", "cp-ink-line") + path("M15 17V13H19M31 13H35V17", "cp-key") + word(25, 17.5, "2", 14, "cp-key-fill"),
  metronome: () => path("M18 6H30L38 43H10Z") + line(12, 34, 36, 34) + line(24, 34, 35, 10, "cp-key") + dot(31.3, 18, 3.5, "cp-key-fill"),
  clap: () => beamed(4, 36, 13, "cp-ink", "cp-ink-line") + path("M32 17Q37 25 32 33M38 12Q46 25 38 38", "cp-key"),

  // Keys and scales
  "key-signature": () => stave + sign("treble", 3, stepY(2), "cp-ink", SCALE)
    + [8, 5, 9].map((step, i) => onStave("sharp", 23 + i * 7, step, "cp-key-fill")).join(""),
  "minor-scales"() {
    const at = (semitones, i) => [5 + i * 5.4, 43 - semitones * 3.2];
    const natural = [0, 2, 3, 5, 7, 8, 10, 12].map(at), raised = [at(9, 5), at(11, 6)];
    return beads(natural.filter((_, i) => i < 5 || i === 7), "cp-ink", 2.6) + beads(natural.slice(5, 7), "cp-mark", 2.2)
      + joined([natural[4], ...raised, natural[7]], "cp-key") + beads(raised, "cp-key-fill", 2.8);
  },
  "scale-degrees": () => path(`M4 43${times(7, (i) => `V${43 - (i + 1) * 5}H${4 + (i + 1) * 5.7}`)}`)
    + dot(7, 33.5, 3, "cp-key-fill") + dot(29.6, 13.5, 3, "cp-key-fill"),
  chromatic: () => `<rect class="cp-line" x="4" y="8" width="40" height="32" rx="2"/>` + times(3, (i) => line(14 + i * 10, 28, 14 + i * 10, 40))
    + times(3, (i) => `<rect class="cp-key-fill" x="${10.75 + i * 10}" y="8" width="6.5" height="20"/>`),
  modulation: () => movingKey("C", "G"),
  "far-modulation": () => movingKey("C", "F♯"),
  "major-minor": () => stack(5, 32, 3, "cp-ink") + stack(33, 32, 3, "cp-ink") + sign("flat", 24.5, 26, "cp-key-fill", 0.9),

  // Intervals and chords
  interval: () => stave + onStave("semibreveHead", 8, 1) + onStave("semibreveHead", 20, 7)
    + path("M34 33H39V15H34", "cp-key"),
  triad: () => stave + stack(19, 33, 3, "cp-ink", "cp-key-fill"),
  triads: () => stave + stack(4, 36, 3, "cp-ink") + stack(18, 30, 3, "cp-key-fill") + stack(32, 24, 3, "cp-ink"),
  "seventh-chord": () => stave + stack(19, 33, 4, "cp-ink", "cp-key-fill"),
  "chromatic-chord": () => stave + stack(24, 33, 3, "cp-ink") + onStave("flat", 13, 1, "cp-key-fill"),
  cadence: () => roman(12, 30, "V", 22) + roman(40, 30, "I", 22, "cp-key-fill") + path("M22 24H31M27.5 20L31.5 24L27.5 28", "cp-key"),
  "dominant-seventh": () => roman(18, 34, "V", 30) + word(36, 21, "7", 17, "cp-key-fill"),
  "dominant-ninth": () => roman(18, 34, "V", 30) + word(36, 21, "9", 17, "cp-key-fill"),
  "secondary-dominant": () => roman(13, 25, "V", 23) + line(17, 40, 31, 8, "cp-key") + roman(35, 38, "V", 23),
  "augmented-sixth": () => sign("semibreveHead", 19, 17, "cp-ink", SCALE) + sign("semibreveHead", 19, 31, "cp-ink", SCALE)
    + path("M24 11V3M20.5 6.5L24 3L27.5 6.5M24 37V45M20.5 41.5L24 45L27.5 41.5", "cp-key"),
  "figured-bass": () => times(3, (i) => line(3, 6 + i * SPACE, 45, 6 + i * SPACE, "cp-stave"))
    + sign("semibreveHead", 19, 15, "cp-ink", SCALE) + word(24, 32, "6", 14, "cp-key-fill") + word(24, 45, "4", 14, "cp-key-fill"),
  suspension: () => times(3, (i) => line(3, 6 + i * SPACE, 45, 6 + i * SPACE, "cp-stave"))
    + sign("semibreveHead", 19, 15, "cp-ink", SCALE) + word(11, 41, "4", 17, "cp-key-fill") + line(20, 35, 28, 35, "cp-key") + word(37, 41, "3", 17, "cp-key-fill"),
  enharmonic: () => sign("sharp", 4, 24, "cp-ink", 1.15) + line(20, 21, 29, 21, "cp-key") + line(20, 27, 29, 27, "cp-key") + sign("flat", 34, 29, "cp-ink", 1.15),
  "part-writing": () => [21, 42].map((bottom, row) => times(5, (i) => line(5, bottom - i * 3, 45, bottom - i * 3, "cp-stave cp-thin"))
    + times(2, (i) => {
      const x = 14 + i * 16, high = bottom - 9 + i * 1.5, low = bottom - 3;
      return sign("crotchetHead", x, high, row ? "cp-ink" : "cp-key-fill", 0.5) + line(x + 4.2, high, x + 4.2, high - 6.5, `${row ? "cp-ink-line" : "cp-key"} cp-stem`)
        + sign("crotchetHead", x, low, "cp-ink", 0.5) + line(x + 0.7, low, x + 0.7, low + 6.5, "cp-ink-line cp-stem");
    })).join("") + line(5, 9, 5, 42, "cp-ink-line"),
  decoration: () => stave + onStave("crotchetHead", 6, 2) + onStave("crotchetHead", 20.5, 3, "cp-key-fill") + onStave("crotchetHead", 35, 4)
    + path("M10 17Q24 4 38 13", "cp-key"),
  sequence: () => [0, 1, 2].map((i) => {
    const points = [[5, 42], [10, 33], [15, 38]].map(([x, y]) => [x + i * 13, y - i * 11]);
    return joined(points, i === 1 ? "cp-key" : "cp-line") + beads(points, i === 1 ? "cp-key-fill" : "cp-ink", 2.6);
  }).join(""),
  inversion() {
    const points = [[6, 18], [18, 8], [30, 13], [42, 5]], mirrored = points.map(([x, y]) => [x, SIZE - y]);
    return line(4, 24, 44, 24, "cp-line cp-dash") + joined(points, "cp-line") + beads(points, "cp-ink") + joined(mirrored, "cp-key") + beads(mirrored, "cp-key-fill");
  },
  harmonise: () => [[5, 15], [19, 9], [33, 12]].map(([x, y], i) => sign("crotchetHead", x + 1.5, y, "cp-ink", SCALE)
    + stack(x, 41 - (i % 2) * 5, 3, "cp-key-fill")).join(""),
  compose: () => stave + onStave("crotchetHead", 5, 2) + onStave("crotchetHead", 14, 4) + pencil,

  // Terms, signs and instruments
  terms: () => sign("forte", 13, 25, "cp-ink", 1.15) + path("M42 32L6 37.5L42 43", "cp-key"),
  ornament: () => sign("turn", 11, 14, "cp-key-fill", 1.3) + sign("crotchetDown", 18, 24, "cp-ink", 0.8),
  violin: () => `<g transform="translate(20 28) rotate(38)">${path("M0 -12C5 -12 7 -9 6 -5C5.4 -3 4 -2.5 4 -.5C4 1.5 7.5 2 7.5 7C7.5 11 4 13 0 13C-4 13 -7.5 11 -7.5 7C-7.5 2 -4 1.5 -4 -.5C-4 -2.5 -5.4 -3 -6 -5C-7 -9 -5 -12 0 -12Z", "cp-key")}`
    + `${line(0, 9, 0, -25, "cp-ink-line cp-thick")}${line(-2.5, 4, 2.5, 4, "cp-ink-line")}${line(-2.8, -19, 2.8, -19, "cp-ink-line")}${line(-2.8, -23, 2.8, -23, "cp-ink-line")}${line(12, -20, 12, 10)}</g>`,
  trumpet: () => path("M4 21H30C36 21 41 17 44 11V33C41 27 36 23.5 30 23.5H17", "cp-key") + path("M12 21C6 21 6 35 12 35H29C35 35 35 23.5 30 23.5", "cp-key")
    + times(3, (i) => line(16.5 + i * 5.5, 14, 16.5 + i * 5.5, 37, "cp-ink-line cp-thick")) + line(4, 18.5, 4, 23.5, "cp-ink-line"),
  horn: () => `<circle class="cp-key" cx="19" cy="20" r="13"/><circle class="cp-line" cx="19" cy="20" r="8"/>`
    + path("M19 33C25 33 28 37 28.5 44M32 20C32 26 37 28 44 28.5", "cp-key") + `<ellipse class="cp-key" rx="11" ry="4" transform="translate(36.3 36.3) rotate(-45)"/>`
    + path("M9.8 10.8L5 6M2.5 8.5L7.5 3.5", "cp-ink-line cp-thick"),

  // Listening and singing
  ear: () => path("M17 20C17 11 23 6 30 6C38 6 43 12 43 19C43 26 38 28 36 33C34 39 32 43 27 43C23 43 20 40 20 36", "cp-ink-line cp-thick")
    + path("M23 20C23 15 26 12 30 12C34 12 37 15 37 19C37 24 31 24 31 28C31 31 29 33 26 32", "cp-ink-line") + path("M11 14Q7 21 11 28M5 10Q-1 21 5 32", "cp-key"),
  microphone: () => `<rect class="cp-key" x="17" y="4" width="14" height="25" rx="7"/>` + path("M11 21A13 13 0 0 0 37 21M24 34V43M17 43H31", "cp-ink-line") + line(17, 13, 31, 13, "cp-key") + line(17, 19, 31, 19, "cp-key"),
  "sight-singing": () => path("M5 15Q24 -5 43 15Q24 35 5 15Z", "cp-ink-line") + dot(24, 15, 5.5, "cp-key-fill")
    + times(2, (i) => line(4, 35 + i * SPACE, 44, 35 + i * SPACE, "cp-stave")) + [41, 38, 35].map((y, i) => sign("crotchetHead", 7 + i * 13, y, "cp-ink", SCALE)).join(""),
  memory: () => path("M14 33C5 33 3 23 11 20C9 10 20 5 26 11C32 5 43 10 40 19C47 23 44 33 35 33Z") + dot(13, 39, 2.5, "cp-mark") + dot(7.5, 43.5, 1.6, "cp-mark")
    + sign("quaver", 19, 28, "cp-key-fill", 0.62),
  "spot-change"() {
    const row = (y, last) => [[7, y], [18, y - 7], [29, y - 2], [41, last]];
    return joined(row(18, 9), "cp-line") + beads(row(18, 9), "cp-ink") + joined(row(41, 42), "cp-line") + beads(row(41, 42).slice(0, 3), "cp-ink") + dot(41, 42, 4.5, "cp-key-fill");
  },
  loudness: () => [10, 18, 28, 38, 26, 14].map((height, i) => line(6.5 + i * 7, 24 - height / 2, 6.5 + i * 7, 24 + height / 2, `${i === 3 ? "cp-key" : "cp-ink-line"} cp-thick`)).join(""),
  character: () => path("M9 6H39A5 5 0 0 1 44 11V28A5 5 0 0 1 39 33H23L13 42V33H9A5 5 0 0 1 4 28V11A5 5 0 0 1 9 6Z") + line(12, 15, 36, 15, "cp-key") + line(12, 23, 28, 23, "cp-key"),
  // A column, for the style of an age.
  style: () => path("M11 5H37V10H11ZM11 38H37V43H11ZM15 10V38M33 10V38", "cp-ink-line") + times(3, (i) => line(19.5 + i * 4.5, 15, 19.5 + i * 4.5, 33, "cp-key")),
  structure: () => ["A", "B", "A"].map((part, i) => `<rect class="${i === 1 ? "cp-key-fill" : "cp-mark"}" x="${4 + i * 14}" y="25" width="12" height="14" rx="2"/>` + word(10 + i * 14, 20, part)).join(""),
  "upper-of-two": () => voices(2, 0),
  "lower-of-two": () => voices(2, 1),
  "lowest-of-three": () => voices(3, 2),

  // Exams
  paper: () => path("M10 4H31L39 12V44H10ZM31 4V12H39") + times(2, (i) => line(16, 19 + i * 7, 33, 19 + i * 7)) + path("M17 36L21.5 40L31 31", "cp-key"),
};

// The drawing for a topic: by its whole id, or by its id without the grade.
const TOPICS = {
  notes: "notes", stems: "stems", "ledger-lines": "ledger-lines", "same-pitch": "same-pitch", notation: "short-notes",
  "alto-clef": "alto-clef", clefs: "clefs", "double-acc": "double-accidentals", transposition: "transposition",
  melody: "passage", passage: "passage", score: "score",
  rhythm: "rhythm", "whole-bar-rest": "whole-bar-rest", "g1-time": "time-3-4", "g2-time": "time-2-2", "g4-time": "duplet",
  compound: "time-6-8", upbeat: "upbeat", irregular: "time-5-8",
  keys: "key-signature", "key-signatures": "key-signature", "key-id": "key-signature", melodic: "minor-scales", "degree-names": "scale-degrees",
  "g4-chromatic": "chromatic", "g6-modulation": "modulation", "g7-modulation": "far-modulation",
  intervals: "interval", quality: "interval", triad: "triad", triads: "triads", "g5-chords": "cadence", cadences: "cadence", "g6-chords": "dominant-seventh",
  "g6-figured-bass": "figured-bass", "g7-figured-bass": "suspension", "part-writing": "part-writing", "non-chord": "decoration",
  "g6-devices": "sequence", "g7-devices": "inversion", "harmony-write": "harmonise", "melody-write": "compose", composition: "compose",
  "g7-chromatic": "chromatic-chord", "secondary-sevenths": "seventh-chord", enharmonic: "enharmonic",
  "aug-sixth": "augmented-sixth", "secondary-dominant": "secondary-dominant", "extended-dominants": "dominant-ninth",
  terms: "terms", ornaments: "ornament", "g4-instruments": "violin", "g5-instruments": "trumpet", "g6-instruments": "violin", "g7-instruments": "trumpet", "g8-instruments": "horn",
  "aural-pulse": "metronome", "aural-clap": "clap", "aural-sing": "microphone", "aural-feature": "loudness", "aural-features": "loudness",
  "aural-time": "time-3-4", "g7-aural-time": "time-6-8", "aural-change": "spot-change", "aural-tempo": "metronome", "aural-tonality": "major-minor",
  "aural-intervals": "interval", "aural-chords": "triads", "aural-seventh-chords": "seventh-chord", "aural-cadence": "cadence", "aural-modulation": "modulation",
  "aural-character": "character", "aural-style": "style", "aural-structure": "structure", "aural-memory": "memory", "aural-sight-sing": "sight-singing",
  "g6-aural-sing-echo-two-part": "upper-of-two", "g7-aural-sing-echo-two-part": "lower-of-two", "aural-sing-echo-three-part": "lowest-of-three",
};

const STRANDS = {
  notation: "notes",
  rhythm: "rhythm",
  keys: "key-signature",
  intervals: "interval",
  harmony: "triad",
  terminology: "terms",
  "pulse-rhythm": "metronome",
  "pitch-memory": "memory",
  "sight-singing": "sight-singing",
  "ear-training": "ear",
  "harmony-tonality": "cadence",
  "musical-features": "loudness",
};

const nameFor = (topicId) => TOPICS[topicId] || TOPICS[topicId.replace(/^g\d-/, "")];

function html(name) {
  return `<svg class="picture-icon music-glyph" viewBox="0 0 ${SIZE} ${SIZE}" aria-hidden="true">${DRAWINGS[name]()}</svg>`;
}

const api = { html, forTopic: (id) => html(nameFor(id)), forStrand: (id) => html(STRANDS[id]), names: () => Object.keys(DRAWINGS), nameFor, STRANDS };

export default api;
