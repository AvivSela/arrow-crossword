# 0021. The clue picker follows the grid: crossings filter it and use ranks it

> **Status:** accepted. Adds to [0020](0020-clue-picker-combobox.md) (crossings filter the list and use ranks it).

- **Context:** The picker ([0020](0020-clue-picker-combobox.md)) narrowed only by length, so authors checked crossings by eye and could place one clue twice, which is only a validation warning. The bank does not record when a clue was used.
- **Decision:** Answers that disagree with a letter another answer puts on the path are hidden and counted; a toggle lists them, marked, after the fitting ones. Letters on a crossing are marked in every row. A clue already on this board is badged. Order: not on this board, then most recently used on another of the author's boards, then newest. "Recently used" is the newest `updated_at` of another owned board holding the clue, read when the editor opens: no SQL. Used and clashing entries can still be picked.
- **Consequences:** Typed answers that are not in the bank yet constrain the list too, as they show on the grid. Recency is approximate, since any save of a board counts, and is not refreshed while the editor is open. Opening a draft makes one more read, of up to 50 boards; if it fails, ranking ignores recency.
