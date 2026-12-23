const COLLAPSE_AFTER = 60;

function VerseLinks({ verses }: { verses: number[] }) {
  return (
    <ol className="flex flex-wrap gap-1">
      {verses.map((n) => (
        <li key={n}>
          <a
            href={`#v${n}`}
            className="flex h-7 min-w-7 items-center justify-center rounded-sm px-1.5 font-mono text-xs tabular-nums text-foreground/55 transition-colors hover:bg-rubric/10 hover:text-rubric focus-visible:outline focus-visible:outline-2 focus-visible:outline-rubric"
            aria-label={`Verse ${n}`}
          >
            {n}
          </a>
        </li>
      ))}
    </ol>
  );
}

export function VerseJump({ verses }: { verses: number[] }) {
  if (verses.length < 2) return null;

  if (verses.length > COLLAPSE_AFTER) {
    return (
      <details className="group mt-6 border-y border-rule py-2">
        <summary className="running-head cursor-pointer list-none text-foreground/50 hover:text-rubric">
          <span className="group-open:hidden">Jump to verse · 1–{verses[verses.length - 1]}</span>
          <span className="hidden group-open:inline">Hide verse numbers</span>
        </summary>
        <nav aria-label="Jump to verse" className="mt-2">
          <VerseLinks verses={verses} />
        </nav>
      </details>
    );
  }

  return (
    <nav aria-label="Jump to verse" className="mt-6 flex flex-col gap-1.5 border-y border-rule py-2">
      <span className="running-head text-foreground/40">Jump to verse</span>
      <VerseLinks verses={verses} />
    </nav>
  );
}
