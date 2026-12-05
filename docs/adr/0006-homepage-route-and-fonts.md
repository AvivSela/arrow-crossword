# 0006: Marketing page at `/`, board list at `/play`; self-hosted fonts

> **Status:** accepted (implemented); the font formats and subsets are superseded by [0013](0013-fonts-woff2-hebrew-latin.md).

**Context.** `/` was the board list. A public homepage needs that slot. Loading fonts from Google sends visitor IPs to Google and needs a privacy disclosure. `index.html` said `lang="en"` for a Hebrew app.

**Decision.** The marketing page takes `/`; the board list moves to `/play`. Fonts come from `@fontsource/*` packages (bundled woff2, Hebrew subset), not Google Fonts. `<html lang="he">`.

**Consequences.** No third-party requests for fonts, so no banner or Google disclosure. Links to `/` that mean "the list" must move to `/play`. Pre-launch work: `docs/guides/launch.md`.
