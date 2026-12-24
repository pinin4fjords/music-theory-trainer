/* ui/quiz/lead-in.js - plays what an examiner plays before a test's music: the
 * key chord, the starting note and a count-in (a question's `lead`, see
 * content/aural/helpers.js leadFor).
 *
 * Default export: the module's API object.
 *   schedule(lead)   -> { list, ms }: its audio.events entries, timed in seconds,
 *                       and when the music after it should start
 *   play(audio, lead) -> how long until the music after it should start
 *   before(audio, q) -> the question with its lead sounding before its music, or
 *                       before the first phrase of a set
 */
import helpers from "../../content/aural/helpers.js";

const schedule = helpers.leadSound;

function play(audio, lead) {
  const { list, ms } = schedule(lead);
  if (list.length) audio.events(list, 1);
  return ms;
}

function before(audio, q) {
  if (!q.lead) return q;
  // { leadMs } tells an answer mode that listens afterwards how much longer to wait.
  const led = (music) => () => {
    const leadMs = play(audio, q.lead);
    audio.after(music, leadMs);
    return { leadMs };
  };
  if (q.audio) return Object.assign({}, q, { audio: led(q.audio) });
  const phrases = q.micTask.phrases.map((ph, i) => (i ? ph : Object.assign({}, ph, { audioFn: led(ph.audioFn) })));
  return Object.assign({}, q, { micTask: Object.assign({}, q.micTask, { phrases }) });
}

const api = { schedule, play, before };

export default api;
