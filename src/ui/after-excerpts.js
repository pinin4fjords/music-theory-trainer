// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/after-excerpts.js - holds a view back until the real music has loaded.
 *
 * Default export: afterExcerpts(render) -> a render function with the same
 * arguments, which shows "Loading" until the excerpts settle.
 */
import excerpts from "../content/aural/excerpts.js";

// Sessions are built synchronously from a seed, so a view that builds one
// waits for the excerpt data to settle (load or fail) before rendering.
function afterExcerpts(render) {
  return (main, ctx, arg) => {
    if (excerpts.settled()) return render(main, ctx, arg);
    main.innerHTML = '<h2 tabindex="-1">Loading…</h2>';
    let left = false;
    let cleanup = null;
    excerpts.load().then(() => {
      if (left) return;
      ctx.C.clear(main);
      const c = render(main, ctx, arg);
      cleanup = typeof c === "function" ? c : null;
      const heading = main.querySelector("h1, h2");
      if (heading) ctx.C.focus(heading);
    });
    return () => { left = true; if (cleanup) cleanup(); };
  };
}

export default afterExcerpts;
