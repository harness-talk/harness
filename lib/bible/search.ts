import "server-only";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { bookById } from "./canon";
import { allVerses, versesFor, type VerseRecord } from "./store";
import { parseRef, RefError } from "./refs";
import { canon, canonTokens, tokenize, STOP } from "./text-norm";
import { MODERN_BRIDGE } from "./modern-bridge";

interface Index {
  refs: string[];
  terms: Record<string, number[]>;
}

let index: Index | null = null;
function idx(): Index {
  if (!index) index = JSON.parse(readFileSync(join(process.cwd(), "data/search-index.json"), "utf8")) as Index;
  return index;
}

export interface SearchHit extends VerseRecord {
  score: number;
  /** Which of the query's content words this verse contains, as the user typed them. */
  matched: string[];
}
export interface SearchResult {
  query: string;
  /**
   * reference: a citation resolved · phrase: exact quoted text · terms: every word present ·
   * idea: ranked by most words present · common: every word is too frequent to rank, so the
   * text was scanned directly and verses are listed in canonical order
   */
  mode: "reference" | "phrase" | "terms" | "idea" | "common";
  total: number;
  hits: SearchHit[];
  /** Content words the query was reduced to, as typed (stop words removed). */
  words: string[];
  /** Words that occur nowhere in the corpus, in either spelling, and have no listed 1611 wording. */
  unmatched: string[];
  /**
   * Words that were searched by another form, and which forms. via "spelling": the word is not
   * in the text but a near spelling is (favor → fauour, beleive → beleeue). via "wording": a
   * modern word the 1611 never uses, searched by the wording it does use (lib/bible/modern-bridge.ts).
   */
  expanded: { word: string; as: string[]; via: "spelling" | "wording" }[];
}

export function search(query: string, opts: { limit?: number; offset?: number; book?: string } = {}): SearchResult {
  const q = query.trim();
  const limit = Math.min(opts.limit ?? 20, 100);
  const offset = opts.offset ?? 0;

  // 1. Reference lookup ("John 3:16", "jn.3.16-18", "127.43.3.16")
  try {
    const ref = parseRef(q);
    const hits = versesFor(ref).map((v) => ({ ...v, score: 1, matched: [] }));
    return { query: q, mode: "reference", total: hits.length, hits: hits.slice(offset, offset + limit), words: [], unmatched: [], expanded: [] };
  } catch (e) {
    if (!(e instanceof RefError)) throw e;
  }

  const ix = idx();
  const phrase = /^["\u201c].+["\u201d]$/.test(q) ? q.slice(1, -1) : null;
  if (!phrase) {
    const bridged = searchBridged(q, limit, offset, opts.book);
    if (bridged) return bridged;
  }
  // Each distinct canonical stem once, remembering the word as typed for the response
  const byStem = new Map<string, string>();
  for (const { stem, surface } of canonTokens(phrase ?? q)) if (!byStem.has(stem)) byStem.set(stem, surface);
  const stems = [...byStem.keys()];
  const words = [...byStem.values()];
  if (!stems.length) return scanCommon(q, phrase, limit, offset);

  const postings = stems.map((s) => ix.terms[s] ?? []);
  const unmatched = stems.filter((_, i) => postings[i].length === 0).map((s) => byStem.get(s)!);
  const present = stems.filter((_, i) => postings[i].length > 0);
  const N = ix.refs.length;

  // 2. Score every verse containing any term (idf-weighted) and record which terms it carries
  const scores = new Map<number, number>();
  const has = new Map<number, string[]>();
  postings.forEach((list, i) => {
    const w = Math.log(1 + N / (list.length + 1));
    for (const id of list) {
      scores.set(id, (scores.get(id) ?? 0) + w);
      let arr = has.get(id);
      if (!arr) has.set(id, (arr = []));
      arr.push(byStem.get(stems[i])!);
    }
  });

  // 3. Every word the user typed present → "terms". If some words exist nowhere in the text, or no
  //    verse carries all the present ones, rank by how many a verse carries → "idea". "terms" must
  //    never be claimed when the user's own words were dropped.
  let candidates = [...scores.entries()].map(([id, score]) => ({ id, score }));
  const strict = candidates.filter((c) => has.get(c.id)!.length === present.length);
  let mode: SearchResult["mode"] = phrase ? "phrase" : "terms";
  if (strict.length > 0) candidates = strict;
  if (!phrase && (strict.length === 0 || unmatched.length > 0) && words.length > 1) mode = "idea";

  if (opts.book) candidates = candidates.filter((c) => ix.refs[c.id].startsWith(opts.book + "."));

  const materialise = (id: number): VerseRecord | null => {
    const [b, c, v] = ix.refs[id].split(".");
    const book = bookById(b);
    if (!book) return null;
    return versesFor({ book, chapter: Number(c), verse: Number(v) })[0] ?? null;
  };

  // 4. Rank: proximity of the query words in the verse first (an idea is words that keep company),
  //    then how many of them are present, then idf weight, then canonical order.
  const tightness = new Map<number, number>();
  const ranked = candidates.map((c) => {
    const rec = materialise(c.id);
    if (!rec) return null;
    const span = minSpan(rec.text, stems);
    tightness.set(c.id, span);
    return { ...c, rec };
  }).filter((c): c is { id: number; score: number; rec: VerseRecord } => c !== null);
  ranked.sort(
    (a, b) =>
      has.get(b.id)!.length - has.get(a.id)!.length ||
      tightness.get(a.id)! - tightness.get(b.id)! ||
      b.score - a.score ||
      a.id - b.id,
  );

  let hits: SearchHit[];
  if (phrase) {
    const needle = canonPhrase(phrase);
    hits = ranked.filter((c) => canonPhrase(c.rec.text).includes(needle)).map((c) => ({ ...c.rec, score: c.score, matched: has.get(c.id)! }));
  } else {
    hits = ranked.map((c) => ({ ...c.rec, score: c.score, matched: has.get(c.id)! }));
  }

  return { query: q, mode, total: hits.length, hits: hits.slice(offset, offset + limit), words, unmatched, expanded: [] };
}

interface Alt {
  stems: string[];
  /** Multi-word 1611 wording that must appear in order ("respect of persons"). */
  phrase: string | null;
  label: string;
}
interface Slot {
  typed: string;
  alts: Alt[];
  via: "text" | "spelling" | "wording" | null;
}

/**
 * Plain-word search where every typed word is a slot that can be met by its own spelling, by
 * the 1611 wording for a modern word, or (only when the word is nowhere in the text) by its
 * nearest spelling in the index. Returns null when no word needed bridging, so the original
 * ranking path stays byte-for-byte what it was.
 */
function searchBridged(q: string, limit: number, offset: number, book?: string): SearchResult | null {
  const ix = idx();
  const typedWords = new Map<string, string>();
  for (const { stem, surface } of canonTokens(q)) if (!typedWords.has(stem)) typedWords.set(stem, surface);
  if (!typedWords.size) return null;

  const slots: Slot[] = [];
  let bridgedAny = false;
  for (const [s, typed] of typedWords) {
    const alts: Alt[] = [];
    let via: Slot["via"] = null;
    if (ix.terms[s]?.length) {
      alts.push({ stems: [s], phrase: null, label: typed });
      via = "text";
    }
    const wordings = MODERN_BRIDGE[typed];
    if (wordings) {
      for (const w of wordings) {
        const st = canonTokens(w).map((t) => t.stem);
        if (st.length && st.every((x) => ix.terms[x]?.length)) alts.push({ stems: st, phrase: tokenize(w).length > 1 ? w : null, label: w });
      }
      if (via === null && alts.length) via = "wording";
      bridgedAny = true;
    }
    if (!alts.length) {
      const near = nearestTerm(s);
      if (near) {
        alts.push({ stems: [near], phrase: null, label: near });
        via = "spelling";
        bridgedAny = true;
      }
    }
    slots.push({ typed, alts, via });
  }
  if (!bridgedAny) return null;

  const N = ix.refs.length;
  const textOf = new Map<number, string>();
  const materialise = (id: number): VerseRecord | null => {
    const [b, c, v] = ix.refs[id].split(".");
    const bk = bookById(b);
    if (!bk) return null;
    const rec = versesFor({ book: bk, chapter: Number(c), verse: Number(v) })[0] ?? null;
    if (rec) textOf.set(id, rec.text);
    return rec;
  };

  // For each verse: which slots it meets, with which alternative, and an idf weight.
  const met = new Map<number, Map<number, Alt>>();
  const score = new Map<number, number>();
  slots.forEach((slot, si) => {
    for (const alt of slot.alts) {
      const lists = alt.stems.map((x) => ix.terms[x] ?? []);
      const df = Math.min(...lists.map((l) => l.length));
      const w = Math.log(1 + N / (df + 1));
      let ids = new Set(lists[0]);
      for (const l of lists.slice(1)) ids = new Set(l.filter((id) => ids.has(id)));
      const needle = alt.phrase ? canonPhrase(alt.phrase) : null;
      for (const id of ids) {
        if (book && !ix.refs[id].startsWith(book + ".")) continue;
        if (met.get(id)?.has(si)) continue;
        if (needle) {
          const text = textOf.get(id) ?? materialise(id)?.text;
          if (!text || !canonPhrase(text).includes(needle)) continue;
        }
        let m = met.get(id);
        if (!m) met.set(id, (m = new Map()));
        m.set(si, alt);
        score.set(id, (score.get(id) ?? 0) + w);
      }
    }
  });

  const live = slots.filter((s) => s.alts.length).length;
  let ids = [...met.keys()];
  const strict = ids.filter((id) => met.get(id)!.size === live);
  if (strict.length) ids = strict;
  const unmatched = slots.filter((s) => !s.alts.length).map((s) => s.typed);
  const mode: SearchResult["mode"] = strict.length && !unmatched.length ? "terms" : slots.length > 1 ? "idea" : "terms";

  const ranked = ids
    .map((id) => {
      const rec = materialise(id);
      if (!rec) return null;
      const stems = [...met.get(id)!.values()].flatMap((a) => a.stems);
      return { id, rec, span: minSpan(rec.text, stems) };
    })
    .filter((r): r is { id: number; rec: VerseRecord; span: number } => r !== null)
    // Rare words outrank common ones before closeness: "god shows no favoritism" must put
    // "God is no respecter of persons" above every verse that merely says "God shewed".
    .sort((a, b) => met.get(b.id)!.size - met.get(a.id)!.size || score.get(b.id)! - score.get(a.id)! || a.span - b.span || a.id - b.id);

  const hits: SearchHit[] = ranked.map(({ id, rec }) => ({
    ...rec,
    score: score.get(id)!,
    matched: [...met.get(id)!.keys()].map((si) => slots[si].typed),
  }));

  // Near spellings are index stems ("fauour" → "favour"); show them as the text prints them.
  const expanded: SearchResult["expanded"] = [];
  for (const s of slots) {
    if (s.via === "wording" || (s.via === "text" && s.alts.length > 1)) {
      expanded.push({ word: s.typed, as: s.alts.filter((a) => a.label !== s.typed).map((a) => a.label), via: "wording" });
    } else if (s.via === "spelling") {
      const stem = s.alts[0].stems[0];
      const first = ix.terms[stem]?.[0];
      const text = first !== undefined ? textOf.get(first) ?? materialise(first)?.text : undefined;
      const printed = text ? canonTokens(text).find((t) => t.stem === stem)?.surface : undefined;
      expanded.push({ word: s.typed, as: [printed ?? stem], via: "spelling" });
    }
  }

  return { query: q, mode, total: hits.length, hits: hits.slice(offset, offset + limit), words: slots.map((s) => s.typed), unmatched, expanded };
}

/**
 * The index term closest in spelling to a stem that occurs nowhere in the text. Short words are
 * never corrected (too many neighbours); one edit up to 7 letters, two from 8. Distance is the
 * smaller of the full spelling and the consonant skeleton, because most misspellings are vowels
 * (beleive/beleeue, shepard/shepheard). Ties go to the more frequent term. Every correction is
 * reported to the reader, never applied silently.
 */
let termList: string[] | null = null;
const skeleton = (s: string) => s[0] + s.slice(1).replace(/[aeiou]/g, "");
function nearestTerm(stem: string): string | null {
  if (stem.length < 4) return null;
  const max = stem.length >= 8 ? 2 : 1;
  const sk = skeleton(stem);
  const useSkeleton = sk.length >= 3;
  termList ??= Object.keys(idx().terms);
  let best: string | null = null;
  let bestD = max + 1;
  let bestN = 0;
  let bestP = 0;
  for (const t of termList) {
    if (Math.abs(t.length - stem.length) > max + 2 || t[0] !== stem[0]) continue;
    let d = Math.abs(t.length - stem.length) > max ? max + 1 : editDistance(stem, t, max);
    if (useSkeleton && d > 0) d = Math.min(d, editDistance(sk, skeleton(t), max));
    if (d > max) continue;
    // Among equally near terms, the one sharing the longest opening wins (shepard → shepheard,
    // not spread), then the more frequent.
    let p = 0;
    while (p < t.length && t[p] === stem[p]) p++;
    const n = idx().terms[t].length;
    if (d < bestD || (d === bestD && (p > bestP || (p === bestP && n > bestN)))) {
      best = t;
      bestD = d;
      bestP = p;
      bestN = n;
    }
  }
  return bestD <= max ? best : null;
}

/** Levenshtein with adjacent transposition, abandoning once every cell exceeds `max`. */
function editDistance(a: string, b: string, max: number): number {
  const prev2: number[] = new Array(b.length + 1).fill(0);
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
    prev2.splice(0, prev2.length, ...prev);
    prev = cur;
  }
  return prev[b.length];
}

/**
 * Every word the user typed is a common word the index skips ("his", "the", "unto"). Rather than
 * claim no verse carries them, read the text itself: 31,102 verses is a cheap scan. Verses are
 * returned in canonical order because frequency, not closeness, is the only honest ranking here.
 * Spelling is bridged both ways (his/hys, unto/vnto) through the same normaliser as the index.
 */
function scanCommon(q: string, phrase: string | null, limit: number, offset: number): SearchResult {
  const typed = [...new Set(tokenize(phrase ?? q))];
  // canon() on every token, common or not: "unto" and "vnto" must meet ("vnto" → "unto").
  const wanted = new Set(typed.map(canon));
  if (!wanted.size) return { query: q, mode: "common", total: 0, hits: [], words: [], unmatched: [], expanded: [] };
  const needle = " " + typed.map(canon).join(" ") + " ";
  const hits: SearchHit[] = [];
  for (const v of allVerses()) {
    const toks = tokenize(v.text).map(canon);
    if (phrase) {
      const hay = " " + toks.join(" ") + " ";
      if (!hay.includes(needle)) continue;
    } else {
      const have = new Set(toks);
      let all = true;
      for (const w of wanted) if (!have.has(w)) { all = false; break; }
      if (!all) continue;
    }
    hits.push({ ...v, score: 1, matched: typed });
  }
  return { query: q, mode: phrase ? "phrase" : "common", total: hits.length, hits: hits.slice(offset, offset + limit), words: typed, unmatched: [], expanded: [] };
}

/** Smallest window (in content tokens) containing every query stem present in the verse. */
function minSpan(text: string, stems: string[]): number {
  const want = new Set(stems);
  const seq = canonTokens(text).filter((t) => want.has(t.stem));
  const distinct = new Set(seq.map((t) => t.stem)).size;
  if (distinct <= 1) return 1;
  let best = Infinity;
  const counts = new Map<string, number>();
  let lo = 0;
  for (let hi = 0; hi < seq.length; hi++) {
    counts.set(seq[hi].stem, (counts.get(seq[hi].stem) ?? 0) + 1);
    while (counts.size === distinct) {
      best = Math.min(best, seq[hi].pos - seq[lo].pos + 1);
      const s = seq[lo].stem;
      counts.set(s, counts.get(s)! - 1);
      if (counts.get(s) === 0) counts.delete(s);
      lo++;
    }
  }
  return best;
}

/** Phrase comparison in canonical spelling so "the lord is my shepherd" matches "the LORD is my shepheard". */
function canonPhrase(text: string): string {
  return " " + tokenize(text).map((t) => (STOP.has(t) ? t : canon(t))).join(" ") + " ";
}
