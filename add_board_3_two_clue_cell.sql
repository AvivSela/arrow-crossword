-- Creates (or replaces) board-3: a 4x4 board exercising clue cells that hold
-- TWO clues (stacked top/bottom, first placement in the array = top half).
--
-- The grid renders RTL (c = 0 is drawn at the RIGHT edge), so "left on
-- screen" means logically increasing c. Layout as seen on screen:
--
--        c=3   c=2   c=1   c=0
--   r=0 [ 3 ] [ 2 ] [ 1 ] [clue A: p1 ↓ / p2 ←]
--   r=1 [ ■ ] [ ■ ] [clue B: p3 ↓ / p4 ↓←] [ 1 ]   <- p1's answer
--   r=2 [ 3 ] [ 2 ] [ 1 ] [ 2 ]
--   r=3 [ ■ ] [ ■ ] [ 2 ] [ 3 ]
--
-- Clue cell A (0,0): p1 goes down the right column, p2 goes left along row 0
--   (different directions).
-- Clue cell B (1,1): p3 and p4 both enter (2,1) going down, so the two arrows
--   leave the same edge side by side. p3 continues straight down; p4 bends
--   left along row 2. They share (2,1), so both answers must start with the
--   same letter (crossing agreement: א).
-- Clues/answers are placeholders; each answer's length must match its path.
--
-- Uses upsert so it works whether or not board-3 already exists.
-- Run this in the Supabase SQL editor (boards has no anon write policy).
-- To view it: set BOARD_ID = 'board-3' in src/App.jsx and give SESSION_ID a
-- fresh UUID (each board needs its own solver_sessions row).

insert into boards (id, title, status, rows, cols, cells, placements)
values (
  'board-3',
  'Two-clue cells',
  'published',
  4, 4,
  '[
    [ {"role":"open"},  {"role":"open"},  {"role":"open"},  {"role":"open"}  ],
    [ {"role":"open"},  {"role":"open"},  {"role":"block"}, {"role":"block"} ],
    [ {"role":"open"},  {"role":"open"},  {"role":"open"},  {"role":"open"}  ],
    [ {"role":"open"},  {"role":"open"},  {"role":"block"}, {"role":"block"} ]
  ]'::jsonb,
  '[
    {
      "id": "p1",
      "clueCellPos": {"r": 0, "c": 0},
      "path": [
        {"r": 1, "c": 0},
        {"r": 2, "c": 0},
        {"r": 3, "c": 0}
      ],
      "snapshot": { "clue": "חבר נאמן של האדם", "answer": "כלב", "length": 3 }
    },
    {
      "id": "p2",
      "clueCellPos": {"r": 0, "c": 0},
      "path": [
        {"r": 0, "c": 1},
        {"r": 0, "c": 2},
        {"r": 0, "c": 3}
      ],
      "snapshot": { "clue": "מאירה ביום", "answer": "שמש", "length": 3 }
    },
    {
      "id": "p3",
      "clueCellPos": {"r": 1, "c": 1},
      "path": [
        {"r": 2, "c": 1},
        {"r": 3, "c": 1}
      ],
      "snapshot": { "clue": "הורה", "answer": "אב", "length": 2 }
    },
    {
      "id": "p4",
      "clueCellPos": {"r": 1, "c": 1},
      "path": [
        {"r": 2, "c": 1},
        {"r": 2, "c": 2},
        {"r": 2, "c": 3}
      ],
      "snapshot": { "clue": "אח שלי", "answer": "אחי", "length": 3 }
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
