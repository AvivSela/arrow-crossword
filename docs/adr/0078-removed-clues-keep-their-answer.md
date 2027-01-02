# 0078: A removed clue keeps its answer for its author

> **Status:** accepted. Adds to [0053](0053-moderators-manage-pictures.md) (what a take-down keeps). Adds to [0003](0003-immutable-clue-answers.md) (the one case where a clue is deleted). Written 2027-01-01.

## Context

A take-down deletes every clue bank entry that carries the picture. A draft stores a linked clue as its `clueId` only, so it then loaded blank, with errors that did not say why, and the author had to type the answer again.

## Decision

- Migration `0038` adds `removed_clues (id, owner_id, answer, created_at)`, filled by `admin_take_down_picture` as it deletes. Only the owner reads it; no API role writes it. The rows go with the account.
- The description is not kept: it may describe what was taken down.
- The editor reads the table only when a draft's picture clue holds a `clueId` that the bank lacks. It shows the answer and one error (`clue-removed`) until the author uploads another picture or switches the clue to text. If there is no row or the read fails, the message asks for the answer again.
- The answer is not written into drafts: that would change authors' rows and cause save conflicts in open tabs.

## Consequences

- Clues removed before `0038` get the message without the answer.
- Keeping the bank row marked as removed was rejected: it still points at the picture, and the picker, "My clues" and the picture counts would all have to skip it.
- A take-down by hand in SQL must fill the table too ([pictures](../guides/pictures.md)).
- Re-running `0032` restores a take-down that does not fill it.
