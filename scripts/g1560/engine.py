#!/usr/bin/env python3
"""Free, local, two-reader transcription of the 1560 Geneva Bible, driven by a Lisp program.

  reader "plain"      - the scan as photographed
  reader "binarized"  - the same scan contrast-flattened, thresholded and enlarged

Both are the same open-source OCR model looking at two different renderings of the page, so their
mistakes only partly overlap. Where they agree after correction, a word is accepted; where they
don't, the verse is flagged for review.

Corrections are a "genome" of glyph rules (long s read as f, u read as n, ...). The genome evolves:
each generation mines the commonest residual errors on the TRAINING leaves (Genesis 1-3, already
transcribed), tries each as a new rule, and keeps one only if it raises the score on HELD-OUT
leaves (Genesis 4-5) that it never trained on. The surviving genome is written back as Lisp
(evolved.lisp) and the next run starts from it.

A rule may only turn a word into one already attested in the 1560 or 1599 Geneva text, so the
rules fix misread glyphs; they never modernise spelling. The 1599 is used for vocabulary and for
verse boundaries only, never as the source of a verse.

Setup (once):  python3 -m venv .cache/venv && .cache/venv/bin/pip install rapidocr-onnxruntime \
               opencv-python-headless && .cache/venv/bin/pip uninstall -y opencv-python
Run:           .cache/venv/bin/python scripts/g1560/engine.py scripts/g1560/pipeline.lisp
"""
from __future__ import annotations

import difflib
import json
import re
import sys
import time
import urllib.request
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from lisp import Interpreter, Sym, to_sexpr  # noqa: E402

ROOT = HERE.parent.parent
DATA = ROOT / "data"
CACHE = ROOT / ".cache" / "geneva-1560"
STAGING = DATA / "geneva-1560" / "_staging"
IIIF = (
    "https://iiif.archive.org/image/iiif/3/1560-the-geneva-bible%2F1560%20The%20Geneva%20Bible_jp2.zip"
    "%2F1560%20The%20Geneva%20Bible_jp2%2F1560%20The%20Geneva%20Bible_{leaf:04d}.jp2/full/max/0/default.jpg"
)
LETTERS = re.compile(r"[^\W\d_]+")

# ---------------------------------------------------------------- pages and readers


def fetch_leaf(leaf: int) -> Path:
    CACHE.mkdir(parents=True, exist_ok=True)
    p = CACHE / f"leaf-{leaf:04d}.jpg"
    if p.exists() and p.stat().st_size > 50_000:
        return p
    for attempt in range(4):
        try:
            with urllib.request.urlopen(IIIF.format(leaf=leaf), timeout=120) as r:
                b = r.read()
            if b[:2] == b"\xff\xd8":
                p.write_bytes(b)
                return p
        except Exception as e:
            print(f"  leaf {leaf}: fetch retry {attempt + 1} ({e})", file=sys.stderr)
        time.sleep(3 * (attempt + 1))
    raise RuntimeError(f"could not fetch leaf {leaf}")


_ocr = None


def ocr_engine():
    global _ocr
    if _ocr is None:
        from rapidocr_onnxruntime import RapidOCR

        _ocr = RapidOCR()
    return _ocr


def render(path: Path, kind: str):
    import cv2

    img = cv2.imread(str(path))
    if kind == "plain":
        return img, 1.0
    if kind == "binarized":
        g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        g = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(16, 16)).apply(g)
        _, b = cv2.threshold(g, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        scale = 1.4
        b = cv2.resize(b, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
        return cv2.cvtColor(b, cv2.COLOR_GRAY2BGR), scale
    raise ValueError(f"unknown reader {kind}")


def find_strips(path: Path) -> list[tuple[int, int]]:
    """Vertical strips of print (margin, column, column, margin), found from where the ink falls.

    The gutters between the two text columns are narrow enough that the OCR model joins lines
    straight across them, so each strip is cropped and read on its own.
    """
    # The right margin begins before column 2's ink ends, so there is no clean gutter in the ink.
    # Line STARTS cluster sharply at each strip's left edge instead: read the whole page once,
    # find those clusters, and cut every strip just before the next one begins.
    import cv2

    full = CACHE / f"ocr-{path.stem.split('-')[-1]}-plain.json"
    if full.exists():
        lines = json.loads(full.read_text())["lines"]
    else:
        res, _ = ocr_engine()(cv2.imread(str(path)))
        lines = [{"x0": min(p[0] for p in box)} for box, _t, _c in res or []]
    w = cv2.imread(str(path), cv2.IMREAD_GRAYSCALE).shape[1]
    bins = Counter(int(l["x0"] // 20) for l in lines)
    peaks = []
    for b, n in sorted(bins.items(), key=lambda kv: -kv[1]):
        if n < 6:
            break
        if all(abs(b - p) * 20 > 120 for p in peaks):
            peaks.append(b)
    starts = sorted(p * 20 for p in peaks[:4])
    return [(max(0, s - 20), (starts[i + 1] - 6) if i + 1 < len(starts) else w) for i, s in enumerate(starts)]


def read_page(leaf: int, kind: str) -> dict:
    out = CACHE / f"ocr2-{leaf:04d}-{kind}.json"
    if out.exists():
        return json.loads(out.read_text())
    path = fetch_leaf(leaf)
    strips = find_strips(path)
    widest = sorted(sorted(strips, key=lambda s: s[1] - s[0])[-2:])
    img, scale = render(path, kind)
    t0 = time.time()
    lines = []
    pad = 6
    for a, z in strips:
        region = "col1" if (a, z) == widest[0] else "col2" if (a, z) == widest[1] else ("marginL" if a < widest[0][0] else "marginR")
        x0 = max(0, int((a - pad) * scale))
        crop = img[:, x0 : int((z + pad) * scale)]
        res, _ = ocr_engine()(crop)
        for box, text, conf in res or []:
            xs = [(p[0] + x0) / scale for p in box]
            ys = [p[1] / scale for p in box]
            lines.append({"region": region, "x0": min(xs), "x1": max(xs), "y0": min(ys), "y1": max(ys), "text": text, "conf": float(conf)})
    h, w = img.shape[:2]
    page = {"leaf": leaf, "reader": kind, "W": w / scale, "H": h / scale, "strips": strips, "lines": lines}
    out.write_text(json.dumps(page, ensure_ascii=False))
    print(f"  read leaf {leaf} [{kind}] {len(strips)} strips, {len(lines)} lines in {time.time() - t0:.0f}s", file=sys.stderr)
    return page


def layout(page: dict) -> tuple[list[str], list[dict]]:
    """Body text tokens in reading order (left column, then right) and the margin lines."""
    H = page["H"]
    body, margin = [], []
    for ln in page["lines"]:
        if (ln["y0"] + ln["y1"]) / 2 < 0.05 * H:
            continue  # running head
        (body if ln["region"].startswith("col") else margin).append(ln)
    body.sort(key=lambda l: (l["region"], l["y0"]))
    text = ""
    for ln in body:
        t = ln["text"].strip()
        text = text[:-1] + t if text.endswith("-") else (text + " " + t)
    return text.split(), margin


# ---------------------------------------------------------------- vocabulary and truth


def key(tok: str) -> str:
    return "".join(LETTERS.findall(tok)).lower()


def chapter_words(source: str, book: str, chapters) -> list[tuple[str, int, int]]:
    d = json.loads((DATA / source / f"{book}.json").read_text())
    out = []
    for c in d["chapters"]:
        if c["n"] in chapters:
            for v in c["verses"]:
                out += [(key(t), c["n"], v["v"]) for t in v["text"].split() if key(t)]
    return out


def lexicon(truth_chapters) -> Counter:
    lex = Counter()
    for f in (DATA / "geneva").glob("*.json"):
        chapters = json.loads(f.read_text()).get("chapters")
        if not isinstance(chapters, list):
            continue
        for c in chapters:
            for v in c["verses"]:
                lex.update(key(t) for t in v["text"].split())
    lex.update(w for w, _, _ in chapter_words("geneva-1560", "gn", truth_chapters))
    lex.pop("", None)
    return lex


# ---------------------------------------------------------------- the genome


def split_core(tok: str) -> tuple[str, str, str]:
    m = re.match(r"^(\W*)(.*?)(\W*)$", tok)
    return m.group(1), m.group(2), m.group(3)


def correct(tok: str, genome: list, lex: Counter) -> str:
    pre, core, post = split_core(tok)
    k = core.lower()
    if not k or k in lex or not k.isalpha():
        return tok
    rules = [g for g in genome if isinstance(g, list)]
    frontier, seen, found = [k], {k}, []
    for _depth in range(2):
        nxt = []
        for w in frontier:
            for a, b in rules:
                i = w.find(a)
                while i != -1:
                    cand = w[:i] + b + w[i + len(a):]
                    if cand not in seen:
                        seen.add(cand)
                        nxt.append(cand)
                        if cand in lex:
                            found.append(cand)
                    i = w.find(a, i + 1)
        if found:
            break
        frontier = nxt
    if found:
        best = max(found, key=lambda c: lex[c])
        if core[:1].isupper():
            best = best[:1].upper() + best[1:]
        return pre + best + post
    if Sym("split") in genome or "split" in genome:
        for i in range(2, len(k) - 1):
            l, r = k[:i], k[i:]
            if lex[l] > 20 and lex[r] > 20:
                left = core[:i]
                return pre + left + " " + core[i:] + post
    return tok


def apply(tokens: list[str], genome, lex) -> list[str]:
    return " ".join(correct(t, genome, lex) for t in tokens).split()


def score(tokens: list[str], truth: list[str]) -> tuple[float, int, int]:
    """F1 of OCR words against the transcribed text, inside the stretch of text the page covers."""
    ocr = [key(t) for t in tokens if key(t)]
    sm = difflib.SequenceMatcher(None, ocr, truth, autojunk=False)
    every = [b for b in sm.get_matching_blocks() if b.size]
    anchors = [b for b in every if b.size >= 3]  # runs of 3+ locate the page in the text
    if not anchors:
        return 0.0, 0, len(ocr)
    lo, hi = anchors[0].b, anchors[-1].b + anchors[-1].size
    # ...but every aligned word inside that stretch counts, so one glued or misread word no longer
    # discards the correct words beside it.
    matched = sum(b.size for b in every if lo <= b.b < hi)
    p, r = matched / max(len(ocr), 1), matched / max(hi - lo, 1)
    return (2 * p * r / (p + r) if p + r else 0.0), matched, len(ocr)


def mine(tokens: list[str], truth: list[str]) -> Counter:
    """Glyph-level substitutions that would turn misread words into the transcribed ones."""
    ocr = [key(t) for t in tokens if key(t)]
    found = Counter()
    sm = difflib.SequenceMatcher(None, ocr, truth, autojunk=False)
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        if op != "replace" or i2 - i1 != j2 - j1:
            continue
        for a, b in zip(ocr[i1:i2], truth[j1:j2]):
            if abs(len(a) - len(b)) > 1 or not a or not b:
                continue
            for cop, x1, x2, y1, y2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
                if cop != "equal" and x2 - x1 <= 2 and y2 - y1 <= 2 and (x2 > x1):
                    found[(a[x1:x2], b[y1:y2])] += 1
    return found


# ---------------------------------------------------------------- primitives exposed to Lisp


class Pipeline:
    def __init__(self):
        self.history = []

    def leaves_text(self, leaves, readers):
        return {(l, r): layout(read_page(l, r))[0] for l in leaves for r in readers}

    def fitness(self, texts, truth, genome, lex):
        scores = [score(apply(t, genome, lex), truth)[0] for t in texts.values()]
        return sum(scores) / len(scores)

    def evolve(self, readers, train, holdout, generations, genome):
        genome = [list(g) if isinstance(g, (list, tuple)) else g for g in genome]
        truth = [w for w, _, _ in chapter_words("geneva-1560", "gn", range(1, 6))]
        lex = lexicon(range(1, 4))  # held-out chapters 4-5 are NOT in the vocabulary
        tr, ho = self.leaves_text(train, readers), self.leaves_text(holdout, readers)
        best = self.fitness(ho, truth, genome, lex)
        print(f"generation 0: held-out F1 {best:.4f}  genome {to_sexpr(genome)}")
        self.history = [(0, best, None)]
        for gen in range(1, generations + 1):
            pool = Counter()
            for t in tr.values():
                pool += mine(apply(t, genome, lex), truth)
            cands = [[a, b] for (a, b), n in pool.most_common(40) if n >= 3 and [a, b] not in genome][:10]
            if Sym("split") not in genome:
                cands.append(Sym("split"))
            trials = [(self.fitness(ho, truth, genome + [c], lex), c) for c in cands]
            if not trials:
                break
            f, c = max(trials, key=lambda x: x[0])
            if f <= best + 0.001:
                print(f"generation {gen}: no candidate improved held-out F1 ({best:.4f}); stopping")
                break
            genome.append(c)
            best = f
            self.history.append((gen, f, c))
            print(f"generation {gen}: +{to_sexpr(c):<12} held-out F1 {f:.4f}")
        return genome

    def save_genome(self, genome, path):
        lines = [";; Written by scripts/g1560/engine.py. Edit freely; the next run starts from here."]
        for gen, f, c in self.history:
            lines.append(f";; generation {gen}: held-out F1 {f:.4f}" + (f"  (+{to_sexpr(c)})" if c else ""))
        lines.append(f"(define genome '{to_sexpr(genome)})")
        (HERE / path).write_text("\n".join(lines) + "\n")
        print(f"wrote {path}")

    def transcribe(self, readers, book, leaves, chapters, genome):
        lex = lexicon(range(1, 6))
        guide = chapter_words("geneva", book, range(min(chapters) - 1, max(chapters) + 2))
        out_dir = STAGING / book
        out_dir.mkdir(parents=True, exist_ok=True)
        a_name, b_name = readers
        summary = []
        for leaf in leaves:
            ta = apply(layout(read_page(leaf, a_name))[0], genome, lex)
            tb = apply(layout(read_page(leaf, b_name))[0], genome, lex)
            agree = [False] * len(ta)
            for blk in difflib.SequenceMatcher(None, [key(t) for t in ta], [key(t) for t in tb], autojunk=False).get_matching_blocks():
                for i in range(blk.a, blk.a + blk.size):
                    agree[i] = True
            # verse boundaries from the 1599 (position only, never wording)
            ka = [key(t) for t in ta]
            where = [None] * len(ta)
            for blk in difflib.SequenceMatcher(None, ka, [g[0] for g in guide], autojunk=False).get_matching_blocks():
                for d in range(blk.size):
                    where[blk.a + d] = guide[blk.b + d][1:]
            cur = None
            verses: dict[tuple[int, int], list] = {}
            for tok, ok, w in zip(ta, agree, where):
                cur = w or cur
                if cur and cur[0] in chapters and key(tok):
                    verses.setdefault(cur, []).append((tok, ok))
                elif cur and cur[0] in chapters and verses.get(cur):
                    verses[cur].append((tok, ok))
            rows = []
            for (c, v), toks in sorted(verses.items()):
                if re.fullmatch(r"\d+|[a-z]\d*", toks[0][0]) and len(toks) > 1:
                    toks = toks[1:]
                ratio = sum(ok for _, ok in toks) / len(toks)
                rows.append({"c": c, "v": v, "text": " ".join(t for t, _ in toks), "agreement": round(ratio, 3), "review": ratio < 1.0})
            margin = {r: [l["text"] for l in layout(read_page(leaf, r))[1]] for r in readers}
            (out_dir / f"local-leaf-{leaf:04d}.json").write_text(
                json.dumps(
                    {
                        "leaf": leaf,
                        "book": book,
                        "method": "local dual-read (rapidocr plain + binarized) with evolved glyph genome",
                        "genome": to_sexpr(genome),
                        "served": False,
                        "verses": rows,
                        "marginRaw": margin,
                    },
                    ensure_ascii=False,
                    indent=1,
                )
                + "\n"
            )
            full = sum(1 for r in rows if not r["review"])
            mean = sum(r["agreement"] for r in rows) / max(len(rows), 1)
            summary.append(f"leaf {leaf}: {len(rows)} verses, {full} fully agreed, mean agreement {mean:.3f}")
        for s in summary:
            print(s)
        return summary


def main():
    program = Path(sys.argv[1] if len(sys.argv) > 1 else HERE / "pipeline.lisp").resolve()
    p = Pipeline()
    interp = Interpreter(
        {
            "evolve": p.evolve,
            "save-genome": p.save_genome,
            "transcribe": p.transcribe,
        },
        base=program.parent,
    )
    interp.run_file(program)


if __name__ == "__main__":
    main()
