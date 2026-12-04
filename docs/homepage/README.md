# Homepage launch kit

> **Status:** target (the pages are built; real assets, config values and legal review are pending).
> **Authority:** none. The code and `docs/specs/` win on what the game does; this kit only describes how to present it.

The plan and source material for the marketing homepage. Placeholders: `{{GAME_NAME}}` (Hebrew name, TBD), `{{GAME_NAME_EN}}`, `{{DOMAIN}}` (e.g. `example.com`, no scheme). Find-and-replace them once chosen. Anything not verifiable in the code is tagged **[ASSUMPTION]**.

| File | Contents |
| --- | --- |
| this file | assumptions, open decisions, page structure, build order |
| [assets.md](assets.md) | asset checklist table + AI image prompts |
| [copy-deck.md](copy-deck.md) | all text, Hebrew (primary) + English |
| [seo.md](seo.md) | title/meta/OG/Twitter, JSON-LD, sitemap and robots notes |
| [legal.md](legal.md) | privacy, terms, cookie notice, contact outlines; GDPR / age notes |
| [technical.md](technical.md) | folder layout, naming, starter HTML/CSS, performance, accessibility |
| [deploy.md](deploy.md) | host fallback config (Netlify, Vercel, Cloudflare Pages) and the pre-launch checklist |

Starter files already created: `public/robots.txt`, `public/sitemap.xml`. Brand tokens already exist in `src/styles/tokens.css` (the palette is the "weekend supplement" scheme from `docs/reference/color-scheme.html`), so no new palette is invented.

## Replace before launch

These files exist only so nothing returns 404. They are neutral stand-ins in the brand palette, clearly marked as temporary. Replace each with the real asset under the **same name** (the page and manifest already link to them).

| File | Size | Notes |
| --- | --- | --- |
| `public/favicon.svg` | any (viewBox 64) | tab icon in modern browsers |
| `public/favicon.ico` | 48x48 (PNG inside) | legacy browsers |
| `public/apple-touch-icon.png` | 180x180 | iOS home screen; no transparency |
| `public/icon-192.png`, `public/icon-512.png` | 192, 512 | listed in the manifest; add a maskable 512 icon too if wanted |
| `public/og-image.png` | 1200x630, under 300 KB | link previews (WhatsApp, Facebook, X); says "TEMPORARY PLACEHOLDER" |
| `public/manifest.webmanifest` | | a template: `name` comes from `src/siteConfig.js`; check `theme_color` and `background_color` against the final brand |
| `src/landing/Placeholder.jsx` uses | | the hero, gameplay and logo placeholders on the page (see [assets.md](assets.md)) |

The full pre-launch list (config values, legal review, hosting checks) is in [deploy.md](deploy.md).

## Facts the kit is built on (verified in the repo)

- Browser-only React + Vite SPA, Supabase backend. No native app, so **no app-store badges** (the asset table says so).
- Hebrew, RTL. Fonts: Heebo (UI), Frank Ruhl Libre (grid/clues), Suez One (display).
- `/` is the marketing page; `/play` is the board list (`src/pages/HomePage.jsx`); `/b/:boardId` landing; `/b/:boardId/s/:sessionId` shared session.
- Real features: real-time shared solving, invite link, named player chips (random per-session name, no account), pencil mode, Check, Reveal, solved celebration overlay, works on touch.
- Solving, sharing and joining need no account. Google sign-in is optional on the public pages (it adds liked boards and a personal area, `/me`) and required for authoring: My boards (`/me/boards`), My clues (`/me/clues`) and the editor (`/author/:boardId`). The game page has no sign-in UI.
- Visual language: cream paper, ink outlines, hard offset shadows, tomato/teal/sunshine/navy accents, slightly tilted title blocks.

## Not present, so not promised

No leaderboard, saved solving progress on an account, public like counts or profiles, daily puzzle, streaks, ratings, native apps, voice/video chat, or testimonials. The "leaderboard/community" and "social proof" sections are therefore dropped or deferred (see below). Add them only after the feature or real quotes exist.

## Assumptions and open decisions

| # | Item | Status |
| --- | --- | --- |
| 1 | Audience 13+, cozy and literary tone | **[ASSUMPTION]** chosen by owner prompt default |
| 2 | Free to play, no ads, no payments | **[ASSUMPTION]** nothing in code charges or shows ads; confirm |
| 3 | Homepage route: keep board list at `/` and build marketing at `/` above it, or move the list to `/play` | **Decided and built:** marketing page at `/`, board list at `/play` ([ADR 0006](../decisions/0006-homepage-route-and-fonts.md)) |
| 4 | Prerendering. A pure SPA serves an empty `<div id="root">` to crawlers and link-preview bots, so OG tags only work if they sit in the static `index.html`. | Static tags in `index.html` suffice for launch (one page). Prerender later if more public pages need SEO |
| 5 | Domain, contact email, operator legal name | Needed before legal pages ship |
| 6 | Board count / content freshness | Copy avoids numbers; update once known |

## Page structure (top to bottom)

Single scrolling page, RTL. Order follows the visitor's questions: what is it, can I try it, how does it work, is it safe/cheap, go.

| # | Section | Why it is there | Verdict |
| --- | --- | --- | --- |
| 1 | Header: logo, anchor links (איך משחקים, שאלות), "שחקו עכשיו" button | Orientation and an always-visible CTA | Launch |
| 2 | Hero: headline, subhead, primary CTA, secondary "how it works", hero image of a board with two player chips | Answers "what is this" in 5 seconds; the arrow-in-cell format is unfamiliar so it must be *shown* | Launch |
| 3 | Gameplay strip: 3 screenshots (solving, shared players, solved overlay) | Proof the product is real; Hebrew arrow crosswords are visual | Launch |
| 4 | What is an arrow crossword (short explainer with an annotated mini-grid) | Many visitors only know classic numbered grids; this removes the main objection | Launch |
| 5 | Features (6 cards): solve together, share a link, no sign-up, pencil mode, check and reveal, phone-friendly | Differentiators, each backed by real code | Launch |
| 6 | How to play (3 steps): pick a board, send the link, solve | Lowers friction to the single path in the product | Launch |
| 7 | Board picker (the existing published board list) | Converts directly; avoids an extra click | Launch |
| 8 | FAQ (accordion) | Answers cost, sign-up, devices, privacy, how arrows work; also feeds search snippets | Launch |
| 9 | Final CTA band | Catches scrollers who skipped the hero | Launch |
| 10 | Footer: privacy, terms, contact, copyright | Legal requirement and trust | Launch |
| - | Social proof | No real quotes or user counts exist; fake ones would be dishonest | Later, only with real data |
| - | Leaderboard / community | No such feature | Not planned |
| - | Download / store badges | Browser-only | Not applicable |

## Build order

Estimates are for one person who knows the codebase; "AI" time includes regenerating bad outputs.

### Must have for launch (about 4 working days)

| Order | Task | Depends on | Est. |
| --- | --- | --- | --- |
| 1 | Pick game name; fill `{{...}}` tokens; buy/point domain | none | 0.5 d (decision-bound) |
| 2 | Decide route layout (item 3, done) | 1 | 0.5 h |
| 3 | Capture 3-4 app screenshots with real Hebrew boards (see assets.md) | a good published board | 1.5 h |
| 4 | Logo (SVG mark + wordmark) and favicon set | 1 | 3 h (designer) or 2 h (AI + manual SVG cleanup) |
| 5 | Static page: HTML + CSS from technical.md, copy from copy-deck.md | 1, 3, 4 | 1 d |
| 6 | Hero image + OG image (1200x630) | 1, 4 | 2 h |
| 7 | Meta tags, JSON-LD, robots, sitemap in `index.html`/`public/` | 1, 5 | 1 h |
| 8 | Privacy policy, terms, cookie/storage notice, contact page | 5 (confirm data practices) | 1 d (drafting) + lawyer review if budget allows |
| 9 | Accessibility and performance pass (checklists in technical.md) | 5 | 3 h |
| 10 | e2e smoke: CTA reaches a playable session | 5 | 1 h |

### Nice to have (after launch)

| Task | Est. |
| --- | --- |
| Hero looping video (6-8 s, two cursors filling a grid) | 3 h |
| English version at `/en` with hreflang | 0.5 d |
| Feature icons as animated SVG | 2 h |
| Ambient page sound | skip: unexpected audio hurts a quiet puzzle site |
| Real testimonials / player counts section | when data exists |
| Blog or "how to solve arrow crosswords" article for SEO | 0.5 d each |
| Prerender or SSG for extra public pages | 0.5 d |
