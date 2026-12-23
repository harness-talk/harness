"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import useSWR from "swr";

interface Suggestions {
  prefix: string;
  words: { word: string; verses: number; query: string }[];
  books: { id: string; name: string; chapters: number }[];
}
type Option = { key: string; label: string; detail: string; href: string };

const fetcher = (url: string) => fetch(url).then((r) => (r.ok ? (r.json() as Promise<Suggestions>) : null));

export function SearchForm({ initial = "", compact = false }: { initial?: string; compact?: boolean }) {
  const router = useRouter();
  const listId = useId();
  const [q, setQ] = useState(initial);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [settled, setSettled] = useState("");

  // Wait for a pause in typing before asking, so each keystroke is not a request.
  useEffect(() => {
    const t = setTimeout(() => setSettled(q), 140);
    return () => clearTimeout(t);
  }, [q]);

  const wants = open && /[a-z]$/i.test(settled.trim()) && settled === q;
  const { data } = useSWR(wants ? `/api/v1/suggest?q=${encodeURIComponent(settled)}` : null, fetcher, { keepPreviousData: true });

  const options: Option[] = open && data
    ? [
        ...data.books.map((b) => ({
          key: `b-${b.id}`,
          label: b.name,
          detail: `book · ${b.chapters} ${b.chapters === 1 ? "chapter" : "chapters"}`,
          href: `/foundation/${b.id}/1`,
        })),
        ...data.words.map((w) => ({
          key: `w-${w.word}`,
          label: w.query,
          detail: `${w.verses.toLocaleString("en-US")} ${w.verses === 1 ? "verse" : "verses"}`,
          href: `/search?q=${encodeURIComponent(w.query)}`,
        })),
      ]
    : [];
  const showList = open && q.trim().length > 0 && options.length > 0;

  function navigate(href: string) {
    setOpen(false);
    setActive(-1);
    router.push(href);
  }

  function go() {
    if (showList && active >= 0 && options[active]) return navigate(options[active].href);
    const v = q.trim();
    if (!v) return;
    navigate(`/search?q=${encodeURIComponent(v)}`);
  }

  return (
    <div className="relative">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          go();
        }}
        className={`flex items-stretch border border-rule bg-surface-raised focus-within:border-gilt ${compact ? "" : "text-lg"}`}
      >
        <label htmlFor={`${listId}-q`} className="sr-only">
          Search the King James Bible
        </label>
        <input
          id={`${listId}-q`}
          name="q"
          type="search"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.nativeEvent.isComposing || e.keyCode === 229)) {
              e.preventDefault();
              return;
            }
            if (!showList) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((i) => (i + 1) % options.length);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((i) => (i <= 0 ? options.length - 1 : i - 1));
            } else if (e.key === "Escape") {
              setOpen(false);
              setActive(-1);
            }
          }}
          placeholder="Who is God’s friend?"
          autoComplete="off"
          spellCheck={false}
          className={`min-w-0 flex-1 bg-transparent font-serif placeholder:text-foreground/40 focus:outline-none ${compact ? "px-3 py-2 text-base" : "px-4 py-3"}`}
        />
        <button
          type="submit"
          className={`border-l border-rule font-display uppercase tracking-[0.16em] text-gilt hover:bg-muted hover:text-rubric ${compact ? "px-3 text-[0.62rem]" : "px-5 text-[0.7rem]"}`}
        >
          Seek
        </button>
      </form>

      {showList ? (
        <ul
          id={listId}
          role="listbox"
          aria-label="Suggestions from the text"
          className="absolute inset-x-0 top-full z-30 flex flex-col border border-t-0 border-rule bg-surface-raised py-1 text-left shadow-lg"
        >
          {options.map((o, i) => (
            <li
              key={o.key}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              // mousedown so the pick lands before the input's blur closes the list
              onMouseDown={(e) => {
                e.preventDefault();
                navigate(o.href);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-baseline justify-between gap-4 px-4 py-2 ${i === active ? "bg-muted text-rubric" : ""}`}
            >
              <span className={`truncate font-serif ${compact ? "text-sm" : "text-base"}`}>{o.label}</span>
              <span className="shrink-0 font-mono text-xs text-foreground/50">{o.detail}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
