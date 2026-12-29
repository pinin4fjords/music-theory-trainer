// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/views/playground.js - the Playground: music to play with, unmarked.
 *
 * `#play` lists the activities and `#play/<id>` opens one from
 * ui/playground/. An activity's render(view, ctx) fills a container of its
 * own below the heading. Nothing here is graded: no activity writes to the learner's review
 * schedule, results or streak.
 *
 * Default export: the module's API object.
 */
import afterExcerpts from "../after-excerpts.js";
import cardPictures from "../card-pictures.js";
import callResponse from "../playground/call-response.js";
import chordsInKey from "../playground/chords-in-key.js";
import findInterval from "../playground/find-interval.js";
import finishTune from "../playground/finish-tune.js";
import mysteryPiece from "../playground/mystery-piece.js";
import scalesChords from "../playground/scales-chords.js";
import singInTune from "../playground/sing-in-tune.js";

const ACTIVITIES = [
  { id: "finish-tune", title: "Finish the tune", blurb: "Hear six bars of a real melody, write two more to end it, then hear what the composer did.", render: afterExcerpts(finishTune.render) },
  { id: "call-response", title: "Call and response", blurb: "Play back a real tune by ear. It grows by a note each time you get it right.", render: afterExcerpts(callResponse.render) },
  { id: "find-interval", title: "Find the interval", blurb: "You get a note and an interval. Find the other note on the keys.", render: findInterval.render },
  { id: "sing-in-tune", title: "Sing in tune", blurb: "Watch your voice find each note, from one long note to a whole octave.", render: singInTune.render },
  { id: "mystery-piece", title: "Mystery piece", blurb: "One real piece a day. Work out by ear when it was written.", render: afterExcerpts(mysteryPiece.render) },
  { id: "chords-in-key", title: "Chords in a key", blurb: "Play a chord to see what the key calls it. Then change how a phrase ends.", render: chordsInKey.render },
  { id: "scales-chords", title: "Scales and chords", blurb: "Build a scale, interval or triad. See it, hear it and find it on the keyboard.", render: scalesChords.render },
];

/** Fills `view` with an activity under its heading. `ctx.playGrade`, where set, is the grade to play at. */
function open(view, ctx, activity) {
  const { C } = ctx;
  view.appendChild(C.el(`<h1 tabindex="-1" style="margin-top:14px">${activity.title}</h1>`));
  return activity.render(view.appendChild(C.el("<div></div>")), ctx);
}

function render(main, ctx, arg) {
  const { C } = ctx;
  const activity = ACTIVITIES.find((a) => a.id === arg);
  const view = main.appendChild(C.el(`<div class="view"></div>`));
  if (activity) {
    view.appendChild(C.button("← Playground", () => ctx.router.navigate("play"), { className: "ghost" }));
    return open(view, ctx, activity);
  }
  view.appendChild(C.el(`<h1 tabindex="-1">Playground</h1>`));
  view.appendChild(C.el(`<p class="muted">Music to make, play and practise as you like. Nothing here changes your progress.</p>`));
  const grid = view.appendChild(C.el(`<div class="grid" style="margin-top:18px"></div>`));
  ACTIVITIES.forEach(({ id, title, blurb }) => {
    grid.appendChild(C.cardButton(`${cardPictures.html(id)}<div class="topic-head"><h2 class="card-title">${title}</h2></div><div class="why">${blurb}</div>`, () => ctx.router.navigate("play", id), "picture-card"));
  });
}

const api = { ACTIVITIES, open, render };

export default api;
