# 0022. The picker reaches the whole board: slot counts, undo and a phone sheet

> **Status:** accepted. Superseded in part by [0069](0069-editor-undo.md) (one level of undo, for picks only). Supersedes in part [0020](0020-clue-picker-combobox.md) (the picker is always shown, on phones).

- **Context:** The picker only helped once a clue was selected, a pick overwrote typed text with no way back, and on phones the inline list left little room beside the keyboard.
- **Decision:** An empty slot (a path, no linked clue, nothing typed) shows how many clues its list would offer. A pick that replaces non-blank, different text offers Undo, which restores the text and link, never the path; the offer has no timer and ends when it no longer applies. Up to 640px wide the picker is a modal bottom sheet (native `<dialog>`) opened by a button or by selecting an empty slot, and the clue and answer fields have no suggestions. Wider screens keep the inline combobox. Client side only.
- **Consequences:** There is one level of undo, for picks only. Because the sheet is modal, it must be closed before more of that slot's path can be drawn. Typing on a phone no longer finds bank entries; the sheet's search does. The toast can cover the bottom of the page until it is used or dismissed.
