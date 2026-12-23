import { suggest } from "@/lib/bible/suggest";
import { ok, SHORT_CACHE } from "@/lib/api/respond";

/**
 * GET /api/v1/suggest?q=...&limit=8
 * Completions for the last word typed: words really printed in the 1611 (as printed, by how many
 * verses carry them) and books whose name begins with the query.
 */
export function GET(req: Request) {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").slice(0, 200);
  const limit = Math.min(20, Math.max(1, Number(url.searchParams.get("limit") ?? 8) || 8));
  return ok(suggest(q, limit), { cache: SHORT_CACHE });
}
