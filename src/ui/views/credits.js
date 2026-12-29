// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/views/credits.js - whose work Motif is built on, linked from every page's
 * footer: the music, the instruments, the notation, the research, and the sources for facts.
 *
 * THIRD_PARTY_NOTICES.md holds the full notices and exact versions.
 *
 * Default export: the module's API object.
 */
import excerpts from "../../content/aural/excerpts.js";
import M from "../../music.js";

const REPO = "https://github.com/pinin4fjords/music-theory-trainer";
const FILES = `${REPO}/blob/main`;
const { link } = excerpts;

const SOFTWARE = [
  { name: "VexFlow", url: "https://github.com/vexflow/vexflow", by: "Mohit Muthanna Cheppudira and contributors", what: "draws the notation", licence: "MIT" },
  { name: "Bravura", url: "https://github.com/steinbergmedia/bravura", by: "Steinberg", what: "the music font", licence: "SIL Open Font License 1.1" },
  { name: "Academico", by: "Steinberg", what: "the text font used in notation", licence: "SIL Open Font License 1.1" },
  { name: "WebAudioFont", url: "https://github.com/surikov/webaudiofont", by: "Srgy Surkv", what: "plays the instruments", licence: "GPL-3.0-or-later; its sound data is MIT" },
  { name: "Fluid (R3) SoundFont", url: "https://github.com/musescore/MuseScore/blob/2de5a45a9277a1352bf3312845ebd47d57f8c07b/share/sound/FluidR3Mono_License.md", by: "Frank Wen and helpers", what: "the recordings of the piano and orchestral instruments", licence: "MIT" },
  { name: "structured-clone-es", url: "https://github.com/made-in-common/structured-clone-es", by: "Andrea Giammarchi", what: "used by VexFlow", licence: "ISC" },
  { name: "Octicons", url: "https://github.com/primer/octicons", by: "GitHub", what: "the GitHub logo", licence: "MIT" },
];

// The studies that docs/learning-design.md draws on.
const STUDIES = [
  { by: "Rawson et al. (2018)", url: "https://doi.org/10.1037/xap0000146" },
  { by: "Vaughn et al. (2016)", url: "https://doi.org/10.3758/s13421-016-0606-y" },
  { by: "Dunlosky et al.", url: "https://www.unh.edu/teaching-learning-resource-hub/sites/default/files/media/2023-06/itow-successive-relearning-dunlosky-greve-badali-wissman-rawson.pdf" },
  { by: "Cepeda et al. (2008)", url: "https://doi.org/10.1111/j.1467-9280.2008.02209.x" },
  { by: "Beck and Gong (2013)", url: "https://doi.org/10.1007/978-3-642-39112-5_44" },
  { by: "Zhang et al. (2019)", url: "https://files.eric.ed.gov/fulltext/ED594575.pdf" },
  { by: "Galyardt and Goldin (2015)", url: "https://jedm.educationaldatamining.org/index.php/JEDM/article/view/100" },
  { by: "Reddy et al. (2016)", url: "https://arxiv.org/abs/1602.07032" },
];

const list = (items) => `<ul>${items.map((s) =>
  `<li><b>${s.url ? link(s.url, s.name) : s.name}</b>${s.by ? ` by ${s.by}` : ""}: ${s.what}. Licence: ${s.licence}.</li>`).join("")}</ul>`;

function render(main, ctx) {
  main.appendChild(ctx.C.el(`
      <div class="view credits-view">
        <header class="page-heading">
          <h1 tabindex="-1">Credits</h1>
          <p>Motif is designed and made by Jonathan Manning. It is built on music, software and research that other people have shared, credited here with thanks.</p>
        </header>
        <section class="card">
          <h2 class="card-title">Real music</h2>
          <p>The extracts from real pieces are out of copyright. They come from openly licensed editions and analyses, many made by volunteers. Each extract names its source after you answer.</p>
          ${list(excerpts.SOURCES)}
          <p>Motif keeps only the cadences, keys and modulations from the analyses, and shares that adapted data under ${link("https://creativecommons.org/licenses/by-sa/4.0/", "CC BY-SA 4.0")}. Each question that uses an analysis names the analyst, where the source does.</p>
          <p>The scores were read with ${link("https://github.com/cuthbertLab/music21", "music21")}, by Michael Scott Cuthbert and contributors, and ${link("https://lilypond.org/", "LilyPond")}, by Han-Wen Nienhuys, Jan Nieuwenhuizen and contributors.</p>
        </section>
        <section class="card">
          <h2 class="card-title">Notation, sound and icons</h2>
          ${list(SOFTWARE)}
        </section>
        <section class="card">
          <h2 class="card-title">Research and methods</h2>
          <ul>
            <li><b>Hearing your notes:</b> the pitch detection method of Philip McLeod and Geoff Wyvill, from ${link("https://web.archive.org/web/20201128215213/https://www.cs.otago.ac.nz/graphics/Geoff/tartini/papers.html", "&ldquo;A Smarter Way to Find Pitch&rdquo;")} (2005).</li>
            <li><b>Bringing skills back for review:</b> Sebastian Leitner&rsquo;s ${link("https://en.wikipedia.org/wiki/Leitner_system", "flashcard boxes")}, adjusted in the light of studies by ${M.andList(STUDIES.map((s) => link(s.url, s.by)))}. The ${link(`${FILES}/docs/learning-design.md#research-behind-the-schedule`, "learning design notes")} say what Motif took from each.</li>
          </ul>
        </section>
        <section class="card">
          <h2 class="card-title">Facts and history</h2>
          <p>The ${link(`${FILES}/FACT-CHECK.md`, "fact check")} lists sources for the musical and historical claims in Motif. Some explainers also list their own.</p>
        </section>
        <section class="card">
          <h2 class="card-title">How Motif was made</h2>
          <p>The direction, the design decisions and the ethos of Motif are Jonathan Manning&rsquo;s own. AI assistants, mainly ${link("https://claude.com/claude-code", "Claude")} by Anthropic, helped to gather and check materials, read the scores into a form Motif can use, and write and test the code.</p>
          <p>It was not made from a single prompt. It has grown through many rounds of trying things out, questioning them and changing them.</p>
        </section>
        <section class="card">
          <h2 class="card-title">Motif itself</h2>
          <p>Motif&rsquo;s code is free software under the ${link(`${FILES}/LICENSE`, "GNU GPL, version 3 or later")}, and is ${link(REPO, "on GitHub")}. The ${link(`${FILES}/THIRD_PARTY_NOTICES.md`, "third-party notices")} give the exact versions and full licence details, and thank the makers of the tools used to build and test it.</p>
        </section>
      </div>`));
}

export default { render };
