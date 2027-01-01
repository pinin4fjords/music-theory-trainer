// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/** ui/quiz/extract.js - the extract-set answer mode.
 *
 * Answers a question carrying q.extract.parts: several multiple-choice
 * questions on the one extract its prompt shows. The parts come one at a time
 * in the same place beside or under the music (extract-view.js), each marked
 * with its explanation as soon as it is answered, and with the notes that show it ringed
 * on the music while that part is on screen. A numbered tab for each part
 * goes back over those answered. The last answer closes the set, which counts
 * as correct only if every part was, and passes the share right as the
 * answer's quality. A set may end with `extract.review`, a question the learner
 * answers in their own words and judges, which counts for nothing.
 *
 * Registers answer mode "extract" in ui/quiz/answer-modes.js; ui/quiz/question.js
 * imports this file so the registration runs.
 *
 * Default export: the registered mode.
 */
import answerModes from "./answer-modes.js";
import extractView from "./extract-view.js";
import rings from "./rings.js";

const { stripTags, choiceControls, numberKeys, missVerdict, selfReview, IDK_TEXT } = answerModes;

// How a part's marking shows: its feedback's class, and its tab's sign and name.
const MARK = {
  correct: { feedback: "good", sign: "✓", says: "right" },
  wrong: { feedback: "bad", sign: "✗", says: "wrong" },
  idk: { feedback: "idk", sign: "?", says: "answer shown" },
};

// Choices this short fit two to a row on a phone.
const BRIEF = 12;

const numbered = (list) => list.map((text, i) => `${i + 1}. ${text}`).join(" · ");

let sets = 0;

function mount(view, q, C, ctx, reveal, _lockPlayback, { onPart = null, onWaiting = (_waiting) => {}, introduce = (_part) => [] } = {}) {
  const parts = q.extract.parts;
  const picked = [];
  const boxes = [];
  const id = `extract-${++sets}`;
  let detachKeys = () => {};

  const tabRow = C.el(`<div class="extract-tabs" data-pinned role="tablist" aria-label="Parts of this set"></div>`);
  const panel = C.el(`<div class="extract-panel" role="tabpanel" tabindex="0" id="${id}-panel"></div>`);
  const tabs = parts.map((_, i) => {
    const tab = C.el(`<button type="button" class="extract-tab" role="tab" id="${id}-tab-${i}" aria-controls="${id}-panel"${i ? " disabled" : ""}>`
      + `<span>${i + 1}</span><span class="extract-tab-sign" aria-hidden="true"></span></button>`);
    tab.setAttribute("aria-label", `Part ${i + 1}`);
    tab.addEventListener("click", () => show(i));
    tabRow.appendChild(tab);
    return tab;
  });
  tabRow.addEventListener("keydown", (e) => {
    const open = tabs.filter((t) => !t.disabled);
    const at = open.indexOf(/** @type {HTMLElement} */ (e.target));
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: open.length - 1 }[e.key];
    if (to === undefined || at < 0) return;
    e.preventDefault();
    const tab = open[(to + open.length) % open.length];
    show(tabs.indexOf(tab));
    C.focus(tab, { preventScroll: true });
  });
  view.append(tabRow, panel);

  const set = view.closest(".extract-set");
  const ringPart = (i) => rings.show(set.querySelector(".extract-music"), i in picked ? parts[i].rings : undefined);

  // Puts part `i` on screen, as it was left if it has been answered.
  function show(i) {
    boxes[i] = boxes[i] || build(i);
    panel.replaceChildren(boxes[i].box);
    panel.setAttribute("aria-labelledby", tabs[i].id);
    tabs.forEach((tab, k) => {
      tab.setAttribute("aria-selected", String(k === i));
      tab.tabIndex = k === i ? 0 : -1;
    });
    // Notes marked for one part would mislead in the others.
    set.classList.toggle("hides-marks", parts.some((p) => p.isMarked) && !parts[i].isMarked);
    ringPart(i);
    if (onPart) onPart(i, parts.length);
    onWaiting(!(i in picked));
  }

  // Moves on to a part from the one before it.
  function goTo(i) {
    show(i);
    C.focus(boxes[i].ask, { preventScroll: true });
    C.scrollToStart(set);
  }

  function build(i) {
    const part = parts[i];
    const { box, ask } = extractView.partBox(C, part);
    box.prepend(...introduce(part));
    const { buttons, idkBtn } = choiceControls(box, C, part.choices, answer, { namesOnly: true });
    if (part.choices.every((c) => stripTags(c).length <= BRIEF)) box.classList.add("brief");
    detachKeys = numberKeys(buttons, (b) => b.click());

    function answer(choice, btn) {
      detachKeys();
      picked[i] = choice;
      onWaiting(false);
      let kind = "wrong";
      if (choice === part.answer) kind = "correct";
      else if (choice == null) kind = "idk";
      buttons.forEach((b) => {
        b.disabled = true;
        if (b._choice === part.answer) b.classList.add("correct");
        else if (b === btn) b.classList.add("wrong");
      });
      idkBtn.remove();
      const mark = MARK[kind];
      tabs[i].classList.add(mark.feedback);
      tabs[i].querySelector(".extract-tab-sign").textContent = mark.sign;
      tabs[i].setAttribute("aria-label", `Part ${i + 1}, ${mark.says}`);
      const verdict = kind === "correct" ? `<span class="ok">✓ Correct</span>` : missVerdict(kind, part.answer, part.choices);
      const why = part.explanation ? `<div class="why-line">${part.explanation}</div>` : "";
      const feedback = box.appendChild(C.el(`<div class="extract-feedback feedback ${mark.feedback}">${verdict}${why}</div>`));
      if (part.rings) feedback.appendChild(rings.key(C, part.rings));
      ringPart(i);
      const heard = (kind === "correct" ? "Correct. " : `The answer is ${stripTags(part.answer)}. `) + stripTags(part.explanation || "");
      if (i === parts.length - 1) {
        finish(heard);
        return;
      }
      C.announce(heard);
      tabs[i + 1].disabled = false;
      const next = C.button(`Part ${i + 2} of ${parts.length} →`, () => goTo(i + 1));
      next.classList.add("extract-next");
      box.appendChild(next);
      C.focus(next, { preventScroll: true });
      C.scrollToShow(feedback, next, ask);
    }

    return { box, ask };
  }

  // `heard` is the last part's marking, spoken together with the set's.
  function finish(heard) {
    const right = picked.filter((p, i) => p === parts[i].answer).length;
    const yours = numbered(picked.map((p) => (p == null ? IDK_TEXT : stripTags(p))));
    const { review } = q.extract;
    // Outside the verdict, whose colour would seem to mark it.
    if (review) view.append(C.el(selfReview(review)));
    const spoken = review ? `${heard} One question is left for you to judge yourself, above the Next button.` : heard;
    const detail = { right, total: parts.length, heard: spoken, given: picked, yours };
    reveal(right === parts.length ? "correct" : "wrong", null, detail, right / parts.length);
  }

  show(0);
  return { stop: () => detachKeys(), choiceButtons: [], idkBtn: null, get keep() { return panel.querySelector(".extract-feedback"); } };
}

const mode = answerModes.register({
  id: "extract",
  rank: 30,
  claims: function (q) { return !!(q.extract && q.extract.parts); },
  arrange: function (C, view, prompt) {
    const { music, side } = extractView.layout(C, view, prompt);
    return { sound: music, answers: side };
  },
  mount,
  slowReplay: true,
  audioOnRequest: true,
  numberKeys: false,
  countsChoices: false,
  unscoredConfidence: null,
  yourAnswer: function (kind, pickedBtn, detail) { return detail.yours; },
  correctAnswer: function (q) { return numbered(q.extract.parts.map((p) => stripTags(p.answer))); },
  praise: function (detail) { return `All ${detail.total} right`; },
  verdict: function (kind, q, detail) {
    return `<span class="no">✗ ${detail.right} of ${detail.total} right.</span> Choose a number above to look back at a part. `;
  },
  missAnnouncement: function (q, detail) { return `Set finished: ${detail.right} of ${detail.total} right. `; },
  revealHtml: function () { return ""; },
});

export default mode;
