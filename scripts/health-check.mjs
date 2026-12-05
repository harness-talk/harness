#!/usr/bin/env node
// Smoke test a deployed harness.talk: the pages people land on, the files agents
// discover us through, the API answers (and caches) correctly, and the live corpus
// root is the committed one.
//
//   node scripts/health-check.mjs                      # https://harness.talk
//   node scripts/health-check.mjs https://preview.url  # any deployment
//
// Set VERCEL_AUTOMATION_BYPASS_SECRET to check protected preview deployments.

import { readFileSync } from "node:fs";

const base = (process.argv[2] || process.env.HARNESS_URL || "https://harness.talk").replace(/\/$/, "");
const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
const committedRoot = JSON.parse(readFileSync(new URL("../data/corpus.json", import.meta.url), "utf8")).merkleRoot;

const headers = { "user-agent": "harness-health-check" };
if (bypass) headers["x-vercel-protection-bypass"] = bypass;

const edgeCached = (r) => {
  const v = r.headers.get("cdn-cache-control") || r.headers.get("vercel-cdn-cache-control") || r.headers.get("cache-control") || "";
  return /s-maxage|max-age=[1-9]|immutable/.test(v) ? true : `not edge-cacheable (${v || "no cache headers"})`;
};

const checks = [
  { path: "/", status: 200, type: "text/html" },
  { path: "/agents", status: 200, type: "text/html" },
  { path: "/agents/handbook", status: 200, type: "text/html" },
  { path: "/robots.txt", status: 200, test: async (r) => /Sitemap:/i.test(await r.text()) || "no Sitemap line" },
  {
    path: "/sitemap.xml",
    status: 200,
    test: async (r) => {
      const n = ((await r.text()).match(/<loc>/g) || []).length;
      return n > 1000 || `only ${n} URLs`;
    },
  },
  { path: "/llms.txt", status: 200, type: "text/plain" },
  { path: "/agents/tools.json", status: 200, type: "application/json" },
  { path: "/openapi.json", status: 200, type: "application/json" },
  {
    path: "/.well-known/harness.json",
    status: 200,
    test: async (r) => {
      const wk = await r.json();
      const live = wk?.corpus?.merkleRoot ?? wk?.merkleRoot;
      return live === committedRoot || `live root ${live} != committed ${committedRoot}`;
    },
  },
  { path: "/api/v1/books", status: 200, type: "application/json" },
  { path: "/api/v1/verses/JHN.3.16", status: 200, type: "json", test: edgeCached },
  { path: "/api/v1/chapters/GEN.1", status: 200, type: "json", test: edgeCached },
  { path: "/api/v1/resolve/127.43.3.16", status: 200, type: "json", test: edgeCached },
  { path: "/api/v1/annotations/GEN.1.1", status: 200, type: "json", test: edgeCached },
  { path: "/api/v1/annotations/GEN.1.1?source=textus-receptus", status: 501, type: "json", test: edgeCached },
  { path: "/api/v1/verses/NOPE.99.99", status: [400, 404], type: "json" },
];

// Protected previews answer every path with Vercel's login page, which would read as
// 15 broken endpoints. Detect that wall first and report it as what it is.
async function behindVercelLogin() {
  const r = await fetch(base + "/api/v1/books", { headers, redirect: "manual", signal: AbortSignal.timeout(20_000) });
  if (r.ok && (r.headers.get("content-type") || "").includes("json")) return false;
  const location = r.headers.get("location") || "";
  const body = r.status >= 300 && r.status < 400 && !location ? "" : await r.text().catch(() => "");
  return [401, 403].includes(r.status) || /vercel\.com\/(sso|login)/.test(location) || /Vercel Authentication/i.test(body);
}

if (await behindVercelLogin()) {
  if (bypass) {
    console.log(`${base} is behind Vercel Deployment Protection and rejected VERCEL_AUTOMATION_BYPASS_SECRET.`);
    if (process.env.GITHUB_ACTIONS) console.log("::error title=Health check::Protection bypass secret was rejected - regenerate it in Vercel and update the repo secret");
    process.exit(1);
  }
  const msg = `Skipped: ${base} is behind Vercel Deployment Protection. Add the VERCEL_AUTOMATION_BYPASS_SECRET repo secret to check previews.`;
  console.log(msg);
  if (process.env.GITHUB_ACTIONS) console.log(`::warning title=Health check skipped::${msg}`);
  process.exit(0);
}

let failed = 0;
console.log(`Health check: ${base}\n`);

for (const c of checks) {
  const started = performance.now();
  let problem = "";
  try {
    const r = await fetch(base + c.path, { headers, redirect: "follow", signal: AbortSignal.timeout(20_000) });
    const ms = Math.round(performance.now() - started);
    const want = [].concat(c.status);
    if (!want.includes(r.status)) problem = `HTTP ${r.status}, expected ${want.join(" or ")}`;
    else if (c.type && !(r.headers.get("content-type") || "").includes(c.type)) problem = `content-type ${r.headers.get("content-type")}`;
    else if (c.test) {
      const result = await c.test(r);
      if (result !== true) problem = result;
    }
    if (!problem && ms > 8000) problem = `slow: ${ms} ms`;
    console.log(`${problem ? "FAIL" : "ok  "}  ${String(ms).padStart(5)} ms  ${c.path}${problem ? `  - ${problem}` : ""}`);
  } catch (err) {
    problem = err.name === "TimeoutError" ? "timed out after 20 s" : err.message;
    console.log(`FAIL      -     ${c.path}  - ${problem}`);
  }
  if (problem) {
    failed++;
    if (process.env.GITHUB_ACTIONS) console.log(`::error title=Health check ${c.path}::${problem}`);
  }
}

console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
process.exit(failed ? 1 : 0);
