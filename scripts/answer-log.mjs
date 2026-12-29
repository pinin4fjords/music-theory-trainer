// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* Sums up the answer log in a progress backup, to judge the review rules on real answers.
 *
 * The log is kept only if "Keep an answer log" is on, under "Your data".
 *
 *   node scripts/answer-log.mjs <progress.json>          how reviews went, by box and lateness
 *   node scripts/answer-log.mjs <progress.json> --csv    every answer, for other tools
 *
 * Counts only the first answer to a skill each day, given without help, as a later one
 * shows little of what was remembered. Drills count, but not second goes, nor level checks,
 * which leave out some right answers.
 */
import { readFileSync } from "node:fs";
import answerLog from "../src/core/answer-log.js";
import srs from "../src/core/srs.js";

const [file, option] = process.argv.slice(2);
if (!file) {
  console.error("Usage: node scripts/answer-log.mjs <progress.json> [--csv]");
  process.exit(1);
}
const answers = answerLog.normalize(JSON.parse(readFileSync(file, "utf8")).answerLog).map(answerLog.parse);
if (!answers.length) {
  console.error("This backup has no logged answers. Turn on \"Keep an answer log\" under \"Your data\", then practise.");
  process.exit(1);
}

if (option === "--csv") {
  const cell = (value) => (/[",]/.test(String(value)) ? `"${String(value).replace(/"/g, '""')}"` : value ?? "");
  console.log([answerLog.COLUMNS, ...answers.map(Object.values)].map((row) => row.map(cell).join(",")).join("\n"));
} else {
  const reviews = answers.filter(({ at, since, why, flags }) => since != null && why !== "check" && why !== "second-go"
    && !flags.includes(answerLog.FLAGS.assisted) && srs.dayKey(at * 1000 - since * srs.DAY) < srs.dayKey(at * 1000));
  const table = (title, groupOf) => {
    console.log(`\n${title}`);
    [...new Set(reviews.map(groupOf))].sort().forEach((name) => {
      const group = reviews.filter((review) => groupOf(review) === name);
      const right = group.filter(({ score }) => score >= 100 * srs.QUALITY_PASS).length;
      console.log(`  ${name.padEnd(22)} ${String(Math.round((100 * right) / group.length)).padStart(3)}% right of ${group.length}`);
    });
  };
  console.log(`${answers.length} answers, ${reviews.length} of them the day's first to a skill met before`);
  table("By box before the answer", ({ schedule, box }) => `rules ${schedule}, box ${box}`);
  table("By lateness", ({ late }) => (late == null ? "unknown" : late < 0 ? "1 not yet due" : late < 1 ? "2 on the day due" : late <= 7 ? "3 up to a week late" : "4 over a week late"));
  table("By what it was for", ({ why }) => why || "unknown");
}
