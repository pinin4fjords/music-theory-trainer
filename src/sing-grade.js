/* sing-grade.js - pure analysis of a sung phrase for echo, memory and
 * sight-singing tasks. No Web Audio, no DOM: pitch-detector frames in, notes and
 * component scores out, so the grading can be unit-tested without a microphone.
 *
 *   segment(frames, target, opts) fixed-rate pitch frames -> one note per target
 *   fit(played, target)           notes played on a piano -> one per target, and extras
 *   grade(take, target, opts)     notes vs target: pitch, intervals, rhythm, landing
 *
 * Frames are the detector's readings in arrival order, one every `hopMs`, so a
 * frame's index is its timestamp. A frame's `midi` may be fractional (the exact
 * detected pitch), and pitch is graded on that exact value. Rhythm is judged on
 * inter-onset intervals (when each note starts relative to the next), not on
 * how long the last note is held, because singers end phrases by trailing off.
 *
 * Default export: the module's API object.
 */

import music from "./music.js";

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

// No one performs faster than this, and at a tempo near zero notes struck all at
// once would be in time.
const FASTEST_BEAT_MS = 160;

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

// A cough or hum beside the phrase: a sound this short, with at least this much
// silence on each side of it, and more than the singer leaves between notes.
const STRAY_SOUND_FRAMES = 4;
const APART_FRAMES = 4;
const APART_FROM_USUAL = 2;
// More short sounds than this are how the phrase is being sung.
const MAX_STRAY_SOUNDS = 3;
// A reading of the take this much dearer than another, in the costs above, has
// had to run a sound into a note across a silence.
const CLEARLY_WORSE = 1;
// A note this far from the one before is certainly a new one.
const NEW_NOTE_SEMITONES = 0.5;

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
    let low = 0;
    let high = sorted.length - 1;
    for (; midi - sorted[low] > WAVER_SEMITONES; low++) cost += Math.min(STRAY_FRAME, midi - sorted[low] - WAVER_SEMITONES);
    for (; sorted[high] - midi > WAVER_SEMITONES; high--) cost += Math.min(STRAY_FRAME, sorted[high] - midi - WAVER_SEMITONES);
    const steady = high - low + 1;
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

// The clear frames cut into one note per target note, as `{ cost, notes }`, or
// null if there are fewer frames than notes. See segment().
function cut(clear, target, hopMs) {
  const n = target.midis.length;
  if (!n || clear.length < n) return null;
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
    const gap = gapBefore(clear, start);
    notes.push({
      midi: midi,
      onsetMs: clear[start].i * hopMs,
      gap: gap,
      joined: !gap && i > 0 && Math.abs(midi - notes[i - 1].midi) <= SAME_NOTE_SEMITONES,
      holdsExtra: holdsExtraNote(clear.slice(start, last + 1), midi),
    });
  });
  return { cost: best.cost, notes: notes };
}

// How many of the notes may be one sung note cut in two. Where the target moves,
// only a change of pitch shows a new note, as a gap may be a lost frame. A
// repeated note needs a gap if it ends the phrase, when it may be still to come,
// unless `heldOut` says that nothing more is.
function uncertainNotes(notes, target, heldOut) {
  const n = notes.length;
  return notes.filter(function (note, i) {
    if (i === 0 || Math.abs(note.midi - notes[i - 1].midi) > NEW_NOTE_SEMITONES) return false;
    const repeats = target.midis[i] === target.midis[i - 1];
    return !repeats || !(note.gap || heldOut || i < n - 1);
  }).length;
}

// The sounds that long silences divide a take into, as `{ frames, short }`.
function soundsApart(clear, noteCount) {
  const gaps = [];
  for (let f = 1; f < clear.length; f++) {
    const gap = clear[f].i - clear[f - 1].i - 1;
    if (gap) gaps.push(gap);
  }
  // The middle one of the joins between notes, most of which may have no gap.
  // The longest two may set apart a sound at each end.
  const usual = gaps.sort(function (a, b) { return b - a; })[Math.max(2, Math.floor(noteCount / 2))] || 0;
  const apart = Math.max(APART_FRAMES, APART_FROM_USUAL * usual);
  const sounds = [];
  clear.forEach(function (frame, f) {
    if (f === 0 || frame.i - clear[f - 1].i - 1 >= apart) sounds.push([]);
    sounds[sounds.length - 1].push(frame);
  });
  return sounds.map(function (frames) {
    return { frames: frames, short: frames[frames.length - 1].i - frames[0].i < STRAY_SOUND_FRAMES };
  });
}

// The ways to leave out short sounds, most first. Two in a row are being sung.
function strayChoices(sounds) {
  const short = sounds.map(function (_, i) { return i; }).filter(function (i) { return sounds[i].short; });
  if (short.length > MAX_STRAY_SOUNDS) return [];
  const choices = [];
  for (let bits = 1; bits < 1 << short.length; bits++) {
    const strays = short.filter(function (_, k) { return bits & (1 << k); });
    if (strays.every(function (i, k) { return k === 0 || i - strays[k - 1] > 1; })) choices.push(strays);
  }
  return choices.sort(function (a, b) { return b.length - a.length; });
}

// The take as `{ notes, strays }`, `strays` counting the sounds left out. One is
// left out only if the rest has every note without it and matches the target
// better, so a short note that belongs to the phrase stays.
function cutWithoutStrays(clear, target, hopMs) {
  const whole = cut(clear, target, hopMs);
  if (!whole) return null;
  function matches(notes) {
    return notes.filter(function (note, i) { return Math.abs(pcOffset(note.midi, target.midis[i])) <= DEFAULT_TOLERANCE; }).length;
  }
  const wholeMatches = matches(whole.notes);
  const asSung = { notes: whole.notes, strays: 0 };
  if (wholeMatches === target.midis.length && whole.cost <= CLEARLY_WORSE) return asSung;
  const sounds = soundsApart(clear, target.midis.length);
  for (const strays of strayChoices(sounds)) {
    const rest = cut(sounds.filter(function (_, i) { return !strays.includes(i); }).flatMap(function (s) { return s.frames; }), target, hopMs);
    if (!rest || uncertainNotes(rest.notes, target, true)) continue;
    const better = matches(rest.notes) - wholeMatches;
    if (better > 0 || (better === 0 && whole.cost - rest.cost > CLEARLY_WORSE)) return { notes: rest.notes, strays: strays.length };
  }
  return asSung;
}

// Split frames into one note per target note. Returns
// `{ notes, reason, complete, strays }`: notes is an array of
// `{ midi, onsetMs, gap, joined, holdsExtra }`, or null with reason "silent" (no
// voice heard), "unclear" (voice heard but no stable pitch) or "short" (some
// pitch, but fewer clear frames than notes). `joined` marks a note with neither a
// gap nor a change of pitch to show where it started, and `holdsExtra` one that
// takes in another note the target has no place for. The take is `complete` when
// no note is still to come, and `strays` counts the sounds left out of it.
//
//   target.midis, target.durations   as for grade()
//
// Of all the ways to cut the take into that many notes, this finds the one that
// best explains the whole of it: each note steady in pitch, and gaps between
// notes rather than inside them. A repeated note sung without a break leaves no
// trace, so the target's rhythm and pitches settle only what the sound leaves
// open. The pitches returned are always the ones sung. A short sound that
// stands apart, such as a cough, is left out if the rest has every note.
function segment(frames, target, opts) {
  const hopMs = opt(opts, "hopMs");
  const minClarity = opt(opts, "minClarity");
  const voiced = opt(opts, "voicedClarity");

  const all = frames || [];
  const clear = [];
  all.forEach(function (f, i) {
    if (f && f.midi != null && (f.clarity || 0) >= minClarity) clear.push({ i: i, midi: f.midi });
  });
  const none = function (reason) { return { notes: null, reason: reason, complete: false, strays: 0 }; };
  if (!clear.length) {
    return none(all.some(function (f) { return f && (f.clarity || 0) >= voiced; }) ? "unclear" : "silent");
  }
  const take = cutWithoutStrays(clear, target, hopMs);
  if (!take) return none("short");
  return { notes: take.notes, reason: null, complete: !uncertainNotes(take.notes, target, false), strays: take.strays };
}

// Costs of matching played notes to the target, in mistakes. The small ones only
// choose between equal numbers of mistakes: an extra or missing note is likelier
// before or after the notes that match than among them, a missing one likelier
// still to be at the end, and a note an octave from the rest to be the slip.
const MISTAKE = 1;
const AMONG_MATCHES = 0.01;
const OTHER_OCTAVE = 0.001;

function median(values) {
  return values.slice().sort(function (a, b) { return a - b; })[Math.floor(values.length / 2)];
}

// Match the notes of a piano take to the target with the fewest mistakes, each
// a wrong, missing or extra note. Returns `{ notes, extras }`: one note per
// target, null where it was missed, and `{ midi, onsetMs, after }` for each extra
// one, `after` being the index of the target note it follows (-1 before the first).
function fit(played, target) {
  const n = target.midis.length;
  const m = played.length;
  const octave = m && n ? Math.round((median(played.map(function (p) { return p.midi; })) - median(target.midis)) / 12) : 0;
  function pairCost(p, t) {
    const off = played[p].midi - target.midis[t];
    if (Math.abs(pcOffset(played[p].midi, target.midis[t])) > DEFAULT_TOLERANCE) return MISTAKE;
    return Math.round(off / 12) === octave ? 0 : OTHER_OCTAVE;
  }
  function extraCost(t) { return MISTAKE + (t > 0 && t < n ? AMONG_MATCHES : 0); }
  function missCost(p) { return MISTAKE + (p < m ? AMONG_MATCHES : 0); }
  // cost[p][t]: the first p notes played against the first t of the target.
  /** @type {number[][]} */
  const cost = [];
  for (let p = 0; p <= m; p++) {
    cost.push([]);
    for (let t = 0; t <= n; t++) {
      cost[p].push(p || t ? Math.min(
        p && t ? cost[p - 1][t - 1] + pairCost(p - 1, t - 1) : Infinity,
        p ? cost[p - 1][t] + extraCost(t) : Infinity,
        t ? cost[p][t - 1] + missCost(p) : Infinity
      ) : 0);
    }
  }
  const notes = new Array(n).fill(null);
  const extras = [];
  for (let p = m, t = n; p || t;) {
    if (p && t && cost[p][t] === cost[p - 1][t - 1] + pairCost(p - 1, t - 1)) {
      notes[--t] = played[--p];
    } else if (p && cost[p][t] === cost[p - 1][t] + extraCost(t)) {
      const { midi, onsetMs } = played[--p];
      extras.unshift({ midi, onsetMs, after: t - 1 });
    } else {
      t--;
    }
  }
  return { notes: notes, extras: extras };
}

// Signed pitch-class distance from expected to detected, in (-6, 6].
function pcOffset(detMidi, expMidi) {
  let d = (((detMidi - expMidi) % 12) + 12) % 12;
  if (d > 6) d -= 12;
  return d;
}

// Score inter-onset intervals against target durations (in beats). The tempo is
// whichever single scale puts the most intervals in time, so a phrase performed
// uniformly faster or slower is not penalised and one misjudged note cannot drag
// every other note out of tolerance with it. The lengths either side of an onset
// marked in `guessedOnset` are unknown, so they earn nothing.
//
// A slip (a null onset for a missing note, or an extra one) is already a mistake
// of pitch, so it costs nothing more if the note before it kept its own length, or
// if the note after it still came in time. A missing note's own length earns
// nothing, but counts in the total.
function gradeRhythm(onsetsMs, durations, guessedOnset, extras, opts) {
  const tol = opt(opts, "rhythmTolerance");
  const slack = opt(opts, "hopMs") / 2;
  const total = onsetsMs.length - 1;
  // Each stretch from one note to the next one heard, with the lengths it may
  // have.
  const stretches = [];
  onsetsMs.forEach(function (onset, i) {
    if (onset == null) return;
    let next = i + 1;
    while (next < onsetsMs.length && onsetsMs[next] == null) next++;
    if (next === onsetsMs.length) return;
    const extra = extras.find(function (e) { return e.after >= i && e.after < next; });
    const beats = durations.slice(i, next).reduce(function (sum, d) { return sum + d; }, 0);
    stretches.push({
      note: i,
      known: !guessedOnset[i] && !guessedOnset[next],
      readings: [
        { ms: (extra ? extra.onsetMs : onsetsMs[next]) - onset, beats: durations[i] },
        { ms: onsetsMs[next] - onset, beats: beats },
      ],
    });
  });
  if (!stretches.length) return null;

  function atTempo(beatMs) {
    const timing = onsetsMs.map(function () { return null; });
    let matched = 0;
    stretches.forEach(function (s) {
      if (!s.known) return;
      const inTime = s.readings.some(function (r) {
        const exp = r.beats * beatMs;
        return Math.abs(r.ms - exp) <= tol * exp + slack;
      });
      const [own] = s.readings;
      if (inTime) matched++;
      timing[s.note] = inTime ? "ok" : own.ms > own.beats * beatMs ? "long" : "short";
    });
    return { matched: matched, timing: timing };
  }

  let best = atTempo(FASTEST_BEAT_MS);
  stretches.forEach(function (s) {
    s.readings.forEach(function (r) {
      if (!(r.beats > 0)) return;
      const tried = atTempo(Math.max(FASTEST_BEAT_MS, r.ms / r.beats));
      if (tried.matched > best.matched) best = tried;
    });
  });
  return { matched: best.matched, total: total, score: best.matched / total, timing: best.timing };
}

function listNotes(idxs) {
  return (idxs.length === 1 ? "note " : "notes ") + music.andList(idxs.map(function (i) { return i + 1; }));
}

function notesWere(idxs, phrase) {
  return `${listNotes(idxs)} ${idxs.length === 1 ? "was" : "were"} ${phrase}`;
}

// `extras` are `{ after }`, the index of the target note each follows (-1 before the
// first), and `kind` what is extra: a note, or a clap.
function extrasFeedback(extras, kind) {
  if (!extras.length) return "";
  const after = [...new Set(extras.map(function (e) { return e.after; }))].filter(function (i) { return i >= 0; });
  const places = [];
  if (extras[0].after < 0) places.push("before note 1");
  if (after.length) places.push("after " + listNotes(after));
  return `${extras.length === 1 ? `an extra ${kind}` : `${extras.length} extra ${kind}s`} ${music.andList(places)}`;
}

function pitchFeedback(perNote) {
  const parts = [];
  const off = [];
  const unsung = [];
  const extra = [];
  perNote.forEach(function (p, i) {
    if (p.unsung) unsung.push(i);
    else if (p.holdsExtra) extra.push(i);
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

// What to add about `count` noises left out of a take: the kind of `sound`, and the
// `whole` they were apart from.
function straysFeedback(count, sound, whole) {
  if (!count) return "";
  return count === 1 ? ` A ${sound} apart from the ${whole} was ignored.` : ` ${count} ${sound}s apart from the ${whole} were ignored.`;
}

// The scheduler promotes at quality >= DEFAULTS.passFraction, so the quality it is
// given must sit on the same side of that line as the verdict shown.
function qualityFor(pass, score) {
  return pass ? Math.max(score, DEFAULTS.passFraction) : Math.min(score, DEFAULTS.passFraction - 0.01);
}

// Grade a take against a target phrase.
//   take               { notes, extras, strays } from segment() or fit(), a note
//                      per target (null where one is missing); null for no take
//   target.midis       expected MIDI notes
//   target.durations   optional note lengths in beats; omit to skip rhythm
//   target.tolerance   pitch tolerance in semitones, fractional (a whole
//                      phrase may sit in any octave, but not jump between them)
// Returns separate pitch, interval, rhythm (null when untimed) and final-note
// results, a per-note breakdown, a combined 0..1 score, a scheduling quality,
// a pass flag and a one-line feedback sentence.
function grade(take, target, opts) {
  const expected = target.midis || [];
  const n = expected.length;
  const tolerance = target.tolerance != null ? target.tolerance : DEFAULT_TOLERANCE;
  const durations = target.durations || null;
  const passFraction = opt(opts, "passFraction");
  const rhythmPass = opt(opts, "rhythmPassFraction");

  const sung = (take && take.notes) || [];
  const extras = (take && take.extras) || [];
  const extraAfter = new Set(extras.map(function (e) { return e.after; }));
  const perNote = expected.map(function (exp, i) {
    const s = sung[i];
    if (!s) return { midi: null, pitch: "miss", offset: 0, timing: null, unsung: true, holdsExtra: false };
    const offset = pcOffset(s.midi, exp);
    return { midi: s.midi, pitch: classifyPitch(Math.abs(offset), tolerance), offset: offset, timing: null, unsung: false, holdsExtra: false };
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
    if (!sung[i] || !sung[i].holdsExtra || p.unsung) return;
    p.holdsExtra = true;
    p.pitch = "miss";
  });

  const pitchMatched = perNote.filter(function (p) { return p.pitch !== "miss"; }).length;
  const pitch = { matched: pitchMatched, total: n, score: n ? Math.max(0, pitchMatched - extras.length) / n : 0 };

  let intMatched = 0;
  const intTotal = Math.max(0, n - 1);
  for (let i = 0; i < intTotal; i++) {
    if (!sung[i] || !sung[i + 1] || extraAfter.has(i)) continue;
    const ds = sung[i + 1].midi - sung[i].midi;
    const es = expected[i + 1] - expected[i];
    if (Math.abs(ds - es) <= INTERVAL_TOLERANCE) intMatched++;
  }
  const intervals = { matched: intMatched, total: intTotal, score: intTotal ? intMatched / intTotal : 1 };

  let rhythm = null;
  if (durations) {
    rhythm = gradeRhythm(expected.map(function (_, i) { return sung[i] ? sung[i].onsetMs : null; }), durations, guessedOnset, extras, opts);
    if (rhythm) rhythm.timing.forEach(function (t, i) { perNote[i].timing = t; });
  }

  const lastExtra = extras.filter(function (e) { return e.after === n - 1; }).pop();
  const finalOk = n > 0 && perNote[n - 1].pitch !== "miss"
    && (!lastExtra || classifyPitch(Math.abs(pcOffset(lastExtra.midi, expected[n - 1])), tolerance) !== "miss");

  const w = rhythm ? WEIGHTS_TIMED : WEIGHTS_UNTIMED;
  const combined = sung.length === 0 ? 0
    : w.pitch * pitch.score + w.intervals * intervals.score + w.rhythm * (rhythm ? rhythm.score : 0) + w.final * (finalOk ? 1 : 0);

  const jumps = octaveJumps(perNote, expected);
  const pitchPass = sung.length > 0 && pitch.score >= passFraction && finalOk && !jumps.length;
  const rhythmOk = !rhythm || rhythm.score >= rhythmPass;
  const pass = pitchPass && rhythmOk;
  const quality = qualityFor(pass, combined);

  const pitchMsg = [pitchFeedback(perNote), extrasFeedback(extras, "note"), octaveFeedback(jumps)].filter(Boolean).join("; ");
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

  const strays = (take && take.strays) || 0;
  feedback += straysFeedback(strays, "short sound", "phrase");

  return {
    pitch: pitch,
    intervals: intervals,
    rhythm: rhythm,
    finalOk: finalOk,
    perNote: perNote,
    extras: extras,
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
  const pass = correct / n >= opt(opts, "passFraction") && results[n - 1].correct;
  return {
    correct: correct,
    pass: pass,
    quality: qualityFor(pass, results.reduce(function (s, r) { return s + r.quality; }, 0) / n),
  };
}

const api = { segment: segment, fit: fit, grade: grade, gradePhrases: gradePhrases, qualityFor: qualityFor, extrasFeedback: extrasFeedback, straysFeedback: straysFeedback, notesWere: notesWere, capitalise: capitalise, median: median, DEFAULTS: DEFAULTS, DEFAULT_TOLERANCE: DEFAULT_TOLERANCE };

export default api;
