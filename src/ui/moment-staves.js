/* ui/moment-staves.js - the decorative staves that mark a moment: the day's
 * opening on Home, and a finished session as a tune. Each plays when pressed.
 *
 * Default export: the module's API object.
 *   motif(ctx)            -> the day's opening, named once it has been played
 *   session(ctx, answers) -> a note for each answer (true if right), a wrong one crossed,
 *                            on two lines if there are many. Played, the tune ends on a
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
const MOST_ON_A_LINE = 10;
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

function session(ctx, answers) {
  const wrong = answers.filter((right) => !right).length;
  // A tune of crosses would rub in a hard session.
  if (answers.length < FEWEST || wrong > answers.length / 2) return null;
  const tune = TUNE.slice(-answers.length);
  const firstLine = tune.length > MOST_ON_A_LINE ? Math.ceil(tune.length / 2) : tune.length;
  const ranges = [[0, firstLine], [firstLine, tune.length]].filter(([from, to]) => to > from);
  const staves = ranges.map(([from, to], i) => {
    const crossed = answers.slice(from, to).flatMap((right, k) => (right ? [] : [k]));
    const which = ranges.length > 1 ? `, line ${i + 1} of ${ranges.length}` : "";
    return notation.staffHTML({
      clef: "treble", notes: tune.slice(from, to), display: { wave: -10, crossed },
      label: `Your session as a tune${which}: ${to - from} notes, ${crossed.length || "none"} crossed`,
    });
  });
  const sound = tune.map((note, i) => ({ at: i, beats: 1, notes: [note], vel: answers[i] ? 0.8 : 0.35 }))
    .concat(cadenceAt(tune.length, 2.5, 0.6));
  const node = playableStaff.node(ctx, staves.join(""), {
    name: "Hear it: your answers as a tune", bare: true, follow: { sound, beatSec: TUNE_BEAT_SEC },
  });
  node.classList.add("session-tune");
  node.style.setProperty("--first-line", String(firstLine));
  return node;
}

function cadence(ctx) {
  if (ctx.audio.isReady()) ctx.audio.events(cadenceAt(0, 0.7, 0.45), 1);
}

const api = { motif, session, cadence };

export default api;
