-- Creates (or replaces) board-2: a 4x4 board with three clues in the
-- right-hand column.
--
-- The grid renders RTL (c = 0 is drawn at the RIGHT edge), so "left on
-- screen" means logically increasing c. Layout as seen on screen:
--
--        c=3   c=2   c=1   c=0
--   r=0 [ ■ ] [ ■ ] [ ■ ] [clue p1 ↓←]
--   r=1 [ 4 ] [ 3 ] [ 2 ] [ 1 ]          <- p1's answer
--   r=2 [ 3 ] [ 2 ] [ 1 ] [clue p2 ←]
--   r=3 [ 3 ] [ 2 ] [ 1 ] [clue p3 ←]
--
-- p1: clue (0,0), answer drops into (1,0) then turns left along row 1 —
--     a bent arrow; the bend is derived from the path, not stored.
-- p2: clue (2,0), answer along row 2.
-- p3: clue (3,0), answer along row 3.
-- Clues/answers are placeholders; each answer's length must match its path.
--
-- Uses upsert so it works whether or not the earlier board-2 insert ran.
-- Run this in the Supabase SQL editor (boards has no anon write policy).

insert into boards (id, title, status, rows, cols, cells, placements)
values (
  'board-2',
  '4x4 Board',
  'published',
  4, 4,
  '[
    [ {"role":"open"}, {"role":"block"}, {"role":"block"}, {"role":"block"} ],
    [ {"role":"open"}, {"role":"open"},  {"role":"open"},  {"role":"open"}  ],
    [ {"role":"open"}, {"role":"open"},  {"role":"open"},  {"role":"open"}  ],
    [ {"role":"open"}, {"role":"open"},  {"role":"open"},  {"role":"open"}  ]
  ]'::jsonb,
  '[
    {
      "id": "p1",
      "clueCellPos": {"r": 0, "c": 0},
      "path": [
        {"r": 1, "c": 0},
        {"r": 1, "c": 1},
        {"r": 1, "c": 2},
        {"r": 1, "c": 3}
      ],
      "snapshot": { "clue": "חיית מחמד מגרגרת", "answer": "חתול", "length": 4 }
    },
    {
      "id": "p2",
      "clueCellPos": {"r": 2, "c": 0},
      "path": [
        {"r": 2, "c": 1},
        {"r": 2, "c": 2},
        {"r": 2, "c": 3}
      ],
      "snapshot": { "clue": "חיית מחמד נובחת", "answer": "כלב", "length": 3 }
    },
    {
      "id": "p3",
      "clueCellPos": {"r": 3, "c": 0},
      "path": [
        {"r": 3, "c": 1},
        {"r": 3, "c": 2},
        {"r": 3, "c": 3}
      ],
      "snapshot": { "clue": "מאירה ביום", "answer": "שמש", "length": 3 }
    }
  ]'::jsonb
)
on conflict (id) do update set
  title = excluded.title,
  status = excluded.status,
  rows = excluded.rows,
  cols = excluded.cols,
  cells = excluded.cells,
  placements = excluded.placements;
