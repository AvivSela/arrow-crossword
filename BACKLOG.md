# Backlog

Future features, consolidated from the design docs. Not in build order unless noted. Source docs:
`Arrow Crossword — Shared Session Flow Design.md` (session) and `Arrow Crossword — Board Design Spec.md` (spec).

## Solver

- **Clue context menu** (right-click, long-press on touch) acting on one placement. Candidate options:
  - Reveal letter
  - Reveal word
  - Check word
  - Clear word (skip or warn on cells shared with crossing placements)
- **Manual Check button** for the whole board (session doc, Later #1)
- **Clear this word** (session doc, Later #3; also covered by the context menu above)
- Cursors and per-letter attribution (session doc, Later #6)

## Sessions and sharing

- Auto color and name, then a presence count (session doc, Later #2)
- `/my-sessions` via `localStorage` (session doc, Later #3)
- Short share URLs, `/s/:sessionId` redirecting to the full URL (session doc, Later #6)
- Session expiry: about 90 days idle, soft expiry first (session doc, Later #4)
- Hardening: close session enumeration with a `get_session` RPC plus Realtime Broadcast (session doc, Later #5)

## Authoring and data model

- Authoring UI for the clue bank (needs an auth system first; see `supabase/migrations/0001_create_clue_bank.sql`)
- Board editor with a draft/published toggle and snapshot-on-publish
- Placements carry a `clueId` resolved against the bank
- Validation rules enforced on write (length match, in-bounds, adjacency, crossing agreement, 2 clues per cell)
- Clue metadata for discovery: tags, difficulty, category, dialect (spec)
- Multiple phrasings per answer (spec)
- Auto-fill and generator assistance: suggest bank entries that fit a gap by length (spec)
- Multi-language support: per-language bank or a `locale` field (spec)
- Reverse index of which boards use a clue, or a denormalized `usedInBoardIds` (spec)
