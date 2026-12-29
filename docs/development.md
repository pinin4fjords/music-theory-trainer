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

The tooling needs the Node version in `.node-version`, which CI uses too.

```bash
npm install
npm start            # serve the app at http://127.0.0.1:8000/
npm run check        # lint + type check + tests (CI adds the browser tests)

npm test             # vitest (watch: npm run test:watch)
npm run lint         # eslint
npm run typecheck    # tsc --checkJs over src/ (JSDoc types; nothing is emitted)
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

`sw.js` precaches every file in its `SHELL` list and answers network-first, so an online visit
always gets the deployed build. The orchestral instruments are in a second list, `ON_USE`: they
add up to 3.8 MB, so each is kept only once something has been played on it. Offline, the piano
plays the part of any instrument not kept yet. For adding a file to it, see
[Adding a file](../CONTRIBUTING.md#adding-a-file).

## Deployment

A push to `main` goes live once every job in the CI workflow has passed, so a commit that
skips CI is not deployed until a later push runs it. The site holds only the files in the
two lists in `sw.js`, `sw.js` itself, the iOS launch screens, the licences and the contents of
`site/` (what search engines and link previews ask for), copied by `scripts/package-site.mjs`.

That script also marks the copy with its commit: in `src/core/build.js`, which **Your data**
shows as the app version; in `version.json`, which the app compares with it to see whether the
site has a newer build; and at the end of `sw.js`, so that every deploy replaces the offline copy.

## Deterministic generation

All randomness flows through a single seeded PRNG (`src/core/rng.js`, Mulberry32). Every
question generator takes an `rng` argument and uses it for every choice; session assembly,
card ordering and shuffling all thread the same instance. Production seeds from the clock
(sessions vary); **tests pass a fixed seed, so a generator's output is exactly
reproducible** and can be asserted on.

The tests sample every generator (see
[Testing your topic](../CONTRIBUTING.md#testing-your-topic)). At runtime, the session builder
revalidates each generated question and **skips** any invalid one (logging a structured
warning with the topic id and reason), so one bad generator can never crash practice.

`test/properties.test.js` uses [fast-check](https://github.com/dubzzz/fast-check) to assert
laws over thousands of generated inputs: interval arithmetic, scale spelling, staff-editor
grading, SRS box moves, and that every objective builds a valid question with distinct
choices from any seed. It runs from a fixed seed so CI is reproducible; set `FC_SEED` to
explore others. A failure prints the seed and the shrunk counterexample.

## README screenshots

`npm run screenshots` retakes the pictures in `docs/images/`, using a made-up learner's
progress. Run it when a change alters how those pages look. It needs
`npx playwright install chromium` once.
