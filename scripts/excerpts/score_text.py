# SPDX-FileCopyrightText: 2026 Jonathan Manning
# SPDX-License-Identifier: GPL-3.0-or-later
"""Writes music as src/content/score-reading.js reads it, from the events score_read gives."""

from fractions import Fraction

ACCIDENTAL = {-2: "bb", -1: "b", 0: "", 1: "#", 2: "##"}
ARTICULATION = {"staccato": "'", "staccatissimo": "!", "tenuto": "_", "accent": "^", "marcato": '"', "fermata": "@"}
ORNAMENT = {"trill": "tr", "turn": "tu", "upperMordent": "um", "lowerMordent": "lm"}
# The notes of a tuplet that take the time of how many, where a colon gives only the first.
USUAL = {3: 2, 5: 4, 7: 4, 9: 8}


def note_name(n):
    return "CDEFGAB"[n[0]] + ACCIDENTAL[n[1]] + str(n[2])


def fraction(x):
    return f"{x.numerator}/{x.denominator}"


def value(e):
    text = "/" + e["v"] + "." * e.get("d", 0)
    scale = e.get("scale", Fraction(1))
    if scale != 1:
        text += f":{scale.denominator}" + ("" if USUAL.get(scale.denominator) == scale.numerator else f"/{scale.numerator}")
    return text


def token(e):
    if "gap" in e or e.get("skip"):
        return "s" + fraction(e["ticks"])
    if e["v"] is None:
        return "R"
    alone = [] if e.get("tie") else e.get("tied", [])
    notes = ["=" * (n in e.get("carried", [])) + note_name(n) + "~" * (n in alone) for n in e.get("n", [])]
    text = "+".join(notes) if notes else "r"
    if "graces" in e:
        text = ",".join("+".join(map(note_name, chord)) for chord in e["graces"]) + "&" + text
    text += value(e) + "~" * ("tie" in e) + "".join("(" if s == -1 else ")" for s in e.get("slur", []))
    text += "".join(ARTICULATION[mark] for mark in e.get("art", []))
    text += "".join("%" + ORNAMENT[mark] for mark in e.get("orn", []))
    if "trem" in e:
        way, _, strokes = e["trem"].partition(" ")
        if way != "stop":
            text += "%" + ("T" if way == "start" else "t") + (strokes or "3")
    if e.get("odd") == "arpeggiate":
        text += "%ar"
    if "dyn" in e:
        text += "{" + e["dyn"] + "}"
    return text + "".join("|" if way == 1 else "<" if kind == "cresc" else ">" for kind, way in e.get("pin", []))


def staff_text(staff, name=""):
    """A stave of a Movement's passage, as the app's data holds it."""
    return {"name": name, "clef": staff["clef"], "key": staff["key"], "music": " | ".join(" ".join(map(token, bar)) for bar in staff["bars"])}


def bar_text(voices, clefs=()):
    """A bar's voices, upper first. `clefs` are the (moment, clef) it changes to inside it."""
    if not voices:
        return "R"
    lines = [[(e["at"], token(e)) for e in v] for v in voices]
    for at, clef in clefs:
        i = next((i for i, (t, _) in enumerate(lines[0]) if t >= at), len(lines[0]))
        lines[0].insert(i, (at, "clef:" + clef))
    return " ; ".join(" ".join(text for _, text in line) for line in lines)
