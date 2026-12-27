# Architecture

[Developer docs](README.md)

Motif is a **no-build, no-server static site**, split into small native ES modules under `src/`, which the browser loads
directly: `index.html` has a single module script, `src/main.js`, and every other module
arrives through `import` statements with explicit relative paths
(`import M from "../music.js";`). There is no bundler and no transpile step, and the
test suite and Node scripts import the exact same files.

Each module default-exports one API object; callers import it and call through it
(`M.scale(...)`), so the dependency graph is written down in each file's imports rather
than in a hand-kept script order. Modules that exist to register themselves are imported
by their owner: `ui/views/quiz.js` imports every answer mode in `ui/quiz/`, and
`ui/views/explainer.js` imports every explainer page in `ui/explainers/`.

Three things stay outside the import graph: `src/theme-boot.js`, a classic script in
`<head>` that stamps the saved theme before first paint; `src/audio-capture-worklet.js`,
loaded by `audioWorklet.addModule`; and the vendored libraries in `src/vendor/`, injected
with a script tag the first time they are needed. `test/modules.test.js` checks that every
other file under `src/` is reachable from `main.js` and that the `sw.js` precache lists
every file the page can load.

```
index.html ── <script src="src/theme-boot.js">          theme before first paint (classic)
│             <script type="module" src="src/main.js">  the one module entry
│
├── src/main.js                       browser entry: boots the app, registers sw.js
├── src/core/rng.js                   seeded PRNG (deterministic randomness)
├── src/music.js                      theory model: notes, intervals, scales,
│                                     key sigs, triads, transposition, inversion
├── src/core/topics.js                topic list + lookup across both curricula
├── src/core/objectives.js            learning-objective metadata for questions
├── src/core/validate.js              Topic + Question schema contracts
├── src/core/diagnose.js              diagnostic feedback (likely-confusion hints)
├── src/notation.js                   staff placeholders + text description;
│                                     draws them with VexFlow (lazy-loaded)
├── src/staff-editor.js               interactive, keyboard-first music staff
├── src/part-editor.js                writing in four parts on two staves
├── src/voice-leading.js              pure four-part diagnostics, by rule, parts and chords
├── src/part-layout.js                four-part chords, and a melody with its bass, as a pair of staves
├── src/part-check.js                 marks four-part answers, in words for the learner
├── src/chord-editor.js               choosing chords for a melody, or figures for its bass
├── src/melody-editor.js              composing a melody, with a plan made first
├── src/melody-check.js               reads a composed melody: what the task set, then advice
├── src/score-editor.js               writing one or more lines of a score, with the given parts around them
├── src/writing-credit.js             part marks in a mock paper for a longer piece of writing
├── src/score-check.js                reads lines written over a given harmony, and names their decoration
├── src/editor-parts.js               what the two-stave editors are built from
├── src/staged-marks.js               results that tell a few faults at a time
├── src/harmony-check.js              marks chosen chords on rules, with the bass they give
├── src/audio.js                      Web Audio synth (autoplay-safe lifecycle)
├── src/audio-piano.js                sampled piano audio (lazy-loaded)
├── src/audio-input.js                microphone pitch and onset detection
├── src/audio-capture-worklet.js      AudioWorklet that frames mic audio (addModule)
├── src/midi-input.js                 MIDI keyboard input via Web MIDI
├── src/rhythm-grade.js               pure timing analysis for pulse and clap tasks
├── src/sing-grade.js                 pure analysis of a sung phrase
├── src/core/srs.js                   Leitner spaced repetition + response signals
├── src/core/practice-items.js        what each question is on within its skill
├── src/core/practice-item-lists.js   every item each skill can ask (generated)
├── src/core/item-memory.js           items met and missed, and which to ask next
├── src/syllabus/                     what each grade sets, as plain data: specification points, scope,
│                                     objectives, how skills relate, and listening skills
├── src/core/curriculum-manifest.js   reads the syllabus: what each grade keeps and adds, what builds on what
├── src/core/analytics.js             local-only analytics: skill progress, level estimate
├── src/core/versions.js              which copy of the progress holds the other's changes
├── src/core/merge-progress.js        one copy from two that each hold changes the other lacks
├── src/core/storage.js               versioned persistence + migration + backup
├── src/core/quiz-resume.js           snapshot for resuming an interrupted quiz
├── src/core/fingerprint.js           tells whether a stored seed still builds the same questions
├── src/core/persist.js               durable: persist()+IndexedDB+linked file
├── src/core/gives-away.js            whether a worked example would answer a question
├── src/core/question-scope.js        the keys, clefs, metres and so on a question uses
├── src/core/gist.js                  optional sync to a secret GitHub Gist
├── src/labs.js                       deterministic music-lab models + evidence
├── src/content/                      written and aural curricula, split by kind
│   ├── helpers.js         Q/QM objective wiring; rng-threaded choice, staff, a11y helpers
│   ├── data/*.js          pure data tables (clef ranges, metres, terms, signs, instruments, chords)
│   ├── build-tasks.js     constructed-answer (interactive staff) task authoring
│   ├── grade-scope.js     what a grade covers: its notes, keys and chords, and draws from them
│   ├── generators/*.js    question generators, one file per strand; *-forms.js ask in exam forms
│   ├── four-parts.js      chords set in four parts on two staves
│   ├── melody-lines.js    melodies drawn to fit given chords
│   ├── exam-forms.js      which skills also ask which exam question forms
│   ├── curriculum.js      the written topic tree (prose + Q wiring), explainer index + links
│   ├── example-shorthand.js  notes-as-text helpers for writing lesson staves
│   ├── first-steps.js     the chapter that opens the Grade 1 intro, for a complete beginner
│   ├── micro-lessons.js   one short teaching point per written objective
│   ├── vocabulary.js      each grade's new terms and signs, in small groups to learn
│   ├── mystery.js         the Playground's daily piece and its clues
│   ├── phrases.js         openings of real melodies to play back by ear, for the Playground
│   ├── tunes.js           real tunes with the ending taken off, for the Playground
│   ├── vocal-ladder.js    the singing exercises of the Playground's "Sing in tune"
│   ├── real-music.js      loads the real music (excerpts, scores and written extracts) after startup
│   ├── score-reading.js   reads a passage's notes from its one written format
│   ├── score-printing.js  lays a passage out in lines for notation.js to draw
│   ├── reference.js       the Library's Reference look-up tables
│   ├── reference-grades.js  the grade that first asks for each Reference entry
│   ├── grade-summary.js   what each grade's exams ask for, topic by topic
│   ├── aural/             the aural curriculum (Initial Grade to Grade 8)
│   │   ├── melody-engine.js  seeded, spec-constrained melody generator
│   │   ├── data.js        melody specs, sung-pitch tolerance, clap-back rhythms
│   │   ├── helpers.js     playback routing, mic-task targets, click tracks, choices
│   │   ├── generators/*.js  question generators, one file per aural strand, and ear training
│   │   ├── lesson-examples.js  what each aural lesson lets you hear
│   │   ├── listening-notes.js  what each wrong pick would sound like
│   │   └── curriculum.js  the aural topic tree
│   └── index.js           assembles the content tree the rest of the app reads
├── src/core/second-go.js             asks a missed term or sign once more in a session, uncounted
├── src/core/session.js               session assembly (filter, order, validate)
├── src/core/echo-game.js             the rounds of the Playground's "Call and response"
├── src/core/pitch-guide.js           follows a voice through a line of notes, for "Sing in tune"
├── src/core/ending-notes.js          comments on an ending written in the Playground
├── src/core/encore.js                the real piece a finished session ends on
├── src/core/practise-next.js         the ranking behind Home's "Practise next" list
├── src/core/placement.js             the adaptive level check
├── src/core/teach.js                 grade intros: chapters, steps and progress
├── src/core/mock.js                  mock papers: per-grade exam blueprint, seeded papers
├── src/core/practice-days.js         the last fortnight of credited practice days
├── src/core/trends.js                weekly results in each grade, and how they compare
├── src/core/answer-log.js            the latest answers if the learner opts in, to judge the review rules by
├── src/core/strands.js               the strands skills are grouped by, and progress in each
├── src/core/state.js                 central state store (DOM-free)
├── src/ui/grade-glance.js            the grade summary card on the Reference page
├── src/ui/grade-intro.js             ways into a grade intro (Home, Learn, moving up)
├── src/ui/icons.js                   category glyphs for topics and strands, and marks for skill states
├── src/ui/components.js              reusable, accessible DOM primitives
├── src/ui/keyboard.js                on-screen piano keyboard
├── src/ui/curriculum-dashboard.js    topic browser on both sides of Learn
├── src/ui/study-links.js             from something missed to its lesson or a drill
├── src/ui/progress-visuals.js        skill bars, secure rings and the practice-day grid
├── src/ui/trends-card.js             "Week by week" charts on Progress
├── src/ui/after-excerpts.js          holds a view back until the real music has loaded
├── src/ui/printed-score.js           draws an excerpt's score when "See the score" is opened
├── src/ui/encore-card.js             the "Encore" card (quiz end)
├── src/ui/grade-suggestion.js        "move to Grade N?" prompt (quiz end, Progress)
├── src/ui/lab-visuals.js             responsive diagrams for music-lab results
├── src/ui/dig-deeper.js             from a topic to its explainer or lab, in a modal
├── src/ui/lab.js                     shared four-stage lab + optional note
├── src/ui/lesson-example.js          a lesson's stave, caption and Hear it button
├── src/ui/micro-lesson.js            short lesson above the first question on a skill
├── src/ui/router.js                  view routing + focus/announce on change
├── src/ui/app/sections.js            Learn's and Library's own tabs, and the page last used
├── src/ui/views/*.js                 home, learn, teach, aural, quiz, placement, mock,
│                                     explainer, playground, progress, reference, data,
│                                     exams, credits
├── src/ui/playground/*.js            the Playground's activities, one per file
├── src/ui/quiz/answer-modes.js       answer-mode registry
├── src/ui/quiz/attempts.js           hints and further tries after a wrong answer
├── src/ui/quiz/question.js           a question's prompt, sound and feedback
├── src/ui/quiz/line-help.js          practice help for hearing one line of several
├── src/ui/quiz/*.js                  answer modes, one per file: choice, build,
│                                     sung phrase, multi-echo, pulse tap, clap;
│                                     plus shared piano capture and mic takes
├── src/ui/explainers/registry.js     explainer page registry
├── src/ui/explainers/*.js            one page per explainer id
├── src/ui/app/*.js                   header, MIDI, theme, sync, update, save-warning, environment
├── src/ui/app.js                     orchestrator: wires store + router + header
├── src/theme-boot.js                 stamps the saved theme before first paint (classic)
└── src/vendor/                       VexFlow, WebAudioFont player, piano soundfont
                                      (unmodified; injected on first use)
```

**Where a value belongs:**

1. What a grade sets or may ask: `src/syllabus/`. These files hold data only, which ESLint enforces, so they can be
   checked against the specification line by line. The rest of the app reads them through `core/curriculum-manifest.js`.
2. What something means or how it works, such as a term, sign, instrument or chord: `src/content/data/`, with the
   lists of which grade first names each.
3. A matter of taste or our own editorial decision, such as a weight or a phrase shape: the generator that uses it.
4. Anything that can be worked out from another value: a function, not a second list.

A misspelt field or scope value fails `npm run typecheck`, and tests check the skill ids and point names.

**Responsibilities are kept separate:** theory maths lives only in `music.js`, notation
rendering only in `notation.js`, the audio engine only in `audio.js`, and the curriculum
in `src/content/`, within what `src/syllabus/` sets. The quiz engine is content-agnostic - growing `src/content/` grows
the app with no changes elsewhere. The content files import what they need from each other directly: each
default-exports the names it contributes (a data table, a strand's generators, a topic
tree), and only `content/index.js` assembles the content tree the rest of the app reads.
That tree carries the written and aural topic trees as `grades` and `auralGrades`; code
that lists topics or finds one by id uses `core/topics.js` (`list`, `find`, `locate`),
which walks both and gives each topic its grade and session domain.

The practice loop (`ui/views/quiz.js`) is likewise
agnostic about how a question is answered: it asks the answer-mode registry
(`ui/quiz/answer-modes.js`) which mode handles the question, and that mode renders the
answer controls and supplies the mode-specific feedback wording.

Critical data shapes (`SpelledNote`, `Interval`, `KeySig`, `Question`, `Card`) are
documented as JSDoc typedefs in their modules.

### Why native modules and no build?

Every browser the app supports (Safari 15 included) loads ES modules natively, so the
dependency graph can live in each file's `import` lines with nothing to build: what the
browser runs is what the tests import, with no bundle or second copy. The price is that
browsers refuse to load modules from `file://`, so the app has to be opened from the
hosted site or a local server (`npm start`); `index.html` carries a short note in
`<main>` that says so, which boot replaces.
