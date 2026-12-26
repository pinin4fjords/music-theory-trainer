/* content/aural/generators/pitch.js - question generators for the
 * aural-pitch strand: spotting a changed note, echo and memory singing,
 * part singing and sight-singing.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/aural/curriculum.js wires it to its topics.
 */
import audio from "../../../audio.js";
import music from "../../../music.js";
import helpers from "../../helpers.js";
import auralData from "../data.js";
import auralHelpers from "../helpers.js";

const { drawUntil, staffBlock } = helpers;
const { auralGen, sequenceStaff, spellMelody,
  clefReadings, readingLead, keyModeLabel, auralChoices: choices, makeSequenceTargets, melodyUsesFlats,
  phraseMs, echoRespondMs, playParts, leadFor, metredMelody, writtenRhythm } = auralHelpers;
const { SING_TOLERANCE_ADVANCED, MELODY_SPECS, MULTI_PART_SPEC, MULTI_BEAT, UNDER_LEVEL } = auralData;

const CHANGE_BEAT_SEC = 0.5;

// Two bars counted in before a phrase of `m`, after its key chord and tonic.
const changeLead = (m) => leadFor(m, m.tonicMidi, 2 * m.beatsPerBar, CHANGE_BEAT_SEC);

const BETWEEN_PLAYINGS_MS = 700;

// A phrase and its changed version: the audio of one after the other, and for after
// the answer, each written out with an asterisk over what differs and to be heard on
// its own.
function bothPlayings(m, mod) {
  const differs = (i) => m.notes[i] !== mod.notes[i] || m.durations[i] !== mod.durations[i];
  const written = ({ notes, durations }) => {
    const line = Object.assign({}, m, { notes, durations, metre: `${m.beatsPerBar}/4` });
    const spelled = spellMelody(line);
    const names = (list) => list.map((n) => music.spelledName(n)).join(", ");
    return staffBlock({
      clef: "treble", keySignature: music.keySignature(m.key, m.mode), accidentals: "bar",
      ...writtenRhythm(line, spelled.map((n, i) => (differs(i) ? Object.assign({}, n, { mark: true }) : n))),
      // Both staves are read out with the explanation, so each says only its notes.
      label: `${names(spelled)}. Marked: ${names(spelled.filter((_, i) => differs(i)))}.`,
    });
  };
  const hear = ({ notes, durations }) => () => audio.sequenceRhythm(notes, durations, CHANGE_BEAT_SEC);
  const [first, second] = [hear(m), hear(mod)];
  return {
    audio: () => {
      first();
      audio.after(second, phraseMs(m.durations, CHANGE_BEAT_SEC) + BETWEEN_PLAYINGS_MS);
    },
    html: `<p>Here are both playings, with an asterisk over what changed. The first:</p>${written(m)}<p>The second:</p>${written(mod)}`,
    afterwards: [{ label: "Hear the first playing", play: first }, { label: "Hear the second playing", play: second }],
  };
}

// Test 1C: a generated phrase is played, then repeated with one note altered near
// the beginning or the end.
function spotChangeQuestion(rng, specKey) {
  const { melody: m, change: c } = auralGen().generateChangedPhrase(rng, MELODY_SPECS[specKey]);
  const dirWord = c.direction === "up" ? "higher" : "lower";
  const { html, ...playings } = bothPlayings(m, c.modified);
  return {
    lead: changeLead(m),
    prompt: `Listen to this phrase played <strong>twice</strong>. One note is <strong>different</strong> the second time. Where is the change?`,
    ...playings,
    choices: choices(rng, "At the " + c.position, ["At the beginning", "At the end"], 2),
    answer: "At the " + c.position,
    explanation: `The change was <b>near the ${c.position}</b>. Compare the ${c.position === "beginning" ? "opening" : "closing"} notes of each playing — the second time one note was a step ${dirWord}.${html}`,
  };
}
function g1SpotChangeQuestion(rng) { return spotChangeQuestion(rng, "g1Change"); }

// Test 1B: Echo a short melody (Grade 1: two bars in a major key, tonic to mediant).
// Phrase plays once, then the mic opens automatically for an immediate response.
//
// Multi-phrase echo generator: presents PHRASE_COUNT distinct phrases in
// sequence, matching the real exam-board exam format where the examiner plays
// three different phrases and the candidate sings each one back immediately.
// ui/quiz/multi-echo.js renders these one at a time (mic task type "multiEcho").
const ECHO_PHRASE_COUNT = 3;
function multiEchoMelodyQuestion(rng, specKey, copy) {
  const beatSec = 0.55;
  const phrases = [];
  const phraseCount = copy.phraseCount || ECHO_PHRASE_COUNT;
  // The examiner plays the key chord and the tonic before the first phrase,
  // which starts on that tonic. Every phrase is in that key, and in the time
  // counted in.
  const wanted = MELODY_SPECS[specKey];
  const first = auralGen().generateMelody(rng, wanted);
  const spec = Object.assign({}, wanted, { mode: first.mode, keys: [first.key], minorKeys: [first.key],
    rhythmsByMetre: { [first.beatsPerBar]: wanted.rhythmsByMetre[first.beatsPerBar] } });
  const same = (a, b) => String(a.notes) === String(b.notes) && String(a.durations) === String(b.durations);
  const melodies = [first];
  while (melodies.length < phraseCount) {
    melodies.push(drawUntil(() => auralGen().generateMelody(rng, spec), (m) => !melodies.some((earlier) => same(m, earlier))));
  }
  for (const m of melodies) {
    const useFlats = melodyUsesFlats(m);
    const spelled = spellMelody(m);
    // Capture m by value in the IIFE so each audioFn closes over its own notes.
    phrases.push((function (notes, durations, uf) {
      return {
        targets: makeSequenceTargets(spelled),
        durations: durations,
        durationBeats: durations.reduce(function (sum, duration) { return sum + duration; }, 0),
        audioFn: function () { audio.sequenceRhythm(notes, durations, beatSec); },
        autoPlayAndRespondMs: echoRespondMs(durations, beatSec),
        useFlats: uf,
        revealStaffHtml: sequenceStaff(spelled),
      };
    })(m.notes, m.durations, useFlats));
  }
  return {
    prompt: copy.prompt,
    lead: leadFor(first, first.notes[0], 2 * first.beatsPerBar, beatSec),
    // No top-level audio: each phrase plays within its own mic panel.
    micTask: {
      type: "multiEcho",
      phrases: phrases,
    },
    choices: copy.choices || ["I sang all three phrases", "I couldn't match some"],
    answer: (copy.choices || ["I sang all three phrases"])[0],
    explanation: copy.explanation,
  };
}

function g1EchoMelodyQuestion(rng) {
  return multiEchoMelodyQuestion(rng, "g1Echo", {
    prompt: `Listen to each short phrase, then <strong>sing it back immediately</strong>. Three phrases in turn — the notes stay hidden until you're done.`,
    explanation: `Grade 1 echo singing: the examiner plays three different short phrases and you sing each one back immediately after hearing it. Focus on the contour — whether each note goes up, stays the same, or goes down.`,
  });
}

// Tests 2C and 3C: describe a pitch or rhythm change.
const CHANGES = {
  up: "Pitch: a note was higher",
  down: "Pitch: a note was lower",
  longer: "Rhythm: a note was held longer, so the next came late",
  shorter: "Rhythm: a note was cut shorter, so the next came early",
};
function changeTypeQuestion(rng, specKey) {
  const { melody: m, change: c } = auralGen().generateChangedPhrase(rng, MELODY_SPECS[specKey], { allowRhythm: true });
  const isPitch = c.kind === "pitch";
  const ans = CHANGES[c.direction];
  const { html, ...playings } = bothPlayings(m, c.modified);
  return {
    lead: changeLead(m),
    prompt: `Listen to this phrase played <strong>twice</strong>. One thing is <strong>different</strong> the second time, in the <em>pitch</em> or in the <em>rhythm</em>. What changed?`,
    ...playings,
    choices: choices(rng, ans, Object.values(CHANGES), 4),
    answer: ans,
    explanation: (isPitch
      ? `The change was in the <b>pitch</b>: near the ${c.position}, one note moved a step ${c.direction === "up" ? "higher" : "lower"}. The rhythm stayed the same, so tapping along with both playings would feel the same.`
      : `The change was in the <b>rhythm</b>: in bar ${c.bar + 1}, one note became ${c.direction === "longer" ? "longer and the next one shorter" : "shorter and the next one longer"}, so the bar was still full. The notes themselves stayed the same, so the tune went up and down in the same places.`) + html,
  };
}
function g2ChangeTypeQuestion(rng) { return changeTypeQuestion(rng, "g2Change"); }
function g3ChangeTypeQuestion(rng) { return changeTypeQuestion(rng, "g3Change"); }

// Grade 2 echo melody: major only (tonic-to-dominant); minor enters at 3B.
function g2EchoMelodyQuestion(rng) {
  return multiEchoMelodyQuestion(rng, "g2Echo", {
    prompt: `Listen to each phrase, then <strong>sing it back immediately</strong>. Three phrases in turn, with the notes hidden until you're done.`,
    explanation: `Grade 2 echo singing: three short phrases, each spanning up to a 5th from tonic to dominant. Fix the tonic in your ear first, then follow the shape up and down from it.`,
  });
}

// Grade 3 echo melody: major or minor, range within an octave.
function g3EchoMelodyQuestion(rng) {
  return multiEchoMelodyQuestion(rng, "g3Echo", {
    prompt: `Listen to each phrase (it may be major or minor), then <strong>sing it back immediately</strong>. Three phrases in turn — notes hidden until you're done.`,
    explanation: `Grade 3 echo singing: three phrases within a single octave, major or minor. The first note may not be the key note, so listen for the starting note you are given, and hum the shape in your head before you sing.`,
  });
}

// A phrase to remember, and how long to wait before the reply: both of its
// playings, or with `once` a single one, for a test that counts them itself.
function toRemember(play, durations, beatSec, { once = false } = {}) {
  if (once) return { play, respondMs: echoRespondMs(durations, beatSec) };
  const againMs = phraseMs(durations, beatSec) + 900;
  return {
    play: function () { play(); audio.after(play, againMs); },
    respondMs: Math.round(againMs) + echoRespondMs(durations, beatSec),
  };
}

// Test 4A/5A: sing or play back a melody from memory. The melody is played
// twice, then the candidate reproduces it with no printed score. Octave range, major or minor
// up to 3 sharps/flats, sung register kept within roughly A3-E5.
const MODE_LABEL = { major: "major", minor: "minor" };
function memorySingQuestion(rng, grade, opts) {
  const m = auralGen().generateMelody(rng, MELODY_SPECS[`g${grade}Memory`]);
  const beatSec = 0.5;
  const heard = toRemember(() => audio.sequenceRhythm(m.notes, m.durations, beatSec), m.durations, beatSec, opts);
  const useFlats = melodyUsesFlats(m);
  const spelled = spellMelody(m);
  return {
    lead: leadFor(m, m.notes[0], 2 * m.beatsPerBar, beatSec),
    prompt: `Listen to this ${MODE_LABEL[m.mode]}-key melody, played <strong>twice</strong>. Then <strong>sing or play it back from memory</strong> - there is no score to read.`,
    audio: heard.play,
    micTask: {
      type: "sequence",
      useFlats: useFlats,
      targets: makeSequenceTargets(spelled),
      durations: m.durations,
      autoPlayAndRespondMs: heard.respondMs,
      revealStaffHtml: sequenceStaff(spelled),
      key: keyModeLabel(m),
    },
    choices: ["I sang or played it back", "I couldn't manage it"],
    answer: "I sang or played it back",
    explanation: `Grade ${grade} melody from memory: a melody spanning up to an octave, major or minor (up to 3 sharps or flats), played twice. It may begin on the tonic, 3rd or 5th of the key and can leap by up to a 5th. Hold the overall shape and the tonic in your head during the gap, then reproduce it - the two hearings are your only reference.`,
  };
}
function g4MemorySingQuestion(rng, opts) { return memorySingQuestion(rng, 4, opts); }
function g5MemorySingQuestion(rng, opts) { return memorySingQuestion(rng, 5, opts); }

const SIGHT_SING_BEAT_SEC = 0.6;
const STARTING_NOTE_SEC = 1.2;

// A sight-singing question at any grade, for the printed line `sung`. The
// learner reads it in either clef, and everything heard follows that choice.
//   lead           what comes before its music (see leadFor)
//   hear, sing, note  what the prompt says to listen for, to sing, and last
//   other          any part heard with it, in the same rhythm
//   otherName      what that part is called
// A line sung alone has only its starting note, the key note, to hear.
function sightSingQuestion(sung, { lead, hear = "", sing, note, other = null, otherName = undefined, toleranceSemitones = undefined, explanation }) {
  const reading = clefReadings(sung);
  const { inRegister } = reading;
  const inClef = (notes) => notes.map(inRegister);
  const hearPhrase = { label: "Hear the phrase", play: () => audio.sequenceRhythm(inClef(sung.notes), sung.durations, SIGHT_SING_BEAT_SEC) };
  const hearBoth = { label: "Hear both parts", play: () => playParts([sung.notes, other].map(inClef), sung.durations, null, SIGHT_SING_BEAT_SEC)() };
  // The clef can be changed while the lead sounds, so the music's octave is settled with the lead's.
  const settle = () => {
    const notes = inClef(other || sung.notes.slice(0, 1));
    return other ? () => audio.sequenceRhythm(notes, sung.durations, SIGHT_SING_BEAT_SEC) : () => audio.note(notes[0], STARTING_NOTE_SEC);
  };
  return {
    lead: readingLead(lead, reading),
    prompt: `Choose treble or bass clef. Listen to the key chord of <b>${keyModeLabel(sung)}</b>${hear}, then <strong>sing ${sing}</strong> shown, ${sung.metre ? "in time" : "in order"}. ${note}`,
    audio: Object.assign(() => settle()(), { settle }),
    singAlongWith: otherName,
    afterwards: other ? [hearPhrase, hearBoth] : [hearPhrase],
    micTask: {
      type: "sequence",
      useFlats: melodyUsesFlats(sung),
      targets: reading.byClef[reading.clef].targets,
      ...(sung.metre ? { durations: sung.durations, metre: sung.metre } : {}),
      reading,
      toleranceSemitones,
    },
    choices: ["I sang the phrase", "I couldn't manage it"],
    answer: "I sang the phrase",
    explanation,
  };
}

// Tests 4B and 5B: a few notes in free time, after the key chord and the starting note.
function freeSightSing(rng, specKey, explanation) {
  const m = auralGen().generateMelody(rng, MELODY_SPECS[specKey]);
  return sightSingQuestion(m, { lead: leadFor(m, null), hear: " and the starting note", sing: "each note", note: "Take a moment to look before you start.", explanation });
}

function g4SightSingQuestion(rng) {
  return freeSightSing(rng, "g4SightSing", `Grade 4 sight-singing: 5 notes in C, F, or G major, starting and ending on the tonic and staying within a 3rd of it. Steps and small skips only: work out each note's position relative to the key note you heard.`);
}

// Grade 5 sight-singing: 6-note phrase, wider range (5th above, 4th below),
// begins/ends on the tonic; steps and 3rds, plus the rising dominant-to-tonic
// 4th.
function g5SightSingQuestion(rng) {
  return freeSightSing(rng, "g5SightSing", `Grade 5 sight-singing: 6 notes in C, F, G, D, or B♭ major, starting and ending on the tonic, range up to a 5th above and a 4th below it. It moves by steps and 3rds; the one larger leap allowed is the rising 4th from the dominant below up to the tonic.`);
}

// How loud the other lines are beside the one to follow, by the balance that
// ui/quiz/line-help.js asks for.
const OTHER_LINES = { even: 1, louder: UNDER_LEVEL, alone: 0 };

// Tests 6A, 7A and 8A: sing or play back one line of a phrase in two or three
// parts, `which` being "upper", "lower" or "lowest".
function partEchoQuestion(rng, { parts, which, toleranceSemitones = undefined, explanation }, opts) {
  const { melody, lines } = auralGen().generateParts(rng, MULTI_PART_SPEC, parts);
  const { durations } = melody;
  const at = which === "upper" ? 0 : parts - 1;
  const target = lines[at];
  const spelled = spellMelody(melody, target);
  const heard = toRemember(playParts(lines, durations), durations, MULTI_BEAT, opts);
  return {
    line: {
      which,
      hear: (balance) => playParts(lines, durations, lines.map((_, k) => (k === at ? 1 : OTHER_LINES[balance])))(),
    },
    lead: leadFor(melody, target[0], 2 * melody.beatsPerBar, MULTI_BEAT),
    prompt: `Listen to this ${parts === 3 ? "three" : "two"}-part phrase, played <strong>twice</strong>. Then sing or play back <strong>just the ${which} line</strong>. Your line stays hidden until afterwards - isolate it by ear.`,
    audio: heard.play,
    micTask: {
      type: "sequence",
      useFlats: melodyUsesFlats(melody),
      targets: makeSequenceTargets(spelled),
      durations,
      autoPlayAndRespondMs: heard.respondMs,
      toleranceSemitones,
      revealStaffHtml: sequenceStaff(spelled),
      key: keyModeLabel(melody),
    },
    choices: [`I sang or played the ${which} line`, "I couldn't match it"],
    answer: `I sang or played the ${which} line`,
    explanation,
  };
}

const twoPartWhy = (grade, which) => `${grade} two-part memory test: two lines play together and you sing or play back only the <b>${which}</b> one, ignoring the other. Use the first hearing for the whole texture, then follow only your line in the second.`;

function g6EchoTwoPartQuestion(rng, opts) {
  return partEchoQuestion(rng, { parts: 2, which: "upper", explanation: twoPartWhy("Grade 6", "upper") }, opts);
}

const SOLO_TAKE_NOTE = "The other part plays before you sing, so the mic hears only you; in the exam it plays along.";

// Tests 6B, 7B and 8B: `sung` is the printed line, `other` the part played with
// it, in the same rhythm.
function metredSightSing(sung, other, { hear, part, toleranceSemitones = undefined, explanation }) {
  return sightSingQuestion(sung, {
    lead: leadFor(sung, sung.notes[0], 2 * sung.beatsPerBar, SIGHT_SING_BEAT_SEC),
    hear: `, the starting note, two bars counted in and ${hear}`,
    sing: `the ${part}`,
    note: SOLO_TAKE_NOTE,
    other,
    otherName: hear,
    toleranceSemitones,
    explanation,
  });
}

function g6SightSingQuestion(rng) {
  const m = metredMelody(rng, MELODY_SPECS.g6SightSing);
  const companion = auralGen().generateCompanion(rng, m, { direction: "below" });
  return metredSightSing(m, companion, {
    hear: "the accompaniment",
    part: "melody",
    explanation: `Grade 6 sight-singing: a ${m.metre} melody within an octave in a major or minor key with up to 3 sharps or flats, sung in time with an accompaniment. Unlike Grade 5, it does not have to begin or end on the tonic and may leap by a 4th either way. The accompaniment supplies harmonic context while you hold the printed line.`,
  });
}
function g7EchoTwoPartQuestion(rng, opts) {
  return partEchoQuestion(rng, { parts: 2, which: "lower", toleranceSemitones: SING_TOLERANCE_ADVANCED, explanation: twoPartWhy("Grade 7", "lower") }, opts);
}

// Grade 7 sight-singing: the learner sings the generated upper line while the
// first-species companion below plays as the second part.
function g7SightSingQuestion(rng) {
  const m = metredMelody(rng, MELODY_SPECS.g7SightSing);
  const lower = auralGen().generateCompanion(rng, m, { direction: "below" });
  return metredSightSing(m, lower, {
    hear: "the lower part",
    part: "upper part",
    toleranceSemitones: SING_TOLERANCE_ADVANCED,
    explanation: `Grade 7 sight-singing: you sing the upper part of a two-part phrase in ${m.metre}, in a major or minor key with up to 4 sharps or flats, while the lower part plays underneath in the same rhythm. Hold your line and the pulse steady even as the other part moves against it.`,
  });
}
function g8EchoThreePartQuestion(rng, opts) {
  return partEchoQuestion(rng, { parts: 3, which: "lowest", toleranceSemitones: SING_TOLERANCE_ADVANCED,
    explanation: `Grade 8 three-part memory test: three lines play together and you sing or play back only the <b>lowest</b> one. This is the hardest line to isolate, because the ear naturally follows the top, so deliberately listen "underneath" the texture.` }, opts);
}

// Grade 8 sight-singing: the learner sings the lower part while the upper
// plays above. The sung (lower) line is the well-formed sight-singing melody
// so it is stepwise and singable; the played upper line is a consonant
// companion generated above it.
function g8SightSingQuestion(rng) {
  const lower = metredMelody(rng, MELODY_SPECS.g8SightSing);
  const upper = auralGen().generateCompanion(rng, lower, { direction: "above" });
  return metredSightSing(lower, upper, {
    hear: "the upper part",
    part: "lower part",
    toleranceSemitones: SING_TOLERANCE_ADVANCED,
    explanation: `Grade 8 sight-singing: you sing the lower part of a two-part phrase in ${lower.metre}, in a major or minor key with up to 4 sharps or flats, while the upper part plays above in the same rhythm. Trust your own line rather than following the part above it.`,
  });
}

// Initial Test C: sing back two one-bar tonic-mediant echoes.
function g0EchoSingQuestion(rng) {
  return multiEchoMelodyQuestion(rng, "initEcho", {
    phraseCount: 2,
    prompt: `Listen to each short phrase, then <strong>sing it back immediately</strong>. Two one-bar phrases in turn; the notes stay hidden until you're done.`,
    choices: ["I sang both phrases", "I couldn't match one or both"],
    explanation: `Initial Grade echo singing: the examiner plays two short one-bar phrases (moving between the first and third notes of a major key) and you sing each one straight back. Match the shape: up, down, or the same.`,
  });
}

// In the exam these phrases are composed to a specification for the test,
// so a generated phrase is the faithful stimulus: the phrase itself is what
// the learner echoes, sings or compares.
const COMPOSED = { stimulus: { class: "atomic", stage: "generalise", source: "generated" } };
const composed = (generator) => (rng, opts) => {
  const q = generator(rng, opts);
  q.meta = Object.assign({}, q.meta, COMPOSED);
  return q;
};

const generators = { g1SpotChangeQuestion, g1EchoMelodyQuestion, g2ChangeTypeQuestion,
  g3ChangeTypeQuestion, g2EchoMelodyQuestion, g3EchoMelodyQuestion, g4MemorySingQuestion,
  g5MemorySingQuestion, g4SightSingQuestion, g5SightSingQuestion, g6EchoTwoPartQuestion,
  g6SightSingQuestion, g7EchoTwoPartQuestion, g7SightSingQuestion, g8EchoThreePartQuestion,
  g8SightSingQuestion, g0EchoSingQuestion };
const api = Object.fromEntries(Object.entries(generators).map(([name, g]) => [name, composed(g)]));

export default api;
