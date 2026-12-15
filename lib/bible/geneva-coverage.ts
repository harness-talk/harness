import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { CANON } from "./canon";

const DATA = join(process.cwd(), "data");

export type GenevaChapterCoverage = {
  chapter: number;
  /** Verses of 1560 text transcribed for this chapter. */
  textVerses: number;
  /** Marginal notes transcribed for this chapter (excludes the chapter argument). */
  notes: number;
  /** Whether the chapter's printed argument (summary) is transcribed. */
  argument: boolean;
};

export type GenevaBookCoverage = {
  id: string;
  name: string;
  chapters: number;
  covered: GenevaChapterCoverage[];
};

type TextFile = { chapters: { n: number; verses: unknown[] }[] };
type NotesFile = { annotations: { kind: string; ref: string }[] };

function readJson<T>(path: string): T | null {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return null;
  }
}

let cache: GenevaBookCoverage[] | null = null;

/**
 * Which chapters of the 1560 Geneva have hand-transcribed verse text and/or notes, read from
 * the data files themselves so the index can never claim more than is actually served.
 */
export function genevaCoverage(): GenevaBookCoverage[] {
  if (cache && process.env.NODE_ENV === "production") return cache;

  const textBooks = new Set(
    readdirSync(join(DATA, "geneva-1560"))
      .filter((f) => f.endsWith(".json") && !f.startsWith("_"))
      .map((f) => f.replace(/\.json$/, "")),
  );
  const manifest = readJson<{ books: string[] }>(join(DATA, "annotations", "geneva-notes", "manifest.json"));
  const noteBooks = new Set(manifest?.books ?? []);

  const out: GenevaBookCoverage[] = [];
  for (const book of CANON) {
    if (!textBooks.has(book.id) && !noteBooks.has(book.id)) continue;
    const byChapter = new Map<number, GenevaChapterCoverage>();
    const get = (n: number) => {
      let c = byChapter.get(n);
      if (!c) {
        c = { chapter: n, textVerses: 0, notes: 0, argument: false };
        byChapter.set(n, c);
      }
      return c;
    };

    const text = textBooks.has(book.id) ? readJson<TextFile>(join(DATA, "geneva-1560", `${book.id}.json`)) : null;
    for (const ch of text?.chapters ?? []) if (ch.verses.length) get(ch.n).textVerses = ch.verses.length;

    const notes = noteBooks.has(book.id) ? readJson<NotesFile>(join(DATA, "annotations", "geneva-notes", `${book.id}.json`)) : null;
    for (const a of notes?.annotations ?? []) {
      const n = Number(a.ref.split(".")[1]);
      if (!Number.isInteger(n)) continue;
      if (a.kind === "argument") get(n).argument = true;
      else if (a.kind === "note") get(n).notes += 1;
    }

    out.push({
      id: book.id,
      name: book.name,
      chapters: book.chapters,
      covered: [...byChapter.values()].sort((a, b) => a.chapter - b.chapter),
    });
  }
  cache = out;
  return out;
}
