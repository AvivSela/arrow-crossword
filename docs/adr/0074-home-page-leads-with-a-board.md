# 0074: The home page leads with a board you can type in

> **Status:** accepted. Supersedes in part [0006](0006-homepage-route-and-fonts.md) (what the page at `/` holds). Supersedes in part [0066](0066-phone-header-one-sticky-row.md) (what the header holds on `/`, and its height there).

**Context.** The home page was a long marketing page of placeholders and ended in a board list: a visitor had to choose a board before playing, and could not see what solving together means.

**Decision** (epic #456).
- `/` holds the hero, "solving together", an optional gift section, the FAQ and the footer. The list is at `/play` only.
- The hero's two buttons start a game on one board: `FEATURED_BOARD_ID` in `siteConfig.js`, else the first listed. "Open and invite" also asks, once, to share the link; the request travels in router state and is cleared on arrival.
- The header on `/` holds the logo, language, account and a link to the last game: no "Play now" and no section links.
- The demo board is a copy of `board-4` held in the code, with the game's grid and cursor hook over local state. It reads and writes nothing. It is a lazy chunk that brings `solver.css`, loaded into room of a set size. Tab leaves it.
- A second player on it is simulated, labelled "הדגמה", can be paused, and stands still under reduced motion. It never shows on a square the visitor has touched.
- "Send on WhatsApp" is a plain `wa.me` link with the game's address in it, followed only on a tap. The address carries the session id, the game's one secret ([0015](0015-shared-sessions-link-is-the-secret.md), [0048](0048-session-id-in-url-fragment.md)): the player is sharing it on purpose.
- The gift section needs `SHOW_GIFT` and `WHATSAPP_NUMBER`, which is then public.

**Consequences.**
- `/` loads solver code (grid, cursor, styles), though not the game page or the author code.
- A change to `board-4` needs the same change in `landing/demoPuzzle.js`; a test compares it with the script.
- WhatsApp receives the game's address when a player sends it.
