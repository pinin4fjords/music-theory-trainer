/* ui/moment-staves.js - the decorative staves that mark a moment: the day's
 * opening on Home, and a finished session as a tune. Each plays when pressed.
 *
 * Default export: the module's API object.
 *   motif(ctx)            -> the day's opening, named once it has been played
 *   session(ctx, answers) -> a note for each answer (true if right), a wrong one crossed,
 *                            in beamed quavers if there are many. Played, the tune ends on a
 *                            cadence. Null for too few answers, or if most are wrong
 *   cadence(ctx)          -> plays that cadence alone, softly, if it can be heard at once
 */
import shorthand from "../content/example-shorthand.js";
import notation from "../notation.js";
import dailyMotifs from "../content/daily-motifs.js";
import playableStaff from "./playable-staff.js";

const { line } = shorthand;

// A note for each question of the longest session. Its end is a climb to the leading note
// and tonic, so it is the start that a shorter session leaves out.
const TUNE = line("C5 A4 B4 G4 A4 F4 G4 E4 F4 D4 E4 G4 F4 A4 G4 B4 A4 C5 B4 C5");
const FEWEST = 5;
const MOST_CROTCHETS = 10; // more are beamed quavers, to fit on one line
const TUNE_BEAT_SEC = 0.22;
const CADENCE = line("G2+D4+G4+B4 C3+E4+G4+C5");

const cadenceAt = (at, beats, vel) => CADENCE.map((chord, i) => ({ at: at + i * beats, beats: beats * (i + 1), notes: chord, vel }));

function motif(ctx) {
  const { title, spec, sound, beatSec } = dailyMotifs.of(ctx.now());
  const box = ctx.C.el(`<div class="daily-motif"></div>`);
  const name = ctx.C.el(`<p class="daily-motif-name" role="status"></p>`);
  const staves = playableStaff.node(ctx, notation.staffHTML(spec), {
    name: "Hear it: today's opening", bare: true, follow: { sound, beatSec },
    play: () => {
      ctx.audio.events(sound, beatSec);
      name.textContent = title;
    },
  });
  box.append(staves, name);
  return box;
}

// Groups of four, the last with what is left over.
const beamsOf = (count) => Array.from({ length: Math.ceil(count / 4) }, (_, i) => [i * 4, Math.min(i * 4 + 3, count - 1)])
  .filter(([first, last]) => last > first);

function session(ctx, answers) {
  const crossed = answers.flatMap((right, i) => (right ? [] : [i]));
  // A tune of crosses would rub in a hard session.
  if (answers.length < FEWEST || crossed.length > answers.length / 2) return null;
  const isLong = answers.length > MOST_CROTCHETS;
  const tune = TUNE.slice(-answers.length);
  const spec = {
    clef: "treble", display: { wave: -10, crossed, ...(isLong && { step: 22 }) },
    notes: isLong ? tune.map((note) => ({ ...note, duration: "8" })) : tune,
    beams: isLong ? beamsOf(tune.length) : [],
    label: `Your session as a tune: ${tune.length} notes, ${crossed.length || "none"} crossed`,
  };
  const sound = tune.map((note, i) => ({ at: i, beats: 1, notes: [note], vel: answers[i] ? 0.8 : 0.35 }))
    .concat(cadenceAt(tune.length, 2.5, 0.6));
  const node = playableStaff.node(ctx, notation.staffHTML(spec), {
    name: "Hear it: your answers as a tune", bare: true, follow: { sound, beatSec: TUNE_BEAT_SEC },
  });
  node.classList.add("session-tune");
  node.classList.toggle("long", isLong);
  return node;
}

function cadence(ctx) {
  if (ctx.audio.isReady()) ctx.audio.events(cadenceAt(0, 0.7, 0.45), 1);
}

const api = { motif, session, cadence };

export default api;
