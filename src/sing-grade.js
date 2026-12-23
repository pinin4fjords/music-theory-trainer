/* sing-grade.js - pure analysis of a sung phrase for echo, memory and
 * sight-singing tasks. No Web Audio, no DOM: pitch-detector frames in, notes and
 * component scores out, so the grading can be unit-tested without a microphone.
 *
 *   segment(frames, target, opts) fixed-rate pitch frames -> one note per target
 *   grade(notes, target, opts)    notes vs target: pitch, intervals, rhythm, landing
 *
 * Frames are the detector's readings in arrival order, one every `hopMs`, so a
 * frame's index is its timestamp. A frame's `midi` may be fractional (the exact
 * detected pitch), and pitch is graded on that exact value. Rhythm is judged on
 * inter-onset intervals (when each note starts relative to the next), not on
 * how long the last note is held, because singers end phrases by trailing off.
 *
 * Default export: the module's API object.
 */

const DEFAULTS = Object.freeze({
  hopMs: 80,
  minClarity: 0.78,
  // A clarity this high with no usable pitch still means "something was
  // sung"; below it the take is treated as silence.
  voicedClarity: 0.5,
  rhythmTolerance: 0.25,
  passFraction: 0.8,
  rhythmPassFraction: 0.75,
});

// Pitches within this many semitones of the target count as spot on; further
// out, up to the task's tolerance, they pass but are reported as sharp or flat.
const MATCH_SEMITONES = 0.25;
// In semitones; under one, so a major interval sung minor doesn't count.
const INTERVAL_TOLERANCE = 0.75;

// Default pitch tolerance in semitones: nothing nearer another note passes.
const DEFAULT_TOLERANCE = 0.5;

const WEIGHTS_TIMED = { pitch: 0.4, intervals: 0.2, rhythm: 0.3, final: 0.1 };
const WEIGHTS_UNTIMED = { pitch: 0.6, intervals: 0.25, rhythm: 0, final: 0.15 };

function opt(opts, key) {
  return opts && opts[key] != null ? opts[key] : DEFAULTS[key];
}

// Costs that decide where a take is cut into notes. The unit is one frame that
// fits no note. The target only breaks near-ties: a PRIOR is small beside a gap
// or a semitone held for a few frames.
//
// Wavering this far from a note's own pitch is free (vibrato, detector noise).
const WAVER_SEMITONES = 0.4;
const STRAY_FRAME = 1;
// A note steady for only one or two frames is more likely a slide or a scoop,
// unless there is a gap on both sides of it.
const BRIEF_NOTE = { joinedOn: [1.5, 1.5, 1], alone: [1.5, 0.8, 0] };
// An unclear frame inside a note: a breath or consonant usually starts a new one.
const GAP = 0.8;
const GAP_PER_FRAME = 0.1;
// Each note whose length or pitch disagrees with the target.
const PRIOR = 0.1;

// Two notes this close in pitch, with no gap, sound like one held note.
const SAME_NOTE_SEMITONES = 0.25;
// This many steady frames, this far from the note they fall in, are an extra note.
const EXTRA_NOTE_FRAMES = 3;
const EXTRA_NOTE_SEMITONES = 0.75;

// How long the last note may have been held, as multiples of its written
// length. It is the only length the rhythm leaves free, so each guess gives a
// tempo for the notes before it.
const LAST_NOTE_HOLDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

function gapBefore(clear, f) {
  return f === 0 || f === clear.length || clear[f].i - clear[f - 1].i > 1;
}

// For a note starting at clear frame `from`, the cheapest way to account for
// the frames up to each later start `to`: `{ cost, midi, last }`, with the
// note's pitch and last frame. One frame at most, a detector blip, may be left
// over after the last; anything longer was sung, so it counts.
function notesFrom(clear, from) {
  const spans = [];
  const sorted = [];
  let gaps = 0;
  for (let end = from; end < clear.length; end++) {
    const frame = clear[end];
    let at = sorted.length;
    while (at > 0 && sorted[at - 1] > frame.midi) at--;
    sorted.splice(at, 0, frame.midi);
    const unclear = end > from ? frame.i - clear[end - 1].i - 1 : 0;
    if (unclear) gaps += GAP + GAP_PER_FRAME * unclear;
    const midi = sorted[Math.floor(sorted.length / 2)];
    let cost = gaps;
    let steady = 0;
    sorted.forEach(function (m) {
      const off = Math.abs(m - midi) - WAVER_SEMITONES;
      if (off <= 0) steady++;
      else cost += Math.min(STRAY_FRAME, off);
    });
    if (steady < 3) {
      const alone = gapBefore(clear, from) && gapBefore(clear, end + 1);
      cost += (alone ? BRIEF_NOTE.alone : BRIEF_NOTE.joinedOn)[steady];
    }
    const held = { cost: cost, midi: midi, last: end };
    const shorter = spans[end];
    const leavesBlip = shorter && shorter.last === end - 1 && shorter.cost + STRAY_FRAME < cost;
    spans[end + 1] = leavesBlip ? Object.assign({}, shorter, { cost: shorter.cost + STRAY_FRAME }) : held;
  }
  return spans;
}

// The cheapest division of the clear frames into one note per target at one
// tempo, as `{ cost, starts }`, `starts` being indexes into `clear`; null if none
// costs less than `limit`.
function divide(clear, spans, target, beats, framesPerBeat, limit) {
  const n = target.midis.length;
  const count = clear.length;
  // best[f]: cost of all before clear frame f, given that the current note starts there.
  let best = clear.map(function (_, f) { return f <= 1 ? f * STRAY_FRAME : Infinity; });
  const cameFrom = [];
  for (let note = 0; note < n; note++) {
    const isLast = note === n - 1;
    const expected = beats[note] * framesPerBeat;
    const next = new Array(count + 1).fill(Infinity);
    const from = new Array(count + 1).fill(-1);
    for (let start = note; start < count; start++) {
      if (best[start] >= limit) continue;
      for (let to = isLast ? count : start + 1; to <= count - (n - 1 - note); to++) {
        const span = spans[start][to];
        let cost = best[start] + span.cost;
        if (cost >= next[to] || cost >= limit) continue;
        if (Math.abs(pcOffset(span.midi, target.midis[note])) > DEFAULT_TOLERANCE) cost += PRIOR;
        if (!isLast) cost += PRIOR * Math.min(1, Math.abs(clear[to].i - clear[start].i - expected) / expected);
        if (cost < next[to]) { next[to] = cost; from[to] = start; }
      }
    }
    cameFrom.push(from);
    best = next;
  }
  if (best[count] >= limit) return null;
  const starts = [];
  for (let note = n - 1, to = count; note >= 0; note--) {
    to = cameFrom[note][to];
    starts.unshift(to);
  }
  return { cost: best[count], starts: starts };
}

// Whether a note's frames hold a second steady pitch. An octave away is the
// detector misreading the same note.
function holdsExtraNote(noteFrames, midi) {
  let run = [];
  return noteFrames.some(function (f) {
    if (Math.abs(pcOffset(f.midi, midi)) < EXTRA_NOTE_SEMITONES) run = [];
    else if (run.length && Math.abs(f.midi - run[0]) <= WAVER_SEMITONES) run.push(f.midi);
    else run = [f.midi];
    return run.length >= EXTRA_NOTE_FRAMES;
  });
}

// Split frames into one note per target note. Returns `{ notes, reason }`:
// notes is an array of `{ midi, onsetMs, endMs, joined, extra }`, or null with
// reason "silent" (no voice heard), "unclear" (voice heard but no stable pitch)
// or "short" (some pitch, but fewer clear frames than notes). `joined` marks a
// note with neither a gap nor a change of pitch to show where it started, and
// `extra` one that takes in another note the target has no place for.
//
//   target.midis, target.durations   as for grade()
//
// Of all the ways to cut the take into that many notes, this finds the one that
// best explains the whole of it: each note steady in pitch, and gaps between
// notes rather than inside them. A repeated note sung without a break leaves no
// trace, so the target's rhythm and pitches settle only what the sound leaves
// open. The pitches returned are always the ones sung.
function segment(frames, target, opts) {
  const hopMs = opt(opts, "hopMs");
  const minClarity = opt(opts, "minClarity");
  const voiced = opt(opts, "voicedClarity");
  const n = target.midis.length;

  const all = frames || [];
  const clear = [];
  all.forEach(function (f, i) {
    if (f && f.midi != null && (f.clarity || 0) >= minClarity) clear.push({ i: i, midi: f.midi });
  });
  if (!clear.length) {
    const heard = all.some(function (f) { return f && (f.clarity || 0) >= voiced; });
    return { notes: null, reason: heard ? "unclear" : "silent" };
  }
  if (!n || clear.length < n) return { notes: null, reason: "short" };

  const spans = clear.map(function (_, f) { return notesFrom(clear, f); });
  const beats = target.durations || target.midis.map(function () { return 1; });
  const lastBeats = beats[n - 1];
  const beatsBefore = beats.reduce(function (sum, b) { return sum + b; }, 0) - lastBeats;
  const heardFrames = clear[clear.length - 1].i + 1 - clear[0].i;

  let best = { cost: Infinity, starts: [] };
  LAST_NOTE_HOLDS.forEach(function (hold) {
    best = divide(clear, spans, target, beats, heardFrames / (beatsBefore + hold * lastBeats), best.cost) || best;
  });

  const notes = [];
  best.starts.forEach(function (start, i) {
    const { midi, last } = spans[start][i === n - 1 ? clear.length : best.starts[i + 1]];
    const joined = !gapBefore(clear, start) && i > 0 && Math.abs(midi - notes[i - 1].midi) <= SAME_NOTE_SEMITONES;
    notes.push({
      midi: midi,
      onsetMs: clear[start].i * hopMs,
      endMs: (clear[last].i + 1) * hopMs,
      joined: joined,
      extra: holdsExtraNote(clear.slice(start, last + 1), midi),
    });
  });
  return { reason: null, notes: notes };
}

// Signed pitch-class distance from expected to detected, in (-6, 6].
function pcOffset(detMidi, expMidi) {
  let d = (((detMidi - expMidi) % 12) + 12) % 12;
  if (d > 6) d -= 12;
  return d;
}

// Score sung inter-onset intervals against target durations (in beats). The
// tempo is whichever single scale puts the most intervals in time, so a phrase
// sung uniformly faster or slower is not penalised and one misjudged note
// cannot drag every other note out of tolerance with it. The lengths either side
// of an onset marked in `guessedOnset` are unknown, so they earn nothing.
function gradeRhythm(onsetsMs, durations, guessedOnset, opts) {
  const tol = opt(opts, "rhythmTolerance");
  const slack = opt(opts, "hopMs") / 2;
  const det = [];
  const tgt = [];
  for (let i = 0; i + 1 < onsetsMs.length && i < durations.length; i++) {
    det.push(onsetsMs[i + 1] - onsetsMs[i]);
    tgt.push(durations[i]);
  }
  const total = det.length;
  if (!total) return null;

  function classify(scale) {
    return det.map(function (d, i) {
      if (guessedOnset[i] || guessedOnset[i + 1]) return null;
      const exp = tgt[i] * scale;
      if (Math.abs(d - exp) <= tol * exp + slack) return "ok";
      return d > exp ? "long" : "short";
    });
  }

  /** @type {{ ok: number, timing: (string | null)[] } | null} */
  let best = null;
  det.forEach(function (d, i) {
    if (!(tgt[i] > 0)) return;
    const timing = classify(d / tgt[i]);
    const ok = timing.filter(function (t) { return t === "ok"; }).length;
    if (!best || ok > best.ok) best = { ok: ok, timing: timing };
  });
  if (!best) return null;
  return { matched: best.ok, total: total, score: best.ok / total, timing: best.timing };
}

function listNotes(idxs) {
  const nums = idxs.map(function (i) { return i + 1; });
  if (nums.length === 1) return "note " + nums[0];
  return "notes " + nums.slice(0, -1).join(", ") + " and " + nums[nums.length - 1];
}

function notesWere(idxs, phrase) {
  return `${listNotes(idxs)} ${idxs.length === 1 ? "was" : "were"} ${phrase}`;
}

function pitchFeedback(perNote) {
  const parts = [];
  const off = [];
  const unsung = [];
  const extra = [];
  perNote.forEach(function (p, i) {
    if (p.unsung) unsung.push(i);
    else if (p.extra) extra.push(i);
    else if (p.pitch === "miss") off.push(i);
  });
  if (unsung.length) parts.push(notesWere(unsung, "not heard"));
  if (extra.length) parts.push(`extra sound around ${listNotes(extra)}`);
  if (off.length) {
    const dirs = off.map(function (i) { return perNote[i].offset > 0 ? "high" : "low"; });
    const same = dirs.every(function (d) { return d === dirs[0]; });
    parts.push(notesWere(off, same ? `too ${dirs[0]}` : "off pitch"));
  }
  ["sharp", "flat"].forEach(function (dir) {
    const idxs = [];
    perNote.forEach(function (p, i) {
      if (p.pitch === "close" && (p.offset > 0) === (dir === "sharp")) idxs.push(i);
    });
    if (idxs.length) parts.push(notesWere(idxs, `slightly ${dir}`));
  });
  return parts.join("; ");
}

// In-tune notes sung in a different octave from most of the phrase: each
// note's pitch class was right but the shape of the phrase broke.
function octaveJumps(perNote, expected) {
  const octaves = perNote.map(function (p, i) {
    return p.pitch === "miss" ? null : Math.round((p.midi - expected[i]) / 12);
  });
  const counts = {};
  let usual = null;
  octaves.forEach(function (o) {
    if (o == null) return;
    counts[o] = (counts[o] || 0) + 1;
    if (usual == null || counts[o] > counts[usual]) usual = o;
  });
  const idxs = [];
  octaves.forEach(function (o, i) { if (o != null && o !== usual) idxs.push(i); });
  return idxs;
}

function octaveFeedback(jumps) {
  return jumps.length ? notesWere(jumps, "in the wrong octave") : "";
}

const TIMING_PHRASE = { long: "held too long", short: "cut short" };

function rhythmFeedback(timing) {
  const parts = [];
  ["long", "short"].forEach(function (kind) {
    const idxs = [];
    timing.forEach(function (t, i) { if (t === kind) idxs.push(i); });
    if (!idxs.length) return;
    parts.push(notesWere(idxs, TIMING_PHRASE[kind]));
  });
  return parts.join("; ");
}

// "match" is spot on; "close" is within tolerance but inexact, so leniency
// reads as "nearly" rather than "correct".
function classifyPitch(dist, tolerance) {
  if (dist <= Math.min(MATCH_SEMITONES, tolerance)) return "match";
  return dist <= tolerance ? "close" : "miss";
}

function capitalise(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

// Grade sung notes against a target phrase.
//   target.midis       expected MIDI notes
//   target.durations   optional note lengths in beats; omit to skip rhythm
//   target.tolerance   pitch tolerance in semitones, fractional (a whole
//                      phrase may sit in any octave, but not jump between them)
// Returns separate pitch, interval, rhythm (null when untimed) and final-note
// results, a per-note breakdown, a combined 0..1 score, a scheduling quality,
// a pass flag and a one-line feedback sentence.
function grade(notes, target, opts) {
  const expected = target.midis || [];
  const n = expected.length;
  const tolerance = target.tolerance != null ? target.tolerance : DEFAULT_TOLERANCE;
  const durations = target.durations || null;
  const passFraction = opt(opts, "passFraction");
  const rhythmPass = opt(opts, "rhythmPassFraction");

  const sung = notes || [];
  const perNote = expected.map(function (exp, i) {
    const s = sung[i];
    if (!s) return { midi: null, pitch: "miss", offset: 0, timing: null, unsung: false, extra: false };
    const offset = pcOffset(s.midi, exp);
    return { midi: s.midi, pitch: classifyPitch(Math.abs(offset), tolerance), offset: offset, timing: null, unsung: false, extra: false };
  });
  // One unbroken pitch can be a repeated note, but where the target moves it is
  // one note sung for two, and the one it does not match was left out.
  const guessedOnset = expected.map(function (exp, i) {
    if (!sung[i] || !sung[i].joined || exp === expected[i - 1]) return false;
    const prev = perNote[i - 1], here = perNote[i];
    const missing = prev.pitch === "miss" && !prev.unsung ? prev : here;
    if (missing.pitch !== "miss") return false;
    missing.unsung = true;
    return true;
  });
  perNote.forEach(function (p, i) {
    if (!sung[i] || !sung[i].extra || p.unsung) return;
    p.extra = true;
    p.pitch = "miss";
  });

  const pitchMatched = perNote.filter(function (p) { return p.pitch !== "miss"; }).length;
  const pitch = { matched: pitchMatched, total: n, score: n ? pitchMatched / n : 0 };

  let intMatched = 0;
  const intTotal = Math.max(0, n - 1);
  for (let i = 0; i < Math.min(sung.length, n) - 1; i++) {
    const ds = sung[i + 1].midi - sung[i].midi;
    const es = expected[i + 1] - expected[i];
    if (Math.abs(ds - es) <= INTERVAL_TOLERANCE) intMatched++;
  }
  const intervals = { matched: intMatched, total: intTotal, score: intTotal ? intMatched / intTotal : 1 };

  let rhythm = null;
  if (durations && sung.length === n) {
    rhythm = gradeRhythm(sung.map(function (s) { return s.onsetMs; }), durations, guessedOnset, opts);
    if (rhythm) rhythm.timing.forEach(function (t, i) { perNote[i].timing = t; });
  }

  const finalOk = n > 0 && perNote[n - 1].pitch !== "miss";

  const w = rhythm ? WEIGHTS_TIMED : WEIGHTS_UNTIMED;
  const combined = sung.length === 0 ? 0
    : w.pitch * pitch.score + w.intervals * intervals.score + w.rhythm * (rhythm ? rhythm.score : 0) + w.final * (finalOk ? 1 : 0);

  const jumps = octaveJumps(perNote, expected);
  const pitchPass = sung.length > 0 && pitch.score >= passFraction && finalOk && !jumps.length;
  const rhythmOk = !rhythm || rhythm.score >= rhythmPass;
  const pass = pitchPass && rhythmOk;
  // The scheduler promotes at quality >= passFraction, so the quality it is
  // given must sit on the same side of that line as the verdict shown.
  const quality = pass ? Math.max(combined, passFraction) : Math.min(combined, passFraction - 0.01);

  const pitchMsg = [pitchFeedback(perNote), octaveFeedback(jumps)].filter(Boolean).join("; ");
  const rhythmMsg = rhythm ? rhythmFeedback(rhythm.timing) : "";
  let feedback;
  if (!pitchMsg && !rhythmMsg) {
    feedback = rhythm ? "Pitch and rhythm matched." : "Pitch matched.";
  } else if (!pitchMsg) {
    feedback = `Pitch shape matched; ${rhythmMsg}.`;
  } else if (rhythm && rhythm.matched === rhythm.total) {
    feedback = `Rhythm matched; ${pitchMsg}.`;
  } else {
    feedback = capitalise([pitchMsg, rhythmMsg].filter(Boolean).join("; ")) + ".";
  }

  return {
    pitch: pitch,
    intervals: intervals,
    rhythm: rhythm,
    finalOk: finalOk,
    perNote: perNote,
    combined: combined,
    quality: quality,
    pass: pass,
    feedback: feedback,
  };
}

// Credit for a multi-phrase echo: enough phrases correct, and the last one
// among them, since a sequence that falls apart at the end has not landed.
//   results   one { correct, quality } per phrase, in order
function gradePhrases(results, opts) {
  const n = results.length;
  if (!n) return { correct: 0, pass: false, quality: 0 };
  const correct = results.filter(function (r) { return r.correct; }).length;
  return {
    correct: correct,
    pass: correct / n >= opt(opts, "passFraction") && results[n - 1].correct,
    quality: results.reduce(function (s, r) { return s + r.quality; }, 0) / n,
  };
}

const api = { segment: segment, grade: grade, gradePhrases: gradePhrases, DEFAULTS: DEFAULTS, DEFAULT_TOLERANCE: DEFAULT_TOLERANCE };

export default api;
