import "server-only";
import { CANON } from "./canon";
import { allVerses } from "./store";
import { normalizeSpelling, STOP } from "./text-norm";

export interface WordSuggestion {
  /** The word as the 1611 text most often prints it. */
  word: string;
  /** Verses that carry it, in any of its printed spellings. */
  verses: number;
  /** The full query to run: everything typed before the last word, plus this word. */
  query: string;
}
export interface BookSuggestion {
  id: string;
  name: string;
  chapters: number;
}
export interface Suggestions {
  prefix: string;
  words: WordSuggestion[];
  books: BookSuggestion[];
}

interface Entry {
  display: string;
  forms: string[];
  folded: string[];
  verses: number;
}

/**
 * Every printed word of the 1611, grouped by folded spelling so "loue" and "love" are one entry.
 * Built once per server from the verse text itself (31,102 verses), so a suggestion is always a
 * word that is really there, never a guess.
 */
let lexicon: Entry[] | null = null;
function words(): Entry[] {
  if (lexicon) return lexicon;
  const groups = new Map<string, { forms: Map<string, number>; verses: number }>();
  for (const v of allVerses()) {
    const seen = new Set<string>();
    for (const raw of v.text.toLowerCase().replace(/[\u2019'\u00b6]/g, "").split(/[^a-z]+/)) {
      if (raw.length < 2) continue;
      const key = normalizeSpelling(raw);
      let g = groups.get(key);
      if (!g) groups.set(key, (g = { forms: new Map(), verses: 0 }));
      g.forms.set(raw, (g.forms.get(raw) ?? 0) + 1);
      if (!seen.has(key)) {
        seen.add(key);
        g.verses++;
      }
    }
  }
  lexicon = [...groups.values()]
    .map((g) => {
      const forms = [...g.forms.entries()].sort((a, b) => b[1] - a[1]).map(([f]) => f);
      return { display: forms[0], forms, folded: forms.map(normalizeSpelling), verses: g.verses };
    })
    .filter((e) => !e.forms.some((f) => STOP.has(f)))
    .sort((a, b) => b.verses - a.verses || a.display.localeCompare(b.display));
  return lexicon;
}

/**
 * Completions for the last word being typed. A word matches when any of its printed spellings
 * begins with the fragment, or, from three letters, when its folded spelling does, so a modern
 * fragment ("savi") still reaches the 1611 form ("sauiour"). Books whose name begins with the
 * whole query come first.
 */
export function suggest(query: string, limit = 8): Suggestions {
  const q = query.toLowerCase().replace(/[\u2019'\u201c\u201d"]/g, "").replace(/\s+/g, " ").trimStart();
  const m = /^(.*?)([a-z]+)$/.exec(q);
  if (!m) return { prefix: "", words: [], books: [] };
  const head = m[1];
  const prefix = m[2];
  const folded = prefix.length >= 3 ? normalizeSpelling(prefix) : null;

  const out: WordSuggestion[] = [];
  for (const e of words()) {
    const hit = e.forms.some((f) => f.startsWith(prefix)) || (folded !== null && e.folded.some((f) => f.startsWith(folded)));
    if (!hit) continue;
    out.push({ word: e.display, verses: e.verses, query: (head + e.display).trim() });
    if (out.length >= limit) break;
  }

  const whole = q.trim();
  const books =
    head.trim() === "" || /^[1-3]\s?$/.test(head.trim())
      ? CANON.filter((b) => b.name.toLowerCase().startsWith(whole) || b.aliases.some((a) => a.startsWith(whole.replace(/\s/g, ""))))
          .slice(0, 6)
          .map((b) => ({ id: b.id, name: b.name, chapters: b.chapters }))
      : [];

  return { prefix, words: out, books };
}
