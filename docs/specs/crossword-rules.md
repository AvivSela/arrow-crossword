# Common Crossword Rules
> **Status:** reference (domain knowledge, not app requirements).

Structural and editorial rules that come up most often in crosswords, split into standard grids and arrow (Scandinavian-style) grids like this app's.

## Standard grid rules (American, British, European)

- **Rotational symmetry**: The black-square pattern looks the same after a 180° turn. It's required in American-style puzzles and common in British ones.
- **Connectivity**: All white cells form one connected region. Black squares can't split the grid into islands.
- **Minimum word length**: Every entry has at least 3 letters (American) or 2 or 3 (other styles). There are no 1- or 2-letter entries.
- **No unchecked cells**: In American grids, every letter belongs to both an Across and a Down word (the "dual intersection" rule). British "barred" and "alternate-checked" grids relax it, so only about half the letters are crossed.
- **No duplicate entries**: The same answer shouldn't appear twice in a grid. Many editors also avoid repeating a root word, such as RUN and RUNNER.
- **Entry count and word-length limits**: Maximum entry counts (for example 78 words for a 15×15 American grid) and a cap on black squares (about 17%).
- **Crossing agreement**: The shared letter at every crossing must match.
- **Clue numbering**: Numbers go in reading order, at the start of each Across and Down entry.
- **Theme rules**: Theme entries are symmetric in placement and length, and nothing else in the grid should be as long as the theme answers.
- **Clue-answer agreement**: The clue must match the answer in tense, number, part of speech and language. A plural clue gets a plural answer, and an abbreviation clue gets an abbreviation answer.
- **Answer must not appear in its own clue**: Setters avoid this, and some also avoid reusing a clue's key word.

## Cryptic crossword rules

- **Wordplay plus definition**: Each clue has a definition and a wordplay part, such as an anagram or a hidden word.
- **Indicators**: Keywords signal the wordplay type (for example "mixed" for an anagram).
- **Enumeration**: The clue ends with the answer length, such as (5,3).

## Arrow crossword rules (closest to this app)

- **Clue lives in a grid cell**: A cell is either a clue cell or an answer cell, never both.
- **Arrow points to the answer start**: The answer starts in the cell the arrow points at.
- **Answers can bend**: A path can turn, but consecutive cells must be adjacent. The path can't skip a cell or double back through itself.
- **Every answer cell is covered**: Each open cell belongs to at least one answer. Cells covered by two answers must agree on the letter.
- **Length match**: The answer length equals the number of cells in its path.
- **No orphan cells**: Every non-block cell is either a clue or part of an answer. Some editors also require that no 2×2 area has only clue cells.
- **Clue-cell limits**: A cell holds one or two clues (this app enforces two).
- **Clues must fit the cell**: Clue text has to be short enough to fit in its cell. The validator caps clues at 200 characters, but the cell is much smaller than that.

## Dual intersection (project rule)

**Definition:** every answer cell belongs to two words at once, so a single letter change affects both and the letters must match at every crossing. In a standard grid the two words are one Across and one Down.

**In this app:** the two words are two placements whose paths share the cell. Where paths do cross, `validateBoard` already enforces the matching half of the rule (`crossing-agreement`).

**Status:** a stated goal, not enforced. The validator does not require every answer cell to be crossed, and existing boards have cells covered by one path. Making it an error would reject them. If it is enforced later, the options are an `unchecked-cell` warning, an opt-in `requireDualIntersection` flag, or an error.

## Possible additions to `validateBoard`

Not yet checked against `src/validateBoard.js`; these are the candidates that may be missing:

1. **No orphan open cells**: Warn if an open cell is not on any path.
2. **No self-overlapping paths**: A path shouldn't visit the same cell twice.
3. **Duplicate answers on one board**: Warn when two placements have the same answer.
4. **Clue-text leakage**: Warn when the answer appears inside its own clue.
