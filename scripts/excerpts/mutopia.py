"""Scores from the Mutopia Project's LilyPond sources.

music21 cannot read LilyPond, and Mutopia's MIDI files drop the dynamics,
articulation and tempo headings, so LilyPond itself reads each source:
ly_events.ly adds an engraver that writes every note, mark, bar line and
signature with its moment to a .events file, and read() turns that file into
the structures build.py's Piece takes from a music21 score.

Usage:
  python scripts/excerpts/mutopia.py survey --src MUTOPIA
      lists the CC0 pieces by the composers in COMPOSERS in mutopia.json
  python scripts/excerpts/mutopia.py dump --src MUTOPIA --lilypond BIN --out DIR
      writes one .events file per mutopia.json entry to DIR

MUTOPIA is a clone of https://github.com/MutopiaProject/MutopiaProject at the
revision THIRD_PARTY_NOTICES.md names. BIN is a LilyPond 2.24 binary; sources
written for older versions are updated with its convert-ly on a copy first.
build.py --corpora DIR expects the dump in DIR/mutopia.
"""

import argparse
import functools
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
from collections import defaultdict
from fractions import Fraction

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import rules

LISTING = os.path.join(HERE, "mutopia.json")
SITE = "https://www.mutopiaproject.org/"

# Mutopia's composer folders, with each composer's name, dates, a pattern the name
# matches in a source's composer header (accents removed), and the period all of
# their music sits squarely in, or None (see rules.PERIOD).
COMPOSERS = {
    "BachJS": ("Johann Sebastian Bach", 1685, 1750, r"\bbach\b", "Baroque"),
    "HandelGF": ("George Frideric Handel", 1685, 1759, r"\bhae?ndel\b", "Baroque"),
    "ScarlattiD": ("Domenico Scarlatti", 1685, 1757, r"\bscarlatti\b", "Baroque"),
    "VivaldiA": ("Antonio Vivaldi", 1678, 1741, r"\bvivaldi\b", "Baroque"),
    "CorelliA": ("Arcangelo Corelli", 1653, 1713, r"\bcorelli\b", "Baroque"),
    "TelemannGP": ("Georg Philipp Telemann", 1681, 1767, r"\btelemann\b", "Baroque"),
    "PurcellH": ("Henry Purcell", 1659, 1695, r"\bpurcell\b", "Baroque"),
    "CouperinF": ("François Couperin", 1668, 1733, r"\bcouperin\b", "Baroque"),
    "RameauJP": ("Jean-Philippe Rameau", 1683, 1764, r"\brameau\b", "Baroque"),
    "BuxtehudeD": ("Dieterich Buxtehude", 1637, 1707, r"\bbuxtehude\b", "Baroque"),
    "PachelbelJ": ("Johann Pachelbel", 1653, 1706, r"\bpachelbel\b", "Baroque"),
    "HaydnFJ": ("Joseph Haydn", 1732, 1809, r"haydn\b", "Classical"),
    "MozartWA": ("Wolfgang Amadeus Mozart", 1756, 1791, r"mozart\b", "Classical"),
    "ClementiM": ("Muzio Clementi", 1752, 1832, r"\bclementi\b", None),
    "BeethovenLv": ("Ludwig van Beethoven", 1770, 1827, r"\bbeethoven\b", None),
    "RollaA": ("Alessandro Rolla", 1757, 1841, r"\brolla\b", None),
    "PaganiniN": ("Niccolò Paganini", 1782, 1840, r"\bpaganini\b", None),
    "KuhlauF": ("Friedrich Kuhlau", 1786, 1832, r"\bkuhlau\b", None),
    "CzernyC": ("Carl Czerny", 1791, 1857, r"\bczerny\b", None),
    "SchubertF": ("Franz Schubert", 1797, 1828, r"\bschubert\b", None),
    "BurgmullerJFF": ("Friedrich Burgmüller", 1806, 1874, r"\bburgmuller\b", None),
    "Mendelssohn-BartholdyF": (
        "Felix Mendelssohn",
        1809,
        1847,
        r"\bmendelssohn\b",
        "Romantic",
    ),
    "ChopinFF": ("Frédéric Chopin", 1810, 1849, r"\bchopin\b", "Romantic"),
    "SchumannR": ("Robert Schumann", 1810, 1856, r"\bschumann\b", "Romantic"),
    "LisztF": ("Franz Liszt", 1811, 1886, r"\bliszt\b", None),
    "FranckC": ("César Franck", 1822, 1890, r"\bfranck\b", "Romantic"),
    "BrahmsJ": ("Johannes Brahms", 1833, 1897, r"\bbrahms\b", "Romantic"),
    "TchaikovskyPI": (
        "Pyotr Ilyich Tchaikovsky",
        1840,
        1893,
        r"\btchaikovsk",
        "Romantic",
    ),
    "DvorakA": ("Antonín Dvořák", 1841, 1904, r"\bdvorak\b", "Romantic"),
    "GriegE": ("Edvard Grieg", 1843, 1907, r"\bgrieg\b", "Romantic"),
    "FaureG": ("Gabriel Fauré", 1845, 1924, r"\bfaure\b", None),
    "AlbenizIMF": ("Isaac Albéniz", 1860, 1909, r"\balbeniz\b", None),
    "DebussyC": ("Claude Debussy", 1862, 1918, r"\bdebussy\b", None),
    "SatieE": ("Erik Satie", 1866, 1925, r"\bsatie\b", None),
    "JoplinS": ("Scott Joplin", 1868, 1917, r"\bjoplin\b", None),
    "ScriabinA": ("Alexander Scriabin", 1872, 1915, r"\bscriabin\b", None),
}

DYNAMICS = set(rules.LEVELS) | rules.MID_LEVELS | {"sf", "sfz", "fp", "rfz"}
STACCATO = {"staccato", "staccatissimo"}


# --- Survey --------------------------------------------------------------------

# A transposition, transcription, arrangement or reconstruction (BWV 1056R,
# say) is not the composer's own version. Nor is anything for guitar, which none of
# COMPOSERS wrote for alone or with one other player, unless it was for the lute.
TRANSCRIBED = re.compile(
    r"transpos|xpose|transcri|trascri|arrang|\barr\b|arreglo|bearbeit|\bobr\b|reconstr|\d+R\b"
    r"|^(?!.*\b(lute|luth|laute)\b).*(guitar|gitar|chitarr)",
    re.IGNORECASE,
)
# What an arranger header may hold in the composer's own version: nothing, the word
# itself from a template, an editor or an opus number.
NO_ARRANGER = re.compile(r"(arranger$|ed\b|opus\b|op\b|$)", re.IGNORECASE)
# These sound at another pitch than their part is written at, which an excerpt can't say.
TRANSPOSING = re.compile(
    r"\b(horns?|corn[oi]|cors?|clarinets?|clarinett[eio]|trumpets?|tromb[ae]|saxo?\w*|piccolo|basset)\b",
    re.IGNORECASE,
)
# From the time of Haydn on, OpenScore has the songs and quartets, with more marks,
# and an orchestra has players whose parts are written at another pitch.
NOT_AFTER_BAROQUE = re.compile(
    r"\b(voice|soprano|alto|satb|choir|string quartet)\b|orchest|symphon|concerto|ensemble",
    re.IGNORECASE,
)
# By piece folder: music another composer finished or wrote the tunes of, a hymn
# tune, and pieces whose own instrument the source does not have.
LEFT_OUT = {
    "K6deest",
    "KV153",
    "KV154",
    "KV397",
    "KV401",
    "KV594",
    "ploermel",
    "Austria",
    "WoO29",
}
# The names of pieces whose own headers get them wrong, by piece folder.
WORKS = {
    "DvorakA/O4/dvorak-o4": "Romantic Pieces, Op. 75",
    "SchumannR/O15/SchumannOp15No07": "Kinderscenen - Träumerei",
}
# A work whose composer is in doubt: an attribution, or a number from the
# appendix (Anhang) of a catalogue, where doubtful and spurious works go, or
# one of the songs and arias of Anna Magdalena Bach's 1725 notebook (BWV
# 508-518), several of them by other composers or of doubtful authorship.
DOUBTFUL = re.compile(r"\bAnh\b|attributed|BWV\s*5(0[89]|1[0-8])\b", re.IGNORECASE)


def unaccented(text):
    return (
        unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    )


def not_only_by(credited, pattern):
    """Whether a composer header (accents removed) credits someone else, alone or
    alongside. One in another alphabet has no letters left to compare, so its folder
    is trusted, as it is for an empty header."""
    return bool(re.search("[a-z]", credited)) and (
        not re.search(pattern, credited)
        or bool(re.search(r"&|\b(and|und|et)\b|\barr", credited))
    )


def arranged_by_another(arranger, pattern):
    arranger = unaccented(arranger).strip()
    return not NO_ARRANGER.match(arranger) and not re.search(pattern, arranger)


def header_field(name, *texts):
    """A header field's value from the first of `texts` that sets it."""
    for text in texts:
        m = re.search(rf"\b{name}\s*=\s*\"([^\"]*)\"", text)
        if m and m.group(1).strip():
            return m.group(1).strip()
    return ""


def named(title, opus):
    """A work's title with its opus number, unless the title already gives it."""
    title, opus = (
        re.sub(r"\bOpus (?=KV|WoO|Hob)", "", " ".join(t.replace("~", " ").split()))
        for t in (title, opus)
    )
    numbers = re.findall(r"\d+", opus)
    given = re.findall(r"\d+", title)
    if not numbers or all(n in given for n in numbers):
        return title
    return f"{title}, {opus.rstrip('.')}"


def stated_tempo(text):
    """The tempo in a source's `meter` header, which holds other things too, without
    the number of the movement before it."""
    words = re.sub(r"^[IVX]+\s*-\s*", "", text)
    return words if rules.names_tempo(words) or rules.character_fact(words) else ""


INCLUDE = re.compile(r"\\include\s+\"([^\"]+)\"")


def read_text(path):
    with open(path, encoding="utf-8", errors="ignore") as f:
        return f.read()


def with_includes(path, seen=None):
    """A LilyPond file's text followed by the text of every file it
    includes, at any depth, that exists beside it."""
    seen = seen if seen is not None else set()
    seen.add(path)
    text = read_text(path)
    parts = [text]
    for inc in INCLUDE.findall(text):
        child = os.path.normpath(os.path.join(os.path.dirname(path), inc))
        if child not in seen and os.path.isfile(child):
            parts.append(with_includes(child, seen))
    return "\n".join(parts)


def main_files(folder):
    """The .ly files in a piece folder that no other file there includes and
    that hold a score."""
    lys = sorted(f for f in os.listdir(folder) if f.endswith(".ly"))
    texts = {f: read_text(os.path.join(folder, f)) for f in lys}
    included = {
        os.path.basename(inc)
        for text in texts.values()
        for inc in INCLUDE.findall(text)
    }
    return [
        f for f in lys if f not in included and re.search(r"\\(score|book)\b", texts[f])
    ]


def folder_licence(folder):
    """The licence every LilyPond file under a piece folder states, or "" if
    they disagree or none states one."""
    found = set()
    for dirpath, _, files in os.walk(folder):
        for f in files:
            if f.endswith((".ly", ".ily", ".lyi")):
                found |= set(
                    re.findall(
                        r"\blicense\s*=\s*\"([^\"]*)\"",
                        read_text(os.path.join(dirpath, f)),
                    )
                )
    return found.pop() if len(found) == 1 else ""


def survey(src):
    items = []
    for folder_name, (name, born, died, pattern, period) in sorted(COMPOSERS.items()):
        base = os.path.join(src, "ftp", folder_name)
        for dirpath, _, files in sorted(os.walk(base)):
            mains = main_files(dirpath) if any(f.endswith(".ly") for f in files) else []
            if not mains or folder_licence(dirpath) != "CC0-1.0":
                continue
            rel = os.path.relpath(dirpath, src)
            piece_dir = re.sub(r"-lys$", "", rel)
            shared = "\n".join(
                read_text(os.path.join(dirpath, f))
                for f in sorted(files)
                if f.endswith(".ly") and f not in mains
            )
            # One player's part adds nothing to a score of the same piece.
            scores = [f for f in mains if re.search("score", f, re.IGNORECASE)]
            for main in scores or mains:
                text = with_includes(os.path.join(dirpath, main))
                fields = {
                    n: header_field(n, text, shared)
                    for n in (
                        "mutopiatitle",
                        "title",
                        "subtitle",
                        "opus",
                        "composer",
                        "mutopiainstrument",
                        "arranger",
                        "meter",
                    )
                }
                title = fields["mutopiatitle"] or fields["title"]
                opus = fields["opus"]
                if not title or LEFT_OUT & set(rel.split(os.sep)):
                    continue
                if TRANSCRIBED.search(
                    " ".join(
                        (
                            rel,
                            main,
                            title,
                            opus,
                            fields["subtitle"],
                            fields["mutopiainstrument"],
                        )
                    )
                ):
                    continue
                if DOUBTFUL.search(f"{title} {opus}") or not_only_by(
                    unaccented(fields["composer"]), pattern
                ):
                    continue
                if arranged_by_another(fields["arranger"], pattern):
                    continue
                scoring = f"{fields['mutopiainstrument']} {main}"
                if TRANSPOSING.search(scoring.replace("_", " ").replace("-", " ")):
                    continue
                if period != "Baroque" and NOT_AFTER_BAROQUE.search(
                    f"{scoring} {title} {rel}"
                ):
                    continue
                tempo = stated_tempo(fields["meter"])
                collection = re.match(r"from (the )?(.+)", fields["subtitle"])
                if collection and collection.group(2) not in title:
                    title += f" ({collection.group(2)})"
                items.append(
                    {
                        "ly": os.path.join(rel, main),
                        "composer": name,
                        "born": born,
                        "died": died,
                        "period": period,
                        "work": WORKS.get(piece_dir.split(os.sep, 1)[1])
                        or named(title, opus),
                        **({"tempo": tempo} if tempo else {}),
                        "licence": "CC0-1.0",
                        "source": SITE + piece_dir.replace(os.sep, "/"),
                    }
                )
    return items


# --- Dump ------------------------------------------------------------------------


def events_name(item):
    return re.sub(r"[^A-Za-z0-9]+", "-", item["ly"].removesuffix(".ly")) + ".events"


# A Scheme expression with no LilyPond music inside it.
SCHEME = r"\((?:[^(){}]|\((?:[^(){}]|\([^(){}]*\))*\))*\)"

# Syntax that LilyPond 2.24 dropped and its convert-ly leaves alone.
FIXES = [
    (re.compile(pattern), repl)
    for pattern, repl in (
        # The wedge mark, after a note or another mark.
        (r"(?<=[a-z0-9',.!?~>()\[\]])([-^_])\|", r"\1!"),
        (r"\\(?:applyMusic|apply)\s+#unfold-repeats", r"\\unfoldRepeats"),
        (r"#\(set-octavation\s+(-?\d+)\s*\)", r"\\ottava #\1 "),
        (r"#\(ly:export\s", "$(identity "),
        # `q` came to mean the last chord again.
        (r"(?m)^q(?=\s*=)", "qq"),
        (r"\\q(?![A-Za-z])", r"\\qq"),
        # Layout, which holds no music.
        (
            r"#(?=\((?:override-auto-beam-setting|revert-auto-beam-setting"
            rf"|set-script-property|if \(equal\? paper-width)\b){SCHEME}",
            "",
        ),
        (r"\\(?:set|override)\s+[\w.]*tupletNumberFormatFunction\s*=\s*#\S+", ""),
        (r"\\on-the-fly\s+#[\w:-]+", ""),
        # A music function's own arguments, as Scheme inside its music reads them.
        (
            rf"#(?:\$[a-z][\w-]*|{SCHEME})",
            lambda m: re.sub(r"(?<![\w-])\$(?=[a-z])", "", m[0]),
        ),
    )
]

# LilyPond says "programming error" of trouble in its own page layout and MIDI
# output, which has no bearing on the notes it read.
OWN_TROUBLE = "programming error:"


VERSION = re.compile(r"^[^%\n]*\\version\s+\"([\d.]+)\"", re.MULTILINE)


def modernise(folder, convert):
    """Brings every LilyPond file under folder up to date, in place. One that names no
    version, as an included file may not, was written for the oldest the others name."""
    unversioned, versions = [], []
    for dirpath, _, files in os.walk(folder):
        lys = [f for f in files if f.endswith((".ly", ".ily", ".lyi"))]
        named = []
        for f in lys:
            found = VERSION.search(read_text(os.path.join(dirpath, f)))
            if found:
                named.append(f)
                versions.append(found[1])
        update(convert, dirpath, named)
        unversioned.append((dirpath, [f for f in lys if f not in named]))
    oldest = min(
        versions, key=lambda v: [int(n) for n in v.split(".") if n], default=None
    )
    for dirpath, lys in unversioned:
        if oldest:
            update(convert, dirpath, lys, f"--from={oldest}")
    for dirpath, _, files in os.walk(folder):
        for f in files:
            if not f.endswith((".ly", ".ily", ".lyi")):
                continue
            path = os.path.join(dirpath, f)
            with open(path, encoding="utf-8", errors="surrogateescape") as fh:
                text = fh.read()
            for pattern, repl in FIXES:
                text = pattern.sub(repl, text)
            with open(path, "w", encoding="utf-8", errors="surrogateescape") as fh:
                fh.write(text)


def update(convert, folder, files, *options):
    """Runs convert-ly on files in place. It stops at a rule that fails on a file, and
    says so, but takes no notice of a wrong option other than to do nothing."""
    if files:
        run = subprocess.run(
            [convert, "-e", *options, *files],
            cwd=folder,
            capture_output=True,
            text=True,
            errors="replace",
            check=False,
        )
        if "Usage:" in run.stderr:
            raise RuntimeError(run.stderr)


def piece_folder(ly):
    """The folder of the whole piece a source belongs to. Its files may include
    others from anywhere in it."""
    return "/".join(ly.split("/")[:-1][:4])


TIMEOUT = 300  # seconds, as LilyPond never finishes laying out a few sources


def compile_piece(src, piece, lilypond, settings, suffix, targets):
    """Runs LilyPond with the logger `settings` over sources of one piece, on an
    up-to-date copy of it, and moves the log of each to its target: {ly: "read",
    or why it was left out}. A source LilyPond reports any error in is left out,
    since its recovery can drop or misread notes."""
    results = {}
    with tempfile.TemporaryDirectory() as tmp:
        copy = os.path.join(tmp, "src")
        shutil.copytree(os.path.join(src, piece), copy)
        modernise(copy, os.path.join(os.path.dirname(lilypond), "convert-ly"))
        for ly, target in targets:
            out = os.path.join(tmp, "out")
            made = out + suffix
            if os.path.exists(made):
                os.remove(made)
            try:
                run = subprocess.run(
                    [
                        lilypond,
                        f"-dinclude-settings={os.path.join(HERE, settings)}",
                        "-dno-print-pages",
                        "-dbackend=null",
                        "-o",
                        out,
                        os.path.basename(ly),
                    ],
                    cwd=os.path.join(copy, os.path.dirname(os.path.relpath(ly, piece))),
                    capture_output=True,
                    text=True,
                    errors="replace",
                    check=False,
                    timeout=TIMEOUT,
                )
            except subprocess.TimeoutExpired:
                results[ly] = "left out: LilyPond did not finish"
                continue
            errors = [
                line
                for line in run.stderr.splitlines()
                if "error:" in line and OWN_TROUBLE not in line
            ]
            if (
                run.returncode
                or errors
                or not os.path.exists(made)
                or not os.path.getsize(made)
            ):
                results[ly] = "left out: " + (errors or [f"exit {run.returncode}"])[0]
            else:
                shutil.move(made, target)
                results[ly] = "read"
    return results


def compile_task(task):
    return compile_piece(*task)


def compile_all(pool, src, lilypond, settings, suffix, out, items):
    """Logs each source in the listing `items` that has no log in `out` yet, and
    yields (ly, what came of it)."""
    os.makedirs(out, exist_ok=True)
    by_piece = defaultdict(list)
    for item in items:
        target = os.path.join(out, events_name(item).removesuffix(".events") + suffix)
        if not os.path.exists(target):
            by_piece[piece_folder(item["ly"])].append((item["ly"], target))
    tasks = [
        (src, piece, os.path.abspath(lilypond), settings, suffix, targets)
        for piece, targets in sorted(by_piece.items())
    ]
    for results in pool.imap_unordered(compile_task, tasks):
        yield from results.items()


def dump(src, lilypond, out, items, workers):
    from multiprocessing import Pool

    with Pool(workers) as pool:
        for ly, status in compile_all(
            pool, src, lilypond, "ly_events.ly", ".events", out, items
        ):
            print(f"{ly}: {status}", file=sys.stderr)


# --- Reading a dump ----------------------------------------------------------------


def ql(x):
    """Whole notes, as LilyPond counts moments, to quarter lengths."""
    return round(float(x * 4), 6)


def movements(path):
    """The .events file split by score: (heading, [rows]). A heading that is
    only a movement number counts as none."""
    headers, scores = [], []
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            row = line.rstrip("\n").split("\t")
            if len(row) < 4:
                continue
            if row[3] == "header":
                headers.append(row[5] if len(row) > 5 else "")
            elif row[3] == "score":
                scores.append([])
            elif scores:
                scores[-1].append(row)
    if len(headers) != len(scores):
        headers = [""] * len(scores)
    headers = ["" if re.fullmatch(r"[\d.\s]*", h) else h for h in headers]
    return list(zip(headers, scores))


def bar_starts(samples, end):
    """{number: (start, length)} in whole notes from the Score's bar rows
    (moment, position in the measure, measure length). An anacrusis before
    the first full bar is bar 0."""
    samples.sort()
    starts = {}
    for i, (moment, pos, length) in enumerate(samples):
        stop = samples[i + 1][0] - samples[i + 1][1] if i + 1 < len(samples) else end
        start = moment - pos
        starts[start] = length
        while length > 0 and start + length < stop:
            start += length
            starts[start] = length
    ordered = sorted(s for s in starts if s >= 0)
    out = {0: (Fraction(0), ordered[0])} if ordered and ordered[0] > 0 else {}
    for k, s in enumerate(ordered):
        out[k + 1] = (s, ordered[k + 1] - s if k + 1 < len(ordered) else starts[s])
    return out


def read(path, movement, tempo=""):
    """build.py's Piece fields for one movement of a dump, as the only
    movement of the job. `tempo` is the one its header states."""
    heading, rows = movements(path)[movement]
    notes = defaultdict(list)  # voice -> [start, length, midi, staff]
    ties = defaultdict(set)
    slurs = defaultdict(lambda: defaultdict(int))  # voice -> moment -> starts-ends
    slur_touch = defaultdict(set)
    scripts = defaultdict(set)
    keys = defaultdict(list)  # staff -> [(moment, sharps)]
    dyns, hairpins, texts, bpm, ts, bars, voltas = [], [], [], [], [], [], []
    tempo_marks, staff_texts = [], []
    open_pins = {}
    staff_order = []

    def close_pin(voice, at):
        if voice in open_pins:
            start, kind = open_pins.pop(voice)
            hairpins.append((start, at, kind))

    for row in rows:
        at, staff, voice, kind, args = Fraction(row[0]), row[1], row[2], row[3], row[4:]
        if kind == "note":
            if staff not in staff_order:
                staff_order.append(staff)
            notes[voice].append([at, Fraction(args[1]), int(args[0]), staff])
        elif kind == "tie":
            ties[voice].add(at)
        elif kind == "slur":
            slurs[voice][at] += 1 if args[0] == "-1" else -1
            slur_touch[voice].add(at)
        elif kind == "script":
            scripts[voice].add((at, args[0]))
        elif kind == "dynamic" and args[0] in DYNAMICS:
            dyns.append((at, args[0]))
            close_pin(voice, at)
        elif kind in ("cresc", "decresc"):
            close_pin(voice, at)
            if args[0] == "-1":
                open_pins[voice] = (at, "cresc" if kind == "cresc" else "dim")
        elif kind in ("text", "tempo"):
            if args[0].strip():
                texts.append((at, args[0].strip()))
                (tempo_marks if kind == "tempo" else staff_texts).append(
                    (at, args[0].strip(), staff)
                )
            if kind == "tempo" and args[1]:
                bpm.append((at, float(args[1])))
        elif kind == "key":
            keys[staff].append((at, int(args[0])))
        elif kind == "bar":
            bars.append((at, Fraction(args[1]), Fraction(args[3])))
            if args[2] and (not ts or ts[-1][1] != args[2]):
                ts.append((at, args[2]))
        elif kind == "volta":
            voltas.append((at, 1 if args[0] == "start" else -1))
    if not staff_order:
        raise ValueError("no notes")
    end = max(n[0] + n[1] for v in notes.values() for n in v)
    for voice in list(open_pins):
        close_pin(voice, end)

    # Ties: a tied note runs on into the next note of its pitch in its voice.
    merged = []
    for voice, items in notes.items():
        items.sort()
        by_start = defaultdict(list)
        for n in items:
            by_start[n[0]].append(n)
        gone = set()
        for n in items:
            if id(n) in gone:
                continue
            cur = n
            while cur[0] in ties[voice]:
                nxt = next(
                    (
                        m
                        for m in by_start.get(cur[0] + cur[1], [])
                        if m[2] == cur[2] and id(m) not in gone
                    ),
                    None,
                )
                if not nxt:
                    break
                gone.add(id(nxt))
                n[1] += nxt[1]
                cur = nxt
            merged.append((voice, n))

    # Drop a staff that only repeats another one's notes (a tablature staff).
    by_staff = defaultdict(list)
    for voice, n in merged:
        by_staff[n[3]].append((n[0], n[1], n[2]))
    keep, seen = [], set()
    for s in staff_order:
        sig = tuple(sorted(by_staff[s]))
        if sig not in seen:
            seen.add(sig)
            keep.append(s)
    roles = dict(zip(keep, rules.roles(len(keep))))
    events = sorted(
        (ql(n[0]), ql(n[1]), n[2], roles[n[3]])
        for _, n in merged
        if n[3] in roles and n[1] > 0
    )

    # The melody staff's slurs and staccatos, as build.py's markings() reads them.
    slurred, staccato = set(), set()
    for voice in {v for v, n in merged if n[3] == keep[0]}:
        onsets = {n[0] for v, n in merged if v == voice}
        open_slurs = 0
        for m in sorted(onsets | set(slurs[voice])):
            if m in onsets and (m in slur_touch[voice] or open_slurs > 0):
                slurred.add(ql(m))
            open_slurs = max(0, open_slurs + slurs[voice].get(m, 0))
        staccato |= {
            ql(m) for m, kind in scripts[voice] if kind in STACCATO and m in onsets
        }
    starts = bar_starts(bars, end)
    bar_lines = {s for s, _ in starts.values()}
    headings = [(at, t) for at, t, _ in tempo_marks] + [
        (at, t) for at, t, staff in staff_texts if staff == keep[0] and at in bar_lines
    ]
    if tempo and any(at == 0 and rules.names_tempo(t) for at, t in texts):
        tempo = ""
    for words in filter(None, (heading, tempo)):
        texts.append((Fraction(0), words))
        headings.append((Fraction(0), words))

    spans = {n: (ql(s), ql(length)) for n, (s, length) in starts.items()}
    return [
        {
            "roles": [roles[s] for s in keep],
            "spans": spans,
            "events": events,
            "marks": {
                "dynamics": sorted((ql(a), v) for a, v in dyns),
                "hairpins": sorted((ql(a), ql(b), k) for a, b, k in hairpins),
                "texts": sorted((ql(a), t) for a, t in texts),
                "headings": sorted((ql(a), t) for a, t in headings),
                "bpm": sorted((ql(a), b) for a, b in bpm),
                "slurred": slurred,
                "staccato": staccato,
            },
            "ts": [(ql(a), sig) for a, sig in ts],
            "ks": [(ql(a), k) for a, k in keys[keep[0]]],
            "voltas": bracketed_bars(voltas, starts),
        }
    ]


def bracketed_bars(changes, starts):
    """Numbers of the bars a first- or second-time bracket spans, from
    (moment, +1 opening or -1 closing) rows. LilyPond may log one bracket
    more than once, so brackets are counted rather than paired."""
    ranges, depth, opened = [], 0, None
    for at, step in sorted(changes, key=lambda c: (c[0], c[1])):
        if step > 0 and depth == 0:
            opened = at
        depth = max(0, depth + step)
        if step < 0 and depth == 0 and opened is not None:
            ranges.append((opened, at))
            opened = None
    if opened is not None:
        ranges.append((opened, max(s + length for s, length in starts.values())))
    return {
        n
        for n, (s, length) in starts.items()
        if any(s < b and s + length > a for a, b in ranges)
    }


# --- Scan jobs -----------------------------------------------------------------------


def staves(path):
    with open(path, encoding="utf-8", errors="replace") as f:
        return len({row.split("\t")[1] for row in f if "\tnote\t" in row})


# A source whose path names an instrument here may be a version for another
# instrument of a piece Mutopia also has in its original form.
ARRANGED = re.compile(r"sax|guitar|cello|viola|trumpet", re.IGNORECASE)


def jobs(folder, listing=LISTING):
    """One scan job per movement of every dumped source in the listing. When
    two sources give a movement of the same work, the original is kept: a
    path without an instrument word, then the full score over a part, then
    the shorter path."""
    if not os.path.isdir(folder) or not os.path.exists(listing):
        return []
    with open(listing, encoding="utf-8") as f:
        items = json.load(f)
    found = []
    for item in items:
        path = os.path.join(folder, events_name(item))
        if item["licence"] == "CC0-1.0" and os.path.exists(path):
            found.append((item, path))
    found.sort(
        key=lambda it: (
            bool(ARRANGED.search(it[0]["ly"])),
            -staves(it[1]),
            len(it[0]["ly"]),
            it[0]["ly"],
        )
    )
    out, seen = [], set()
    for item, path in found:
        parts = movements(path)
        headings = [h for h, _ in parts]
        for k, heading in enumerate(headings):
            if not heading:
                label = f"movement {k + 1}" if len(parts) > 1 else ""
            elif headings.count(heading) > 1:
                label = f"{heading} (movement {k + 1})"
            else:
                label = heading
            work = item["work"] + (f": {label}" if label else "")
            if (item["composer"], work) in seen:
                continue
            seen.add((item["composer"], work))
            out.append(
                (
                    path,
                    {
                        "read": functools.partial(
                            read,
                            movement=k,
                            tempo=item.get("tempo", "") if len(parts) == 1 else "",
                        ),
                        "movement": k + 1,
                        "score": os.path.basename(path).replace(".events", ".score"),
                        "corpus": "mutopia",
                        "corpusName": "Mutopia Project",
                        "file": item["source"],
                        "url": item["source"],
                        "composer": item["composer"],
                        "born": item["born"],
                        "died": item["died"],
                        "work": work,
                        "idName": f"{label} {item['work']}",
                        "publicDomain": f"composer died {item['died']}",
                        "licence": item["licence"],
                        "period": rules.labelled(item["period"]),
                    },
                )
            )
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("command", choices=["survey", "dump"])
    ap.add_argument(
        "--src", required=True, help="a clone of MutopiaProject/MutopiaProject"
    )
    ap.add_argument("--lilypond", help="a LilyPond 2.24 binary (dump)")
    ap.add_argument("--out", help="where to write the .events files (dump)")
    ap.add_argument("--workers", type=int, default=os.cpu_count() or 1)
    args = ap.parse_args()
    if args.command == "survey":
        items = survey(args.src)
        with open(LISTING, "w", encoding="utf-8") as f:
            json.dump(items, f, indent=1, ensure_ascii=False)
            f.write("\n")
        print(f"{len(items)} sources", file=sys.stderr)
    else:
        with open(LISTING, encoding="utf-8") as f:
            dump(args.src, args.lilypond, args.out, json.load(f), args.workers)


if __name__ == "__main__":
    main()
