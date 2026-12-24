/* core/encore.js - the real piece a finished practice session ends on.
 *
 * choose({ session, excerpts, rng }) -> { practised, passage, listen, excerpt }
 * or null. `session` is the questions asked, [{ q, correct }]; `excerpts` the
 * loaded corpus. The piece has something a question practised, read from the
 * excerpt's checked facts or its printed markings: skills answered correctly are
 * tried first, and with no true match there is no encore. A piece the session
 * already played or printed is passed over.
 *
 *   practised  what was practised, for "You practised ..."
 *   passage    what the piece is, for "Here is ... from a song by ..."
 *   listen     one thing to listen for
 *
 * Default export: the module's API object.
 */
import notation from "../notation.js";
import questionScope from "./question-scope.js";

const COUNT = {
  "2/4": "two beats in each bar", "3/4": "three beats in each bar", "4/4": "four beats in each bar",
  "6/8": "two beats in each bar, each dividing into three",
};
const metre = (sig) => COUNT[sig] && {
  practised: `<b>${sig}</b>`, passage: `a passage in ${sig}`, listen: `Count ${COUNT[sig]}.`, fits: ({ facts }) => facts.metre === sig,
};

const accidentals = (key) => key.replace("b", "♭").replace("#", "♯");
const inKey = ({ key, mode }) => ({
  practised: `<b>${accidentals(key)} ${mode}</b>`, passage: `a passage in ${accidentals(key)} ${mode}`,
  listen: `Hum the note that sounds like home. That is ${accidentals(key)}.`,
  fits: ({ facts }) => !!facts.key && facts.key.key === key && facts.key.mode === mode,
});

const CADENCES = {
  perfect: "V to I, which sounds finished", imperfect: "it stops on V, which sounds unfinished",
  plagal: "IV to I", interrupted: "V leads to VI instead of I",
};
const cadence = (type) => ({
  practised: `the <b>${type} cadence</b>`, passage: `a passage with ${/^[ai]/.test(type) ? "an" : "a"} ${type} cadence`,
  listen: `Listen for the cadence: ${CADENCES[type]}.`, fits: ({ facts }) => !!facts.cadence && facts.cadence.type === type,
});

const has = (practised, passage, listen, fits) => ({ practised: `<b>${practised}</b>`, passage, listen, fits });
const HEARD = {
  loud: has("forte (loud)", "a loud passage", "It is loud throughout.", ({ facts: { dynamics: d } }) => !!d && !d.change && d.level === "f"),
  quiet: has("piano (quiet)", "a quiet passage", "It is quiet throughout.", ({ facts: { dynamics: d } }) => !!d && !d.change && d.level === "p"),
  cresc: has("crescendo", "a passage with a crescendo", "Listen for the music growing louder.", ({ facts: { dynamics: d } }) => !!d && d.change === "cresc"),
  dim: has("diminuendo", "a passage with a diminuendo", "Listen for the music growing quieter.", ({ facts: { dynamics: d } }) => !!d && d.change === "dim"),
  sudden: has("sudden changes of loudness", "a passage that changes suddenly", "Listen for the moment it jumps.", ({ facts: { dynamics: d } }) => !!d && d.change === "sudden"),
  rit: has("getting slower", "a passage that slows down", "Listen for the beat stretching out.", ({ facts: { tempoChange: t } }) => !!t && t.change === "rit"),
  accel: has("getting faster", "a passage that speeds up", "Listen for the beats coming sooner.", ({ facts: { tempoChange: t } }) => !!t && t.change === "accel"),
  legato: has("legato", "a legato passage", "Listen for each note joining the next.", ({ facts }) => facts.articulation === "legato"),
  staccato: has("staccato", "a staccato passage", "Listen for the gap after each note.", ({ facts }) => facts.articulation === "staccato"),
  major: has("major and minor", "a passage in a major key", "Listen for the major sound.", ({ facts }) => facts.tonality === "major"),
  minor: has("major and minor", "a passage in a minor key", "Listen for the minor sound.", ({ facts }) => facts.tonality === "minor"),
  single: has("texture", "a single melodic line", "Nothing accompanies the tune.", ({ facts }) => facts.texture === "single"),
  twoLines: has("texture", "a passage in two independent lines", "Follow the lower line as well as the upper one.", ({ facts }) => facts.texture === "twoLines"),
  accompanied: has("texture", "a melody with accompaniment", "Follow the tune, then listen again for what is under it.", ({ facts }) => facts.texture === "accompanied"),
};
/** @type {[RegExp, string][]} */
const ANSWERS = [
  [/^Loud \(/, "loud"], [/^Quiet \(/, "quiet"], [/^Getting louder/, "cresc"], [/^Getting quieter/, "dim"], [/^Sudden$/, "sudden"],
  [/^Getting slower/, "rit"], [/^Getting faster/, "accel"], [/^Smooth \(/, "legato"], [/^Detached \(/, "staccato"],
  [/^Major$/, "major"], [/^Minor$/, "minor"],
  [/^A single melodic line$/, "single"], [/^Two independent moving lines$/, "twoLines"], [/^A melody with chordal accompaniment$/, "accompanied"],
];
const PERIOD = /^(Baroque|Classical|Romantic|Twentieth century)$/;
const period = (name) => ({
  practised: `<b>${name}</b> style`, passage: name === "Twentieth century" ? "a passage of twentieth-century music" : `a ${name} passage`,
  listen: "Listen for what gives its period away.", fits: ({ facts }) => !!facts.period && facts.period.name === name,
});

// Terms for something the playing does, matched to the fact that it does it.
/** @type {[RegExp, string][]} */
const SOUNDED = [
  [/^(rit|rall|allarg|riten)/, "rit"], [/^(accel|string)/, "accel"], [/^cresc/, "cresc"], [/^(dim|decresc)/, "dim"],
  [/^legato$/, "legato"], [/^staccato$/, "staccato"],
];
// Terms that say nothing about a passage on their own, or that a piano sound
// cannot show.
const UNHEARD = /^(.{1,3}$|a tempo|tempo primo|arco|pizz|con sord|senza|sim|sempre|segue|immer|molto|poco|meno|più|morendo|una corda|tre corde|mezza voce|sotto voce)/;
const plain = (text) => text.toLowerCase().replace(/\.$/, "");
const openingMark = (ex, word) => (ex.marks.texts.find(([at, text]) => at === 0 && plain(text) === word) || [])[1];
function term(names) {
  const words = names.map(plain);
  const sounded = SOUNDED.find(([re]) => words.some((w) => re.test(w)));
  if (sounded) return [HEARD[sounded[1]]];
  return words.filter((w) => !UNHEARD.test(w)).map((word) => ({
    practised: `<b>${word}</b>`, passage: `a passage marked ${word}`, listen: "Listen for how that word suits the music.", fits: (ex) => !!openingMark(ex, word),
  }));
}

// What one question practised that a piece could have.
function practisedBy(q) {
  const { objectiveId: id = "", about = [] } = q.meta;
  const answer = notation.plainText(q.answer);
  if (id.startsWith("aural-rhythm.")) return [metre((/\d\/\d/.exec(answer) || [/^[234]$/.test(answer) && `${answer}/4`])[0])];
  if (id.startsWith("aural-features.")) {
    const known = ANSWERS.find(([re]) => re.test(answer));
    return [known ? HEARD[known[1]] : PERIOD.test(answer) && period(answer)];
  }
  // The last thing a term question is about is the term's meaning.
  if (id.startsWith("terminology.terms.")) return term(about.slice(0, -1));
  if (id.startsWith("rhythm.")) return [metre(questionScope.metreOf(q))];
  if (id.includes("harmony.cadence")) {
    const type = Object.keys(CADENCES).find((name) => answer.toLowerCase().startsWith(name));
    return [type && cadence(type)];
  }
  const key = /^(keys|harmony)\./.test(id) && questionScope.keyOf(q);
  return [key && inKey(key)];
}

function claimsOf(questions) {
  const claims = questions.flatMap(({ q }) => practisedBy(q)).filter(Boolean);
  return [...new Map(claims.map((claim) => [claim.passage, claim])).values()];
}

const heardIn = ({ q: { meta } }) => meta.excerpt || (meta.stimulus && meta.stimulus.excerptId);

function choose({ session, excerpts, rng }) {
  const ids = new Set(session.map(heardIn));
  const works = new Set(excerpts.filter((ex) => ids.has(ex.id)).map((ex) => ex.work));
  const fresh = excerpts.filter((ex) => !works.has(ex.work));
  for (const correct of [true, false]) {
    for (const claim of rng.shuffle(claimsOf(session.filter((x) => !!x.correct === correct)))) {
      const fitting = fresh.filter(claim.fits);
      if (!fitting.length) continue;
      const { practised, passage, listen } = claim;
      return { practised, passage, listen, excerpt: rng.pick(fitting) };
    }
  }
  return null;
}

const api = { choose };

export default api;
