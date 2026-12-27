# 0023. A typed clue is saved when focus leaves the fields and the picker

> **Status:** accepted. Supersedes in part [0020](0020-clue-picker-combobox.md) (leaving a field saves a valid pair). Superseded in part by [0070](0070-save-clues-that-fit.md) (only a pair that fits is saved).

- **Context:** Leaving either field saved the pair to the bank, so tabbing to a picker button, or from the clue to the answer, could save half-typed text.
- **Decision:** The clue field, the answer field and the picker (on phones, the button that opens it and its sheet) are one area. The pair is saved when focus leaves the area, or on Enter in a field.
- **Consequences:** A typed pair stays pending while focus is anywhere in the area. Pressing anything in the area but an input leaves focus where it is, so its text cannot be selected with the mouse. The phone's picker button focuses itself, since iOS Safari does not focus tapped buttons.
