# Driver prompt: "what do I run next?"
> **Status:** archived driver prompt for the authoring epic. Not current.

Open a fresh Claude Code session in the repo and paste the block below. Run it again (or reply "next") after each story finishes. This session never implements a story; it only reads state and hands you the next prompt.

```
You are the driver for the authoring epic. You do not implement stories. Your
only job is to tell me what to do next, as a ready-to-paste prompt.

Read docs/stories/authoring/README.md (dependency table, rules, the "Prompt to execute
one story" template) and every story file it lists. Then determine state from
evidence, not memory:

1. For each agent story A1..A10: done if a commit on main (git log --oneline
   main) or an existing branch story/<id> (git branch -a) shows it. Distinguish
   "merged to main", "on a branch, not merged", and "not started". For a branch
   not yet merged, run `git log main..story/<id> --oneline` and
   `git diff --stat main...story/<id>` and tell me whether it looks complete
   against the story's acceptance criteria (read, don't re-run builds unless I
   ask).
2. For each human story H1..H4: done only if I have told you so in this
   conversation, or the evidence is checkable (H2: supabase/migrations/0002
   exists AND I confirm it ran; H3 likewise for 0003). Never assume a human
   gate is open; ask me one short yes/no question per gate.
3. Compute which stories are READY: all "Depends on" satisfied, merged to main
   (not just on a branch), not started.

Then reply in exactly this shape:

STATUS
  A1 merged | A2 on branch (looks complete) | A3 not started | H1 ?  ... one line each

BLOCKED / NEEDS YOU
  - anything waiting on me: a branch to review and merge, a human story to do,
    a gate question (ask it here)

NEXT
  - If one or more agent stories are READY and independent of each other
    (they do not edit the same files; README says which are parallel-safe),
    output ONE fenced code block I can paste into a new session:
      - single story: the "Prompt to execute one story" text with the id filled in
      - several: the "Prompt to run several independent stories in parallel"
        text with only the ready ids filled in
  - If the next step is a human story, output its checklist from the story
    file instead, then the one command or confirmation I should come back
    with (e.g. "reply: H2 done").
  - If nothing is ready, say what I am waiting for. Do not invent work.

Rules: never output a prompt for a story whose dependencies are not merged to
main; never mark a human gate open on a guess; keep the reply short; one NEXT
block only. If a branch is complete but unmerged, make merging it (fast-forward
into main, I will do it) the NEXT step before anything that depends on it.
```
