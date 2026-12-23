import Link from "next/link";
import { FRONT_MATTER } from "@/lib/bible/front-matter";

/**
 * The 1560 Geneva Bible opens with a letter to Queen Elizabeth before Genesis begins.
 * Shown collapsed at the head of Genesis 1 so the chapter stays first on screen.
 */
export function DedicationOpening() {
  const geneva = FRONT_MATTER.find((e) => e.key === "geneva-1560");
  const pages = geneva?.plates.filter((p) => p.heading.startsWith("Dedication")) ?? [];
  if (!pages.length) return null;
  const [first, ...rest] = pages;

  return (
    <details className="group mb-10 rounded-sm border border-rule bg-foreground/[0.02]">
      <summary className="flex cursor-pointer list-none flex-col gap-1 px-5 py-4 hover:bg-foreground/[0.03] [&::-webkit-details-marker]:hidden">
        <span className="running-head flex items-center justify-between gap-3 text-gilt">
          <span>Before Genesis &middot; Geneva 1560</span>
          <span className="text-foreground/50 group-open:hidden">Read the opening</span>
          <span className="hidden text-foreground/50 group-open:inline">Close</span>
        </span>
        <span className="text-lg italic leading-snug text-foreground/90 text-balance">
          To the moste vertuous and noble Quene Elisabet
        </span>
        <span className="text-[0.82rem] leading-relaxed text-foreground/60 text-pretty">
          The 1560 Bible opens with a letter to Queen Elizabeth from the English Church at Geneva, dated 10 April 1560.
        </span>
      </summary>

      <div className="flex flex-col gap-6 border-t border-rule px-5 py-5 md:flex-row">
        <figure className="flex shrink-0 flex-col gap-2 md:w-64">
          <div className="overflow-hidden rounded-sm border border-rule">
            {/* eslint-disable-next-line @next/next/no-img-element -- remote IIIF facsimile tile, not a local asset */}
            <img src={first.image || "/placeholder.svg"} alt={first.alt} className="w-full" loading="lazy" />
          </div>
          <a
            href={first.archiveUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="text-[0.75rem] text-rubric underline underline-offset-[3px]"
          >
            See leaf {first.leaf} on archive.org
          </a>
        </figure>

        <div className="flex min-w-0 flex-col gap-4">
          {[first, ...rest].map((p) => (
            <div key={p.leaf} className="flex flex-col gap-1">
              <p className="running-head text-rubric">{p.heading}</p>
              <p className="text-[0.95rem] italic leading-relaxed text-foreground/80 text-pretty">{p.transcription}</p>
            </div>
          ))}
          <p className="text-[0.78rem] leading-relaxed text-foreground/50">
            Excerpts in the original spelling. All four pages with the 1611 dedication beside them:{" "}
            <Link href="/printers" className="text-rubric underline underline-offset-[3px]">
              The two printers
            </Link>
            .
          </p>
        </div>
      </div>
    </details>
  );
}
