# Pre-launch work

> **Status:** open. The pages are built; real assets, config values and legal review are pending. The code wins on what the product does. Items tagged **[ASSUMPTION]** are unconfirmed.

## Decisions still open

| Item | Note |
| --- | --- |
| Game name (Hebrew and English) and domain | Fill in `src/siteConfig.js` |
| Operator legal name, address, contact email | Needed before the legal pages ship |
| Audience 13+, free, no ads or payments | **[ASSUMPTION]**; confirm (the home page and FAQ say it: `TODO(owner)` in `he.js`) |
| Featured board | `FEATURED_BOARD_ID` in `src/siteConfig.js`: a listed Hebrew board other than `board-4` |
| Personal crosswords as a gift | Off (`SHOW_GIFT`). On needs `WHATSAPP_NUMBER`, which becomes public |
| Retention period for sessions and logs | Sessions are deleted after 90 days without a write (`0027`); decide how long provider logs are kept |

## Checklist

| # | Task | Done when |
| --- | --- | --- |
| 1 | Fill every value in `src/siteConfig.js` | `npm run build` prints no "placeholder values" warning, and no `{{` appears in `dist/` |
| 2 | Replace the temporary assets (below) | Files swapped, same names and sizes |
| 3 | Legal review of `src/copy/legal.he.js` and `legal.en.js` | Every `[REVIEW]`, `[VERIFY]` and `[ASSUMPTION]` marker resolved, real dates set |
| 4 | Accessibility checks the statement refers to (keyboard, screen reader, reduced motion) | `[VERIFY]` items confirmed or reworded; a coordinator named |
| 5 | Set real `lastmod` dates in `public/sitemap.xml` | They match the last content change |
| 6 | After deploy, fetch `/robots.txt`, `/sitemap.xml`, `/manifest.webmanifest`, `/og-image.png`, `/favicon.ico` | All return 200 with the right type, not `index.html` |
| 7 | Deep-link `/play`, `/privacy`, `/accessibility`, `/b/<id>` in a fresh tab | Each loads the app |
| 8 | Share previews in WhatsApp (main channel), Telegram, Facebook Sharing Debugger, LinkedIn Post Inspector | Title, description and image show |
| 9 | Lighthouse (mobile) on `/`, `/play` and the legal pages | Targets below |
| 10 | Google Search Console: verify, submit the sitemap; check mobile usability and Core Web Vitals; validate JSON-LD | Accepted |

## Temporary assets to replace

Keep the file names: the page and manifest already link to them.

| File | Size and notes |
| --- | --- |
| `public/favicon.svg` | viewBox 64 |
| `public/favicon.ico` | 48x48 |
| `public/apple-touch-icon.png` | 180x180, opaque |
| `public/icon-192.png`, `public/icon-512.png` | 192, 512; add a maskable 512 if wanted |
| `public/og-image.png` | 1200x630, under 300 KB, text inside a centred 1000x500 |
| `public/manifest.webmanifest` | Check `theme_color` and `background_color` against the final brand |
| `src/landing/Placeholder.jsx` uses | The logo in the header (64x64) |

Do not let image generators draw letters or UI. The home page shows the real grid, not pictures of it. Use colours from `src/styles/tokens.css`. No autoplaying sound.

## Legal review

Check that the texts match what the site stores:

| Data | Where |
| --- | --- |
| Player name per session (random, can be renamed) | `localStorage` `player:${sessionId}`; shared through Realtime Presence; no table; removed after 30 days unused or when solved |
| Session letters, pencil letters, check marks, completion | `solver_sessions`, readable by anyone with the id; never linked to an account |
| Revealed squares per session | `localStorage` `solver:reveals:${sessionId}`; removed 90 days after the last visit |
| Letters not yet saved, per session | `localStorage` `solver:unsaved:${sessionId}`; removed once saved, refused or dropped, else 90 days after the last change |
| Optional Google sign-in | `auth.users` (email, basic profile); token and PKCE verifier in `localStorage` (`sb-…`) |
| Likes | `board_likes`, private to the account |
| Authors' boards and clue bank | `boards`, `clue_bank`; published rows expose an opaque `owner_id` |
| Moderation | `moderation_log` keeps board titles and the moderator's id |
| Other `localStorage` | Language, zoom level, draft copies |
| Host and database logs | IP addresses and request logs at Supabase (`eu-central-1`, Frankfurt) and Cloudflare (web host; global network). Workers Logs is off; the providers' internal logs are outside our control |

The code sets no cookies and has no analytics or ads, and fonts are self-hosted, so no consent banner is planned. Supabase’s responses set a `__cf_bm` security cookie on the Supabase domain; the reviewer should confirm it needs no consent. Adding any non-essential third-party script changes that.

Questions for the reviewer:

- Whether language and zoom storage count as essential.
- Legal basis, processors and their regions, transfer safeguards, DPAs.
- Israel: Protection of Privacy Law as amended (Amendment 13), database registration or DPO.
- Age: 13+, COPPA and GDPR age of consent now that accounts are optional. No age gate is planned.
- Whether a removal reason is legally required for take-downs (for example under the EU Digital Services Act). If so, it must be built before launch.
- Terms: user-published boards, titles and descriptions; moderator take-down; published boards staying after account deletion.
- Free text visible to others: renamed players, board titles, descriptions and clues.
- Accessibility statement and named coordinator (Israeli requirement for most sites).

Texts changed with the personal area (PR #11) that still need a look, in `src/copy/`: privacy policy (what authors' data is collected; retention), accessibility statement (what it does not cover), and in Hebrew the personal-area sign-in prompt, the section names, "edit a copy", the publish warning, "view in editor", the board filter and the page-load error.

## Targets

| Item | Target |
| --- | --- |
| LCP, mobile 4G | under 2.5 s |
| CLS / INP | under 0.1 / under 200 ms; every image has `width` and `height` |
| Landing JS (gzip) | under 100 KB beyond the shared chunk; no game page or author code on `/` (the demo board's grid loads lazily) |
| First load | under 600 KB |
| Lighthouse mobile | Performance 90+, Accessibility, Best practices and SEO 100 |
| Accessibility | One `h1`; landmarks and skip link; keyboard operable with visible focus; targets 44px or more; contrast 4.5:1; meaningful Hebrew `alt`; reduced motion respected; no horizontal scroll from 320px or at 400% zoom; Hebrew screen-reader pass |

## Content rules

Promise only real features. There are no leaderboards, streaks, ratings, daily puzzle, native apps, public like counts or testimonials. Add `hreflang` only once an `/en` page exists.
