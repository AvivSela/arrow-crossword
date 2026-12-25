# 0011: One personal area at `/me`

> **Status:** accepted (implemented). Supersedes in part [0003](0003-immutable-clue-answers.md) (clue text is edited on `/author/clues`). Supersedes in part [0007](0007-author-area-frame-and-editor.md) (no "Play now" button on the board list and clue bank, now under `/me`).

**Context.** `/me` (liked and published boards) and `/author` (all own boards) both list published boards, with different links, actions, order and wording. The header links only to `/me`, so an author with drafts only reaches the board list through the empty Published tab.

**Decision.**
- `/me` is the one personal area, with three sections that have their own URLs: `/me` (Liked, the default), `/me/boards` (all own boards) and `/me/clues` (clue bank).
- The Published tab and the `/author` board list become one list at `/me/boards`.
- `/author` and `/author/clues` redirect there. The editor stays at `/author/:boardId` (and `/author/local` in development).
- Sections are navigation links, not ARIA tabs. `/admin` keeps its tabs.
- Author code, copy and CSS still load only for a visitor who opens an author section or the editor.
- The whole area has one sign-in prompt, and sign-out lives only in the header.
- This replaces, for the board list and clue bank, the [0007](0007-author-area-frame-and-editor.md) rule that author pages have no "Play now" button. The editor keeps that rule.

**Consequences.** Old links keep working through the redirects. Switching sections unmounts the previous one, so state that must survive a switch (likes with a write in flight) lives above the sections.
