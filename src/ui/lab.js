// SPDX-FileCopyrightText: 2026 Jonathan Manning
// SPDX-License-Identifier: GPL-3.0-or-later
/* ui/lab.js - shared predict, try, observe and explain music lab.
 *
 * Native form controls keep every experiment keyboard-operable. Calculations
 * and teaching copy live in labs.js so this renderer is identical across labs.
 *
 * Default export: the module's API object.
 */
import audio from "../audio.js";
import labs from "../labs.js";
import playableStaff from "./playable-staff.js";
import labVisuals from "./lab-visuals.js";

function render(lab, ctx) {
  if (lab.usesPiano) audio.preload();

  const root = document.createElement("section");
  root.className = "card music-lab";
  root.setAttribute("aria-labelledby", `lab-title-${lab.id}`);
  root.innerHTML = `
      <header class="lab-header">
        <div>
          <h2 id="lab-title-${lab.id}">${lab.title}</h2>
          <p class="lab-question">${lab.question}</p>
        </div>
        <span class="lab-mark" aria-hidden="true"><svg viewBox="0 0 46 46" fill="currentColor"><ellipse cx="21" cy="35.5" rx="5" ry="3.6" transform="rotate(-20 21 35.5)"/><path d="M24.2 7.5h1.5V34h-1.5Z"/></svg></span>
      </header>
      <ol class="lab-steps">
        <li class="lab-step">
          <div class="lab-step-label"><span>1</span><strong>Predict</strong></div>
          <div class="lab-predict">
            <p class="lab-prompt">${lab.predictionPrompt}</p>
          </div>
        </li>
        <li class="lab-step">
          <div class="lab-step-label"><span>2</span><strong>Try it</strong></div>
          <div class="lab-manipulate">
            <div class="lab-presets"></div>
            <div class="lab-controls"></div>
            <div class="lab-audio"></div>
            <div class="lab-visual"></div>
            <div class="lab-practice"><strong>Try this</strong><p>${lab.lenses.practice}</p></div>
          </div>
        </li>
        <li class="lab-step">
          <div class="lab-step-label"><span>3</span><strong>Observe</strong></div>
          <div class="lab-step-body">
            <div class="lab-result" role="status" aria-live="polite" aria-atomic="true"></div>
          </div>
        </li>
        <li class="lab-step">
          <div class="lab-step-label"><span>4</span><strong>Explain</strong></div>
          <div class="lab-lenses"></div>
        </li>
      </ol>
      <details class="lab-note">
        <summary>Add a note</summary>
        <div class="lab-note-fields">
          <label class="lab-note-field">
            <span>Your prediction</span>
            <textarea rows="2" data-lab-prediction placeholder="Optional"></textarea>
          </label>
          <label class="lab-note-field">
            <span>What you noticed</span>
            <textarea rows="2" data-lab-observation placeholder="Optional"></textarea>
          </label>
          <span class="lab-note-status muted" role="status"></span>
        </div>
      </details>`;

  const controlsHost = root.querySelector(".lab-controls");
  const inputs = {};
  const refreshControl = {};
  lab.controls.forEach((control) => {
    const field = document.createElement("label");
    field.className = "lab-control";
    const label = document.createElement("span");
    label.className = "lab-control-label";
    label.textContent = control.label;
    field.appendChild(label);

    let input;
    if (control.type === "select") {
      input = document.createElement("select");
      control.options.forEach((option) => {
        const el = document.createElement("option");
        el.value = option.value;
        el.textContent = option.label;
        input.appendChild(el);
      });
    } else {
      input = document.createElement("input");
      input.type = "range";
      input.min = String(control.min);
      input.max = String(control.max);
      input.step = String(control.step);
    }
    input.id = `lab-${lab.id}-${control.id}`;
    input.value = String(control.value);
    input.dataset.labControl = control.id;
    field.appendChild(input);

    if (control.type === "range") {
      const output = document.createElement("output");
      output.className = "lab-control-value";
      output.setAttribute("for", input.id);
      field.appendChild(output);
      const showValue = () => {
        const value = control.places == null ? input.value : labs.round(Number(input.value), control.places);
        output.textContent = `${value} ${control.unit || ""}`.trim();
      };
      input.addEventListener("input", showValue);
      showValue();
      refreshControl[control.id] = showValue;
    }
    input.addEventListener(control.type === "range" ? "input" : "change", update);
    if (!control.presetsOnly) controlsHost.appendChild(field);
    inputs[control.id] = input;
  });

  const presetsHost = root.querySelector(".lab-presets");
  if (lab.presets && lab.presets.length) {
    const label = document.createElement("p");
    label.className = "lab-presets-label";
    label.textContent = lab.presetsLabel;
    presetsHost.appendChild(label);
    const buttons = document.createElement("div");
    buttons.className = "lab-preset-buttons";
    buttons.setAttribute("role", "group");
    buttons.setAttribute("aria-label", lab.presetsLabel);
    lab.presets.forEach((preset) => {
      buttons.appendChild(ctx.C.button(preset.label, () => {
        Object.keys(preset.values).forEach((id) => {
          if (!inputs[id]) return;
          inputs[id].value = preset.values[id];
          if (refreshControl[id]) refreshControl[id]();
        });
        update();
        if (ctx.audio && ctx.audio.isEnabled()) /** @type {HTMLButtonElement} */ (root.querySelector(".lab-audio .audio-btn")).click();
      }, { className: "ghost lab-preset" }));
    });
    presetsHost.appendChild(buttons);
  } else {
    presetsHost.remove();
  }

  const lensHost = root.querySelector(".lab-lenses");
  lensHost.appendChild(explanationSection(
    "How it works", lab.lenses.mechanism, true, [
      ["What is measured", lab.boundaries.measured],
      ["Where this explanation has limits", lab.boundaries.inferred],
      ["What musicians and traditions decide", lab.boundaries.convention],
    ],
  ));
  lensHost.appendChild(explanationSection("Where it came from", lab.lenses.history, false));

  const sources = document.createElement("details");
  sources.className = "lab-lens lab-sources";
  const sourceSummary = document.createElement("summary");
  sourceSummary.textContent = "Sources";
  sources.appendChild(sourceSummary);
  const sourceList = document.createElement("ul");
  lab.sources.forEach((source) => {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = source.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = source.label;
    item.appendChild(link);
    sourceList.appendChild(item);
  });
  sources.appendChild(sourceList);
  lensHost.appendChild(sources);

  function values() {
    const result = {};
    Object.keys(inputs).forEach((id) => { result[id] = inputs[id].value; });
    return result;
  }

  function update() {
    const result = lab.calculate(values());
    renderResult(root.querySelector(".lab-result"), result, lab.resultInWords);
    const visual = root.querySelector(".lab-visual");
    labVisuals.render(visual, result.visual);
    renderAudio(root.querySelector(".lab-audio"), result.audio, ctx, visual);
    // A steady sound follows the control. Any other would light the notes of music it isn't playing.
    if (ctx.audio && result.audio.kind === "chord") ctx.audio.retune(result.audio.frequencies);
    else if (ctx.audio && ctx.audio.isPlaying()) ctx.audio.cancel();
    presetsHost.querySelectorAll(".lab-preset").forEach((button, i) => {
      const chosen = Object.entries(lab.presets[i].values).every(([id, value]) => !inputs[id] || inputs[id].value === String(value));
      button.setAttribute("aria-pressed", String(chosen));
    });
  }

  const note = (ctx.store.get().labNotes || {})[lab.id] || {};
  const prediction = /** @type {HTMLInputElement} */ (root.querySelector("[data-lab-prediction]"));
  const observation = /** @type {HTMLInputElement} */ (root.querySelector("[data-lab-observation]"));
  const noteDetails = root.querySelector(".lab-note");
  const noteSummary = noteDetails.querySelector("summary");
  const noteStatus = root.querySelector(".lab-note-status");
  prediction.value = note.prediction || "";
  observation.value = note.observation || "";
  if (prediction.value || observation.value) noteSummary.textContent = "Edit saved note";

  function saveNote() {
    ctx.store.saveLabNote(lab.id, {
      prediction: prediction.value,
      observation: observation.value,
    });
    noteSummary.textContent = prediction.value.trim() || observation.value.trim() ? "Edit saved note" : "Add a note";
    noteStatus.textContent = "Saved automatically in this browser.";
  }
  prediction.addEventListener("change", saveNote);
  observation.addEventListener("change", saveNote);

  update();
  return root;
}

function explanationSection(title, copy, open, limits = []) {
  const details = document.createElement("details");
  details.className = "lab-lens lab-explanation";
  details.open = open;
  const summary = document.createElement("summary");
  summary.textContent = title;
  const p = document.createElement("p");
  p.textContent = copy;
  details.append(summary, p);
  limits.filter(([, limitCopy]) => limitCopy).forEach(([limitTitle, limitCopy]) => {
    const limit = document.createElement("div");
    limit.className = "lab-explanation-limit";
    const strong = document.createElement("strong");
    strong.textContent = limitTitle;
    const limitText = document.createElement("p");
    limitText.textContent = limitCopy;
    limit.append(strong, limitText);
    details.appendChild(limit);
  });
  return details;
}

// The sentence repeats the figures for a screen reader. It is shown only where it says more.
function renderResult(host, result, inWords) {
  host.innerHTML = "";
  const headline = document.createElement("p");
  headline.className = "lab-result-headline";
  headline.textContent = result.headline;
  host.appendChild(headline);
  const values = document.createElement("dl");
  result.values.forEach(([label, value]) => {
    const row = document.createElement("div");
    const dt = document.createElement("dt");
    const dd = document.createElement("dd");
    dt.textContent = label;
    dd.textContent = value;
    row.appendChild(dt);
    row.appendChild(dd);
    values.appendChild(row);
  });
  if (result.values.length) host.appendChild(values);
  const alternative = document.createElement("p");
  alternative.className = inWords ? "lab-text-alternative" : "lab-text-alternative sr-only";
  alternative.textContent = result.text;
  host.appendChild(alternative);
}

// `visual` holds the staves to light, if the sound lists when their notes start.
function renderAudio(host, sound, ctx, visual) {
  host.innerHTML = "";
  if (!sound || !ctx.audio) return;
  host.appendChild(ctx.C.playButton("Listen to this setting", () => {
    try {
      const { frequencies, gap, duration, type, levels } = sound;
      playableStaff.play(ctx.audio, visual, sound.starts && { sound: sound.events, beatSec: sound.beatSec, starts: sound.starts }, () => {
        if (sound.kind === "events") ctx.audio.events(sound.events, sound.beatSec);
        else if (sound.kind === "sequence") ctx.audio.freqSequence(frequencies, gap, duration, type);
        else ctx.audio.freqChord(frequencies, duration, { type, levels });
      });
    } catch { /* audio is optional; the calculated text remains available */ }
  }));
}

const api = { render };

export default api;
