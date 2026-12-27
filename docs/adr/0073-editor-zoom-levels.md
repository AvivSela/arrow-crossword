# 0073. The editor has the solver's zoom levels

> **Status:** accepted. Supersedes in part [0007](0007-author-area-frame-and-editor.md) (editor cells may go below 32px).

- **Context:** The editor's grid was 560px wide, or 32px a cell for a larger board, at every window size. Clue text was unreadable on a wide window with room to spare, and a large board never fitted a phone's screen.
- **Decision:** The editor uses the solver's three levels ([0017](0017-solver-zoom-levels.md)) as its one cell-size mechanism, remembered apart from the solver's. `comfortable`, the default, grows cells to 48px where the window allows; `large` goes further; `fit` shows the whole board, with no minimum cell size. There is no pinch handling: the browser's own pinch works in the editor.
- **Consequences:** A wide window shows fewer rows at the default than before; `fit` is one click away. In `fit` a large board on a phone has cells of about 16px: an overview, where text is unreadable and cells are hard to tap. At the default on a phone nothing changes but the arrows, which now shrink with the cell.
