# Legal and trust pages

> **Status:** target. Part of the [homepage kit](README.md).
> These are outlines to give a drafter or lawyer, not legal advice. Have the final texts reviewed before launch.
> The current text is in `src/copy/legal.*.js`; the outlines below the data table predate accounts.

Routes: `/privacy`, `/terms`, `/contact`, plus a short "browser storage" notice reachable from the footer. All in Hebrew first. Operator name, address and email are `{{OPERATOR_NAME}}`, `{{OPERATOR_ADDRESS}}`, `{{CONTACT_EMAIL}}` (needed before launch).

## What the product actually does with data (verified in the repo)

| Data | Where | Personal? |
| --- | --- | --- |
| Random player name per session | browser `localStorage` key `player:${sessionId}`; shared with other players in the session via Supabase Realtime Presence; not stored in a table | Pseudonymous; no link to a real person unless the user types one (they cannot choose a name today **[ASSUMPTION: no rename UI; confirm]**) |
| Session state: `filled_cells`, pencil cells, checked cells, completion | Supabase table `solver_sessions`, readable by anyone with the session id; never linked to an account | Not personal in itself |
| Draft editor copy | `localStorage` key `author:draft:${id}` (authors only) | Authors only |
| Optional sign-in (anyone) | Google OAuth via Supabase, from the header on `/`, `/play`, `/b/:id`, `/me/*` and the editor (`/author/*`); account in `auth.users`; token and PKCE verifier keys in `localStorage` (`sb-…`) | Email and basic Google profile |
| Likes | Supabase table `board_likes` (account, board, time), private to the account | Yes, linked to the account |
| Authors' boards and clue bank | Supabase `boards` and `clue_bank`; published rows expose an opaque `owner_id` | Linked to the account |
| Page fonts | `fonts.googleapis.com` / `fonts.gstatic.com` loaded from `index.html` | The visitor's IP address and user agent go to Google |
| Hosting and database logs | Supabase and the web host (IP addresses, request logs) | IP is personal data under GDPR |
| Analytics, ads, cookies | **None found in the code** | n/a |

Two consequences worth acting on:

1. **Fonts are self-hosted (done, ADR 0006, via `@fontsource`)**; the Google row above is historical. Original advice: self-host the fonts (Heebo, Frank Ruhl Libre, Suez One as `woff2` in `public/fonts/`). This removes the Google IP transfer, which German courts have treated as a GDPR violation, and it improves performance. It also makes "we use no third-party trackers" simple to state.
2. If you add analytics later, prefer a cookieless, privacy-friendly one and update the policy before enabling it.

## Privacy policy outline (`/privacy`)

1. Who we are: operator, contact email. A named contact for privacy requests.
2. What we collect, in plain Hebrew, one short list matching the table above: random session name, puzzle progress in a session, technical logs (IP, browser) at the host and database, author sign-in data for authors.
3. What we do not collect: no accounts for solvers, no real names, no ads, no cross-site tracking **[ASSUMPTION: true at launch]**.
4. Purpose and legal basis (GDPR art. 6): performing the service (session sync), legitimate interest (security, abuse prevention, logs), consent only if a non-essential tracker is ever added.
5. Who receives data: processors, named (Supabase, the hosting provider, Google for author sign-in); countries where they process data; transfer safeguards (standard contractual clauses). Fill in the real region of the Supabase project **[ASSUMPTION: unknown]**.
6. Retention: how long session rows and logs are kept. **No deletion mechanism exists in the code today** (anon cannot delete sessions), so either define a periodic manual cleanup or state the period you will actually honor.
7. Browser storage: describe the two `localStorage` keys and that they are essential and can be cleared in browser settings.
8. User rights: access, correction, deletion, objection, complaint to the supervisory authority; how to ask (email) and a response time (one month under GDPR). For Israel, rights under the Protection of Privacy Law, 1981, as amended (Amendment 13 in force since August 2025); confirm with counsel whether a database registration or a DPO is needed at your scale.
9. Security: HTTPS, row-level security on the database; no promises of "100% secure".
10. Children: see age section.
11. Changes to the policy and effective date.

## Terms of use outline (`/terms`)

1. Acceptance and who may use the service (13+ **[ASSUMPTION]**).
2. The service: a free browser game, provided "as is", features may change or be removed.
3. Shared sessions: anyone with the link can join and edit; do not share a link you do not want others to use; the operator cannot recover a lost link.
4. Acceptable use: no automated abuse, no attacks on the service, no attempts to read other data.
5. Content: puzzles and clues are the operator's (or licensed) content; personal, non-commercial use only; no scraping or republishing of boards.
6. Intellectual property: name, logo, design, code.
7. Disclaimers and limitation of liability, within what Israeli law permits.
8. Termination and suspension of abusive use.
9. Governing law and venue (Israel) **[ASSUMPTION]**; contact for complaints.
10. Changes and effective date.

## Cookie / browser-storage notice

The app sets **no cookies** and uses `localStorage` only for essential functions (the session player name; the draft copy for authors). Under the EU ePrivacy rules strictly necessary storage needs no consent banner, so **no banner is needed at launch**; instead a short `/privacy#storage` section (and a footer link) lists the keys. A consent banner becomes mandatory the moment you add analytics, ads or any non-essential third-party script. Self-hosting fonts keeps you in the no-banner position.

Hebrew snippet for the section: "האתר אינו משתמש בעוגיות. הוא שומר בדפדפן שלכם רק את השם האקראי שלכם בפגישה, כדי שתישארו עם אותו שם בכל ביקור בלוח."

## Contact page outline (`/contact`)

- One paragraph: what to write about (bugs, clue mistakes, privacy requests, business).
- A `mailto:{{CONTACT_EMAIL}}` link; no contact form (a form needs a backend, spam protection and its own privacy text, which is not worth it for launch).
- Expected reply time **[ASSUMPTION]**: a few working days.
- Optional: link to the clue-mistake FAQ entry.
- Obfuscate the address against scrapers (build it in JavaScript or use an image-free entity encoding), or accept some spam.

## Age, COPPA, GDPR considerations

| Topic | Position |
| --- | --- |
| Target age | 13+ **[ASSUMPTION]**. The content is general and not directed at children, which keeps the product outside COPPA's "directed to children under 13" test |
| COPPA (US) | Applies if the site is directed to under-13s or you have actual knowledge you collect their data. The product collects no names or contact data from solvers, which limits exposure; still state "not intended for children under 13" and delete such data on request |
| GDPR-K (EU) | The age of digital consent for information-society services is 13-16 depending on the country. Because no consent is the legal basis and no profile is built, this matters little today; it would matter if you add accounts or analytics |
| Israel | No special age threshold for this kind of service, but the minors' data guidance of the Privacy Protection Authority is worth reading before launch |
| Age gate | Not needed. Do not add a birthday screen: it would collect more data than it protects |
| Safety in shared sessions | There is no chat and names are random, so no free-text exposure between strangers. Re-assess if chat or custom names are added |
| Data subject requests | One email inbox, a written procedure, and a way to find a session by link if a user supplies it |
| DPA with processors | Sign or accept the Supabase and hosting DPAs (both offer standard ones) |
| Accessibility statement | Israeli law (regulations under the Equal Rights for Persons with Disabilities Law) requires an accessibility statement and a named coordinator for most websites; plan one more short page. See the checklist in technical.md |

## Pre-launch legal checklist

| Item | Done when |
| --- | --- |
| Operator name, address, contact email decided | tokens replaced |
| Fonts self-hosted or the policy names Google as a recipient | policy matches reality |
| Retention period decided and achievable | policy states it |
| Supabase region and DPA recorded | named in the policy |
| Texts reviewed by someone qualified | before public launch |
| Footer links to privacy, terms, contact, accessibility | on every page |
