import Link from "next/link";
import { bookById } from "@/lib/bible/canon";

const toHref = (ref: string) => `/foundation/${ref.replace(".", "/")}`;

function label(ref: string | null) {
  if (!ref) return null;
  const [id, ch] = ref.split(".");
  const b = bookById(id);
  return b ? `${b.name} ${ch}` : ref;
}

export function ChapterBar({
  prev,
  next,
  bookId,
  bookName,
  chapter,
  chapters,
}: {
  prev: string | null;
  next: string | null;
  bookId: string;
  bookName: string;
  chapter: number;
  chapters: number;
}) {
  const prevLabel = label(prev);
  const nextLabel = label(next);
  return (
    <nav aria-label="Chapters" className="mt-4 border-b border-rule pb-4">
      <div className="flex items-center justify-between gap-3 text-sm">
        {prev ? (
          <Link
            href={toHref(prev)}
            rel="prev"
            aria-label={`Previous: ${prevLabel}`}
            className="flex min-h-11 min-w-11 items-center gap-1.5 text-foreground/75 hover:text-rubric"
          >
            <span aria-hidden>←</span>
            <span className="hidden sm:inline">{prevLabel}</span>
          </Link>
        ) : (
          <span className="min-w-11" />
        )}

        <details className="group relative">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 border border-rule px-4 font-mono text-xs uppercase tracking-widest text-foreground/80 hover:border-rubric hover:text-rubric [&::-webkit-details-marker]:hidden">
            {bookName} {chapter} <span className="text-foreground/45">of {chapters}</span>
            <span aria-hidden className="transition-transform group-open:rotate-180">
              ▾
            </span>
          </summary>
          <div className="absolute left-1/2 z-30 mt-2 w-[min(20rem,calc(100vw-2.5rem))] -translate-x-1/2 border border-rule bg-background p-3 shadow-xl">
            <p className="running-head mb-2 text-foreground/50">Choose a chapter</p>
            <ol className="grid max-h-72 grid-cols-6 gap-1 overflow-y-auto">
              {Array.from({ length: chapters }, (_, i) => i + 1).map((c) => (
                <li key={c}>
                  <Link
                    href={`/foundation/${bookId}/${c}`}
                    aria-current={c === chapter ? "page" : undefined}
                    className={`flex h-10 items-center justify-center font-mono text-sm hover:bg-rubric/15 hover:text-rubric ${
                      c === chapter ? "bg-rubric/20 text-rubric" : "text-foreground/80"
                    }`}
                  >
                    {c}
                  </Link>
                </li>
              ))}
            </ol>
            <Link
              href="/foundation"
              className="mt-3 block border-t border-rule pt-3 text-center text-sm text-foreground/70 hover:text-rubric"
            >
              All 66 books →
            </Link>
          </div>
        </details>

        {next ? (
          <Link
            href={toHref(next)}
            rel="next"
            aria-label={`Next: ${nextLabel}`}
            className="flex min-h-11 min-w-11 items-center justify-end gap-1.5 text-foreground/75 hover:text-rubric"
          >
            <span className="hidden sm:inline">{nextLabel}</span>
            <span aria-hidden>→</span>
          </Link>
        ) : (
          <span className="min-w-11" />
        )}
      </div>
    </nav>
  );
}
