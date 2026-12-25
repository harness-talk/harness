# Where harness.talk is listed — and the words to use

Ready-to-paste copy for agent and MCP directories. Not shipped in the npm package.

## Order of operations

1. **npm** — from `packages/harness`: `npm run release` (checks, bumps, publishes `harness-talk`). Every directory below points at this package, so it goes first.
2. **PyPI** — from `packages/harness/python`: `python -m build && twine upload dist/*`. The name is `harnesstalk` (`harness-talk` is taken by an unrelated project); the import is still `harness_talk`.
3. **Official MCP Registry** — from `packages/harness`: `mcp-publisher login github` (as a member of the `harness-talk` GitHub org), then `mcp-publisher publish`. It reads `server.json` and checks that the published npm package carries `"mcpName": "io.github.harness-talk/harness-talk"` — already set in `package.json`. Bump `version` in both files together.
4. **Directories** — submit the copy below. Many (PulseMCP, Glama and others) also pick entries up from the official registry on their own.

## Names

- Name: **harness.talk**
- Tagline: **The King James Bible, addressed for machines.**
- npm: `harness-talk` · PyPI: `harnesstalk` · MCP: `io.github.harness-talk/harness-talk`
- Site: https://harness.talk · Agents: https://harness.talk/agents · Source: https://github.com/harness-talk/harness
- Licence: text public domain; service AGPL-3.0-or-later; clients LGPL-3.0-or-later
- Categories: Reference, Knowledge, Religion & Scripture, Search

## Short description (≤100 characters)

> Exact 1611 KJV verses with hashes you can verify. Search, passages, Hebrew/Greek. No key.

## One paragraph

> harness.talk gives agents the King James Bible as shared, verifiable ground. Every verse comes back exactly as printed in the 1611 first edition, with its address and a sha256 your agent can recompute, so quotations can be checked instead of trusted. Search by meaning or modern spelling, read whole passages, see the Hebrew and Greek beneath any verse, and compare the 1599 Geneva Bible. No account, no key, no tracking.

## Tools

| Tool | What it does |
| --- | --- |
| `getVerse` | One verse, exact text, source and hash |
| `getPassage` | A chapter or verse range |
| `search` | Concordance search; modern spellings find 1611 wording |
| `getWords` | Hebrew (WLC) and Greek (SBLGNT) words for a verse |
| `getAnnotations` | Marginal notes, only where the transcription is verified |
| `resolveQuartet` | `127.book.chapter.verse` address → verse |
| `followLinks` | Cross references of a verse, strongest first (OpenBible.info, CC-BY), each with its address and hash |
| `searchDocs` | Searches the harness documentation, kept separate from Scripture |

Plus a `cite` prompt that formats a quotation with its reference and source.

## Install snippet

```json
{ "mcpServers": { "harness-talk": { "command": "npx", "args": ["-y", "harness-talk", "mcp"] } } }
```

`npx harness-talk config claude|claude-code|cursor|windsurf|vscode` prints the exact config for each host.

## What to say, and what not to

- Say "1611 first edition, original spelling" and "Geneva 1599" — those are the sources served.
- The Greek is the SBLGNT, a critical text — **not** the Textus Receptus. Say so wherever Greek is mentioned.
- Textus Receptus and the Geneva 1560 notes beyond what is transcribed are **not** offered as complete; the API answers `501 source_not_ingested` rather than invent them. Don't list them as features.
