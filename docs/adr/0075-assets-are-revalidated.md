# 0075: A browser asks again before it reuses a built file

> **Status:** accepted. Supersedes in part [0049](0049-cloudflare-workers-hosting.md) (how long files under `/assets/` are cached).

**Context.** A missing file under `/assets/` gets the app with status 200. Those files were cached for one day, so a browser that asked for a new file before a deploy had reached it kept a web page in place of the script for a day: the pages that needed it did not load, and retrying did not help. Seen on 2026-12-29, after a deploy.

**Decision.** `public/_headers` sets no cache rule. Every file gets the Workers default, `public, max-age=0, must-revalidate`, and the deploy check expects it, for a missing file too.

**Consequences.**
- A bad copy is replaced on the next load. A page loaded during a deploy can still fail once.
- A returning visitor asks about each file before using the saved copy; an unchanged file is not sent again.
- Copies saved as bad under the old header last until they expire or the cache is cleared.
