# Third-party notices

Motif includes the following vendored components and music. The revision and SHA-256
details identify the exact source files included in this repository. The methods and
tools it was built with are thanked at the end.

## WebAudioFont Engine 3.0.04

- Local file: `src/vendor/webaudiofont-player.js`
- Upstream project: [WebAudioFont](https://github.com/surikov/webaudiofont)
- Upstream revision: `dc9545e78fa180ba9433f89e0703bcbf6ddb84a7`
- Upstream file: [`npm/dist/WebAudioFontPlayer.js`](https://github.com/surikov/webaudiofont/blob/dc9545e78fa180ba9433f89e0703bcbf6ddb84a7/npm/dist/WebAudioFontPlayer.js)
- SHA-256: `f3f3bae5fa47140eecc0c72834d3b4eaed16ca108f891456aa2625b86d3fb07f`
- Licence: [GNU General Public License v3.0 or later](https://github.com/surikov/webaudiofont/blob/dc9545e78fa180ba9433f89e0703bcbf6ddb84a7/LICENSE.md)

The local file is byte-for-byte identical to the pinned upstream file. Motif
is distributed under the same compatible licence. The complete GNU General
Public License v3.0 text is included in `LICENSE`.

## FluidR3 GM instrument presets

- Local files: those in `src/vendor/instruments/` listed in the table below
- Upstream project: [WebAudioFont data](https://github.com/surikov/webaudiofontdata)
- Upstream revision: `23ca907d4370a04fd89ca483a92915e4d6159ab9`
- Licence: [MIT](https://github.com/surikov/webaudiofontdata/blob/23ca907d4370a04fd89ca483a92915e4d6159ab9/LICENSE)
  for the WebAudioFont conversion, and
  [MIT](https://github.com/musescore/MuseScore/blob/2de5a45a9277a1352bf3312845ebd47d57f8c07b/share/sound/FluidR3Mono_License.md)
  for the underlying Fluid (R3) GM SoundFont samples

| Local file | Upstream file | General MIDI program | SHA-256 |
|---|---|---|---|
| `flute-fluidr3.js` | `sound/0730_FluidR3_GM_sf2_file.js` | flute | `eeb6c1e8263d5635032309256f2364178caedc0f07cff1e89d333ebc82ff05f3` |
| `oboe-fluidr3.js` | `sound/0680_FluidR3_GM_sf2_file.js` | oboe | `dc9dc146953259e3b3cdbac45791ffb3091382040c86c20f26cb2357c85919ec` |
| `clarinet-fluidr3.js` | `sound/0710_FluidR3_GM_sf2_file.js` | clarinet | `e8beb9e3543d219189313fc3146f6195e4c96a743ca1607a71a37823602c08fd` |
| `bassoon-fluidr3.js` | `sound/0700_FluidR3_GM_sf2_file.js` | bassoon | `4910f5a7b3c654de50dc98af31b5112a9aa906fe3824f771656afdbb8d976f38` |
| `horn-fluidr3.js` | `sound/0600_FluidR3_GM_sf2_file.js` | French horn | `df93e42470906e108a5b908d03b506d7d756fe48daa63e14ebdd1a1a05176f56` |
| `trumpet-fluidr3.js` | `sound/0560_FluidR3_GM_sf2_file.js` | trumpet | `907ec49e3b3596484fc4a9fc8e521389d5634d64425e7ebab34b6abe2ed4eb97` |
| `trombone-fluidr3.js` | `sound/0570_FluidR3_GM_sf2_file.js` | trombone | `dba11dc524aa9b386eb13f8614e0d5377eabd6e68dcfeeaf4058f6dfb99f690b` |
| `tuba-fluidr3.js` | `sound/0580_FluidR3_GM_sf2_file.js` | tuba | `ef842246cd18101a3daa725ad926e755caf8329bbb4915e158be207616db3948` |
| `timpani-fluidr3.js` | `sound/0470_FluidR3_GM_sf2_file.js` | timpani | `73199484c911d02124df296769e3d4e7d9b4b71ce878d8d2338cd4e0b3ef544b` |
| `violin-fluidr3.js` | `sound/0400_FluidR3_GM_sf2_file.js` | violin | `43a187b1bcc783bd39b32b6d4b1049d86a6eb740461a8587943bb800c7410054` |
| `viola-fluidr3.js` | `sound/0410_FluidR3_GM_sf2_file.js` | viola | `3c61ba228b9b56d1756b15661e79440002da12ea60fae32a35ff27c0ab8e41eb` |
| `cello-fluidr3.js` | `sound/0420_FluidR3_GM_sf2_file.js` | cello | `2e0ad1fc4741a2ec80d536c48ccaea6be21443c806bbd5a8cfa34457a5d02f4f` |
| `double-bass-fluidr3.js` | `sound/0430_FluidR3_GM_sf2_file.js` | contrabass | `b72db567a132138ac3cb5d6bca13f81f7b0e31ac1b13ef80b5952ef6b3904be7` |
| `voice-fluidr3.js` | `sound/0520_FluidR3_GM_sf2_file.js` | choir aahs | `252531f2873b7fdfe1d94c9da72965fbe43ce6f73a2799e6aec44044475517bc` |

Every local file is byte-for-byte identical to its pinned upstream file. They are
WebAudioFont conversions of the programs in the table, from the Fluid (R3) General MIDI SoundFont. The upstream WebAudioFont data README points to
the licence file linked above for its FluidR3-derived presets, which carries
the original Fluid (R3) release statement quoted below. Both layers are covered
by the MIT License.

### Fluid (R3) SoundFont

> Fluid (R3) SoundFont
>
> Copyright (c) 2000-2002, 2008 Frank Wen <getfrank@gmail.com>
>
> I hereby release Fluid under the MIT license, as described in COPYING.

Its README also gives these acknowledgements:

> Thanks to Toby Smithe for helping to get Fluid included in Ubuntu.
>
> Fluid was constructed in part from samples found in the public domain that I
> edited/cleaned/remixed/programmed and largely from recordings of my own and
> in conjunction with the people below who helped along the way:
>
> Suren M. Seron, Scott Hanan, Steve Aupperle, Chris Gillman, Alex Taubr,
> Chris Prola, Andrew Klenk, Winfried Hubbe, Dylan, Tim, Gort, Uros Katic,
> Ethan Winer (http://www.ethanwiner.com)

The FluidR3 COPYING terms:

> Copyright (c) 2000-2002, 2008 Frank Wen <getfrank@gmail.com>
>
> Permission is hereby granted, free of charge, to any person
> obtaining a copy of this software and associated documentation
> files (the "Software"), to deal in the Software without
> restriction, including without limitation the rights to use,
> copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the
> Software is furnished to do so, subject to the following
> conditions:
>
> The above copyright notice and this permission notice shall be
> included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
> EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES
> OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
> NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
> HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
> WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
> FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR
> OTHER DEALINGS IN THE SOFTWARE.

### WebAudioFont data conversion

> MIT License
>
> Copyright (c) 2017 Srgy Surkv
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.

## Salamander Grand Piano V3

- Local file: `src/vendor/piano-salamander.js`
- SHA-256 of the local file: `525f966850334e259a6bbe35398aed3aee71220123e363e7096eb3885ade2ad5`
- Work: [Salamander Grand Piano V3](https://archive.org/details/SalamanderGrandPianoV3), by Alexander Holm
- Upstream files: 69 of the recordings in
  [sfzinstruments/SalamanderGrandPiano](https://github.com/sfzinstruments/SalamanderGrandPiano),
  at revision `3382bf9496bba2486f5ab0de55a264d1dfc38404`
- Licence: [Creative Commons Attribution 3.0 Unported](https://creativecommons.org/licenses/by/3.0/)

The recordings were changed by `scripts/piano/build.py`: three of the sixteen strengths of
playing were kept, from one of the two microphones, for the notes from F♯1 to C7. Each was
shortened and faded out, given a different balance of low, middle and high, brought to an
even loudness, and compressed to MP3. The local file is under the same licence. Alexander Holm has not endorsed Motif or
these changes.

## VexFlow 5.12.0 (Bravura build)

- Local file: `src/vendor/vexflow-bravura.js`
- Upstream project: [VexFlow](https://github.com/vexflow/vexflow), npm package
  [`vexflow@5.12.0`](https://www.npmjs.com/package/vexflow/v/5.12.0)
- Upstream revision: `7852b82fa1f5f47f469ffbdfcc6704711cf20ac8` (from the file's header)
- Upstream file: `build/cjs/vexflow-bravura.js` in the npm package
- SHA-256: `3208747502759ab2ecb64e0383d06ead2afdccad49aeab094881ef68dfca8a3d`
- Licence texts: `src/vendor/licenses/vexflow/`

The local file is byte-for-byte identical to the upstream file. It bundles
four separately licensed components, each with its notice copied unmodified
from the npm package:

| Component | Licence | Notice |
|---|---|---|
| VexFlow | MIT | `VexFlow-LICENSE.txt`, `VexFlow-AUTHORS.md` |
| Bravura font (Steinberg Media Technologies GmbH), embedded as a data URI | SIL Open Font License 1.1 | `Bravura.txt` |
| Academico font (Steinberg Media Technologies GmbH), embedded as a data URI | SIL Open Font License 1.1 | `Academico.txt` |
| structured-clone-es (Andrea Giammarchi) | ISC | `structured-clone-es.md` |

The fonts are used unmodified, as embedded in the upstream build.

## Octicons GitHub mark

- Local use: the logo in the footer of `index.html`
- Upstream project: [Octicons](https://github.com/primer/octicons)
- Upstream revision: `29e4a4b83fd280f6bb05ac903e5ea36aa80001b7`
- Upstream file: `icons/mark-github-16.svg`
- Licence: MIT, `src/vendor/licenses/octicons/LICENSE.txt`

The path is unmodified. The mark is a GitHub trademark, used here only to link to
this project on GitHub.

## Music excerpts

`src/content/aural/excerpts-data.js` and `src/content/aural/excerpts-analysed.js`
hold short excerpts of public-domain music, generated by
`scripts/excerpts/build.py` from the editions below. Lyrics are not included.
Every excerpt records its source file in its `provenance` field.

### OpenScore Lieder and OpenScore String Quartets

- Upstream projects: [OpenScore Lieder](https://github.com/OpenScore/Lieder)
  (revision `38c5db510224d9facdc4b08d741fc788cfb58ea8`) and
  [OpenScore String Quartets](https://github.com/OpenScore/StringQuartets)
  (revision `2614b0b2958dd1ce3f52e172a43e5f4d0e29570f`)
- Licence: [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)

Thanks to OpenScore and its volunteer transcribers. Only works whose composers
died in 1955 or earlier are used. Many of the quartets and songs in
`src/content/data/scores.js`, and passages in `src/content/data/extracts.js`,
also come from these editions, and each links its folder in them.

### When in Rome harmonic analyses

- Upstream project: [When in Rome](https://github.com/MarkGotham/When-in-Rome)
  (Mark Gotham and contributors), revision `1c61fe41b8c2910296d7d2bcbf6476c7c1f2fe35`
- Licence: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

The cadence, key and modulation facts in `excerpts-analysed.js` are adapted
from this corpus's Roman-numeral analyses of OpenScore Lieder songs and of
Haydn's string quartets Op. 20. That file, as an adaptation, is distributed
under CC BY-SA 4.0. The notes it contains come from OpenScore Lieder and
OpenScore String Quartets (CC0).

Each excerpt's `provenance` names its analyst, where the analysis does. The analyses
used, some of them made in the
[Working in Harmony](https://fourscoreandmore.org/apps/working-in-harmony/) app, are by:

- Mark Gotham
- Mark Gotham with colleagues and students
- S. Reenan
- S. Reenan and M. Gotham
- B. Maxwell
- Dmitri Tymoczko
- Néstor Nápoles López
- an anonymous contributor

The corpus is described in Mark Gotham, Gianluca Micchi, Néstor Nápoles López and
Malcolm Sailor, "When in Rome: A Meta-corpus of Functional Harmony", Transactions of the
International Society for Music Information Retrieval 6(1), 2023, pp. 150-166,
[doi:10.5334/tismir.165](https://doi.org/10.5334/tismir.165).

### Haydn Op. 20 harmonic analyses

- Upstream project: [haydn_op20_harm](https://github.com/napulen/haydn_op20_harm)
  by Néstor Nápoles López, edited by Rafael Caro,
  also published as [doi:10.5281/zenodo.1095630](https://doi.org/10.5281/zenodo.1095630)
  and described in the author's thesis, [doi:10.5281/zenodo.1095617](https://doi.org/10.5281/zenodo.1095617)
- Licence of the upstream project: [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)
  ([upstream copy](https://github.com/napulen/haydn_op20_harm/blob/master/LICENSE.md)),
  copied in `src/vendor/licenses/haydn-op20-harm/LICENSE.md`

When in Rome translates these analyses into RomanText; the Op. 20 facts in
`excerpts-analysed.js` are derived from that translation. The analyses are
modified here: only cadence types, keys and modulations are kept.

### Mutopia Project

- Upstream project: [The Mutopia Project](https://www.mutopiaproject.org/),
  LilyPond sources from [MutopiaProject/MutopiaProject](https://github.com/MutopiaProject/MutopiaProject)
  (revision `ced93cfb17f53075114cbd4e4e7d9d9505da7047`)
- Licence: [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), as
  stated in each source file's header; only pieces whose every file says
  CC0 are used

Thanks to the Mutopia Project and its volunteer typesetters. Notes, dynamics,
articulation and tempo headings are read from Mutopia's LilyPond editions by `scripts/excerpts/mutopia.py`, which runs
[LilyPond](https://lilypond.org/) 2.24 with the event logger in
`scripts/excerpts/ly_events.ly`. The sources are listed in
`scripts/excerpts/mutopia.json`, and each excerpt links its Mutopia page.
The other passages in `src/content/data/scores.js` and `src/content/data/extracts.js` are read from the sources listed in
`scripts/excerpts/scores.json`, and each links its folder on the Mutopia site.

## Methods

These are published methods, not vendored files.

- Pitch detection (`src/audio-input.js`): the McLeod pitch method, from Philip McLeod and
  Geoff Wyvill, "A Smarter Way to Find Pitch", Proceedings of the International Computer
  Music Conference, Barcelona, 2005, pp. 138-141
  ([listed with their other papers](https://web.archive.org/web/20201128215213/https://www.cs.otago.ac.nz/graphics/Geoff/tartini/papers.html))
- Random numbers (`src/core/rng.js`):
  [Mulberry32](https://gist.github.com/tommyettinger/46a874533244883189143505d203312c) by
  Tommy Ettinger (CC0 1.0), in the
  [JavaScript form by bryc](https://github.com/bryc/code/blob/master/jshash/PRNGs.md) (public
  domain), seeded with the FNV-1a hash by Glenn Fowler, Landon Curt Noll and Kiem-Phong Vo
- Review schedule (`src/core/srs.js`): Sebastian Leitner's flashcard boxes. The studies
  behind Motif's version are in
  [the learning design notes](docs/learning-design.md#research-behind-the-schedule)

## Tools

These are not distributed with Motif. Thanks to the people who make them.

- Reading and checking the music: [music21](https://github.com/cuthbertLab/music21)
  (Michael Scott Cuthbert and contributors), which also cross-checks Motif's music
  theory, and [LilyPond](https://lilypond.org/) (Han-Wen Nienhuys, Jan Nieuwenhuizen
  and contributors)
- Preparing the piano's recordings: [NumPy](https://numpy.org/), [SciPy](https://scipy.org/) and
  [python-soundfile](https://github.com/bastibe/python-soundfile)
- Testing: [Vitest](https://vitest.dev/) (`vitest`, `@vitest/coverage-v8`),
  [Playwright](https://playwright.dev/) (`@playwright/test`),
  [jsdom](https://github.com/jsdom/jsdom) (`jsdom`),
  [fast-check](https://github.com/dubzzz/fast-check) (`fast-check`) and
  [axe-core](https://github.com/dequelabs/axe-core) (`axe-core`)
- Checking the code: [ESLint](https://eslint.org/) (`eslint`, `@eslint/js`),
  [eslint-plugin-es-x](https://github.com/eslint-community/eslint-plugin-es-x) (`eslint-plugin-es-x`),
  [globals](https://github.com/sindresorhus/globals) (`globals`) and
  [TypeScript](https://www.typescriptlang.org/) (`typescript`)
