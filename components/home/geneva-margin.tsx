"use client";

import Link from "next/link";
import { useState } from "react";
import type { MarginNote } from "@/lib/bible/geneva-margin";

function MarkedVerse({ verse, anchor, letter }: { verse: string; anchor: string | null; letter: string }) {
  const at = anchor ? verse.toLowerCase().indexOf(anchor.toLowerCase()) : -1;
  if (!anchor || at < 0) return <>{verse}</>;
  return (
    <>
      {verse.slice(0, at)}
      <sup className="not-italic font-mono text-[0.6em] text-rubric">{letter}</sup>
      <span className="underline decoration-rubric/70 decoration-1 underline-offset-[5px]">{verse.slice(at, at + anchor.length)}</span>
      {verse.slice(at + anchor.length)}
    </>
  );
}

export function GenevaMargin({ notes, totalNotes, coverage }: { notes: MarginNote[]; totalNotes: number; coverage: string }) {
  const [i, setI] = useState(0);
  if (!notes.length) return null;
  const n = notes[i];
  const chapterHref = n.href.split("#")[0];

  return (
    <section aria-labelledby="margin" className="mx-auto w-full max-w-5xl px-5 pb-16 md:px-8">
      <div className="mb-8 flex flex-col items-center gap-3 text-center">
        <h2 id="margin" className="running-head">
          From the 1560 margin
        </h2>
        <p className="max-w-xl text-foreground/70 text-pretty">
          The Geneva Bible&apos;s own notes, transcribed by hand from the first edition and set beside the verse they were printed
          against.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-px border-y border-rule bg-rule md:grid-cols-[1fr_17rem]">
        <figure aria-live="polite" className="flex flex-col gap-4 bg-background px-1 py-8 md:px-10 md:py-10">
          <blockquote className="font-serif text-xl leading-relaxed italic text-foreground/90 text-pretty md:text-2xl">
            <MarkedVerse verse={n.verse} anchor={n.anchor} letter={n.letter} />
          </blockquote>
          <figcaption className="flex flex-wrap items-baseline gap-x-3 font-mono text-xs text-foreground/55">
            <Link href={n.href} className="text-rubric underline underline-offset-[3px]">
              {n.display}
            </Link>
            <span>Geneva 1560</span>
          </figcaption>
        </figure>

        <aside aria-label="Marginal note" className="flex gap-3 bg-background px-1 py-8 md:border-l md:border-rule md:px-6 md:py-10">
          <span className="font-mono text-sm leading-relaxed text-rubric" aria-hidden>
            {n.letter}
          </span>
          <p className="text-[0.95rem] leading-relaxed text-foreground/80 text-pretty">
            <span className="sr-only">Note {n.letter}: </span>
            {n.note}
          </p>
        </aside>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setI((x) => (x + 1) % notes.length)}
            className="border border-gilt px-5 py-2.5 font-display text-[0.7rem] uppercase tracking-[0.18em] text-gilt transition-colors hover:bg-gilt hover:text-background"
          >
            Another note
          </button>
          <span className="font-mono text-xs text-foreground/50">
            {i + 1} of {notes.length}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <Link href={chapterHref} className="running-head border-b border-transparent py-1 hover:border-gilt hover:text-foreground">
            The whole chapter, margin and all →
          </Link>
          <Link href="/geneva-notes" className="running-head border-b border-transparent py-1 hover:border-gilt hover:text-foreground">
            Who wrote the notes →
          </Link>
        </div>
      </div>

      <p className="mt-5 font-mono text-xs text-foreground/45">
        {totalNotes.toLocaleString("en-US")} notes transcribed so far · {coverage} · more each chapter
      </p>
    </section>
  );
}
