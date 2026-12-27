# Development

[Developer docs](README.md)

How to run, check and test the app. For how to add topics, answer modes and
explainers, see [CONTRIBUTING.md](../CONTRIBUTING.md).

## Running it locally

`npm start` runs a small dependency-free server (`scripts/serve.mjs`, Node built-ins
only) at http://127.0.0.1:8000/ (pass another port as `npm start -- 8080`). Any static
server works too. Opening `index.html` straight from disk does not work: the app is made
of ES modules, which browsers refuse to load from `file://`, so the page shows a note
pointing to the hosted site or `npm start` instead.

## Commands

```bash
npm install
npm start            # serve the app at http://127.0.0.1:8000/
npm run check        # lint + type check + content validation + tests (CI adds the browser tests)

npm test             # vitest (watch: npm run test:watch)
npm run lint         # eslint
npm run typecheck    # tsc --checkJs over src/ (JSDoc types; nothing is emitted)
npm run validate-content   # schema-check the curriculum + 60 questions/generator
npm run test:e2e     # browser tests (see CONTRIBUTING.md)
npm run coverage     # test coverage report
```

No build step is required to *run* the app, only a static server; the tooling above is
only for development.

## Browser support

The app runs in current Chrome, Edge and Firefox, and in Safari from 15 (iPadOS 15 on
iPad). Because nothing is transpiled, `npm run lint` rejects JavaScript syntax and
built-ins that Safari 15 can't run.

## Offline support

`sw.js` precaches every file the app loads and answers network-first, so an online visit
always gets the deployed build. For adding a file to it, see
[Adding a file](../CONTRIBUTING.md#adding-a-file).

## Deployment

A push to `main` goes live once every job in the CI workflow has passed, so a commit that
skips CI is not deployed until a later push runs it. The site holds only the files in the
`SHELL` list in `sw.js`, `sw.js` itself and the licences, copied by
`scripts/package-site.mjs`.

That script also marks the copy with its commit: in `src/core/build.js`, which **Your data**
shows as the app version; in `version.json`, which the app compares with it to see whether the
site has a newer build; and at the end of `sw.js`, so that every deploy replaces the offline copy.

## Deterministic generation

All randomness flows through a single seeded PRNG (`src/core/rng.js`, Mulberry32). Every
question generator takes an `rng` argument and uses it for every choice; session assembly,
card ordering and shuffling all thread the same instance. Production seeds from the clock
(sessions vary); **tests pass a fixed seed, so a generator's output is exactly
reproducible** and can be asserted on.

`test/generators.test.js` and `npm run validate-content` generate 60 questions from every
generator under a fixed seed and assert each one is schema-valid; a malformed question
fails the build. At runtime, the session builder revalidates each generated question and
**skips** any invalid one (logging a structured warning with the topic id and reason), so
one bad generator can never crash practice.

`test/properties.test.js` uses [fast-check](https://github.com/dubzzz/fast-check) to assert
laws over thousands of generated inputs: interval arithmetic, scale spelling, staff-editor
grading, SRS box moves, and that every objective builds a valid question with distinct
choices from any seed. It runs from a fixed seed so CI is reproducible; set `FC_SEED` to
explore others. A failure prints the seed and the shrunk counterexample.

## Test coverage

The suite (`test/`, Vitest + jsdom) covers:

- music primitives (intervals incl. compound/inversion, scales, key sigs, enharmonics, roundtrip invariants)
- SRS behaviour (promotion/demotion/due/priority/weakness)
- property-based laws for the theory model, grading and generators (fast-check)
- aural grading boundaries (pitch, interval, clap, pulse and multi-phrase tolerances)
- session assembly (grade filtering, foundational review, determinism, invalid-content skipping)
- deterministic RNG
- schema validation + whole-curriculum validity
- developer-only curriculum coverage by objective, task form, stage and prerequisite
- content generators (60 questions/generator, determinism, diagnostic meta)
- storage migration + backup/restore + corruption fallback
- the state store (answers, streaks, lab notes, persistence)
- deterministic lab calculations, shared lab DOM, lesson/feedback links and mastery separation
- DOM quiz flow (boot, navigation, answering, feedback, streak)
- accessibility (live region, staff labels, button choices, number-key select, focus)
- an axe-core rule sweep of every view, answer mode and menu state (colour contrast
  is checked in the browser tests)

## README screenshots

`npm run screenshots` retakes the pictures in `docs/images/`, using a made-up learner's
progress. Run it when a change alters how those pages look. It needs
`npx playwright install chromium` once.
