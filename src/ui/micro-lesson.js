// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/micro-lesson.js - the short lesson shown above a learner's first question
 * on a written skill (content/micro-lessons.js).
 *
 * Default export: the module's API object.
 *   card(ctx, { lesson, title, question, open })
 *     -> a disclosure holding the point and one example, in a clef `question`
 *        prints where the lesson allows it. It is left out when it would answer
 *        `question`. The other examples are for the
 *        lesson's step (ui/views/teach.js), as here they would push the
 *        question off the screen.
 *   clefIntroducer(ctx, grade) -> (question, objectiveId) => notes, each naming
 *        a clef the question prints that the learner has not met. It gives each
 *        clef once, and none that `objectiveId` itself teaches or that would
 *        answer the question.
 */
import microLessons from "../content/micro-lessons.js";
import shorthand from "../content/example-shorthand.js";
import givesAway from "../core/gives-away.js";
import questionScope from "../core/question-scope.js";
import srs from "../core/srs.js";
import teach from "../core/teach.js";
import lessonExample from "./lesson-example.js";

// The lesson's example to show beside `question`: the first in a clef it prints,
// or else the first of all, moved into that clef if it can be. One that would show
// the answer is passed over, and undefined means that they all would.
function exampleFor(lesson, question) {
  const clefs = questionScope.clefsPrinted(question);
  const fits = ({ spec }) => (spec.staves || [spec]).some((stave) => clefs.includes(stave.clef));
  const moved = (example) => (clefs.length && shorthand.inClef(example, clefs[0])) || example;
  const fitting = lesson.examples.filter(fits);
  return (fitting.length ? fitting : lesson.examples.map(moved)).find((example) => !givesAway.showsAnswer(example, question));
}

function card(ctx, { lesson, title, question, open }) {
  const node = ctx.C.el(`
      <details class="why-box new-topic-banner micro-lesson">
        <summary><strong>New skill</strong> - ${title}</summary>
        <p class="micro-point">${lesson.point}</p>
      </details>`);
  node.open = open;
  const example = exampleFor(lesson, question);
  if (example) {
    // Drawn on first opening, so a folded card draws no stave.
    const fill = () => {
      if (node.open && !node.querySelector(".lesson-example")) node.querySelector(".micro-point").after(lessonExample.figure(ctx, example));
    };
    node.addEventListener("toggle", fill);
    fill();
  }
  return node;
}

// Whether the line a clef marks is what the question asks for.
function answers({ point, letter }, question) {
  const target = ((question.buildTask && question.buildTask.target) || []).flat();
  return (target.length === 1 && target[0].letter === letter) || givesAway.namesAnswer(point, question);
}

function clefIntroducer(ctx, grade) {
  const given = new Set();
  const unmet = (topic, objectiveId) => (topic.objectives || []).every((o) => !srs.evidence(ctx.store.cardFor(o.id)))
    && !teach.isTaught(ctx.content, topic, objectiveId, ctx.store.get().taught);
  return (question, objectiveId) => {
    const fresh = teach.newClefs(ctx.content, question, grade, unmet)
      .filter((c) => !c.objectiveIds.includes(objectiveId) && !given.has(c.clef) && !answers(microLessons.CLEFS[c.clef], question));
    return fresh.map(({ clef }) => {
      given.add(clef);
      return ctx.C.el(`<p class="why-box new-clef" role="note"><strong>New clef</strong> - ${microLessons.CLEFS[clef].point}</p>`);
    });
  };
}

const api = { card, exampleFor, clefIntroducer };

export default api;
