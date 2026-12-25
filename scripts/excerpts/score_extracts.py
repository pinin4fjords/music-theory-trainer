"""Cuts every passage the app can print from the scores listed in scores.json.

  python score_extracts.py dump --src MUTOPIA --lilypond BIN --out DIR
      logs each score through LilyPond (ly_score.ly) to DIR
  python score_extracts.py cut --scores DIR --out candidates.json
      writes every printable passage; scripts/choose-scores.mjs picks from them

A score LilyPond reports an error in is left out, as its recovery can misread notes."""

import argparse
import json
import os
import re
import shutil
import subprocess
import tempfile
from multiprocessing import Pool

import mutopia
import score_read

# Page headers may use a command LilyPond 2.24 dropped. It prints no music.
PAGE_COMMAND = re.compile(r"\\on-the-fly\s+#[\w:-]+")

HERE = os.path.dirname(os.path.abspath(__file__))
STAVES = {"quartet": 4, "piano": 2, "song": 3}
NAMES = {"quartet": ["Violino I", "Violino II", "Viola", "Violoncello"], "piano": ["Piano RH", "Piano LH"], "song": ["Voice", "Piano RH", "Piano LH"]}
ACCIDENTAL = {-2: "bb", -1: "b", 0: "", 1: "#", 2: "##"}
ARTICULATION = {"staccato": "'", "staccatissimo": "!", "tenuto": "_", "accent": "^", "marcato": '"', "fermata": "@"}
ORNAMENT = {"trill": "tr", "turn": "tu", "upperMordent": "um", "lowerMordent": "lm"}


def works():
    with open(os.path.join(HERE, "scores.json"), encoding="utf-8") as f:
        return json.load(f)


def log_name(work):
    return mutopia.events_name(work).replace(".events", ".score")


def update_commands(folder):
    for root, _, files in os.walk(folder):
        for name in files:
            if name.endswith((".ly", ".ily")):
                path = os.path.join(root, name)
                with open(path, encoding="utf-8", errors="surrogateescape") as f:
                    text = f.read()
                new = PAGE_COMMAND.sub("", text)
                if new != text:
                    with open(path, "w", encoding="utf-8", errors="surrogateescape") as f:
                        f.write(new)


def dump_one(task):
    work, src, lilypond, out = task
    target = os.path.join(out, log_name(work))
    if os.path.exists(target):
        return work["ly"], "already read"
    # A piece's files may include others from anywhere in its own folder.
    piece = os.path.join(*work["ly"].split("/")[:4])
    folder = os.path.join(src, piece)
    if mutopia.folder_licence(folder) != "CC0-1.0":
        return work["ly"], "left out: not CC0"
    with tempfile.TemporaryDirectory() as tmp:
        copy = os.path.join(tmp, "src")
        shutil.copytree(folder, copy)
        mutopia.modernise(copy, os.path.join(os.path.dirname(lilypond), "convert-ly"))
        update_commands(copy)
        made = os.path.join(tmp, "out")
        run = subprocess.run(
            [lilypond, "-dinclude-settings=" + os.path.join(HERE, "ly_score.ly"), "-dno-print-pages", "-dbackend=null", "-o", made, os.path.basename(work["ly"])],
            cwd=os.path.join(copy, os.path.dirname(os.path.relpath(work["ly"], piece))), capture_output=True, text=True, errors="replace", check=False,
        )
        errors = [line for line in run.stderr.splitlines() if "error:" in line]
        if run.returncode or errors or not os.path.exists(made + ".score"):
            return work["ly"], "left out: " + (errors or [f"exit {run.returncode}"])[0]
        shutil.move(made + ".score", target)
    return work["ly"], "read"


def note_name(n):
    return "CDEFGAB"[n[0]] + ACCIDENTAL[n[1]] + str(n[2])


def token(e):
    if e["v"] is None:
        return "R"
    text = "+".join(map(note_name, e["n"])) if e.get("n") else "z" if e.get("skip") else "r"
    text += "/" + e["v"] + "." * e.get("d", 0)
    if "grace" in e:
        text = note_name(e["grace"]) + "&" + text
    text += "~" * ("tie" in e) + "".join("(" if s == -1 else ")" for s in e.get("slur", []))
    if "art" in e:
        text += ARTICULATION[e["art"]]
    if "orn" in e:
        text += "%" + ORNAMENT[e["orn"]]
    if "dyn" in e:
        text += "{" + e["dyn"] + "}"
    return text + "".join("|" if way == 1 else "<" if kind == "cresc" else ">" for kind, way in e.get("pin", []))


def staff_text(staff, name):
    voices = range(max(len(bar) for bar in staff["bars"]))
    lines = [" | ".join(" ".join(map(token, bar[v])) if v < len(bar) else "Z" for bar in staff["bars"]) for v in voices]
    return {"name": name, "clef": staff["clef"], "key": staff["key"], "voices": lines}


def cut_one(task):
    work, path = task
    if not os.path.exists(path):
        return []
    out = []
    movements = score_read.movements(path)
    for number, movement in enumerate(movements, 1):
        kind = work["kind"]
        if len(movement.staves) != STAVES.get(kind, len(movement.staves)):
            continue
        length = 4 if kind == "orchestra" else 8
        for first in sorted(movement.bars):
            try:
                cut = movement.passage(first, first + length - 1)
            except score_read.Unprintable:
                continue
            names = work.get("names") or NAMES.get(kind) or [s["name"] for s in cut["staves"]]
            out.append({
                "ly": work["ly"], "composer": work["composer"], "lifespan": work["lifespan"], "period": work["period"],
                "evidence": work["evidence"], "source": mutopia.SITE + "/".join(work["ly"].split("/")[:4]),
                "work": work["work"] + (f", movement {number}" if len(movements) > 1 else ""),
                "kind": kind, "first": first, "metre": cut["metre"], "tempo": cut["tempo"],
                "staves": [staff_text(s, n) for s, n in zip(cut["staves"], names)],
            })
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("step", choices=["dump", "cut"])
    ap.add_argument("--src")
    ap.add_argument("--lilypond")
    ap.add_argument("--scores")
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    with Pool() as pool:
        if args.step == "dump":
            os.makedirs(args.out, exist_ok=True)
            tasks = [(w, args.src, os.path.abspath(args.lilypond), args.out) for w in works()]
            for name, status in pool.imap_unordered(dump_one, tasks):
                print(name, status)
            return
        cuts = pool.map(cut_one, [(w, os.path.join(args.scores, log_name(w))) for w in works()])
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump([c for group in cuts for c in group], f, ensure_ascii=False)
    print(sum(map(len, cuts)), "passages")


if __name__ == "__main__":
    main()
