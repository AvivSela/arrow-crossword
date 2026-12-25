# 0059: Boards are exported and imported as ipuz ArrowWord files

> **Status:** accepted. Written 2026-12-25.

## Context

Authors could not back up a board, move it to another account or open it in another program. [ipuz v2](http://ipuz.org/v2) is an open JSON puzzle format with an **ArrowWord** kind, whose clues state their clue cell, ordered answer cells, answer and picture.

## Decision

1. **Columns are written as seen on screen** (ipuz's first column is the left edge). Not as stored: ipuz has no right-to-left setting, so other apps would mirror the board.
2. **Import takes only arrow words where every clue has `location` and `cells`.** Not ordinary crosswords: clue cells would have to be guessed.
3. **Import creates a new board, from "My boards".** Not replacing the open draft, which destroys work.
4. **Import saves the file's clues to the author's clue bank**, and says so first. Not left pending: the text would exist in one browser only.
5. **Only standard fields; a picture's 2×2 area is a `zones` entry.** Not a private field, which needs a domain we own.
6. **Unfinished drafts export and import.** Not only valid boards, which would rule out backing up work in progress.
7. **A preview comes before the import.** Not a report afterwards, when the board and clues are already saved.

Positions are `[column, row]` counted from 0. A file from another app with no 0 in any position is read as counted from 1. The clue set is named `Clues`, the standard's name for arrow words.

Changing the column order, the zones or the base breaks files already exported.

## Consequences

- Each import uses one of the author's 50 boards. Clues saved by an import that then fails stay in the bank.
- A closed tab or a lost reply can leave a board without its pending text; importing again makes a second board. Pending text lives only in this browser, and if drafts cannot be stored, importing again does not help.
- A blocked cell that holds a clue or sits under a picture (already a validation error) comes back open. A picture area with no image file is lost: its cells other than the clue cell come back as blocks.
- A board with more than 150 clues exports, but import refuses it.
- Pictures are links: a deleted file is missing, and in another Supabase project the picture is left out and listed.
- The bank lookup puts all answers in one request address: about 6 KB for a valid board, up to about 27 KB for an invalid file, which may fail, and then no board is created.
- A file from another app counted from 0, with nothing in the first row or column, is read one cell off.
- GNOME Crosswords 0.3.19.1 crashes on `Clues` and shows no pictures. libipuz can shift a board by one cell when nothing is in the top row or left column.
