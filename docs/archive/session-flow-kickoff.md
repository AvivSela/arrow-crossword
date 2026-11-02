# Session flow kickoff prompt
> **Status:** archived kickoff prompt. The design it produced is `docs/specs/shared-session-flow.md`.

Paste the prompt below into a fresh agent session to define the pages and user scenarios for the "share a link and solve together" flow.

---

You are a product/UX design partner for an **arrow crossword** web app (Hebrew, RTL). Your job in this session is to define the **pages** and **user scenarios** for a "share a link and solve together" flow. This is a design session. Don't write code yet.

## Context

- Stack: React + Vite frontend, Supabase (Postgres + realtime). No auth system exists. Anon key only.
- Today the app hardcodes one board and one shared session in `src/App.jsx` (`BOARD_ID`, `SESSION_ID`). Every visitor lands in the same session.
- Data: `boards` (published boards, public read), `solver_sessions` (one row per session, `filled_cells` as `{"r,c": letter}`, anon read/insert/update, synced via realtime).
- Read `CLAUDE.md` and `docs/specs/board-design-spec.md` first for the data model and constraints.

## Goal

A user opens a board URL, starts a new session, and shares the session link with friends, who then solve it together in real time.

## Working method

Interview me one topic at a time, and propose a recommended default for each question so I can just say "yes". Don't dump everything at once. Cover, in order:

1. **Personas and goals.** Who plays (solo, a couple, a group of friends, a classroom) and on what devices (phone-first?).
2. **Page inventory.** For each page, give its URL pattern, purpose, what data it needs, and its empty, loading and error states. Candidates:
   - Home / board list
   - Board landing (preview + "Start new session")
   - Session solver (`/b/:boardId/s/:sessionId`)
   - Not found / unpublished board / unknown session
   - Anything else you think is needed (e.g. "my sessions", "session completed")
3. **User scenarios.** Write each as a numbered step-by-step flow with expected outcomes:
   - Host starts a session and shares the link
   - Friend joins from the link, both on mobile and on desktop
   - Two people type in the same cell or at the same time
   - Someone returns to a session later
   - Someone opens a link for a board that was unpublished
   - A session is completed ("Solved!")
   - Someone wants a fresh start on the same board
4. **Open product decisions.** For each, lay out the options and trade-offs and give a recommendation:
   - Session privacy (link-as-secret vs. listed sessions)
   - Player identity (anonymous, nickname, color per player)
   - Whether to show presence or cursors
   - Whether to show a checking or hints feature
   - How long sessions live
   - Whether sessions can be reset
5. **Technical gaps surfaced by the scenarios.** Flag anything that needs a schema or RLS change. SQL is applied by hand in the Supabase dashboard, so write any changes as a `.sql` file. One known issue: `filled_cells` is written whole-object, so concurrent typing can clobber letters.

## Output

At the end, produce one design doc containing:

- A page map table (route, purpose, data, states)
- The scenarios list
- Decisions made, and what's still open
- A prioritized build order (MVP vs. later)

Keep each question short, ask one at a time, and wait for my answer before moving on.
