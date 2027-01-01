# Contributing

Thanks for helping improve the trainer. The most useful thing you can send is an
[issue](https://github.com/pinin4fjords/music-theory-trainer/issues/new/choose):
a wrong or unclear question, something that is hard to use, or an idea.

**Pull requests are open to collaborators only**, because reviewing a change
properly takes longer than writing one. To offer to work on something, comment
on its issue first. You are also free to fork the project under its
[licence](LICENSE).

The rest of this guide is for anyone changing the code. This is a no-build
static site with a real test suite; the bar is "musically correct, accessible,
and covered by a test". The [developer docs](docs/README.md) cover the architecture,
storage format and learning design.

## Setup

```bash
npm install
npm run check     # lint + type check + tests (CI adds the browser tests)
```

`npm start` serves the app at http://127.0.0.1:8000/. [docs/development.md](docs/development.md)
has the other commands, and what to know about serving, browsers and offline use.

## Ground rules

- **Be musically correct.** Correctness is the project's whole point. Build on
  the primitives in `src/music.js` rather than re-deriving pitch maths, and add a
  test for anything subtle (enharmonics, augmented/diminished intervals, minor
  forms, key signatures with many accidentals).
- **Write content in your own words.** All "why"/"what" text and explanations
  must be original prose. Do **not** copy wording from any exam board's syllabus
  or published materials. The curriculum is deliberately board-neutral - describe
  what a learner must be able to *do*, in your own phrasing.
- **Keep it deterministic.** Generators must take the seeded `rng` and use it for
  every random choice (see below). No `Math.random()` / `Date.now()` in content
  or core logic - that's what makes sessions reproducible and testable.
- **Keep it accessible.** Any prompt that includes notation must also set
  `a11yText` (a plain-text alternative). New interactive controls must be real
  `<button>`/`<select>` elements (or carry proper roles + keyboard handlers).
  Headings step down one level at a time: a card title directly under a view's
  `<h1>` is an `<h2 class="card-title">`, which keeps the smaller card size. The
  axe sweep in `test/axe-sweep.dom.test.js` fails on a skipped level.
  Colour text with the tokens at the top of `styles.css`: `--good` and `--bad` read
  on their `-soft` tints, and `--btn-fg` on a solid fill. An answer that is
  disabled once marked needs its own text colour, or the browser greys it out,
  and a button whose label says what is happening, or has finished, uses `C.setBusy`
  or `C.setDone`;
  `e2e/contrast.spec.js` fails on text too faint to read, including a field's
  placeholder and anything under the pointer.
  Draw a line that has to be seen, such as a key's outline or an axis, with
  `--line-mark`; `--line` and `--line-strong` only divide or decorate. States that
  mean different things differ in shape, pattern or outline as well as colour. The
  same test checks every drawn shape, and the marks in its `OUTLINED` and `FILLED` lists, at 3:1.
- **Use the type scale.** Text takes its size from a `--text-*` token at the top of
  `styles.css`, chosen by the job it does, and a weight of 400, 600 or 700. In
  JavaScript use a class (`text-small` for hints), never an inline size. Only
  lettering drawn inside a diagram has units of its own.
  `test/type-scale.test.js` and `e2e/type-scale.spec.js` fail on anything else.
- **No backend, no heavy dependencies.** Everything runs locally and offline.
  The exceptions are in `src/vendor/`, unmodified but for the piano, which
  `scripts/piano/build.py` makes from its recordings: the player and
  recordings for the piano and orchestral instruments, and VexFlow for staff notation, which loads only when a staff is first
  drawn. Each is listed with its licence in `THIRD_PARTY_NOTICES.md` and on the
  Credits page (`src/ui/views/credits.js`).

## Adding a file

Start every source file with the two `SPDX-` lines the others have, which name the
copyright holder and licence. A script that generates one has to write them too.
`test/notices.test.js` fails without them.

Every file under `src/` (apart from `theme-boot.js`, the audio worklet and
`src/vendor/`) is an ES module:

- Import what it uses with a relative path that includes the extension
  (`import M from "../music.js";`), and call through the imported object
  (`M.scale(...)`) rather than destructuring another module's API, so tests can
  stand in for one of its members.
- Default-export the module's API as one object (`export default api;`).
- Import the new file from the module that uses it. A file nothing imports is
  never loaded; `test/modules.test.js` fails if a file under `src/` is not
  reachable from `src/main.js`.
- Every `.js` file under `src/` is published and kept for offline use automatically.
  A large file that few learners need can be kept only once it has been
  used, as the instruments are: see `scripts/package-site.mjs`.
- Shipped code runs untranspiled on Safari 15, so `npm run lint` rejects newer
  syntax such as top-level `await` and regex lookbehind.

Tests reach modules through `globalThis.MTT`, a test-only aggregate built by
`test/setup.js` from `test/mtt-core.js` and `test/mtt-ui.js`. If a test needs the
new module by name, add it there.

## Adding a practice topic

Written topics live in `src/content/curriculum.js`; their question generators
live in `src/content/generators/<strand>.js` (one file per strand, matching the
strand of the objective), and pure data tables in `src/content/data/`. Aural
topics follow the same layout under `src/content/aural/`: the topic tree in
`curriculum.js`, generators in `generators/<strand>.js` (`rhythm`, `pitch`,
`harmony`, `features` for the `aural-*` strands), and shared tables and helpers
in `data.js` and `helpers.js`. The engine
(`session`, `srs`, the UI) is content-agnostic: add a topic with a `questions`
generator and it is automatically picked up into daily practice for its grade
and below.

Content files import what they use from each other directly. Each one
default-exports the names it contributes as its `api` object, and a file that
uses them imports that object and destructures it
(`import helpers from "../helpers.js";` then `const { pick, choices } = helpers;`).
So a generator the curriculum uses goes in its file's `api` list, and
`curriculum.js` imports that generator file. A new content file is imported by
the file that uses it (see "Adding a file").

```js
{
  id: "g5-my-topic",                 // unique, kebab-case, grade-prefixed
  title: "My topic",
  why:  "One sentence on why this matters.",   // the hook
  what: "<p>The concise lesson (HTML).</p>",   // the teaching
  questions: Q(
    "strand.objective.operation.g5", "Objective title", "strand",
    "recognise", 5, (rng) => myGenerator(rng),
  ),
}
```

Every objective also needs its kinds of item in `SKILLS` in `src/core/practice-items.js`: the
terms, keys, metres or other things that its questions are on. Practice uses them to bring
every one round, and to bring back those missed. Give a skill that applies a rule the
dimensions it varies in, not every combination. Then run
`node scripts/list-practice-items.mjs`, which takes about a minute, to list them. Run it
again when a generator can ask something new. `test/practice-items.test.js` checks both.

The staves a lesson shows live in `src/content/lesson-examples.js`, keyed by
topic id: `example(caption, spec)` draws a stave and plays it, and a third
argument of `null` makes it silent. Put a rule the stave shows in its caption
rather than in `what`. Every written topic needs at least one, apart
from the terms and instruments lists; `test/lesson-examples.test.js` checks this.

Every written objective also needs a point in `src/content/micro-lessons.js`,
under its topic id: at most 45 words giving the rule or method its questions
need, then the example that shows it, or a list of them, if any. A number picks one
of the topic's own examples. The learner sees it as a step in Learn, and above their
first practice question on that objective with only the first example. Every example a
topic has must be in one of its steps, and every name or sign the questions ask for
must be shown by then. A third entry lists facts to know by heart, such as which
instruments are in each family.

A step's own question asks only about what has been taught by then. When a grade's
scope gains a key, clef, metre or anything else in `WRITTEN_SCOPE` (below), add the
objective that first teaches it to `FIRST_TAUGHT` in `src/syllabus/skills.js`. An exam form that
asks about a rule taught under another skill goes in `FORM_SKILLS`, and a single
question that rests on one names it in `meta.restsOn`.

It also always uses something the step introduces: what `FIRST_TAUGHT` lists for the
skill or, for a skill a lower grade has too, anything its own grade adds. Where neither
is right, list the skill in `ABOUT_ADDED`, with `[]` if anything asked about it is new. If a generator's question doesn't show in its
text or staves what it is about, record that in `meta`, so the check can see it. Put
`meta.revises` on a question that only goes over a lower grade's work.
`test/teach-scope.test.js` checks these rules for every step.

A generator returns a **Question**:

```js
{
  prompt: "What is ...?",            // HTML; may embed a staff via staffBlock(spec)
  choices: ["a", "b", "c", "d"],     // 2+ unique, non-empty strings, including the answer
  answer: "b",                       // must be one of choices
  explanation: "Because ...",        // optional, instructional
  ...ringed(found("semitone", [columns(2, 3)])), // optional; see src/content/rings.js
  audio: () => audio.sequence(notes),   // optional; import audio from "../../audio.js"
  a11yText: "Plain text ...",        // REQUIRED when the prompt embeds notation
  meta: {
    objectiveId: "intervals.quality.identify.g5",
    taskKind: "calculate",
    strand: "intervals",
    difficulty: 5,
    type: "interval", number: 6, quality: "major",
  },
}
```

If the answer is found by looking for something in the printed music, give the question
`rings` with `src/content/rings.js`, so that it is shown there afterwards. Ring likely mistakes too,
with `near`. Each part of an extract takes its own, and `test/rings.test.js` checks that they
mark real notes.

Helpers in `src/content/helpers.js` (`choices(rng, correct, distractors)`,
`pick(rng, arr)`, `staffBlock(spec)`) keep generators short. Wrong answers that each
alter the right one make it the choice most like the others, which gives it away.
Build near misses with `crossed`, `crossedChoices` or `crossedStaves` instead, which
combine two changes so that no choice stands out, and make each change one that is
not wrong at sight. A learner must not be able to answer from habit either: where
some answers come up more often than others, choose the answer first with
`pickByAnswer(rng, pool, answerOf)`, and take wrong answers from those that are
right in another question. Surest of all is to draw the set of choices first and the
answer evenly from it, which `itemFromSet` does. Where the answer is weighted toward what a grade adds,
weight the wrong ones the same way with `orderAdded` or `othersInScope`.
Where a learner judges a size by eye or ear, such as an interval, a numbered degree or a count, an
answer far from the right one is ruled out at a glance, so take the choices from `neighbours`.
In an extract, give the fact a `sizeOf`. `test/corpus-quality.test.js` holds every topic to this.
In an extract the music decides the answer, so a fact lists in `wrong` everything that
may be offered, and `extract.js` picks from it what is right on other extracts. A
statement about an instrument draws two facts with `claimAbout`, for the same reason.
`test/choice-tells.js` checks every topic for both, and lists the few
exceptions with a reason for each. `meta.type` (one of
`interval`, `keysig`, `inversion`, `chordQuality`) lets `core/diagnose.js` explain
the *likely confusion* behind a wrong answer - add it where it applies.
`meta.about` lists what the question tests (a term, a sign, a key) and
`meta.shows` anything else its music gives away, so that a mock paper neither
tests one thing twice nor prints what another question asks for. `meta.needs` names
the key whose sharps or flats the learner has to write, so that no other question
on the paper prints them; one that prints only some of them, such as a scale with
gaps, names the key in `meta.partlyShows`. `meta.fact` tells apart the things to know about one subject, such as an
instrument's clef and its family, so that a second go at a missed question asks the same one. Set them when
differently worded questions could test the same thing. Name a key as `keyLabel`
does ("E♭ major") and a note as `N.placeName` does ("C on the treble clef"), and
list `shownByScale(label)` for a scale printed in full. A key named beside its
printed signature, and a note named where it is printed, are found without being
listed. A melody whose key the question
names must sound in it: draw its notes with `keyWalk` until `settles` accepts them
(`test/named-key.test.js` checks this). The `Q` wrapper supplies the required objective ID, task kind, strand, and
difficulty.

For written theory, also update the tables in `src/syllabus/`, which hold data only.
`objectives.js` records the stage, strand, required task forms, prerequisites,
implementation status and the specification points it covers. `REVIEW_DATE` in
`src/core/curriculum-manifest.js` says when they were last reviewed.
Link each implemented task form to its `Q` objective ID. `specification.js` lists
every numbered item of the written-theory specification as neutral point names,
and each objective cites its points as `"stage.item/point"`; the tests fail if a
point is cited by no objective. Keep source descriptions neutral and original;
the tables must not reproduce a publisher's syllabus wording.

At Grades 6 to 8, which the app covers only in part, learners see what is covered and
what isn't. When you add a skill there or fill a gap, update the lists in
`src/content/exam-coverage.js`. `test/exam-coverage.test.js` holds them to the manifest, but
can't tell when a line marked `partly` has been filled, so remove those yourself.

What a written topic may draw on at each grade (the major and minor keys, time
signatures, clefs and the notes read in each) lives in `src/syllabus/scope.js`, and nowhere
else. Read a grade's pool from `WRITTEN_SCOPE` (import `curriculum` from
`src/core/curriculum-manifest.js`, then `curriculum.WRITTEN_SCOPE[3].minorKeys`,
or `.added.minorKeys` for only the keys new at that grade) rather than writing
the list out. For notes, `gradeNotes(grade, clef)` in `src/content/grade-scope.js` gives the pool
and `canRead(grade, clef, notes)` checks a drawn one. A topic that deliberately drills less than its grade's scope, or
in a different order, keeps its own named pool next to its use. Generators draw
by index with a seeded rng, so a list's order is part of its behaviour.
`test/written-scope.js` samples every written generator, split between the
`test/written-scope-*.test.js` files by grade, and fails if a question's key, metre, clef or notes (from its meta, its prompt or its staff) are
outside its grade's scope.

A skill taught again at a higher grade keeps its id apart from the trailing `.g<grade>`.
Where the name has to change, link it to the lower grade's skill in `CARRIES_ON` (`src/syllabus/skills.js`), which
"Across grades" and the grade intros' recaps follow. If it is new at its grade, add it to the
list in `test/session.test.js`, which fails until you do one or the other. The same file
lists the grades a skill passes over because they add nothing to it.

For aural topics, add the objective to `LISTENING` in `src/syllabus/listening.js` with the
parameters the practical specification fixes (phrase count, note count, range,
metres, permitted answers or chords). `test/curriculum-alignment.test.js`
samples each generator and holds it to those parameters. A listening skill the exam
doesn't ask for goes in `EAR_TRAINING` instead, with the answers it may offer.

Every topic needs a question generator, including open-ended ones such as
composition and harmonisation, whose questions take the learner through checkable
steps. `test/validate.test.js` fails on a topic without one.

## Adding an answer mode

An answer mode is a file in `src/ui/quiz/` that imports the registry
(`import answerModes from "./answer-modes.js";`), registers its mode object with
`answerModes.register({ id, rank, claims, ... })` (the fields are documented at
the top of `answer-modes.js`) and default-exports the registered mode. Modes for
sung or played answers wrap their definition in `performedMode(def)` from
`performed.js`. Nothing imports a mode for its exports, so add a side-effect
import to `src/ui/quiz/question.js` (`import "./my-mode.js";`) next to the
others. Modes are asked in ascending `rank`, and modes with equal rank in the
order `question.js` imports them, so put the import where that order is right.

## Adding an explainer page

An explainer page is a file in `src/ui/explainers/` that defines
`build(host, env)`, registers it under its explainer id with
`explainers.register("my-id", build)` (importing `explainers` from
`./registry.js`), and default-exports `{ build }`. Add a side-effect import to
`src/ui/views/explainer.js` (`import "../explainers/my-id.js";`) next to the
others, and add the explainer to the group it belongs with in
`explainerGroups` in `src/content/curriculum.js` so it appears on the Explainers page.

Open with a sentence or two, then something to do, with sound within the first screen on
an iPad. Put longer reading after it, in `env.more(html)`, which folds it away.

If the page shows or practises what some questions ask, link it from their topic or
skill in `src/content/study-pages.js`. The same table holds links to Playground activities. The code calls
an experiment built from `src/labs.js` a lab; on screen it is part of its explainer.

Its card, like each Playground card, needs a drawing of its own idea in
`src/ui/card-pictures.js`; `test/card-pictures.dom.test.js` fails until it has one.
Draw pitch distances to scale, or say on the drawing that they are not.

## Drawing a topic's icon

Each topic has a small drawing on its Learn card, chosen in `TOPICS` in
`src/ui/picture-icons.js`. A topic whose id, without its grade, is already listed
takes that drawing: check that it suits. If not, list the whole id with another,
adding one if none suits. `test/picture-icons.test.js` fails if a topic has no
drawing, or shares one with a topic about something else.

## Testing your topic

```bash
npm test                   # full suite
npm test -- test/grade-coverage.test.js # curriculum objective and task-form audit
node scripts/sample-questions.mjs harmony.tonic-triad.identify.g1   # 300 questions as JSON lines
```

`test/generators.test.js` draws 60 questions from every generator under a fixed
seed and checks that each is valid, and `test/properties.test.js` checks each objective from
arbitrary seeds, so a new generator is covered the moment it's added. Add
focused unit tests for any new music theory in `test/music.test.js`.

A separate CI job checks `src/music.js` against
[music21](https://github.com/cuthbertLab/music21), an independent Python
implementation, whenever `src/music.js` changes: intervals, inversions, key
signatures, scales, diatonic triads and transpositions. To run it locally
(Python 3.11 or later):

```bash
pip install -r scripts/requirements-crosscheck.txt
node scripts/dump-theory.mjs theory.json
python scripts/crosscheck_music21.py theory.json
```

music21 is only a test-time oracle and never ships with the app.

The real-music excerpts that aural questions play are generated by the
scripts in `scripts/excerpts/`. Its README records the sources, the licence
and attribution rules, how Mutopia's LilyPond sources are read, and the
steps to rebuild the data.

## Browser tests

The Vitest suite runs in Node and jsdom, which have no Web Audio, microphone,
layout or service worker. `e2e/` holds Playwright tests that run the served app
in headless Chromium, so the real sampled piano, audio scheduling,
microphone worklet, VexFlow layout and offline cache are exercised. CI runs them
in their own job.

The contrast tests also run in WebKit, the engine of every iPad browser, which
picks its own colours for some controls. CI leaves this out, as WebKit is slow on
Linux and macOS runners can be hard to get. After changing colours or
the look of a control, run it yourself: it takes under a minute on a Mac.

```bash
npx playwright install chromium webkit   # once
npm run test:e2e                  # PORT=4190 npm run test:e2e if 4173 is taken
npm run test:e2e -- --project=webkit   # only the contrast tests, in WebKit
```

Audio is real and only recorded: `window.__e2e.audio` reports how many sources
were started and how many are still sounding or scheduled to. The microphone
and Web MIDI are replaced at the API boundary (`e2e/boundary.js`), because CI
has neither: `__e2e.mic.sing(hz)` and `__e2e.mic.silence()` drive the stream
`getUserMedia` returns, `__e2e.mic.mode` makes it fail as a denied or missing
microphone does, and `__e2e.midi.press(note)` plays the one MIDI input. GitHub
calls are answered by `page.route`, never sent. No browser permission is
granted; the only launch flag lets sound start before a click.

## Agent skills

Skills for coding agents live in `.agents/skills/`, in the open
[Agent Skills](https://agentskills.io/specification) format. Claude Code reads
`.claude/skills/`, so each skill has a symlink there; edit the real file. `fix-issue`
takes an issue, or picks one, through to a pull request.

## Pull requests

For collaborators (see the top of this guide):

- `npm run check` and `npm run test:e2e` must pass (CI runs both).
- Keep PRs focused and the change complete.
- Match the surrounding code style; comments explain *why*, not *what*.
