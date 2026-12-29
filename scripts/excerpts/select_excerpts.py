# SPDX-FileCopyrightText: 2026 Jonathan Manning
# SPDX-License-Identifier: GPL-3.0-or-later
"""Choose a varied set of excerpts from the candidates the builder offers."""

from collections import Counter, defaultdict
from itertools import combinations

import rules


def fact_key(ex, use):
    """The answer an excerpt gives for a use, so the pool can be balanced
    across answers (as many 3/4 as 2/4 excerpts, and so on)."""
    v = ex["facts"][use]
    if isinstance(v, dict) and v.get("change") == "sudden":
        return "sudden " + v["to"]
    if isinstance(v, dict):
        return (
            v.get("type")
            or v.get("word")
            or v.get("name")
            or v.get("relation")
            or v.get("form")
            or v.get("change")
            or v.get("level")
            or v.get("metre")
        )
    return v


def file_of(ex):
    return ex["provenance"]["file"]


def round_robin(groups, quota, take, key):
    """Offers items from `groups` (answer -> items) to take(), one answer at a
    time in turn, until `quota` have been taken or none are left. Each queue
    is re-sorted by `key` before it is drawn from, since take() changes the
    counts the key reads. take() returns whether it took the item."""
    queues = {a: list(v) for a, v in groups.items()}
    taken = 0
    while taken < quota and any(queues.values()):
        for answer in sorted(queues):
            queue = queues[answer]
            queue.sort(key=key)
            while queue:
                if take(queue.pop(0)):
                    taken += 1
                    break
            if taken >= quota:
                break


class Selector:
    def __init__(self, quotas, pair_pieces=0, rich=0):
        self.quotas = quotas
        self.pair_pieces = pair_pieces
        self.rich = rich
        self.candidates = []
        self.kept = []

    def choose_all(self, excerpts, kept=()):
        """The chosen excerpts. Those with an id in `kept` are chosen first, and then
        only what they leave short: of a quota, of the pieces that give each answer to
        a pair of features, or of a composer's music from a corpus."""
        self.candidates = sorted(excerpts, key=lambda ex: ex["id"])
        self.answers = {}
        if not kept:
            return self.chosen()
        self.kept = [ex for ex in self.candidates if ex["id"] in kept]
        picked = {ex["id"]: ex for ex in self.kept}
        for use, quota in self.quotas.items():
            self.fill(use, quota, picked)
        if self.pair_pieces:
            claps = self.clap_extracts()
            able = self.test_pieces(claps)
            for pair in combinations(rules.PAIR_FEATURES, 2):
                self.cover_answers(pair, able, claps, picked)
            self.stock_periods(picked)
            self.new_composers(picked)
        return sorted(picked.values(), key=lambda ex: ex["id"])

    def test_pieces(self, claps):
        """The excerpts in simple time whose score has one to clap back."""
        return [
            ex
            for ex in self.candidates
            if file_of(ex) in claps and ex["facts"].get("metre") in rules.TEST_METRES
        ]

    def cover_answers(self, pair, pieces, claps, picked):
        """Adds some of the test pieces until rules.ANSWER_PIECES of them give each answer
        to both features of `pair`, as the app asks a pair of real music only where none
        can be ruled out. Where the pieces can't reach that it adds none, except to a pair
        with style and period, which the app asks about the periods it has."""
        able = [ex for ex in pieces if all(rules.SURE[f](ex["facts"]) for f in pair)]
        answers = lambda ex: {(f, fact_key(ex, f)) for f in pair}
        wanted = {(f, answer) for f in pair for answer in self.answers_to(f)}

        def short_of(excerpts):
            files = defaultdict(set)
            for ex in excerpts:
                for answer in answers(ex):
                    files[answer].add(file_of(ex))
            return {a for a in wanted if len(files[a]) < rules.ANSWER_PIECES}

        beyond = short_of(able)
        if beyond and "period" not in pair:
            return
        wanted -= beyond
        per_composer = Counter(ex["composer"] for ex in picked.values())
        chosen = [ex for ex in able if ex["id"] in picked]
        while short := short_of(chosen):
            used = {file_of(ex) for ex in chosen}
            ex = min(
                (ex for ex in able if file_of(ex) not in used and answers(ex) & short),
                key=lambda ex: (
                    -len(answers(ex) & short),
                    per_composer[ex["composer"]],
                    ex["id"],
                ),
                default=None,
            )
            if not ex:
                return
            chosen.append(ex)
            per_composer[ex["composer"]] += 1
            extracts = claps[file_of(ex)]
            for added in (
                ex,
                next((c for c in extracts if c["id"] in picked), extracts[0]),
            ):
                picked[added["id"]] = added

    def stock_periods(self, picked):
        """Adds pieces with more than one voice until each period has
        rules.PERIOD_PIECES, those with most to ask about first, across composers."""
        for name in sorted(self.answers_to("period")):
            mine = [
                ex
                for ex in self.candidates
                if rules.SURE["period"](ex["facts"])
                and fact_key(ex, "period") == name
                and len({note[3] for note in ex["n"]}) > 1
            ]
            files = {file_of(ex) for ex in mine if ex["id"] in picked}
            groups = defaultdict(list)
            for ex in mine:
                groups[ex["composer"]].append(ex)

            def take(ex, files=files):
                if file_of(ex) in files:
                    return False
                files.add(file_of(ex))
                picked[ex["id"]] = ex
                return True

            round_robin(
                groups,
                rules.PERIOD_PIECES - len(files),
                take,
                key=lambda ex: (-len(rules.sure_features(ex)), ex["id"]),
            )

    def new_composers(self, picked):
        """Adds up to rules.COMPOSER_PIECES pieces by each composer a corpus has given
        nothing by, those with most to ask about first."""
        source = lambda ex: (ex["provenance"]["corpus"], ex["composer"])
        heard = {source(ex) for ex in picked.values()}
        files = defaultdict(set)
        for ex in sorted(
            self.candidates, key=lambda ex: (-len(rules.sure_features(ex)), ex["id"])
        ):
            mine = files[source(ex)]
            if (
                source(ex) not in heard
                and len(mine) < rules.COMPOSER_PIECES
                and file_of(ex) not in mine
            ):
                mine.add(file_of(ex))
                picked[ex["id"]] = ex

    def answers_to(self, feature):
        """Every answer that some candidate gives to a feature."""
        if feature not in self.answers:
            sure = rules.SURE[feature]
            self.answers[feature] = {
                fact_key(ex, feature) for ex in self.candidates if sure(ex["facts"])
            }
        return self.answers[feature]

    def clap_extracts(self):
        """The excerpts whose rhythm can be clapped back, by their score."""
        by_file = defaultdict(list)
        for ex in self.candidates:
            clap = ex["facts"].get("clap")
            if clap and clap["metre"] in rules.TEST_METRES and rules.clappable(clap):
                by_file[file_of(ex)].append(ex)
        return by_file

    def whole_pieces(self, picked):
        """For each pair of rules.PAIR_FEATURES, up to `pair_pieces` scores,
        each giving an excerpt that answers both features and a clap-back
        extract. Balanced across the pair's answers and then across
        composers; a score serves a pair once."""
        by_file = defaultdict(list)
        for ex in self.candidates:
            by_file[file_of(ex)].append(ex)
        claps = self.clap_extracts()
        per_composer = Counter()
        for pair in combinations(rules.PAIR_FEATURES, 2):
            self.pair_of(pair, by_file, claps, per_composer, picked)

    def pair_of(self, pair, by_file, claps, per_composer, picked):
        a, b = pair
        used_files = set()

        def take(ex):
            f = file_of(ex)
            if f in used_files:
                return False
            clap = next((c for c in claps[f] if c is ex), claps[f][0])
            used_files.add(f)
            per_composer[ex["composer"]] += 1
            picked[ex["id"]] = ex
            picked[clap["id"]] = clap
            return True

        groups = defaultdict(list)
        for f, items in by_file.items():
            if f not in claps:
                continue
            for ex in items:
                facts = ex["facts"]
                if (
                    facts.get("metre") in rules.TEST_METRES
                    and rules.SURE[a](facts)
                    and rules.SURE[b](facts)
                ):
                    groups[f"{fact_key(ex, a)} {fact_key(ex, b)}"].append(ex)
        round_robin(
            groups,
            self.pair_pieces,
            take,
            key=lambda ex: (per_composer[ex["composer"]], ex["id"]),
        )

    def rich_excerpts(self, picked):
        """Up to `rich` excerpts answering at least rules.RICH_FEATURES
        features surely, one per score, round-robin across composers and the
        richest first."""
        width = {}
        groups = defaultdict(list)
        for ex in self.candidates:
            n = len(rules.sure_features(ex))
            if n >= rules.RICH_FEATURES:
                width[ex["id"]] = n
                groups[ex["composer"]].append(ex)
        files = set()

        def take(ex):
            if file_of(ex) in files:
                return False
            files.add(file_of(ex))
            picked[ex["id"]] = ex
            return True

        round_robin(
            groups, self.rich, take, key=lambda ex: (-width[ex["id"]], ex["id"])
        )

    def fill(self, use, quota, picked):
        """Up to `quota` excerpts for `use`, round-robin across answers and
        then across composers, at most rules.PER_PIECE from one piece. Kept excerpts
        count towards them."""
        by_answer = defaultdict(list)
        for ex in self.candidates:
            if use in ex["facts"]:
                by_answer[str(fact_key(ex, use))].append(ex)
        per_piece = Counter()
        per_composer = Counter()
        seen_ids = set()
        for ex in self.kept:
            if use in ex["facts"]:
                quota -= 1
                seen_ids.add(ex["id"])
                per_piece[file_of(ex)] += 1
                per_composer[ex["composer"]] += 1

        def take(ex):
            if per_piece[file_of(ex)] >= rules.PER_PIECE or ex["id"] in seen_ids:
                return False
            seen_ids.add(ex["id"])
            picked[ex["id"]] = ex
            per_piece[file_of(ex)] += 1
            per_composer[ex["composer"]] += 1
            return True

        round_robin(
            by_answer,
            quota,
            take,
            key=lambda ex: (per_composer[ex["composer"]], per_piece[file_of(ex)]),
        )

    def chosen(self):
        """Whole test pieces and rich excerpts first, then each use's quota.
        An excerpt chosen for one use keeps its other facts."""
        picked = {}
        self.whole_pieces(picked)
        self.rich_excerpts(picked)
        for use, quota in self.quotas.items():
            self.fill(use, quota, picked)
        return sorted(picked.values(), key=lambda ex: ex["id"])
