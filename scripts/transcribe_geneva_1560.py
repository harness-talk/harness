#!/usr/bin/env python3
"""
Dual-reader transcription of the 1560 Geneva Bible from the full-resolution archive scans.

Each leaf is read independently by two vision models (via Vercel AI Gateway). Their readings
are stored side by side in data/geneva-1560/_staging/{book}/leaf-NNNN.json. `merge` then
promotes verses and notes to the served files:

  * both readers agree (after normalising whitespace/punctuation spacing) -> accepted
  * readers differ                                                     -> reader A's text is
    served, the verse is flagged `"review": true`, and both readings go to
    data/geneva-1560/_review/{book}.json for a human to settle against the page image.

Nothing here is ever copied from the 1599 text: the 1599 is sent to the readers only to help
them find verse boundaries, and the prompt forbids using its wording.

Usage (needs AI_GATEWAY_API_KEY, e.g. `set -a; source /vercel/share/.env.project; set +a`):
  python3 scripts/transcribe_geneva_1560.py read  --book gn --from 6 --to 10
  python3 scripts/transcribe_geneva_1560.py merge --book gn
"""
from __future__ import annotations

import argparse
import base64
import concurrent.futures as cf
import json
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CACHE = ROOT / ".cache" / "geneva-1560"
STAGING = DATA / "geneva-1560" / "_staging"
REVIEW = DATA / "geneva-1560" / "_review"
CHAPTER_MAP = DATA / "facsimile" / "geneva-1560-chapters.json"
IIIF = (
    "https://iiif.archive.org/image/iiif/3/1560-the-geneva-bible%2F1560%20The%20Geneva%20Bible_jp2.zip"
    "%2F1560%20The%20Geneva%20Bible_jp2%2F1560%20The%20Geneva%20Bible_{leaf:04d}.jp2/full/max/0/default.jpg"
)
GATEWAY = "https://ai-gateway.vercel.sh/v1/chat/completions"
READER_A = os.environ.get("G1560_READER_A", "google/gemini-3.1-pro-preview")
READER_B = os.environ.get("G1560_READER_B", "anthropic/claude-opus-5.5")

PROMPT = """You are transcribing one page of the 1560 Geneva Bible (first edition, black-letter/roman type)
from a photograph. Transcribe EXACTLY what is printed. This is a scholarly diplomatic transcription.

Rules:
- Keep the original spelling, punctuation and capitalisation exactly (vpon, heauen, ye, &, etc.).
- Normalise only: long s -> s; the y-with-superscript-e -> "ye", y-with-superscript-t -> "yt";
  a tilde/macron over a vowel (nasal abbreviation) -> write the vowel followed by the missing m/n.
- Join words hyphenated across a line break. Drop the printed marginal note letters and
  cross-reference marks from the verse text itself.
- Verses: each verse begins with a printed verse number. Give book chapter and verse number.
  If the page begins mid-verse (continued from the previous page) give that fragment with
  "partial":"start"; if the last verse runs onto the next page mark it "partial":"end".
- Notes: the marginal notes (outer and inner margins) keyed by a small letter. Give the letter,
  the chapter and verse it is keyed to in the main text, and its full text. Cross-reference
  lines (e.g. "Psal. 33.6") are notes of kind "xref". The 1560 skips the letter j.
- Chapter arguments: the italic summary printed under a "CHAP. N." heading -> "arguments".
- If a word is truly unreadable write [?] in its place. Never guess from memory of other Bibles.
- The 1599 Geneva text below is ONLY to help you locate verse numbers. Do NOT copy its wording;
  the 1560 differs from it in many places and you must transcribe what is on THIS page.

Expected location: book {book_name}, around chapters {chapters}.

1599 reference text (verse boundaries only):
{reference}

Reply with JSON only, no prose:
{{"running_head": "...",
  "verses": [{{"c": 6, "v": 1, "text": "...", "partial": null}}],
  "notes": [{{"c": 6, "v": 2, "letter": "a", "kind": "note", "text": "..."}}],
  "arguments": [{{"c": 6, "text": "..."}}],
  "illegible": ["short description of anything you could not read"]}}"""


def load_env_key() -> str:
    key = os.environ.get("AI_GATEWAY_API_KEY", "").strip().strip("'\"")
    if not key:
        sys.exit("AI_GATEWAY_API_KEY is not set. Run: set -a; source /vercel/share/.env.project; set +a")
    return key


def chapter_leaves(book: str) -> list[int]:
    m = json.loads(CHAPTER_MAP.read_text())
    if book not in m["chapters"]:
        sys.exit(f"unknown book {book!r}")
    return m["chapters"][book]


def next_book_first_leaf(book: str) -> int:
    m = json.loads(CHAPTER_MAP.read_text())
    books = list(m["chapters"].keys())
    i = books.index(book)
    return m["chapters"][books[i + 1]][0] if i + 1 < len(books) else m["leaves"] - 1


def leaves_for(book: str, first: int, last: int) -> list[int]:
    starts = chapter_leaves(book)
    lo = starts[first - 1]
    hi = starts[last] if last < len(starts) else next_book_first_leaf(book)
    return list(range(lo, hi + 1))


def fetch_leaf(leaf: int) -> bytes:
    CACHE.mkdir(parents=True, exist_ok=True)
    p = CACHE / f"leaf-{leaf:04d}.jpg"
    if p.exists() and p.stat().st_size > 50_000:
        return p.read_bytes()
    for attempt in range(4):
        try:
            with urllib.request.urlopen(IIIF.format(leaf=leaf), timeout=120) as r:
                b = r.read()
            if b[:2] == b"\xff\xd8":
                p.write_bytes(b)
                return b
        except Exception as e:  # network flake -> retry
            print(f"  leaf {leaf}: fetch retry {attempt + 1} ({e})", file=sys.stderr)
        time.sleep(3 * (attempt + 1))
    raise RuntimeError(f"could not fetch leaf {leaf}")


def reference_text(book: str, chapters: list[int]) -> tuple[str, str]:
    d = json.loads((DATA / "geneva" / f"{book}.json").read_text())
    lines = []
    for c in d["chapters"]:
        if c["n"] in chapters:
            for v in c["verses"]:
                lines.append(f"{c['n']}:{v['v']} {v['text']}")
    return d["name"], "\n".join(lines)


def chapters_near(book: str, leaf: int) -> list[int]:
    starts = chapter_leaves(book)
    near = [i + 1 for i, s in enumerate(starts) if leaf - 2 <= s <= leaf + 1]
    before = [i + 1 for i, s in enumerate(starts) if s <= leaf]
    if before:
        near.append(before[-1])
    return sorted(set(near)) or [1]


def call_reader(model: str, key: str, image: bytes, prompt: str) -> dict:
    body = {
        "model": model,
        "temperature": 0,
        "max_tokens": 16000,
        "messages": [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": prompt},
                    {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + base64.b64encode(image).decode()}},
                ],
            }
        ],
    }
    req = urllib.request.Request(
        GATEWAY,
        data=json.dumps(body).encode(),
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
    )
    last = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=600) as r:
                out = json.loads(r.read())
            text = out["choices"][0]["message"]["content"]
            m = re.search(r"\{.*\}", text, re.S)
            if not m:
                raise ValueError("no JSON in reply")
            return json.loads(m.group(0))
        except urllib.error.HTTPError as e:
            last = f"HTTP {e.code}: {e.read()[:300]!r}"
        except Exception as e:
            last = str(e)
        time.sleep(5 * (attempt + 1))
    raise RuntimeError(f"{model}: {last}")


def read_leaf(book: str, leaf: int, key: str, force: bool) -> str:
    out = STAGING / book / f"leaf-{leaf:04d}.json"
    if out.exists() and not force:
        return f"leaf {leaf}: cached"
    image = fetch_leaf(leaf)
    chs = chapters_near(book, leaf)
    name, ref = reference_text(book, chs)
    prompt = PROMPT.format(book_name=name, chapters=", ".join(map(str, chs)), reference=ref)
    with cf.ThreadPoolExecutor(2) as ex:
        fa = ex.submit(call_reader, READER_A, key, image, prompt)
        fb = ex.submit(call_reader, READER_B, key, image, prompt)
        a, b = fa.result(), fb.result()
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(
        json.dumps({"leaf": leaf, "book": book, "readers": {READER_A: a, READER_B: b}}, ensure_ascii=False, indent=1) + "\n"
    )
    return f"leaf {leaf}: A {len(a.get('verses', []))} verses/{len(a.get('notes', []))} notes, B {len(b.get('verses', []))}/{len(b.get('notes', []))}"


def norm(s: str) -> str:
    s = unicodedata.normalize("NFC", s or "")
    s = s.replace("\u017f", "s")
    s = re.sub(r"\s+([,.;:?!)])", r"\1", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def stitch(readings: list[dict]) -> dict[tuple[int, int], str]:
    """Join a verse split across two pages (partial end + partial start)."""
    verses: dict[tuple[int, int], str] = {}
    for r in readings:
        for v in r.get("verses", []):
            try:
                k = (int(v["c"]), int(v["v"]))
            except (KeyError, TypeError, ValueError):
                continue
            t = norm(v.get("text", ""))
            if not t:
                continue
            if k in verses and v.get("partial") == "start":
                verses[k] = norm(verses[k] + " " + t)
            elif k not in verses:
                verses[k] = t
    return verses


def merge(book: str, first: int | None) -> None:
    files = sorted((STAGING / book).glob("leaf-*.json"))
    if not files:
        sys.exit(f"nothing staged for {book}")
    staged = [json.loads(f.read_text()) for f in files]
    models = list(staged[0]["readers"].keys())
    a = stitch([s["readers"][models[0]] for s in staged])
    b = stitch([s["readers"][models[1]] for s in staged])

    target = DATA / "geneva-1560" / f"{book}.json"
    book_data = json.loads(target.read_text()) if target.exists() else None
    ref = json.loads((DATA / "geneva" / f"{book}.json").read_text())
    if book_data is None:
        book_data = {"id": book, "name": ref["name"], "source": "geneva-1560", "chapters": []}
    human = {c["n"] for c in book_data["chapters"] if c.get("status", "human-verified") == "human-verified"}
    start = first or (max(human) + 1 if human else 1)

    expected = {c["n"]: [v["v"] for v in c["verses"]] for c in ref["chapters"]}
    review, agreed, disputed, missing = [], 0, 0, 0
    chapters = {c["n"]: c for c in book_data["chapters"] if c["n"] in human}
    for n in sorted(expected):
        if n < start or n in human:
            continue
        got = [vn for vn in expected[n] if (n, vn) in a or (n, vn) in b]
        if not got:
            continue
        verses = []
        for vn in expected[n]:
            ta, tb = a.get((n, vn)), b.get((n, vn))
            if ta is None and tb is None:
                missing += 1
                review.append({"c": n, "v": vn, "issue": "missing in both readings"})
                continue
            text = ta or tb
            entry = {"v": vn, "text": text}
            if ta and tb and ta.lower() == tb.lower():
                agreed += 1
            else:
                disputed += 1
                entry["review"] = True
                review.append({"c": n, "v": vn, "a": ta, "b": tb})
            verses.append(entry)
        chapters[n] = {"n": n, "status": "machine-dual-read", "verses": verses}

    book_data["chapters"] = [chapters[k] for k in sorted(chapters)]
    book_data["_provenance"] = {
        "human-verified": "Chapters without a status field were hand-transcribed and checked against the page images.",
        "machine-dual-read": (
            f"Read from the full-resolution archive scans by two independent vision models ({models[0]}, {models[1]}) "
            "via scripts/transcribe_geneva_1560.py. Verses where the readers agree are served as is; verses marked "
            "review:true are disputed and await human verification against the facsimile. Not yet human-verified."
        ),
    }
    target.write_text(json.dumps(book_data, ensure_ascii=False, indent=2) + "\n")

    notes = merge_notes(book, staged, models)
    REVIEW.mkdir(parents=True, exist_ok=True)
    (REVIEW / f"{book}.json").write_text(json.dumps({"book": book, "readers": models, "verses": review}, ensure_ascii=False, indent=1) + "\n")
    print(f"{book}: chapters {start}+  agreed {agreed}  disputed {disputed}  missing {missing}  notes +{notes}")


def merge_notes(book: str, staged: list[dict], models: list[str]) -> int:
    path = DATA / "annotations" / "geneva-notes" / f"{book}.json"
    if not path.exists():
        return 0
    d = json.loads(path.read_text())
    have = {a["id"] for a in d["annotations"]}
    covered = {int(a["ref"].split(".")[1]) for a in d["annotations"] if a["ref"].count(".") >= 1 and not a.get("machine")}
    added = 0
    for s in staged:
        ra, rb = s["readers"][models[0]], s["readers"][models[1]]
        bn = {(n.get("c"), n.get("v"), n.get("letter")): norm(n.get("text", "")) for n in rb.get("notes", [])}
        for n in ra.get("notes", []):
            c, v, letter = n.get("c"), n.get("v"), n.get("letter")
            if not isinstance(c, int) or c in covered or not n.get("text"):
                continue
            nid = f"geneva-notes:{book}:{c}.{v}:{letter or n.get('kind', 'x')}"
            if nid in have:
                continue
            text = norm(n["text"])
            other = bn.get((c, v, letter))
            d["annotations"].append({
                "id": nid,
                "kind": "xref" if n.get("kind") == "xref" else "note",
                "ref": f"{book}.{c}.{v}",
                "marker": letter,
                "text": text,
                "machine": True,
                **({} if other and other.lower() == text.lower() else {"review": True}),
            })
            have.add(nid)
            added += 1
        for g in ra.get("arguments", []):
            c = g.get("c")
            nid = f"geneva-notes:{book}:{c}:arg"
            if isinstance(c, int) and c not in covered and nid not in have and g.get("text"):
                d["annotations"].append({"id": nid, "kind": "argument", "ref": f"{book}.{c}", "text": norm(g["text"]), "machine": True})
                have.add(nid)
                added += 1
    path.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
    return added


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["read", "merge", "leaves"])
    ap.add_argument("--book", required=True)
    ap.add_argument("--from", dest="first", type=int)
    ap.add_argument("--to", dest="last", type=int)
    ap.add_argument("--leaf", type=int, action="append")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--jobs", type=int, default=3)
    a = ap.parse_args()

    if a.cmd == "merge":
        merge(a.book, a.first)
        return
    leaves = a.leaf or leaves_for(a.book, a.first or 1, a.last or len(chapter_leaves(a.book)))
    if a.cmd == "leaves":
        print(leaves)
        return
    key = load_env_key()
    with cf.ThreadPoolExecutor(a.jobs) as ex:
        for msg in ex.map(lambda l: _safe(read_leaf, a.book, l, key, a.force), leaves):
            print(msg, flush=True)


def _safe(fn, *args):
    try:
        return fn(*args)
    except Exception as e:
        return f"FAILED {args[1]}: {e}"


if __name__ == "__main__":
    main()
