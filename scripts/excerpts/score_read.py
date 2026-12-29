# SPDX-FileCopyrightText: 2026 Jonathan Manning
# SPDX-License-Identifier: GPL-3.0-or-later
"""Reads a .score file (ly_score.ly) into bars that can be printed again.

movements(path) gives each movement as a Movement: its staves in score order and
its bars. passage(first, last) gives those bars as the app prints them, or raises
Unprintable with the reason when the app's notation can't show them exactly."""

from bisect import bisect_left, bisect_right
from collections import defaultdict
from fractions import Fraction

VALUES = {-1: "breve", 0: "w", 1: "h", 2: "q", 3: "8", 4: "16", 5: "32"}
CLEFS = {
    ("clefs.G", -2): "treble",
    ("clefs.F", 2): "bass",
    ("clefs.C", 0): "alto",
    ("clefs.C", 2): "tenor",
}
ARTICULATIONS = {
    "staccato": "staccato",
    "staccatissimo": "staccatissimo",
    "tenuto": "tenuto",
    "accent": "accent",
    "marcato": "marcato",
    "fermata": "fermata",
}
ORNAMENTS = {"trill": "trill", "turn": "turn", "prall": "upperMordent", "mordent": "lowerMordent"}
DYNAMICS = {"ppp", "pp", "p", "mp", "mf", "f", "ff", "fff", "sf", "sfz", "fp", "fz"}


class Unprintable(Exception):
    pass


class Staff:
    def __init__(self):
        self.state = defaultdict(list)  # "clef", "key", "name" -> [(moment, value)]
        self.voices = defaultdict(list)  # voice -> [(moment, row kind, fields)]

    def at(self, what, moment):
        changes = self.state[what]
        i = bisect_right([m for m, _ in changes], moment)
        return changes[i - 1][1] if i else None


def clef_of(logged):
    """A clef's name, with "8" after a treble clef that sounds an octave lower, or None."""
    glyph, place, octave = (logged or "x 0 0").split()
    name = CLEFS.get((glyph, int(place)))
    return name + "8" if name == "treble" and octave == "-7" else name if octave == "0" else None


def place_marks(staff):
    """Gives the dynamics and hairpins that name no voice, as MusicXML's don't, to a voice of
    the stave: a dynamic to the note it is under or the next, and a hairpin to the note it
    starts under and the last it reaches, or the next if it is all under one."""
    loose = [r for r in staff.voices.pop(None, []) if r[2] in ("cresc", "dim") or r[2] == "dynamic" and r[3][0] in DYNAMICS]
    moments = lambda kinds: {v: sorted({r[0] for r in rows if not r[1] and r[2] in kinds}) for v, rows in staff.voices.items()}
    notes, events = moments({"note"}), moments({"note", "rest"})

    def following(at, among):
        """The first (moment, voice) at or after `at`."""
        found = [(times[i], n, v) for n, (v, times) in enumerate(among.items()) if (i := bisect_left(times, at)) < len(times)]
        return min(found)[::2] if found else None

    def add(place, kind, f):
        staff.voices[place[1]].append((place[0], False, kind, f))

    opened = None
    for at, _, kind, f in sorted(loose, key=lambda r: (r[0], r[3][0] != 1)):
        if kind == "dynamic":
            place = following(at, notes)
            if place:
                add(place, kind, f)
        elif f[0] == 1:
            if opened:
                start, opening = opened
                times = events[start[1]]
                i = bisect_left(times, at)
                last = times[i - 1] if i and times[i - 1] > start[0] else times[i] if i < len(times) else None
                if last and last > start[0]:
                    add(start, *opening)
                    add((last, start[1]), kind, f)
                opened = None
        else:
            held = [(times[i - 1], v) for v, times in notes.items() if (i := bisect_right(times, at))]
            place = following(at, notes)
            if held and (not place or place[0] > at):
                place = max(held, key=lambda h: h[0])
            opened = (place, (kind, f)) if place else None


class Movement:
    def __init__(self, rows):
        self.staves, self.tempos, bars = {}, [], []
        self.voltas = set()
        for at, grace, staff, voice, kind, *f in rows:
            at = Fraction(at)
            if kind == "bar":
                bars.append((at - Fraction(f[1]), int(f[0]), f[2].rstrip("/ "), Fraction(f[3]), Fraction(f[1])))
            elif kind == "tempo":
                self.tempos.append((at, f[0].strip()))
            elif kind == "volta":
                self.voltas.add(at)
            elif staff != "0":
                s = self.staves.setdefault(staff, Staff())
                if kind in ("clef", "key", "name", "group", "transposition"):
                    s.state[kind].append((at, f[0].strip() if f else ""))
                else:
                    s.voices[voice].append((at, grace == "grace", kind, f))
        self.staves = {k: s for k, s in self.staves.items() if any(r[2] == "note" for v in s.voices.values() for r in v)}
        for s in self.staves.values():
            place_marks(s)
        self.bars = {}
        for at, n, metre, length, _ in bars:
            self.bars.setdefault(n, (at, length, metre))
        starts = sorted({b[0] for b in bars})
        # The upbeat comes before bar 1 and has no number of its own.
        self.columns = [(Fraction(0), starts[0])] if starts and starts[0] > 0 else []
        self.columns += [(at, following - at) for at, following in zip(starts, starts[1:])] + [(at, length) for at, _, _, length, _ in bars if at == starts[-1]][-1:]
        for s in self.staves.values():
            for rows in s.voices.values():
                rows.sort(key=lambda r: r[0])
            s.starts = {v: [r[0] for r in rows] for v, rows in s.voices.items()}

    def tempo(self, at):
        words = [t for m, t in self.tempos if m <= at and t]
        return words[-1] if words else ""

    def span(self, first, last):
        """The starts of bars first..last, the length of each and their metre."""
        bars = [self.bars.get(n) for n in range(first, last + 1)]
        if None in bars:
            raise Unprintable("bars")
        metres = {b[2] for b in bars}
        length = bars[0][1]
        if len(metres) > 1 or any(b[1] != length for b in bars):
            raise Unprintable("metre")
        if any(b[0] - a[0] != length for a, b in zip(bars, bars[1:])):
            raise Unprintable("bar length")
        start, end = bars[0][0], bars[-1][0] + length
        if any(start < v < end for v in self.voltas):
            raise Unprintable("volta")
        return [b[0] for b in bars], length, metres.pop()

    def passage(self, first, last):
        starts, length, metre = self.span(first, last)
        return {
            "metre": metre,
            "bars": len(starts),
            "tempo": self.tempo(starts[0]),
            "staves": [self.staff_bars(s, starts, length) for s in self.staves.values()],
        }

    def staff_bars(self, staff, starts, length):
        end = starts[-1] + length
        for what in ("clef", "key"):
            if staff.at(what, starts[0]) != staff.at(what, end - Fraction(1, 64)):
                raise Unprintable(what + " change")
            if len({v for m, v in staff.state[what] if starts[0] < m < end}):
                raise Unprintable(what + " change")
        clef = clef_of(staff.at("clef", starts[0]))
        if clef not in CLEFS.values():
            raise Unprintable("clef")
        bars = [self.bar_voices(staff, at, length) for at in starts]
        return {
            "name": staff.at("name", starts[0]) or "",
            "group": staff.at("group", starts[0]) or "",
            "clef": clef,
            "key": int(float(staff.at("key", starts[0]) or 0)),
            "bars": bars,
        }

    def bar_rows(self, staff, at, length):
        """Each voice's rows from `at` up to `at + length`."""
        for voice, rows in staff.voices.items():
            i = bisect_right(staff.starts[voice], at - Fraction(1, 10**6))
            j = bisect_right(staff.starts[voice], at + length - Fraction(1, 10**6))
            yield voice, rows[i:j]

    def bar_voices(self, staff, at, length):
        out = [v for v in (voice_events(rows, at, length) for _, rows in self.bar_rows(staff, at, length)) if v]
        if not out:
            return [{"v": None}]
        sounding = [v for v in out if any(e.get("n") for e in v)]
        if not sounding:
            return [{"v": None}]
        if len(sounding) > 1:
            raise Unprintable("voices")
        return sounding[0]


def voice_events(rows, start, length):
    """One voice's bar as written_events gives it, in the few kinds of event a score
    question can read, or None if it has nothing there."""
    timed = written_events(rows, start, length)
    if not timed:
        return None
    for e in timed:
        for key, reason in (("odd", None), ("trem", "tremolo"), ("gap", "gap"), ("scale", "tuplet")):
            if key in e:
                raise Unprintable(reason or e[key])
        if sum(map(len, e.get("graces", ()))) > 1:
            raise Unprintable("grace notes")
        if e["v"] not in VALUES.values() or e.get("d", 0) > 2:
            raise Unprintable("value")
        for key in ("art", "orn"):
            if key in e:
                e[key] = e[key][-1:]
        if e.get("tied") and "tie" not in e:
            raise Unprintable("a tie from part of a chord")
    return timed


def length_of(log, dots, scale):
    """A note value's length in semibreves."""
    return (Fraction(1, 2**log) if log >= 0 else Fraction(2)) * (2 - Fraction(1, 2**dots)) * scale


def lanes(rows):
    """A voice's rows shared out between voices that each have one value at a time, for
    music written as one voice that holds one note while others move."""
    out, free = [], []
    placed = {}  # (moment, value) -> lane
    timed = [r for r in rows if not r[1] and r[2] in ("note", "rest", "skip")]
    for row in sorted(timed, key=lambda r: (r[0], r[2] != "note")):
        at, _, kind, f = row
        value = f[1 if kind == "note" else 0]
        if (at, value) not in placed:
            if kind != "note" and any(moment == at for moment, _ in placed):
                continue
            log, dots, scale = value.split()
            i = next((i for i, end in enumerate(free) if end <= at), len(free))
            if i == len(free):
                free.append(at)
                out.append([])
            free[i] = at + length_of(int(log), int(dots), Fraction(scale))
            placed[at, value] = i
        out[placed[at, value]].append(row)
    for row in rows:
        if row[1] or row[2] not in ("note", "rest", "skip"):
            i = next((i for (at, _), i in placed.items() if at == row[0]), None)
            if i is not None:
                out[i].append(row)
    return out


def pitch_of(text):
    step, alter, octave = text.split()
    return [int(step), int(round(float(alter) * 2)), int(octave) + 4]


def written_events(rows, start, length):
    """One voice's bar as [{at, ticks, v, d, scale, n, ...}] in order, or None if it has no note or
    rest there. v is a note value (None for a whole bar's rest), d its dots, scale what a
    tuplet multiplies it by and n its written notes [step, alteration, octave], low to
    high. An event of only `gap` fills a stretch the voice leaves empty."""
    by = {}
    graces = defaultdict(lambda: defaultdict(list))
    grace_slurs = defaultdict(int)  # moment -> slurs that end on its grace notes less those that start there
    for at, grace, kind, f in rows:
        if grace:
            if kind == "slur":
                grace_slurs[at] += int(f[0])
            if kind == "note":
                graces[at][f[4] if len(f) > 4 else len(graces[at])].append(pitch_of(f[0]))
            continue
        e = by.setdefault(at, {"at": at, "n": [], "marks": []})
        if kind in ("note", "rest", "skip") and not f[1 if kind == "note" else 0]:
            raise Unprintable("no value")
        if kind in ("note", "rest", "skip"):
            log, dots, scale = f[1 if kind == "note" else 0].split()
            value = (int(log), int(dots), Fraction(scale).limit_denominator(100))
            if e.get("value") not in (None, value):
                raise Unprintable("chord values")
            e["value"] = value
            if kind == "note":
                e["n"].append(pitch_of(f[0]))
                e["marks"] += f[2].split() if len(f) > 2 else []
                if len(f) > 3 and f[3]:
                    e.setdefault("tied", []).append(e["n"][-1])
            elif kind == "skip":
                e["skip"] = True
        elif kind == "bar-rest":
            e["bar"] = True
        elif kind == "tremolo":
            e["trem"] = f[0] if f else ""
        elif kind == "odd":
            e["odd"] = f[0]
        elif kind == "script":
            e["marks"].append(f[0])
        elif kind == "dynamic":
            e["dyn"] = f[0].strip()
        elif kind == "slur":
            e.setdefault("slur", []).append(int(f[0]))
        elif kind == "tie":
            e["tie"] = True
        elif kind in ("cresc", "dim"):
            e.setdefault("pin", []).append([kind, int(f[0])])
        elif kind == "text" and f and f[0].strip() and not f[0].startswith("scripts."):
            e["text"] = f[0].strip()
    timed = sorted((e for e in by.values() if "value" in e), key=lambda e: e["at"])
    for e in timed:
        # Only full-size notes carry slurs, so one from a grace note to its own main note is left
        # out, and one that goes further starts on the main note.
        for _ in range(abs(grace_slurs[e["at"]])):
            slurs = e.setdefault("slur", [])
            if grace_slurs[e["at"]] > 0:
                slurs.insert(0, 1)
            elif 1 in slurs:
                slurs.remove(1)
            else:
                slurs.append(-1)
    if all(e.get("skip") for e in timed):
        return None
    out, now = [], start
    for e in timed:
        if e["at"] < now:
            raise Unprintable("overlap")
        if e["at"] > now:
            out.append({"at": now, "gap": e["at"] - now, "ticks": e["at"] - now})
        log, dots, scale = e["value"]
        ticks = length_of(log, dots, scale)
        now = e["at"] + ticks
        item = {"at": e["at"], "ticks": ticks, "v": VALUES.get(log, str(2**log) if log >= 0 else "?")}
        if dots:
            item["d"] = dots
        if scale != 1:
            item["scale"] = scale
        if e["n"]:
            item["n"] = sorted(e["n"], key=lambda n: (n[2] * 7 + n[0], n[1]))
        if e.get("skip"):
            item["skip"] = 1
        for key, table in (("art", ARTICULATIONS), ("orn", ORNAMENTS)):
            found = [table[mark] for mark in e["marks"] if mark in table]
            if found:
                item[key] = found
        if e.get("dyn") in DYNAMICS:
            item["dyn"] = e["dyn"]
        for key in ("slur", "tie", "tied", "pin", "text", "trem", "odd"):
            if key in e:
                item[key] = e[key]
        if e["at"] in graces:
            item["graces"] = list(graces[e["at"]].values())
        out.append(item)
    if now != start + length:
        if now > start + length:
            raise Unprintable("overlap")
        out.append({"at": now, "gap": start + length - now, "ticks": start + length - now})
    return out


def movements(path):
    scores = []
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            row = line.rstrip("\n").split("\t")
            if len(row) > 4 and row[4] == "score":
                scores.append([])
            elif scores and len(row) > 4:
                scores[-1].append(row)
    return [m for m in (Movement(rows) for rows in scores) if m.staves]
