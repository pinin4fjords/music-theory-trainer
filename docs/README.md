# Developer docs

To use Motif, see the [main README](../README.md). These pages are for anyone reading or
changing the code.

- [Development](development.md): running it locally, commands, tests, browser support
- [Architecture](architecture.md): the module map, and why there is no build step
- [Progress storage](storage.md): where progress is saved, sync, and the versioned format
- [Learning design](learning-design.md): how practice, grading, mock papers and accessibility work
- [Contributing](../CONTRIBUTING.md): ground rules, and how to add topics and explainers
- [Fact check](../FACT-CHECK.md): the sources behind the musical and historical claims
- [Security](../SECURITY.md): the GitHub sync token, and reporting a vulnerability

## Roadmap

- Operationalise the Grade 6-8 open-ended topics with guided, checkable steps
  rather than free text. Three are done: writing in four parts above a figured
  bass, marked by `src/voice-leading.js`, choosing chords for a melody, marked by `src/harmony-check.js`,
  and composing a melody at Grade 6, read by `src/melody-check.js`. Questions on real scores at Grades 6 to 8 come from `src/content/generators/score-analysis.js`. Composing at Grades 7 and 8 is still to do.
- Notation for the Grade 7 questions on the quality and figuring of secondary 7ths,
  which are asked in words only. The other Grade 6-8 chord questions already draw the chord on a stave, including diminished
  7ths, Neapolitan and augmented 6ths and secondary dominants, apart from forms that
  ask you to pick a chord's spelling.
