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
by their owner: `ui/quiz/question.js` imports every answer mode in `ui/quiz/`, and
`ui/views/explainer.js` imports every explainer page in `ui/explainers/`.

Three things stay outside the import graph: `src/theme-boot.js`, a classic script in
`<head>` that stamps the saved theme before first paint; `src/audio-capture-worklet.js`,
loaded by `audioWorklet.addModule`; and the vendored libraries in `src/vendor/`, injected
with a script tag the first time they are needed. `test/modules.test.js` checks that every
other file under `src/` is reachable from `main.js`, and `test/update.test.js` that
the packaged site lists every file the page can load.

Every file opens with a comment saying what it is for, so this map stops at the directories and the
places to start reading:

```
index.html
src/
├── theme-boot.js     saved theme before first paint (classic script)
├── main.js           the one module entry: boots the app, registers sw.js
├── music.js          theory model: notes, intervals, scales, keys, chords
├── notation.js       staves: placeholders, text descriptions, drawing with VexFlow
├── *.js              the rest of the root: audio, microphone and MIDI; the staff editors;
│                     checking and marking of written, sung and clapped answers
├── syllabus/         what each grade sets, as plain data
├── core/             DOM-free logic: sessions, spaced repetition, progress, saving and sync
│   └── state.js      the central store
├── content/          the written curriculum: topics, lessons and Playground material
│   ├── index.js      assembles the content tree the rest of the app reads
│   ├── curriculum.js the written topic tree
│   ├── data/         pure data tables
│   ├── generators/   question generators, by strand; *-forms.js ask in exam forms
│   └── aural/        the aural curriculum, laid out the same way
├── ui/
│   ├── app.js        orchestrator: wires store, router and header
│   ├── app/          header, theme, sync, updates and the rest of the shell
│   ├── components.js reusable, accessible DOM primitives
│   ├── views/        one file per page
│   ├── quiz/         asking and answering questions: question.js, and the answer modes
│   ├── playground/   the Playground's activities
│   └── explainers/   one page per explainer
├── types/            type declarations for the type check
└── vendor/           VexFlow, WebAudioFont player, piano and other instruments (unmodified, but for the piano, which scripts/piano/build.py makes; each injected on first use)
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
which walks both and gives each topic its grade.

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
