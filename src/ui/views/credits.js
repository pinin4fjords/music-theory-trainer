/* ui/views/credits.js - whose work Motif is built on, linked from every page's
 * footer: the music, the piano sound, the notation, and the sources for facts.
 *
 * THIRD_PARTY_NOTICES.md holds the full notices and exact versions.
 *
 * Default export: the module's API object.
 */
import excerpts from "../../content/aural/excerpts.js";

const REPO = "https://github.com/pinin4fjords/music-theory-trainer";
const FILES = `${REPO}/blob/main`;
const { link } = excerpts;

const SOFTWARE = [
  { name: "VexFlow", url: "https://github.com/vexflow/vexflow", by: "Mohit Muthanna Cheppudira and contributors", what: "draws the notation", licence: "MIT" },
  { name: "Bravura", url: "https://github.com/steinbergmedia/bravura", by: "Steinberg", what: "the music font", licence: "SIL Open Font License 1.1" },
  { name: "Academico", by: "Steinberg", what: "the text font used in notation", licence: "SIL Open Font License 1.1" },
  { name: "WebAudioFont", url: "https://github.com/surikov/webaudiofont", by: "Srgy Surkv", what: "plays the piano sound", licence: "GPL-3.0-or-later; its sound data is MIT" },
  { name: "Fluid (R3) SoundFont", by: "Frank Wen", what: "the piano recordings", licence: "MIT" },
  { name: "structured-clone-es", url: "https://github.com/antfu-collective/structured-clone-es", by: "Andrea Giammarchi", what: "used by VexFlow", licence: "ISC" },
  { name: "Octicons", url: "https://github.com/primer/octicons", by: "GitHub", what: "the GitHub logo", licence: "MIT" },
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
          <p>The analyses of Haydn&rsquo;s Op. 20 quartets are ${link("https://doi.org/10.5281/zenodo.1095617", "by Néstor Nápoles López")} (Apache License 2.0), as included in When in Rome. Motif keeps only the cadences, keys and modulations from the analyses, and shares that adapted data under ${link("https://creativecommons.org/licenses/by-sa/4.0/", "CC BY-SA 4.0")}.</p>
        </section>
        <section class="card">
          <h2 class="card-title">Notation, sound and icons</h2>
          ${list(SOFTWARE)}
        </section>
        <section class="card">
          <h2 class="card-title">Facts and history</h2>
          <p>The ${link(`${FILES}/FACT-CHECK.md`, "fact check")} lists sources for the musical and historical claims in Motif. Some explainers also list their own.</p>
        </section>
        <section class="card">
          <h2 class="card-title">Motif itself</h2>
          <p>Motif&rsquo;s code is free software under the ${link(`${FILES}/LICENSE`, "GNU GPL, version 3 or later")}, and is ${link(REPO, "on GitHub")}. The ${link(`${FILES}/THIRD_PARTY_NOTICES.md`, "third-party notices")} give the exact versions and full licence details for everything above.</p>
        </section>
      </div>`));
}

export default { render };
