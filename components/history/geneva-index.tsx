import Link from "next/link";
import type { GenevaBookCoverage, GenevaChapterCoverage } from "@/lib/bible/geneva-coverage";

function chapterHref(bookId: string, c: GenevaChapterCoverage) {
  const layers = [c.textVerses ? "geneva-1560" : null, c.notes ? "geneva-notes" : null].filter(Boolean);
  return `/foundation/${bookId}/${c.chapter}${layers.length ? `?show=${layers.join(",")}` : ""}`;
}

function describe(name: string, c: GenevaChapterCoverage) {
  const parts = [
    c.textVerses ? `1560 text, ${c.textVerses} verses` : null,
    c.notes ? `${c.notes} notes` : null,
    !c.notes && c.argument ? "chapter argument" : null,
  ].filter(Boolean);
  return `${name} ${c.chapter}: ${parts.join(", ")}`;
}

/**
 * Contents for the hand-transcribed 1560 Geneva: every chapter that has text or notes,
 * one tap away, opening the reader with those layers already switched on.
 */
export function GenevaIndex({ books }: { books: GenevaBookCoverage[] }) {
  return (
    <div className="not-prose flex flex-col gap-8">
      <ul className="m-0 flex list-none flex-wrap items-center gap-x-5 gap-y-2 p-0 text-[0.8rem] text-foreground/65 [&>li]:m-0 [&>li]:p-0 [&>li]:before:content-none" aria-label="Key">
        <li className="flex items-center gap-2">
          <span aria-hidden className="h-2 w-2 bg-gilt" /> 1560 text
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden className="h-2 w-2 rounded-full bg-rubric" /> marginal notes
        </li>
      </ul>

      {books.map((b) => {
        const withText = b.covered.filter((c) => c.textVerses).length;
        const withNotes = b.covered.filter((c) => c.notes || c.argument).length;
        return (
          <section key={b.id} aria-labelledby={`gv-${b.id}`} className="flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-rule pb-2">
              <h3 id={`gv-${b.id}`} className="font-display text-xl font-medium">
                {b.name}
              </h3>
              <p className="running-head normal-case tracking-normal text-foreground/55">
                Text {withText} of {b.chapters} chapters · Notes {withNotes} of {b.chapters}
              </p>
            </div>
            <ol className="m-0 grid list-none grid-cols-6 gap-1.5 p-0 sm:grid-cols-10 [&>li]:m-0 [&>li]:p-0 [&>li]:before:content-none">
              {b.covered.map((c) => (
                <li key={c.chapter}>
                  <Link
                    href={chapterHref(b.id, c)}
                    aria-label={describe(b.name, c)}
                    title={describe(b.name, c)}
                    className="flex min-h-11 flex-col items-center justify-center gap-1 border border-rule text-sm tabular-nums text-foreground/85 transition-colors hover:border-gilt hover:text-foreground focus-visible:border-gilt"
                  >
                    <span>{c.chapter}</span>
                    <span aria-hidden className="flex h-1.5 items-center gap-1">
                      {c.textVerses ? <span className="h-1.5 w-1.5 bg-gilt" /> : null}
                      {c.notes || c.argument ? <span className="h-1.5 w-1.5 rounded-full bg-rubric" /> : null}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        );
      })}
    </div>
  );
}
