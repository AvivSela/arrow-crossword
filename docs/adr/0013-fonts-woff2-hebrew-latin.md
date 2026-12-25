# 0013: Self-hosted fonts ship as woff2, Hebrew and Latin only

> **Status:** accepted (implemented). Supersedes in part [0006](0006-homepage-route-and-fonts.md) (the font formats and subsets).

**Context.** 0006 says "bundled woff2, Hebrew subset", but importing the `@fontsource` weight CSS shipped `.woff` and `.woff2` for every subset: 472 KB of the build. Latin is needed as well as Hebrew (digits, punctuation, the English UI).

**Decision.** `src/styles/fonts.css` declares the `@font-face` rules itself: `woff2` only, Hebrew and Latin, for the weights in use. The files still come from the `@fontsource/*` packages. Each `unicode-range` is copied from the package CSS; its per-subset files have none, so they can't be combined.

**Consequences.** Fonts in the build drop to about 118 KB. Characters outside the two subsets (accented letters such as `ł`) and browsers without `woff2` get a fallback font. A new weight or subset needs a new rule in `fonts.css`.
