// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
const C4 = { letter: "C", accidental: 0, octave: 4 };

// "q 8r h." as a model's events: a trailing "r" makes a rest, each "." a dot.
export function events(text) {
  return text.trim().split(/\s+/).map((token) => {
    const [, duration, dots, rest] = /^(breve|\d+|[whq])(\.*)(r?)$/.exec(token);
    return { notes: [C4], duration, dots: dots.length, rest: !!rest, tie: false };
  });
}

export const model = (timeSignature, text, extra) => ({ timeSignature, events: events(text), barlines: [], beams: [], tuplets: [], ...extra });
