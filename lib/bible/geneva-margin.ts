import "server-only";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ingestedBooks, type Annotation } from "./annotations";
import { geneva1560Chapter } from "./store";
import { parseRef } from "./refs";

export type MarginNote = {
  id: string;
  ref: string;
  display: string;
  href: string;
  letter: string;
  anchor: string | null;
  note: string;
  verse: string;
};

export type MarginSample = {
  notes: MarginNote[];
  totalNotes: number;
  coverage: string;
};

const DIR = join(process.cwd(), "data", "annotations", "geneva-notes");

/**
 * An even, deterministic spread of lettered marginal notes across everything transcribed so far,
 * each paired with the 1560 verse text it was printed against. Only notes whose verse is itself
 * transcribed are eligible; "Or,"/"Ebr." alternate readings and bare citations are left to the reader.
 */
export function marginSample(count = 12): MarginSample {
  const eligible: MarginNote[] = [];
  let totalNotes = 0;
  const covered: string[] = [];

  for (const bookId of ingestedBooks("geneva-notes")) {
    const p = join(DIR, `${bookId}.json`);
    if (!existsSync(p)) continue;
    const file = JSON.parse(readFileSync(p, "utf8")) as { annotations: Annotation[] };
    const chapters = new Set<number>();

    for (const a of file.annotations) {
      if (a.kind !== "note") continue;
      totalNotes++;
      const m = /^([a-z0-9]+)\.(\d+)\.(\d+)$/.exec(a.ref);
      if (!m) continue;
      const ch = Number(m[2]);
      const vs = Number(m[3]);
      chapters.add(ch);
      const letter = a.id.split(":").pop() ?? "";
      if (!/^[a-z]$/.test(letter)) continue;
      if (/^(Or|Ebr)[,.]/.test(a.text) || a.text.length < 48) continue;
      const verse = geneva1560Chapter(bookId, ch).get(vs);
      if (!verse) continue;
      const r = parseRef(a.ref);
      eligible.push({
        id: a.id,
        ref: a.ref,
        display: `${r.book.name} ${ch}:${vs}`,
        href: `/foundation/${bookId}/${ch}#v${vs}`,
        letter,
        anchor: a.anchor ?? null,
        note: a.text,
        verse,
      });
    }

    if (chapters.size) {
      const sorted = [...chapters].sort((x, y) => x - y);
      const name = parseRef(`${bookId}.${sorted[0]}`).book.name;
      covered.push(sorted.length > 1 ? `${name} ${sorted[0]}–${sorted[sorted.length - 1]}` : `${name} ${sorted[0]}`);
    }
  }

  const step = Math.max(1, eligible.length / count);
  const notes = Array.from({ length: Math.min(count, eligible.length) }, (_, i) => eligible[Math.floor(i * step)]);
  return { notes, totalNotes, coverage: covered.join(" · ") };
}
