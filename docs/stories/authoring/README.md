# Authoring epic: stories
> **Status:** work items for the authoring epic. **Authority:** `docs/specs/authoring-design.md` wins over any story.

Source of truth: [`../../specs/authoring-design.md`](../../specs/authoring-design.md). If a story and the design doc disagree, the design doc wins; stop and report the conflict instead of picking silently.

Types: **agent** = an AI agent implements it in one PR. **human** = needs dashboard access, running SQL, or a real Google sign-in; an agent must not attempt it and should only prepare its inputs.

## Order and dependencies

| Story | Type | Depends on |
| --- | --- | --- |
| [H1 OAuth and dashboard setup](H1-oauth-setup.md) | human | none |
| [A1 Validator rules](A1-validator-rules.md) | agent | none |
| [A2 Auth shell](A2-auth-shell.md) | agent | none (H1 for the live sign-in check) |
| [A3 Schema migration and RLS tests](A3-schema-migration.md) | agent | none |
| [A5 Extract BoardEditor](A5-extract-board-editor.md) | agent | none |
| [H2 Run 0002](H2-run-0002.md) | human | A3 |
| [A4 Solver filters and export listed](A4-solver-filters.md) | agent | H2 (gate) |
| [A6 Server drafts and autosave](A6-server-drafts.md) | agent | A2, A5, H2 |
| [A7 My boards list](A7-my-boards.md) | agent | A6 |
| [A8 Fork](A8-fork.md) | agent | A7 |
| [A9 publish_board SQL](A9-publish-board-sql.md) | agent | A3 |
| [H3 Run 0003](H3-run-0003.md) | human | A9 |
| [A10 Publish UI](A10-publish-ui.md) | agent | A1, A6, H3 |
| [H4 Claim legacy and first listing](H4-claim-and-list.md) | human | A10 |

Run in parallel (separate worktrees): A1, A2, A3, A5. Never run two stories that edit `src/pages/AuthorPage.jsx` or `src/pages/author/*` at once; A5 lands before A6.

## Rules for every agent story

- One story = one branch = one PR. Do not start another story, and do not change files outside "Files" unless the acceptance criteria require it.
- Read `CLAUDE.md` and the design-doc sections the story names before editing.
- Match surrounding code style (no new dependencies, no linter or test framework added).
- Run every command in "Acceptance criteria" and report the actual output. If a check fails, say so; never claim a pass you did not observe.
- You cannot run SQL against Supabase. SQL goes into files for a human to run.
- Update the `CLAUDE.md` section the story names, so docs match code.
- Finish with: what changed, each acceptance criterion with pass or fail and evidence, anything skipped, and follow-ups you noticed but did not do.
- Commit on the story branch only; the human merges (see memory: solo repo, fast-forward into `main`).

## Prompt to execute one story

Paste, replacing the story id:

```
Implement story A3 from docs/stories/authoring/A3-schema-migration.md.

1. Read CLAUDE.md, docs/stories/authoring/README.md ("Rules for every agent story"),
   the story file, and the design-doc sections it lists.
2. Create branch story/A3 from main. If the story's "Depends on" includes a human
   gate, check the gate is satisfied (the story says how); if not, stop and say so.
3. Implement only what the story's "Change" section describes. Out of scope
   items are off limits. If something is ambiguous or the design doc conflicts
   with the code, stop and ask rather than guess.
4. Run each acceptance-criteria command and show the real output.
5. Update the CLAUDE.md sections the story lists.
6. Commit with a message "A3: <title>" and end with the report described in
   the README. Do not merge.
```

## Prompt to run several independent stories in parallel

```
Stories A1, A2, A3 and A5 in docs/stories/ have no dependencies on each other.
Spawn one subagent per story, each with isolation "worktree", and give each the
"Prompt to execute one story" text from docs/stories/authoring/README.md with its own
story id. When all finish, list each PR branch with its acceptance-criteria
results and any conflicts between branches (expect none). Do not merge.
```

## Human story checklist

Human stories end with a "Done when" block; tick it, then tell the next agent story's runner the gate is open (or note it in the PR).
