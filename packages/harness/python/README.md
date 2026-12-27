# harnesstalk

The King James Bible, addressed for machines. A stdlib-only Python client for [harness.talk](https://harness.talk): every verse comes back exact, byte for byte from the 1611 first edition, with a sha256 you can recompute yourself.

```sh
pip install harnesstalk
```

```py
from harness_talk import Harness, verify

h = Harness()                       # base_url defaults to https://harness.talk
v = h.getVerse(ref="Jeremiah 33:3")
print(v["text"], v["source"])       # exact text, "kjv-1611"
assert verify(v)                    # recomputed locally, never trusted

h.getPassage(ref="ps.23")
h.search(q='"in the beginning"', limit=5)
h.resolveQuartet(quartet="127.24.33.3")   # tries the loopback daemon on :1611 first
```

Errors raise `HarnessError` with `.code`, `.status` and the full RFC 9457 `.problem` body.

No key, no account, no tracking. The text is public domain; this client is free software (LGPL-3.0-or-later). The only ask is provenance: carry `ref` and `source` with every quotation.

The JavaScript client, MCP server and loopback daemon live in the [`harness-talk`](https://www.npmjs.com/package/harness-talk) npm package.
