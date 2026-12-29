// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* Draws the launch screens iPhones and iPads show while the installed app opens,
 * and writes the <link> tags for them into index.html. iOS uses one only if it matches the
 * screen exactly, so each size needs its own. Also draws site/preview.png, the picture shown
 * with a link to the site.
 * Usage: node scripts/launch-images.mjs
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCREENS = [[375, 667, 2], [375, 812, 3], [390, 844, 3], [393, 852, 3], [402, 874, 3], [414, 896, 2], [414, 896, 3],
  [420, 912, 3], [428, 926, 3], [430, 932, 3], [440, 956, 3],
  [744, 1133, 2], [768, 1024, 2], [810, 1080, 2], [820, 1180, 2], [834, 1112, 2], [834, 1194, 2], [834, 1210, 2],
  [1024, 1366, 2], [1032, 1376, 2]];
const TABLET = 700;

const icon = await fs.readFile(path.join(root, "icons/icon.svg"), "utf8");
const [, brand] = /<rect[^>]* fill="(#[0-9a-f]+)"/.exec(icon);
const [, note] = /<g fill="#ffffff">(.+?)<\/g>/.exec(icon);

function page(w, h, captions = []) {
  const unit = Math.min(w / 390, h / 390, 1.7), gap = 15 * unit, mid = h * 0.47;
  const at = (x, k) => mid + k * gap * (1 + 0.5 * Math.abs(2 * x / w - 1) ** 3) - 26 * unit * Math.sin(2 * Math.PI * x / w);
  const line = (k) => "M" + Array.from({ length: 61 }, (_, i) => { const x = (w * i) / 60; return `${x} ${at(x, k)}`; }).join("L");
  // The quaver's head sits in a space of the stave.
  const size = (gap * 1.02) / 86, x = w / 2 - 214 * size * 1.1, y = at(w / 2, 0.5) - 338 * size;
  return `<body style="margin:0;background:${brand}"><svg width="${w}" height="${h}"><defs><linearGradient id="f"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".6"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
    ${[-2, -1, 0, 1, 2].map((k) => `<path d="${line(k)}" fill="none" stroke="url(#f)" stroke-width="${1.2 * unit}"/>`).join("")}
    <g fill="#fff" transform="translate(${x} ${y}) scale(${size})">${note}</g>
    <text x="${w / 2}" y="${mid + 96 * unit}" fill="#fff" text-anchor="middle" font-family="-apple-system, system-ui, sans-serif" font-weight="700" font-size="${30 * unit}" letter-spacing="${-0.9 * unit}">Motif</text>
    ${captions.map((text, i) => `<text x="${w / 2}" y="${mid + (126 + 24 * i) * unit}" fill="#fff" text-anchor="middle" font-family="-apple-system, system-ui, sans-serif" font-size="${16 * unit}">${text}</text>`).join("")}</svg>`;
}

const folder = path.join(root, "icons/launch");
await fs.rm(folder, { recursive: true, force: true });
await fs.mkdir(folder);
const links = [];
const browser = await chromium.launch();
for (const [w, h, scale] of SCREENS) {
  for (const [width, height] of w > TABLET ? [[w, h], [h, w]] : [[w, h]]) {
    const way = width > height ? "landscape" : "portrait";
    const tab = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
    await tab.setContent(page(width, height));
    const file = `icons/launch/${width * scale}x${height * scale}.png`;
    await tab.screenshot({ path: path.join(root, file) });
    await tab.close();
    links.push(`  <link rel="apple-touch-startup-image" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${scale}) and (orientation: ${way})" href="${file}">`);
  }
}
const preview = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await preview.setContent(page(1200, 630, ["Free music theory practice, Grades 1–8", "motiftheory.app"]));
await preview.screenshot({ path: path.join(root, "site/preview.png") });
await browser.close();

const index = path.join(root, "index.html");
const html = (await fs.readFile(index, "utf8")).replace(/ *<link rel="apple-touch-startup-image".*\n/g, "");
await fs.writeFile(index, html.replace(/ *<link rel="apple-touch-icon".*\n/, (icon) => icon + links.join("\n") + "\n"));
