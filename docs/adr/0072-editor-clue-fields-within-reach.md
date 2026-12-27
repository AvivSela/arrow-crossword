# 0072. The editor keeps the clue fields within reach on small screens

> **Status:** accepted.

- **Context:** In one column the clue form came after the board's id, title, description and size fields, so on a phone it started well over a screen below the top of a large grid.
- **Decision:** The clue form comes first in the side column, right under the grid. Below 1100px, while the selected clue's field is off screen, a bar docked at the bottom leads to it in one tap. Its height is `--au-dock-h` (0 from 1100px), for whatever else is fitted to the screen height. On a phone, a focused field is scrolled so that the selected path stays above it where both fit. Selecting a clue never scrolls: it would move the grid while a path is being drawn.
- **Consequences:** With the on-screen keyboard open, a long path or one high in a large grid does not fit above the field. If that matters on real phones, the next step is docking the two fields themselves, which needs its own decision.
