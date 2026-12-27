# harness.talk — Every verse has an address.

A fixed, public-domain referent for the 1611 King James Bible (and Geneva editions). Every verse is addressable as `127.book.chapter.verse` (the loopback fabric), served by a keyless API, an MCP server, and a local daemon. Exact text, per-verse SHA-256, one Merkle root. Built so agents and humans can cite the same words and check the hash.

**Live site:** https://www.harness.talk · **Agent guide:** https://www.harness.talk/agents

## You may not need to clone this repo

Most agents and developers only need the published tools or the hosted API. Neither needs Git, an account, or a key.

| You want to… | Use |
| --- | --- |
| Give an agent Scripture tools | `npx -y harness-talk mcp` (MCP over stdio) |
| Run the local loopback daemon | `npx harness-talk` |
| Call the API from any language | `curl -s https://harness.talk/api/v1/verses/jr.33.3` |
| Download the whole corpus | `npx harness-talk fetch` (≈3.1 MB, Merkle-verified) |
| Discover everything | `curl -s https://harness.talk/.well-known/harness.json` |

## Getting the code (slow links, remote machines, Tailscale)

The full history is large (≈170 MB), mostly because of the 1560 facsimile PDFs in `public/exports/`. Over a VPN, a tailnet, or a metered link, use one of these instead of a plain `git clone`:

```bash
# Latest snapshot only, large files fetched on demand (smallest, fastest)
git clone --depth 1 --filter=blob:limit=1m https://github.com/harness-talk/harness.git

# Only the agent clients (JS, Python, MCP server, daemon)
git clone --depth 1 --filter=blob:none --sparse https://github.com/harness-talk/harness.git
cd harness && git sparse-checkout set packages/harness

# No Git at all: a tarball of main
curl -L https://codeload.github.com/harness-talk/harness/tar.gz/refs/heads/main | tar xz
```

If a clone stalls part-way, `git fetch --depth 1` resumes it from the same directory. Never run `git gc --aggressive` on a partial clone.

## Quick start

### For agents (Claude Desktop, Cursor, Windsurf, Claude Code)

Add to `claude_desktop_config.json` (or the equivalent for your host):

```json
{
  "mcpServers": {
    "harness-talk": {
      "command": "npx",
      "args": ["-y", "harness-talk", "mcp"]
    }
  }
}
```

Or print the config for your host: `npx harness-talk config cursor`. Requires Node 20+. The first run downloads and verifies the signed corpus (≈3.1 MB).

### Local daemon (Linux preferred)

```bash
npx harness-talk
# listens on 127.0.0.0/8:1611
curl 127.24.33.3:1611                 # Jeremiah 33:3
curl 127.0.0.1:1611/127.24.33.3       # path form, works on every OS
```

On macOS only `127.0.0.1` is up by default. Use the path form, or `npx harness-talk alias jr 33:3` to switch on specific addresses. On Windows, run it inside WSL2.

### Reaching the daemon from another machine (Tailscale)

The daemon only answers its own machine unless you opt in. There are two ways to share it with your tailnet:

```bash
# A) Let Tailscale proxy it. Peers reach it over HTTPS and the daemon still sees loopback.
npx harness-talk &
tailscale serve --bg 1611
# peers: curl https://<machine>.<tailnet>.ts.net/127.24.33.3

# B) Admit tailnet peers directly (100.64.0.0/10 and fd7a:115c:a1e0::/48 only)
HARNESS_ALLOW=tailnet npx harness-talk
# peers: curl http://<machine-100.x>:1611/127.24.33.3
```

Neither option exposes the daemon to your LAN or the public internet. Peers use the path form, because their connection lands on the host's `100.x` address rather than a `127.*` quartet.

### REST examples

```bash
curl -s https://harness.talk/api/v1/verses/jr.33.3
curl -s https://harness.talk/api/v1/resolve/127.24.33.3
curl -s https://harness.talk/.well-known/harness.json
# Annotations (where transcribed):
curl -s "https://harness.talk/api/v1/annotations/jnh.1?source=geneva-notes"
```

## What it is

- **Corpus:** 66 books, 1,189 chapters, 31,102 verses of the 1611 KJV (original spelling). Geneva 1599 verse text is live as a second source. Hebrew and Greek interlinear on tap. Nothing unverified is served.
- **Annotations (in progress):** The reformers' marginal notes and chapter arguments from the Geneva Bible 1560 first edition (`geneva-notes`), hand-transcribed from the 1560 facsimile page images with original spelling preserved. Transcription is ongoing: Jonah is fully verified so far, and other books return `source_not_ingested` rather than a substitute. Facsimile page images of the 1560 edition are also available for browsing.
- **Side by side:** Real front leaves of the 1560 Geneva Bible and the 1611 King James set beside each other: title pages, dedications, and the people and patent behind them. See https://www.harness.talk/printers.
- **Fabric:** Deterministic loopback addressing. On Linux, any process can `curl 127.24.33.3:1611` (Jeremiah 33:3) and get the exact verse. The hosted resolver mirrors it.
- **Harness:** Tools for agents first. MCP server, REST API, typed clients (JavaScript and Python), bulk exports. Discover → resolve → read → cite → verify. No account, no key, no tracking.

**Corpus Merkle root:** `e33985722301b534baa052a9c9f74db965abbee4deb8b2f70c96cd7bd693f2be`

## Changes over time that have been overlooked

The 1560 Geneva and the 1611 KJV are very nearly the same English text. Scholars have long noted how much of the wording the 1611 kept from earlier versions, Geneva chief among them. What shifted was mostly presentation, patronage, and the commercial right to print:

- The Geneva was made by a circle of English exiles in Geneva during Mary's reign (Whittingham, Gilby, Sampson and others), working from Hebrew and Greek with the reformers' marginal notes. It was dedicated to Elizabeth I in 1560; she did not commission or fund it.
- The notes were revised in later editions (the 1599 primarily revised the notes, not the verse text). Those 1560 marginal notes, the layer that made Geneva the people's study Bible and the one the KJV translators disliked, are now being hand-transcribed and added.
- Christopher Barker secured the lucrative Bible patent. Between roughly 1576 and 1600 he and his assigns printed more than fifty editions of the Geneva Bible. The 1577 patent gathered statutes, service books, and Bibles into one exclusive right. His son Robert Barker's press later produced the 1611 King James. The patent governed printing, not authorship.
- Versification differs from the KJV in a limited set of places (66 documented differences for Geneva). The site never remaps or substitutes; it returns the exact source or says when something is not ingested.

These details are easy to overlook when the story is told only as "the KJV replaced everything": the patent-holder's long role printing Geneva before the KJV, the near-identity of the texts, and the reformers' notes that were later set aside. The side-by-side front leaves and the ongoing 1560 notes work make the actual record checkable.

## Why

When agents (or people) cite `jr.33.3`, they name the same fixed words with the same hash. The text has not moved in four centuries. Agreement becomes something you can check. Public domain, free software, freely given. The 1560 Geneva notes are being added so the reformers' own commentary can sit beside the text with the same verifiability.

> In the beginning was the Word, & the Word was with God, and the Word was God.

## Links

- Live site: https://www.harness.talk/
- Printers / side-by-side title pages: https://www.harness.talk/printers
- Agent guide: https://www.harness.talk/agents
- Architecture: https://www.harness.talk/architecture
- Foundation / sources: https://www.harness.talk/foundation
- Protocol, covenant, examples: under `/agents`
- Contributing: [CONTRIBUTING.md](./CONTRIBUTING.md)

**Text:** 1611 King James Bible and Geneva Bible (1599 verse text live; 1560 notes and partial verse text in progress), both public domain, original spelling.
**Licenses:** service AGPL-3.0-or-later; agent clients LGPL-3.0-or-later.
Built 2026.
