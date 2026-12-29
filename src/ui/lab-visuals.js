// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/lab-visuals.js - responsive diagrams for the shared music labs.
 *
 * Each renderer consumes a numeric descriptor produced by labs.js. The SVGs
 * therefore show the same values used by the result text and audio controls.
 *
 * Default export: the module's API object.
 */

import music from "../music.js";
import notation from "../notation.js";

const round = (value, places) => {
  const scale = Math.pow(10, places == null ? 1 : places);
  return Math.round(value * scale) / scale;
};
const clamp = (value, lower, upper) => Math.max(lower, Math.min(upper, value));

function render(host, visual) {
  host.innerHTML = "";
  delete host.dataset.visualKind;
  if (!visual || !renderers[visual.kind]) return;
  host.dataset.visualKind = visual.kind;
  host.innerHTML = renderers[visual.kind](visual);
}

function pitchRatio(visual) {
  const x0 = 48, x1 = 512, min = 80, max = 1000;
  const toX = (frequency) => x0 + (Math.log2(frequency / min) / Math.log2(max / min)) * (x1 - x0);
  const lowerX = round(clamp(toX(visual.lower), x0, x1));
  const upperX = round(clamp(toX(visual.upper), x0, x1));
  const ticks = [110, 220, 440, 880].map((frequency) => {
    const x = round(toX(frequency));
    return `<line class="lab-pitch-tick" x1="${x}" y1="52" x2="${x}" y2="68"/>
        <text class="lab-visual-small" x="${x}" y="84" text-anchor="middle">${frequency}</text>`;
  }).join("");
  const label = `${round(visual.lower, 1)} to ${round(visual.upper, 1)} hertz is a ratio of ${round(visual.ratio, 4)} to one, or ${round(visual.cents, 1)} cents.`;
  return `<svg class="lab-diagram lab-pitch-ruler" viewBox="0 0 560 132" role="img" aria-label="${label}">
      <text class="lab-visual-label" x="${x0}" y="20">logarithmic frequency</text>
      <line class="lab-pitch-axis" x1="${x0}" y1="60" x2="${x1}" y2="60"/>
      ${ticks}
      <line class="lab-pitch-span" x1="${lowerX}" y1="42" x2="${upperX}" y2="42"/>
      <circle class="lab-pitch-marker lab-pitch-lower" cx="${lowerX}" cy="42" r="7"/>
      <circle class="lab-pitch-marker lab-pitch-upper" cx="${upperX}" cy="42" r="7"/>
      <text class="lab-visual-value" x="${lowerX}" y="114" text-anchor="middle">${round(visual.lower, 1)} Hz</text>
      <text class="lab-visual-value" x="${upperX}" y="100" text-anchor="middle">${round(visual.upper, 1)} Hz</text>
      <text class="lab-pitch-cents" x="${round((lowerX + upperX) / 2)}" y="34" text-anchor="middle">${round(visual.cents, 1)} cents</text>
    </svg>
    <p class="lab-visual-caption">Equal ratios occupy equal distances on this ruler.</p>`;
}

function beating(visual) {
  const wave = [], top = [], bottom = [];
  const visibleCarrier = 18;
  for (let i = 0; i <= 240; i++) {
    const t = i / 240;
    const x = 28 + t * 504;
    const signedEnvelope = Math.cos(Math.PI * visual.beats * t);
    const envelope = Math.abs(signedEnvelope) * 29;
    const y = 99 - signedEnvelope * Math.sin(2 * Math.PI * visibleCarrier * t) * 29;
    wave.push(`${i ? "L" : "M"}${round(x)} ${round(y)}`);
    top.push(`${i ? "L" : "M"}${round(x)} ${round(99 - envelope)}`);
    bottom.push(`${i ? "L" : "M"}${round(x)} ${round(99 + envelope)}`);
  }
  const label = `A loudness wave with ${round(visual.beats, 1)} ${visual.beats === 1 ? "beat" : "beats"} in one second.`;
  return `<div class="staff-wrap">${notation.staffHTML({ clef: "treble", notes: [{ ...music.parseSpelled(visual.note.slice(0, -1), Number(visual.note.slice(-1))), duration: "w" }] })}</div>
    <svg class="lab-diagram lab-beat-diagram" viewBox="0 62 560 88" role="img" aria-label="${label}">
      <line class="lab-beat-axis" x1="28" y1="99" x2="532" y2="99"/>
      <path class="lab-beat-envelope" d="${top.join(" ")}"/>
      <path class="lab-beat-envelope" d="${bottom.join(" ")}"/>
      <path class="lab-beat-sum" d="${wave.join(" ")}"/>
      <text class="lab-visual-small" x="280" y="144" text-anchor="middle">one second of the sound: ${round(visual.beats, 1)} ${visual.beats === 1 ? "beat" : "beats"}</text>
    </svg>`;
}

function spectrum(visual) {
  const active = new Set(visual.partialNumbers);
  const bars = [];
  for (let harmonic = 1; harmonic <= 6; harmonic++) {
    const x = 48 + (harmonic - 1) * 82;
    const isActive = active.has(harmonic);
    const height = isActive ? 82 / harmonic + 14 : 3;
    const y = 108 - height;
    const implied = harmonic === 1 && !isActive;
    bars.push(`${implied ? `<rect class="lab-spectrum-implied" x="${x - 4}" y="18" width="32" height="90" rx="4"/>` : ""}
        <rect class="lab-spectrum-bar${isActive ? " is-active" : ""}" x="${x}" y="${round(y)}" width="24" height="${round(height)}" rx="3"/>
        <text class="lab-visual-value" x="${x + 12}" y="126" text-anchor="middle">H${harmonic}</text>
        <text class="lab-visual-small" x="${x + 12}" y="141" text-anchor="middle">${visual.fundamental * harmonic} Hz</text>`);
  }
  const missing = !active.has(1);
  const label = `Harmonic spectrum at ${visual.fundamental} hertz. Active components are harmonics ${visual.partialNumbers.join(", ")}.${missing ? " The fundamental component is absent but its position is outlined." : " The fundamental component is present."}`;
  return `<svg class="lab-diagram lab-spectrum" viewBox="0 0 560 154" role="img" aria-label="${label}">
      <line class="lab-spectrum-axis" x1="34" y1="108" x2="534" y2="108"/>
      ${bars.join("")}
      ${missing ? `<text class="lab-spectrum-missing" x="60" y="14" text-anchor="middle">absent</text>` : ""}
    </svg>
    <p class="lab-visual-caption">${missing ? "Filled bars are audible components. The dashed H1 is implied but absent." : "Filled bars are audible components, including the fundamental H1."}</p>`;
}

function string(visual) {
  const fraction = clamp(Number(visual.fraction), 0.05, 1);
  const x0 = 34, x1 = 526;
  const stop = x0 + (x1 - x0) * fraction;
  const midpoint = x0 + (stop - x0) / 2;
  return `<svg class="lab-diagram lab-string" viewBox="0 0 560 126" role="img" aria-label="${visual.label}">
      <rect class="lab-string-box" x="20" y="57" width="520" height="52" rx="9"/>
      <circle class="lab-string-peg" cx="${x0}" cy="43" r="4.5"/>
      <circle class="lab-string-peg" cx="${x1}" cy="43" r="4.5"/>
      <path class="lab-string-wave lab-string-wave-echo" d="M ${x0} 43 Q ${round(midpoint)} 61 ${round(stop)} 43"/>
      <path class="lab-string-wave" d="M ${x0} 43 Q ${round(midpoint)} 25 ${round(stop)} 43"/>
      ${fraction < 1 ? `<line class="lab-string-muted" x1="${round(stop)}" y1="43" x2="${x1}" y2="43"/>
        <polygon class="lab-string-stop" points="${round(stop - 6)},55 ${round(stop + 6)},55 ${round(stop)},43"/>` : ""}
      <text x="${x0}" y="121" text-anchor="start">nut</text>
      <text x="${x1}" y="121" text-anchor="end">bridge</text>
    </svg>
    <p class="lab-visual-caption">${visual.label}</p>`;
}

// Two staves in time with each other, the learner's own line in full colour.
const LOWEST_TREBLE = 60;
function lines(visual) {
  return visual.lines.map(({ name, notes, softer, yours }) => `<div class="lab-line${yours ? " is-yours" : ""}">
      <p class="lab-line-name">${yours ? `<b>Your line</b> (${name})` : `The other line (${name}${softer ? ", softer" : ""})`}</p>
      <div class="staff-wrap">${notation.staffHTML({ clef: Math.min(...notes) < LOWEST_TREBLE ? "bass" : "treble", notes: notes.map((n) => music.midiToSpelled(n)) })}</div>
    </div>`).join("");
}

// Chords as a piano system, from the bass up, with the notes to notice picked out.
function chords(visual) {
  const VALUES = { 1: "q", 2: "h" };
  const split = visual.chords[0].length / 2;
  const { bracket } = visual;
  const isMarked = (name, i) => visual.marked.some(([chord, note]) => chord === i && note === name);
  const stave = (clef, from, to) => ({
    clef,
    ...(bracket && bracket.clef === clef && { brackets: [bracket.span] }),
    notes: visual.chords.map((parts, i) => parts.slice(from, to).map((name) => ({
      ...music.parseSpelled(name.slice(0, -1), Number(name.slice(-1))),
      duration: VALUES[visual.beats[i]], picked: isMarked(name, i),
    }))),
  });
  return `<div class="staff-wrap">${notation.staffHTML({ brace: true, staves: [stave("treble", split, split * 2), stave("bass", 0, split)] })}</div>`;
}

const renderers = {
  chords,
  lines,
  "pitch-ratio": pitchRatio,
  beats: beating,
  spectrum,
  string,
};

const api = { render };

export default api;
