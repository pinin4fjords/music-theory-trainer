// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/views/about.js - who made Motif, why and how, in the author's own words.
 * Linked from the header and from every page's footer.
 *
 * Default export: the module's API object.
 */
import excerpts from "../../content/aural/excerpts.js";

const { link } = excerpts;

function render(main, ctx) {
  main.appendChild(ctx.C.el(`
      <div class="view about-view">
        <header class="page-heading">
          <h1 tabindex="-1">About Motif</h1>
          <p>I&rsquo;m Jonathan Manning, an adult piano learner and a scientist by training. I&rsquo;m not an expert in music theory or web technology.</p>
        </header>
        <section class="card">
          <h2 class="card-title">Why I built it</h2>
          <p>I built Motif because I was finding music theory frustrating to learn. Being told that an ascending melodic minor scale has a raised 6th and 7th just irritates me if I don&rsquo;t know why!</p>
          <p>Motif works a bit like some language learning apps. I practise regularly, and it adapts to the gaps in my knowledge and tells me when I&rsquo;m ready for the next grade. Crucially, it also tries to explain the logical or historical reasons behind the rules, which makes them much easier for me to organise and remember. I added aural training too, including exercises that listen through the microphone, to help with my jitters about practical exams.</p>
        </section>
        <section class="card">
          <h2 class="card-title">How it was made</h2>
          <p>I used AI, mainly ${link("https://claude.com/claude-code", "Claude")} by Anthropic, as a tool to gather and collate materials and to build the app itself. The direction, design decisions and ethos are my own, and it has grown through many rounds of trying things out and changing them, not from a single prompt.</p>
          <p>It also depends on music, software and research that other people have shared. The <a href="#credits">credits</a> thank them all.</p>
        </section>
        <section class="card">
          <h2 class="card-title">Please don&rsquo;t rely on it</h2>
          <p>I&rsquo;m not a music expert, so use Motif alongside official learning resources, not in place of them. But if this hobby project turns out to be useful to you too, I&rsquo;m very happy. Enjoy!</p>
          <p>Found a mistake, or have an idea? ${link("https://github.com/pinin4fjords/music-theory-trainer/issues/new/choose", "Tell me on GitHub")}.</p>
        </section>
      </div>`));
}

export default { render };
