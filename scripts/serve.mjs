// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* Static file server for local development (run via `npm start`).
 *
 * Serves the repository root on http://127.0.0.1:<PORT> (default 8000), bound
 * to the loopback interface only, with the MIME types the app needs. Hidden files
 * such as .git are not served. Uses Node built-ins only.
 * Usage: node scripts/serve.mjs [port]
 */
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.argv[2] || process.env.PORT || 8000);
const host = "127.0.0.1";

// Any website can point its own domain at 127.0.0.1 and read what is served here.
const HOSTS = [host, "localhost"];

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
};

function send(res, status, body, type = "text/plain; charset=utf-8") {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-cache" });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "Method not allowed\n");
  if (!HOSTS.includes((req.headers.host || "").replace(/:\d+$/, "").toLowerCase())) return send(res, 403, "Forbidden\n");
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    return send(res, 400, "Bad request\n");
  }
  if (pathname.includes("\0")) return send(res, 400, "Bad request\n");
  if (/[\\/]\./.test(pathname)) return send(res, 404, "Not found\n");
  let file = path.resolve(root, "." + pathname);
  if (file !== root && !file.startsWith(root + path.sep)) return send(res, 403, "Forbidden\n");
  try {
    let stat = await fs.stat(file);
    if (stat.isDirectory()) {
      file = path.join(file, "index.html");
      stat = await fs.stat(file);
    }
    const real = await fs.realpath(file);
    if (real !== root && !real.startsWith(root + path.sep)) return send(res, 403, "Forbidden\n");
    const type = TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": type, "Content-Length": stat.size, "Cache-Control": "no-cache" });
    if (req.method === "HEAD") return res.end();
    res.end(await fs.readFile(file));
  } catch {
    send(res, 404, "Not found\n");
  }
});

server.listen(port, host, () => {
  console.log(`Serving ${root} at http://${host}:${port}/ (Ctrl+C to stop)`);
});
