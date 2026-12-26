# 0048: The session id is in the URL fragment

> **Status:** accepted. Superseded in part by [0049](0049-cloudflare-workers-hosting.md) (the nginx server redacts the id). Superseded in part by [0062](0062-cut-off-game-links.md) (what a missing or malformed id shows). Added to by [0057](0057-last-game-kept-in-the-browser.md) (the last game's id is also kept in the browser). Supersedes in part [0015](0015-shared-sessions-link-is-the-secret.md) (where the id sits in the address). Written 2026-12-15.

## Context

A session link is its only secret ([0015](0015-shared-sessions-link-is-the-secret.md)). With the id in the path (`/b/:boardId/s/:sessionId`), every page load sends it to whatever serves the site, and the host may log it. The nginx server redacts it from its own logs; a hosted platform offers no such control. A browser sends neither the fragment (after `#`) nor, in a `Referer`, anything after it.

## Decision

- A session's address is `/b/:boardId/s#<sessionId>`. `SessionPage` reads the id from `location.hash`; an empty or malformed id shows the not-found page, an unknown one the "game not found" message.
- Changing the fragment on an open page loads that session.
- In-page links on the game page must not change the fragment. The skip link moves focus to `<main>` and leaves the address alone.
- `robots.txt` disallows `/b/*/s`.
- Links in the old form (`/b/:boardId/s/<id>`) get no redirect: following one would send the id to the host. They show the not-found page.

## Consequences

- The host receives the board id but not the session id. Scripts served to the page can still read the fragment.
- Old links stop working.
- Anything added to the game page that sets the fragment, or signs in (`signIn` returns to origin and path only), would drop the id.
- The nginx redaction stays while that server runs.
