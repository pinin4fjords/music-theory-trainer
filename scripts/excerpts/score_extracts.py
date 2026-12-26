"""Cuts every passage the app can print from the scores listed in scores.json.

  python score_extracts.py dump --src MUTOPIA --lilypond BIN --out DIR
      logs each score through LilyPond (ly_score.ly) to DIR
  python score_extracts.py cut --scores DIR --corpora CORPORA --out candidates.json
      writes the printable passages of those, and of the OpenScore quartets and songs in
      CORPORA (see README.md); scripts/choose-scores.mjs picks from them

  python score_extracts.py lines --scores DIR --corpora CORPORA --out candidates.json
      writes eight-bar tunes for Grades 1 to 5 from any stave of all of those, and piano
      music that keeps to one part a hand (written_lines.py); scripts/choose-extracts.mjs
      picks from them. DIR also needs the scores of mutopia.json

A score LilyPond reports an error in is left out, as its recovery can misread notes."""

import argparse
import functools
import json
import os
import re
import shutil
import subprocess
import tempfile
from multiprocessing import Pool
from urllib.parse import quote

import build
import musicxml_rows
import mutopia
import score_read
import score_text
import written_lines

# Page headers may use a command LilyPond 2.24 dropped. It prints no music.
PAGE_COMMAND = re.compile(r"\\on-the-fly\s+#[\w:-]+")

HERE = os.path.dirname(os.path.abspath(__file__))
STAVES = {"quartet": 4, "piano": 2, "song": 3}
NAMES = {"quartet": ["Violino I", "Violino II", "Viola", "Violoncello"], "piano": ["Piano RH", "Piano LH"], "song": ["Voice", "Piano RH", "Piano LH"]}


def works(listing="scores.json"):
    with open(os.path.join(HERE, listing), encoding="utf-8") as f:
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
    piece = os.path.join(*work["ly"].split("/")[:-1][:4])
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


def staff_text(staff, name):
    return {"name": name, "clef": staff["clef"], "key": staff["key"], "music": " | ".join(" ".join(map(score_text.token, bar)) for bar in staff["bars"])}


def entry(work, kind, movement, first, cut, names, source, **more):
    return {
        "composer": work["composer"], "lifespan": work["lifespan"], "period": work["period"],
        "evidence": work.get("evidence", ""), "source": source,
        "work": work["work"] + (f", movement {movement}" if movement else ""),
        "kind": kind, "first": first, "metre": cut["metre"], "tempo": cut["tempo"],
        "staves": [staff_text(s, n) for s, n in zip(cut["staves"], names)], **more,
    }


def passages(movement, length):
    for first in sorted(movement.bars):
        try:
            yield first, movement.passage(first, first + length - 1)
        except score_read.Unprintable:
            continue


def cut_one(task):
    work, path = task
    if not os.path.exists(path):
        print("not dumped:", work["ly"])
        return []
    out = []
    movements = score_read.movements(path)
    kind = work["kind"]
    for number, movement in enumerate(movements, 1):
        if len(movement.staves) != STAVES.get(kind, len(movement.staves)):
            continue
        for first, cut in passages(movement, 4 if kind == "orchestra" else 8):
            names = work.get("names") or NAMES.get(kind) or [s["name"] for s in cut["staves"]]
            source = mutopia.SITE + "/".join(work["ly"].split("/")[:4])
            out.append(entry(work, kind, number if len(movements) > 1 else None, first, cut, names, source, ly=work["ly"]))
    return out


# When a quartet of the twentieth century was finished, for the question on its composer.
# Ravel's and Janáček's keep to one key often enough that it would not be a fair question.
WRITTEN = {
    ("Bartók,_Béla", "String Quartet No.1, Op.7 (Sz.40)"): 1909,
    ("Bartók,_Béla", "String Quartet No.2, Op.17 (Sz.67)"): 1917,
}
MODERN = "It was finished in {}. No two neighbouring bars here keep to the notes of one major or minor key, which is far more usual in the twentieth century than before it."
OPENSCORE = {"quartets": ("StringQuartets", "2614b0b2958dd1ce3f52e172a43e5f4d0e29570f", "quartet"), "lieder": ("Lieder", "38c5db510224d9facdc4b08d741fc788cfb58ea8", "song")}
EACH_MOVEMENT = 6  # passages offered for choice, spread through it, unless its century is asked about


NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"]


def movement_numbers(movements):
    """Each movement's number as printed, or else counted. An introduction printed
    without one between two others has none."""
    printed = [NUMERALS.index(m.numeral) + 1 if m.numeral in NUMERALS else None for m in movements]
    counted = range(1, len(movements) + 1)
    numbers = [p or (None if c in printed else c) for p, c in zip(printed, counted)]
    return [None] if numbers == [1] else numbers


@functools.cache
def in_use():
    """The work and first bar of each passage the app has, which is offered again so that it can stay."""
    with open(os.path.join(HERE, "..", "..", "src", "content", "data", "scores.js"), encoding="utf-8") as f:
        text = f.read()
    listed = json.loads(text[text.index("SCORES = ") + 9 : text.index("];")].rstrip().rstrip(",") + "]")
    return {(s["work"], s["first"]) for s in listed}


def cut_openscore(task):
    path, meta = task
    repo, revision, kind = OPENSCORE[meta["corpus"]]
    folder = meta["file"].split("/")[1]
    year = WRITTEN.get((folder, meta["work"]))
    work = {
        "composer": meta["composer"], "lifespan": f"{meta['born']}-{meta['died']}", "work": meta["work"],
        "period": (meta["period"] or {}).get("name", ""), "evidence": MODERN.format(year) if year else "",
    }
    source = f"https://github.com/OpenScore/{repo}/tree/{revision}/" + quote(os.path.dirname(meta["file"]))
    out = []
    movements = musicxml_rows.movements(path)
    for number, movement in zip(movement_numbers(movements), movements):
        if len(movement.staves) != STAVES[kind]:
            continue
        found = list(passages(movement, 8))
        few = found if year else found[:: -(-len(found) // EACH_MOVEMENT) or 1]
        for first, cut in found:
            passage = entry(work, kind, number, first, cut, NAMES[kind], source, corpus=meta["corpusName"])
            if (first, cut) in few or (passage["work"], first) in in_use():
                out.append(passage)
    return out


def openscore_works(corpora):
    """Quartets, then songs for one voice and piano, by the licence rules in rules.py."""
    root = lambda corpus: os.path.join(corpora, OPENSCORE[corpus][0])
    return list(build.quartet_pieces(root("quartets"))) + list(build.lieder_pieces(root("lieder"), None, False))


def mutopia_works(folder):
    """The path of each Mutopia score in `folder`, with how to credit it."""
    out = {}
    for item in works("mutopia.json") + works():
        path = os.path.join(folder, log_name(item))
        source = item.get("source") or mutopia.SITE + "/".join(item["ly"].split("/")[:-1][:4])
        if item.get("licence", "CC0-1.0") == "CC0-1.0" and os.path.exists(path):
            lifespan = item.get("lifespan") or f"{item['born']}-{item['died']}"
            out[path] = {
                "composer": item["composer"], "lifespan": lifespan, "work": item["work"],
                "provenance": {"corpus": "Mutopia Project", "file": source, "url": source, "licence": "CC0-1.0", "publicDomain": f"composer died {lifespan[-4:]}"},
            }
    return out


def lines_of_log(task):
    path, work = task
    movements = score_read.movements(path)
    return [c for number, m in enumerate(movements, 1) for c in written_lines.lines(m, work, number if len(movements) > 1 else None)]


def lines_of_xml(task):
    path, meta = task
    work = {
        "composer": meta["composer"], "lifespan": f"{meta['born']}-{meta['died']}", "work": meta["work"],
        "provenance": {"corpus": meta["corpusName"], "file": meta["file"], "licence": meta.get("licence", "CC0-1.0"), "publicDomain": meta["publicDomain"]},
        "names": ["Violino I", "Violino II", "Viola", "Violoncello"] if meta["corpus"] == "quartets" else None,
    }
    movements = musicxml_rows.movements(path)
    return [c for number, m in zip(movement_numbers(movements), movements) for c in written_lines.lines(m, work, number)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("step", choices=["dump", "cut", "lines"])
    ap.add_argument("--listing", default="scores.json", help="the works to dump: scores.json, or mutopia.json for the aural excerpts")
    ap.add_argument("--src")
    ap.add_argument("--lilypond")
    ap.add_argument("--scores")
    ap.add_argument("--corpora")
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    with Pool() as pool:
        if args.step == "dump":
            os.makedirs(args.out, exist_ok=True)
            tasks = [(w, args.src, os.path.abspath(args.lilypond), args.out) for w in works(args.listing)]
            for name, status in pool.imap_unordered(dump_one, tasks):
                print(name, status)
            return
        if args.step == "lines":
            cuts = pool.map(lines_of_log, mutopia_works(args.scores).items())
            cuts += pool.imap_unordered(lines_of_xml, openscore_works(args.corpora))
            found = sorted((c for group in cuts for c in group), key=lambda c: (c["composer"], c["work"], c["first"], c["part"]))
            with open(args.out, "w", encoding="utf-8") as f:
                json.dump(found, f, ensure_ascii=False)
            print(len(found), "lines")
            return
        cuts = pool.map(cut_one, [(w, os.path.join(args.scores, log_name(w))) for w in works()])
        cuts += pool.imap(cut_openscore, openscore_works(args.corpora))  # one at a time, as some are far longer than others
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump([c for group in cuts for c in group], f, ensure_ascii=False)
    print(sum(map(len, cuts)), "passages")


if __name__ == "__main__":
    main()
