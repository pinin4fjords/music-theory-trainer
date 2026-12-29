// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/aural/listening-notes.js - what each choice in a listening question
 * would sound like, as a hint for a learner who picks it wrongly.
 *
 * Default export: the module's API object.
 *   Q(...) -> content/helpers.js Q, its questions carrying those notes
 */
import M from "../../music.js";
import objectives from "../../core/objectives.js";
import helpers from "../helpers.js";

const { triadDegrees, andList, withNotes, ORDINALS } = helpers;

// Objective id without its grade -> [a pattern for the choice, its note].
const NOTES = {
  "aural-features.tempo": [
    [/faster/, "If it were getting faster, taps kept steady from the start would fall behind the music."],
    [/slower/, "If it were getting slower, taps kept steady from the start would run ahead of the music."],
    [/same/, "If the speed stayed the same, taps kept steady from the start would still fit at the end."],
  ],
  "aural-pitch.change-type": [
    [/higher/, "If a note were higher, the rhythm would match both times and one note would sit above where it was."],
    [/lower/, "If a note were lower, the rhythm would match both times and one note would sit below where it was."],
    [/longer/, "If a note were held longer, the tune would match both times and the note after it would arrive late."],
    [/shorter/, "If a note were cut shorter, the tune would match both times and the note after it would arrive early."],
  ],
  "aural-rhythm.metre.identify": [
    [/2/, "In two, every other beat is strong, like marching: <b>ONE</b> two, <b>ONE</b> two."],
    [/3/, "In three, two lighter beats follow each strong one, like a waltz: <b>ONE</b> two three."],
    [/4/, "In four, three lighter beats follow each strong one: <b>ONE</b> two three four."],
  ],
  "aural-rhythm.metre-six-eight": [
    [/^Two/, "In 2/4 there are two beats in a bar, and each one divides into two."],
    [/^Three/, "In 3/4 there are three beats in a bar, and each one divides into two."],
    [/^Four/, "In 4/4 there are four beats in a bar, and each one divides into two."],
    [/^6/, "In 6/8 there are two beats in a bar, and each one divides into three, with a lilt."],
  ],
  "aural-features.character": [
    [/march/, "March-like music has a firm, steady tread and detached notes."],
    [/playful/, "Playful music is quick and light, with short, bouncing notes."],
    [/songful/, "Songful music has a smooth, flowing tune with its notes joined together."],
    [/solemn/, "Solemn music is slow and weighty, often low and in a minor key."],
  ],
  "aural-features.style-devices": [
    [/^Baroque/, "Baroque music tends to keep up a steady, unbroken rhythm, with ornaments and patterns repeated a step higher or lower."],
    [/^Classical/, "Classical music tends to have a clear tune in balanced phrases over a light accompaniment."],
    [/^Romantic/, "Romantic music tends to have rich harmony, a wide range of loud and soft, and a flexible pulse."],
    [/^Twentieth/, "Twentieth-century music often has unexpected harmonies, unusual scales or irregular rhythms."],
    [/rubato/, "With rubato, the beat itself would bend, hurrying a little and then holding back."],
    [/Alberti/, "An Alberti bass would keep rocking low-high-middle-high under the tune."],
    [/sequence/, "In a sequence, the same little figure would come again a step lower each time."],
    [/whole-tone/, "A whole-tone scale has no semitones, so it would float without settling on a home note."],
  ],
  "aural-features.texture": [
    [/single/, "With a single line, you would never hear two notes sounding together."],
    [/accompaniment/, "With an accompaniment, one part has the tune and chords support it underneath."],
    [/independent/, "With independent lines, each part has a tune of its own that you could sing."],
  ],
  "aural-features.structure": [
    [/^AB /, "In AB form the second section is new and the opening tune does not come back."],
    [/^ABA /, "In ABA form the opening tune is heard once, then something new, then the opening again."],
    [/^AABA /, "In AABA form the opening tune is heard twice before anything new, then once more at the end."],
  ],
  "aural-harmony.cadence.identify": [
    [/^Perfect/, "A perfect cadence comes to rest on the home chord, with the strongest pull into it."],
    [/^Plagal/, "A plagal cadence comes to rest on the home chord, but gently: the first chord shares the home note, so nothing pushes up into it."],
    [/^Imperfect/, "An imperfect cadence stops on V, away from the home chord, and sounds unfinished."],
    [/^Interrupted/, "An interrupted cadence sets off as if for the home chord and lands somewhere else, so the last chord comes as a surprise."],
  ],
  "aural-harmony.cadence-chords": [
    [/^V \(.*- i \(/i, "V to the home chord ends at rest. Listen for whether the first chord has three different notes or an extra one."],
    [/^V7/, "V7 to the home chord ends at rest. V7 has a fourth note, which gives it an extra bite."],
    [/^V \(/, "V to the submediant sets off as if for home, then lands on a different chord."],
    [/^i \(/i, "This pair starts on the key chord you heard first and stops on V, sounding unfinished."],
    [/^iv/i, "This pair starts on a chord away from home and stops on V, sounding unfinished."],
  ],
  "aural-harmony.modulation": [
    [/subdominant/, "In a move to the subdominant, the new home note is a 4th above the first one."],
    [/relative minor/, "A move to the relative minor turns the music from major to minor, and it settles a minor 3rd lower."],
    [/relative major/, "A move to the relative major turns the music from minor to major, and it settles a minor 3rd higher."],
    [/dominant/, "In a move to the dominant, the new home note is a 5th above the first one."],
  ],
};

const POSITIONS = "abcd";

// "ib (tonic, first inversion) - V7a (...) - ia (...)" -> each chord's degrees of
// the scale, and the one in the bass.
function chordsIn(progression) {
  return progression.split(" - ").map((chord) => {
    const symbol = chord.split(" ")[0];
    const root = M.romanDegree(symbol);
    const stack = [...triadDegrees(root), ((root + 5) % 7) + 1];
    return { degrees: symbol.includes("7") ? stack : stack.slice(0, 3), bass: stack[POSITIONS.indexOf(symbol.slice(-1))] };
  });
}

// What the upper notes of `chosen` have that those of `right`, on the same bass, do
// not, or "" if they are the same chord.
function heardAbove(chosen, right) {
  const extra = chosen.degrees.filter((d) => !right.degrees.includes(d));
  if (chosen.degrees.length > right.degrees.length) return "a fourth note, its 7th";
  if (extra.length) return `the ${andList(extra.map((d) => (d === 1 ? "key note" : `${ORDINALS[d - 1]} degree`)))} in it`;
  return chosen.degrees.length < right.degrees.length ? "only three different notes" : "";
}

// The bass line of a wrong progression, or, where the right one has the same bass,
// how the chords above it differ.
function progressionNote(choice, answer) {
  const [chosen, right] = [choice, answer].map(chordsIn);
  const line = andList(chosen.map((c) => c.bass));
  if (chosen.some((c, i) => c.bass !== right[i].bass)) return `In that progression the bass would play degrees ${line} of the scale.`;
  const above = chosen.map((c, i) => [ORDINALS[i], heardAbove(c, right[i])]).filter(([, heard]) => heard);
  return `You have the bass right: degrees ${line} of the scale. Listen above it. In that progression ${andList(above.map(([nth, heard]) => `the ${nth} chord would have ${heard}`))}.`;
}

function listenFor(objectiveId, choice, answer) {
  const stem = objectives.stem(objectiveId);
  if (stem === "aural-harmony.cadential-progression") return progressionNote(choice, answer);
  const hit = (NOTES[stem] || []).find(([pattern]) => pattern.test(choice));
  return hit && hit[1];
}

function Q(id, title, strand, taskKind, difficulty, generator) {
  return helpers.Q(id, title, strand, taskKind, difficulty, (rng) => {
    const q = generator(rng);
    return q && q.choices ? withNotes(q, (c) => listenFor(id, c, q.answer)) : q;
  });
}

const api = { Q };

export default api;
