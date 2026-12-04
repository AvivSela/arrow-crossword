# Docs index

Start here. Each folder answers one question; every doc opens with a `Status:` line saying whether it is current, a design target, or archived, and which doc wins on conflict.

**Precedence when docs disagree:** `specs/` (intent) > `stories/` (work items) > `architecture/` (description of the code). The code itself wins over `architecture/` notes: fix the note.

| Folder | Question it answers | Contents |
| --- | --- | --- |
| [`specs/`](specs/) | What should be true? | [board-design-spec](specs/board-design-spec.md) (data model, validation), [authoring-design](specs/authoring-design.md) ([schema](specs/authoring-schema.md)), [shared-session-flow](specs/shared-session-flow.md), [crossword-rules](specs/crossword-rules.md), [solver-zoom](specs/solver-zoom.md), [admin-design](specs/admin-design.md) |
| [`architecture/`](architecture/) | What is true now? | [implementation-notes](architecture/implementation-notes.md) (data flow), [authoring-area](architecture/authoring-area.md), [rtl-rendering](architecture/rtl-rendering.md), [validation](architecture/validation.md) |
| [`decisions/`](decisions/) | Why was it done this way? | ADRs, see its [README](decisions/README.md) |
| [`stories/`](stories/) | What work is planned or done? | one folder per epic: [authoring](stories/authoring/README.md), [clue-bank](stories/clue-bank/README.md), [solver-restyle](stories/solver-restyle/README.md), [solver-zoom](stories/solver-zoom/README.md), [quality](stories/quality/README.md), [accounts](stories/accounts/README.md), [admin](stories/admin/README.md), [personal-area](stories/personal-area/README.md) |
| [`guides/`](guides/) | How do I do X? | [testing](guides/testing.md), [database-changes](guides/database-changes.md), [account-deletion](guides/account-deletion.md) |
| [`reference/`](reference/) | Lookup material | [color-scheme.html](reference/color-scheme.html) |
| [`homepage/`](homepage/README.md) | How do we present the game publicly? | homepage launch kit: assets, copy, SEO, legal, technical |
| [`backlog.md`](backlog.md) | What might come later? | unscheduled ideas |
| [`archive/`](archive/) | What is history? | finished or superseded; do not follow as instructions |

## Conventions (for humans and agents)

- Put a new doc in the folder matching its question; don't add files to the `docs/` root except this index and the backlog.
- Open every doc with `> **Status:** ...` (current | target | completed | archived) and, if it is a source of truth, `**Authority:** ...`.
- Keep files single-purpose and short; split rather than grow past ~300 lines so an agent can load just what a task needs.
- Link with relative paths; after moving a file, `grep` for the old path.
- When finishing an epic, set its README status to completed and move one-off prompts to `archive/`.
- Record non-obvious decisions as an ADR in `decisions/`.
- `CLAUDE.md` stays short: commands, hard rules, gotchas, and pointers into this index.
