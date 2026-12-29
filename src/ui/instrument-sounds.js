// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/instrument-sounds.js - buttons that play one tune on different instruments.
 *
 * Default export: the module's API object.
 *   row(ctx, names)      -> a button for each instrument that can be heard, or null if none can
 *   list(ctx, families)  -> a row for each family (content/instrument-sounds.js families()), under its name
 */
import sounds from "../content/instrument-sounds.js";
import helpers from "../content/helpers.js";

const BEAT_SEC = 0.45;

function row({ C, audio }, names) {
  const heard = names.filter((name) => sounds.NAMES.includes(name));
  if (!heard.length) return null;
  const node = C.el(`<div class="button-row instrument-sounds"></div>`);
  heard.forEach((name) => {
    const button = C.playButton(helpers.cap(name), () => audio.events(sounds.tuneOn(name), BEAT_SEC));
    button.setAttribute("aria-label", `${helpers.cap(name)}: hear a tune`);
    node.appendChild(button);
  });
  return node;
}

function list(ctx, families) {
  const node = ctx.C.el(`<div class="instrument-families"></div>`);
  families.forEach(({ family, names }) => {
    node.append(ctx.C.el(`<h3 class="card-title">${helpers.cap(family)}</h3>`), row(ctx, names));
  });
  return node;
}

const api = { row, list };

export default api;
