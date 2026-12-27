/* ui/moment-staves.js - the decorative staves that mark a moment: the day's
 * opening on Home, and a finished session as a tune. Each plays when pressed.
 *
 * Default export: the module's API object.
 *   motif(ctx)            -> the day's opening, named once it has been played
 *   session(ctx, results) -> a note for each of the last ten answers (true if right), a
 *                            wrong one crossed. Played, the tune ends on a cadence. Null
 *                            for too few answers, or if most of those shown are wrong
 *   cadence(ctx)          -> plays that cadence alone, softly, if it can be heard at once
 */
import shorthand from "../content/example-shorthand.js";
import notation from "../notation.js";
import dailyMotifs from "../content/daily-motifs.js";
import playableStaff from "./playable-staff.js";

const { line } = shorthand;

// Its end is a climb to the leading note and tonic, so it is the start that a short session leaves out.
const TUNE = line("E4 G4 F4 A4 G4 B4 A4 C5 B4 C5");
const FEWEST = 5;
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

function session(ctx, results) {
  const answers = results.slice(-TUNE.length);
  const crossed = answers.flatMap((right, i) => (right ? [] : [i]));
  // A tune of crosses would rub in a hard session.
  if (answers.length < FEWEST || crossed.length > answers.length / 2) return null;
  const tune = TUNE.slice(-answers.length);
  const what = results.length > answers.length ? `Your last ${answers.length} answers` : "Your session";
  const spec = {
    clef: "treble", notes: tune, display: { wave: -10, crossed },
    label: `${what} as a tune: ${tune.length} notes, ${crossed.length || "none"} crossed`,
  };
  const sound = tune.map((note, i) => ({ at: i, beats: 1, notes: [note], vel: answers[i] ? 0.8 : 0.35 }))
    .concat(cadenceAt(tune.length, 2.5, 0.6));
  const node = playableStaff.node(ctx, notation.staffHTML(spec), {
    name: "Hear it: your answers as a tune", bare: true, follow: { sound, beatSec: TUNE_BEAT_SEC },
  });
  node.classList.add("session-tune");
  return node;
}

function cadence(ctx) {
  if (ctx.audio.isReady()) ctx.audio.events(cadenceAt(0, 0.7, 0.45), 1);
}

const api = { motif, session, cadence };

export default api;
