// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/quiz/lead-in.js - plays what an examiner plays before a test's music: the
 * key chord, the starting note and a count-in (a question's `lead`, see
 * content/aural/helpers.js leadFor).
 *
 * Default export: the module's API object.
 *   schedule(lead)   -> { list, ms }: its audio.events entries, timed in seconds,
 *                       and when the music after it should start
 *   play(audio, lead) -> how long until the music after it should start
 *   opening(lead)    -> the lead without its count-in
 *   settled(music)   -> what music() would play if it began now, to be played later.
 *                       A question's audio whose sound can change has settle() for this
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

const opening = ({ chord, note }) => ({ chord, note });
const settled = (music) => (music.settle ? music.settle() : music);

function before(audio, q) {
  if (!q.lead) return q;
  // { leadMs } tells an answer mode that listens afterwards how much longer to wait.
  const led = (music) => () => {
    const next = settled(music);
    const leadMs = play(audio, q.lead);
    audio.after(next, leadMs);
    return { leadMs };
  };
  if (q.audio) return Object.assign({}, q, { audio: led(q.audio) });
  const phrases = q.micTask.phrases.map((ph, i) => (i ? ph : Object.assign({}, ph, { audioFn: led(ph.audioFn) })));
  return Object.assign({}, q, { micTask: Object.assign({}, q.micTask, { phrases }) });
}

const api = { schedule, play, opening, settled, before };

export default api;
