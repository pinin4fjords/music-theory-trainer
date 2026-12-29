// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* content/first-steps.js - the chapter that opens the Grade 1 intro, for someone
 * who has never read music: pitch, letter names, the staff, clefs, beat, bar and key.
 *
 * It is taught only (core/teach.js). Every later skill practises these ideas, so
 * practice has no questions of its own on them.
 *
 * Default export: { opening }, a topic whose `steps` are
 *   { objectiveId, title, lesson: { point, examples, facts }, check }
 */
import M from "../music.js";
import N from "../notation.js";
import audio from "../audio.js";
import objectives from "../core/objectives.js";
import helpers from "./helpers.js";
import shorthand from "./example-shorthand.js";
import stress from "./stress.js";
import staffSound from "../staff-sound.js";
import notation from "./generators/notation.js";

const { pick, choices, staveChoices, asked, kbBlock, keyPitches, keyWalk, settles, ORDINALS } = helpers;
const { line, above, treble, bass, grand, named, example } = shorthand;
const { placeWords } = notation;

const WHITE_KEYS = line("C4 D4 E4 F4 G4 A4 B4 C5");
const LOW_HIGH = line("C4 A4");
const MIDDLE_C = line("C4");
const midi = M.spelledToMidi;
const labelled = (pairs) => ({ labels: Object.fromEntries(pairs.map(([note, text]) => [midi(note), text])) });

// An example shown on the keyboard, alone or under the staff of `spec`.
const onKeys = (caption, keys, notes, spec = null) => ({
  caption, spec, keys, beatSec: 0.5, sound: notes.map((note, i) => ({ at: i, beats: 1, notes: [note] })),
});

const THREE_BARS = treble(above(line("G4 B4 A4 B4 D5 C5 A4 B4 G4"), [1, 2, 3, 1, 2, 3, 1, 2, 3]), { barlines: [2, 5], endBar: "final" });
const STRESSED = staffSound.soundOf(THREE_BARS).map((event) => ({ ...event, vel: stress.at([2, 2, 2], event.at) === "bar" ? 1 : 0.4 }));

const NO_CLEF = { clef: "treble", hideClef: true };
const place = (n) => placeWords(n, "treble");

function step(id, title, lesson, ask) {
  const strand = id.split(".")[0];
  const spec = objectives.define(id, title, strand, "recognise", 1);
  return { objectiveId: id, title, lesson: { facts: null, ...lesson }, check: objectives.wrap(spec, ask) };
}

// Two different notes from `pool`, to compare by number.
function comparison(rng, pool, noun, show, whereIs) {
  const [first, second] = rng.shuffle(pool).slice(0, 2);
  const higher = rng.bool();
  const answer = (midi(first) > midi(second)) === higher ? 1 : 2;
  const ask = `Which ${noun.toLowerCase()} sounds <b>${higher ? "higher" : "lower"}</b>?`;
  return {
    ...show(ask, first, second),
    choices: [`${noun} 1`, `${noun} 2`],
    answer: `${noun} ${answer}`,
    explanation: whereIs(answer, higher),
    audio: () => audio.sequence([first, second]),
  };
}

const pitchQuestion = (rng) => comparison(rng, WHITE_KEYS, "Key", (ask, first, second) => ({
  prompt: ask + kbBlock([midi(first), midi(second)], labelled([[first, "1"], [second, "2"]])),
  a11yText: `${N.plainText(ask)} On the piano, key 1 is to the ${midi(first) < midi(second) ? "left" : "right"} of key 2.`,
}), (answer, higher) => `Key ${answer} is further to the <b>${higher ? "right" : "left"}</b>, so it sounds ${higher ? "higher" : "lower"}.`);

function letterQuestion(rng) {
  if (rng.bool()) {
    const at = rng.int(1, 6);
    const answer = WHITE_KEYS[at].letter;
    const ask = "Which note is the key marked <b>?</b>";
    return {
      prompt: ask + kbBlock([midi(WHITE_KEYS[at])], labelled([[WHITE_KEYS[0], "C"], [WHITE_KEYS[at], "?"]])),
      a11yText: `${N.plainText(ask)} It is the ${ORDINALS[at - 1]} white key to the right of C.`,
      choices: choices(rng, answer, M.LETTERS.filter((l) => l !== "C")),
      answer,
      explanation: `Count up from C, one letter for each white key: ${WHITE_KEYS.slice(0, at + 1).map((n) => n.letter).join(" ")}.`,
      audio: () => audio.sequence(WHITE_KEYS.slice(0, at + 1)),
    };
  }
  const from = rng.int(0, 6);
  const up = rng.bool();
  const letterAt = (i) => M.LETTERS[(i + 7) % 7];
  const answer = letterAt(from + (up ? 1 : -1));
  return {
    prompt: `Going ${up ? "up" : "down"} the white keys, which letter comes straight after <b>${letterAt(from)}</b>?`,
    choices: choices(rng, answer, M.LETTERS.filter((l) => l !== letterAt(from))),
    answer,
    explanation: `Going up, the letters run A B C D E F G and then start again at A. Going down, they run backwards. After ${letterAt(from)} comes <b>${answer}</b>.`,
  };
}

const ON_STAFF = line("E4 F4 G4 A4 B4 C5 D5 E5 F5");
function staffQuestion(rng) {
  if (rng.bool()) {
    return comparison(rng, ON_STAFF, "Note",
      (ask, first, second) => asked(ask, { ...NO_CLEF, notes: above([first, second], [1, 2]), label: `Staff with two notes. Note 1 is ${place(first)}. Note 2 is ${place(second)}.` }),
      (answer, higher) => `Note ${answer} sits ${higher ? "higher" : "lower"} on the staff, so it sounds ${higher ? "higher" : "lower"}.`);
  }
  const at = rng.int(0, ON_STAFF.length - 1);
  const note = ON_STAFF[at];
  const onLine = at % 2 === 0;
  return {
    ...asked("Is this note on a line or in a space?", { ...NO_CLEF, notes: [note], label: `Staff. ${onLine ? "A line runs through the middle of the note" : "The note fits between two lines"}.` }),
    choices: ["on a line", "in a space"],
    answer: onLine ? "on a line" : "in a space",
    explanation: onLine ? "A line runs through the middle of it." : "It fits between two lines, touching both.",
    audio: () => audio.note(note),
  };
}

const NEAR_MIDDLE_C = { treble: line("C4 D4 E4 F4 G4"), bass: line("C4 B3 A3 G3 F3") };
function middleCQuestion(rng) {
  const clef = pick(rng, ["treble", "bass"]);
  const [middleC, ...others] = NEAR_MIDDLE_C[clef];
  const where = clef === "treble" ? "below" : "above";
  return staveChoices(rng, {
    prompt: `Which of these notes on the ${clef} staff is <b>middle C</b>?`,
    explanation: `Middle C is on the first ledger line <b>${where}</b> the ${clef} staff.`,
    audio: () => audio.note(middleC),
  }, [middleC, ...rng.shuffle(others)].map((n) => ({
    spec: { clef, notes: [n], label: `${helpers.cap(clef)} clef, a note ${placeWords(n, clef)}.` },
    note: `That note has no ledger line. Look for a short extra line ${where} the staff.`,
  })));
}

// `count` one-beat notes moving by step.
function steady(rng, count) {
  let at = rng.int(2, 6);
  return Array.from({ length: count }, () => {
    const note = ON_STAFF[at];
    at += at <= 1 ? 1 : at >= 7 ? -1 : pick(rng, [-1, 1]);
    return note;
  });
}
const numbers = (rng, list) => rng.shuffle(list).map(String);

function beatQuestion(rng) {
  const fewest = rng.int(3, 5);
  const offered = [0, 1, 2, 3].map((k) => fewest + k);
  const count = pick(rng, offered);
  const notes = steady(rng, count);
  return {
    ...asked("Each of these notes lasts <b>one beat</b>. How many beats are there altogether?", treble(notes)),
    choices: numbers(rng, offered),
    answer: String(count),
    explanation: `There are ${count} notes of one beat each, so <b>${count}</b> beats.`,
    audio: () => audio.sequence(notes),
  };
}

function barQuestion(rng) {
  const askBars = rng.bool();
  const beats = rng.int(2, 4);
  const bars = rng.int(2, beats === 4 ? 3 : 4);
  const notes = steady(rng, beats * bars);
  const barlines = Array.from({ length: bars - 1 }, (_, i) => (i + 1) * beats - 1);
  return {
    ...asked(askBars ? "How many <b>bars</b> are there?" : "Each note lasts one beat. How many beats are in <b>each bar</b>?", treble(notes, { barlines, endBar: "final" })),
    choices: numbers(rng, [2, 3, 4]),
    answer: String(askBars ? bars : beats),
    explanation: askBars
      ? `The bar lines divide the music into <b>${bars}</b> bars. The double line at the end finishes the last one.`
      : `Count from one bar line to the next: <b>${beats}</b> beats.`,
    audio: () => audio.sequence(notes),
  };
}

function keyNoteQuestion(rng) {
  const key = pick(rng, ["C", "G", "F"]);
  const pitches = keyPitches(key, "major");
  let notes;
  do notes = Array.from({ length: 7 }, keyWalk(rng, pitches, N.middleLine("treble"), 5));
  while (!settles(pitches, notes) || notes.some((n) => n.accidental) || new Set(notes.map((n) => n.letter)).size < 4);
  return {
    ...asked("This tune comes home to its key note at the end. What is its key note?", named("treble", notes)),
    choices: rng.shuffle(["C", "F", "G"]),
    answer: key,
    explanation: `The tune comes to rest on <b>${key}</b>, so ${key} is its key note.`,
    audio: () => audio.sequence(notes),
  };
}

const opening = {
  id: "g1-first-steps", title: "First ideas: notes, staff and beat",
  why: "Everything later builds on a few ideas: how notes are named, how they are placed on the page, and how time is counted. If you can already read music, go back to the list of chapters and start from the next one.",
  steps: [
    step("notation.opening.pitch", "High and low", {
      point: "Every note sounds higher or lower than another. How high or low it sounds is its <b>pitch</b>. On a piano, keys further to the <b>right</b> sound higher and keys further to the <b>left</b> sound lower.",
      examples: [onKeys("Key 1, then key 2. The second is further right, so it sounds higher.",
        { lit: LOW_HIGH.map(midi), ...labelled(LOW_HIGH.map((n, i) => [n, i + 1])) }, LOW_HIGH)],
    }, pitchQuestion),
    step("notation.opening.letters", "Letter names", {
      point: "Notes are named with seven letters: <b>A B C D E F G</b>. After G they start again at A. The white keys take the letters in order, and <b>C</b> is the one just to the left of two black keys.",
      examples: [onKeys("From one C up to the next.", { lit: [], ...labelled(WHITE_KEYS.map((n) => [n, n.letter])) }, WHITE_KEYS)],
    }, letterQuestion),
    step("notation.opening.stave", "The staff", {
      point: "Notes are written on a <b>staff</b>, or stave: five lines with four spaces between them. Each note sits on a line or in a space. The <b>higher</b> it sits, the higher it sounds. From a line to the next space is one letter.",
      examples: [example("Up one step at a time, from the bottom line to the top line.",
        { ...NO_CLEF, notes: ON_STAFF, label: "Staff with nine notes going up, on each line and in each space in turn." })],
    }, staffQuestion),
    step("notation.opening.clefs", "Clefs, middle C and ledger lines", {
      point: "A <b>clef</b> at the start fixes which line is which note. The <b>treble clef</b> is mostly for higher notes, the <b>bass clef</b> for lower ones. <b>Middle C</b> lies between them, on a short extra line of its own, called a <b>ledger line</b>.",
      examples: [
        onKeys("<b>Middle C</b>, near the middle of a piano. It is one ledger line below the treble staff and one above the bass staff: the same note, written two ways.",
          { lit: MIDDLE_C.map(midi), ...labelled([[MIDDLE_C[0], "C"]]) }, MIDDLE_C, grand(treble(line("C4:w")), bass(line("C4:w")))),
        example("Up from middle C in the treble clef.", named("treble", NEAR_MIDDLE_C.treble)),
        example("Down from middle C in the bass clef.", named("bass", NEAR_MIDDLE_C.bass)),
      ],
    }, middleCQuestion),
    step("rhythm.opening.beat", "The beat", {
      point: "Most music has a steady <b>beat</b>, the pulse you tap your foot to. The length of a note is counted in beats: some last one beat, some longer and some shorter. The shape of the note shows which.",
      examples: [example("Four notes of one beat each, then one that lasts four. Tap and count as you listen.",
        treble(above(line("G4 A4 B4 A4 G4:w"), [1, 2, 3, 4, "1 2 3 4"])))],
    }, beatQuestion),
    step("rhythm.opening.bar", "Bars and bar lines", {
      point: "Beats come in groups, and the first beat of each group is usually felt as the strongest. One group is a <b>bar</b>. A <b>bar line</b>, drawn down through the staff, divides one bar from the next. A double bar line ends the piece.",
      examples: [example("Three bars, with three beats in each. Beat 1 is played strongest.", THREE_BARS, STRESSED)],
    }, barQuestion),
    step("keys.opening.key-note", "The key and its home note", {
      point: "Most tunes are made from one set of seven notes, one for each letter. One feels like home: the <b>key note</b>. The <b>key</b> is named after it, so a tune in the key of C feels finished when it comes to rest on C.",
      examples: [
        example("In the key of C, but it stops on D. It sounds unfinished.", named("treble", line("E4 G4 F4 E4 F4 E4 D4:h"))),
        example("Now it comes home to C, the key note.", named("treble", line("E4 G4 F4 E4 F4 D4 C4:h"))),
      ],
    }, keyNoteQuestion),
  ],
};

const api = { opening };

export default api;
