-- Creates (or replaces) board-4: a 6x6 Hebrew arrow crossword, listed.
--
-- The grid renders RTL (c = 0 is drawn at the RIGHT edge), so "left on
-- screen" means logically increasing c. Layout as seen on screen
-- (clue cells show the placement id and arrow; ■ = block):
--
--         c=5     c=4   c=3     c=2   c=1     c=0
--   r=0 [p5 ↓ ] [ ■ ] [ ■  ]  [ ■ ] [p4 ↓ ] [ ■  ]
--   r=1 [ ת   ] [ ל ] [ ו  ]  [ כ ] [ מ   ] [p1 ←]
--   r=2 [ פ   ] [ ■ ] [p6 ↓]  [ ■ ] [ ר   ] [ ■  ]
--   r=3 [ ר   ] [ ת ] [ נ  ]  [ ס ] [ פ   ] [p2 ←]
--   r=4 [ י   ] [ ■ ] [ ח  ]  [ ■ ] [ ס   ] [ ■  ]
--   r=5 [ ט   ] [ י ] [ ש  ]  [ כ ] [ ת   ] [p3 ←]
--
-- Placements (all answers use regular letters, no finals):
--   p1  clue (1,0)  row 1, c1..c5    "חנות שכונתית קטנה"       מכולת
--   p2  clue (3,0)  row 3, c1..c5    "כלי נגינה עם קלידים"     פסנתר
--   p3  clue (5,0)  row 5, c1..c5    "טבעת או שרשרת"           תכשיט
--   p4  clue (0,1)  col 1, r1..r5    "מקום בדירה תחת השמיים"   מרפסת
--   p5  clue (0,5)  col 5, r1..r5    "רשימת המנות במסעדה"      תפריט
--   p6  clue (2,3)  col 3, r3..r5    "זוחל ארוך בלי רגליים"    נחש
-- Crossings: (1,1) p1/p4, (3,1) p2/p4, (5,1) p3/p4, (1,5) p1/p5,
--   (3,5) p2/p5, (5,5) p3/p5, (3,3) p2/p6, (5,3) p3/p6.
--
-- Uses upsert so it works whether or not board-4 already exists.
-- Run this in the Supabase SQL editor (boards has no anon write policy).

insert into boards (id, title, status, listed, rows, cols, cells, placements)
values (
  'board-4',
  'תשבץ חצים 6×6',
  'published',
  true,
  6, 6,
  '[
    [ {"role":"block"}, {"role":"open"},  {"role":"block"}, {"role":"block"}, {"role":"block"}, {"role":"open"}  ],
    [ {"role":"open"},  {"role":"open"},  {"role":"open"},  {"role":"open"},  {"role":"open"},  {"role":"open"}  ],
    [ {"role":"block"}, {"role":"open"},  {"role":"block"}, {"role":"open"},  {"role":"block"}, {"role":"open"}  ],
    [ {"role":"open"},  {"role":"open"},  {"role":"open"},  {"role":"open"},  {"role":"open"},  {"role":"open"}  ],
    [ {"role":"block"}, {"role":"open"},  {"role":"block"}, {"role":"open"},  {"role":"block"}, {"role":"open"}  ],
    [ {"role":"open"},  {"role":"open"},  {"role":"open"},  {"role":"open"},  {"role":"open"},  {"role":"open"}  ]
  ]'::jsonb,
  '[
    {
      "id": "p1",
      "clueCellPos": {"r": 1, "c": 0},
      "path": [
        {"r": 1, "c": 1},
        {"r": 1, "c": 2},
        {"r": 1, "c": 3},
        {"r": 1, "c": 4},
        {"r": 1, "c": 5}
      ],
      "snapshot": { "clue": "חנות שכונתית קטנה", "answer": "מכולת", "length": 5 }
    },
    {
      "id": "p2",
      "clueCellPos": {"r": 3, "c": 0},
      "path": [
        {"r": 3, "c": 1},
        {"r": 3, "c": 2},
        {"r": 3, "c": 3},
        {"r": 3, "c": 4},
        {"r": 3, "c": 5}
      ],
      "snapshot": { "clue": "כלי נגינה עם קלידים", "answer": "פסנתר", "length": 5 }
    },
    {
      "id": "p3",
      "clueCellPos": {"r": 5, "c": 0},
      "path": [
        {"r": 5, "c": 1},
        {"r": 5, "c": 2},
        {"r": 5, "c": 3},
        {"r": 5, "c": 4},
        {"r": 5, "c": 5}
      ],
      "snapshot": { "clue": "טבעת או שרשרת", "answer": "תכשיט", "length": 5 }
    },
    {
      "id": "p4",
      "clueCellPos": {"r": 0, "c": 1},
      "path": [
        {"r": 1, "c": 1},
        {"r": 2, "c": 1},
        {"r": 3, "c": 1},
        {"r": 4, "c": 1},
        {"r": 5, "c": 1}
      ],
      "snapshot": { "clue": "מקום בדירה תחת השמיים", "answer": "מרפסת", "length": 5 }
    },
    {
      "id": "p5",
      "clueCellPos": {"r": 0, "c": 5},
      "path": [
        {"r": 1, "c": 5},
        {"r": 2, "c": 5},
        {"r": 3, "c": 5},
        {"r": 4, "c": 5},
        {"r": 5, "c": 5}
      ],
      "snapshot": { "clue": "רשימת המנות במסעדה", "answer": "תפריט", "length": 5 }
    },
    {
      "id": "p6",
      "clueCellPos": {"r": 2, "c": 3},
      "path": [
        {"r": 3, "c": 3},
        {"r": 4, "c": 3},
        {"r": 5, "c": 3}
      ],
      "snapshot": { "clue": "זוחל ארוך בלי רגליים", "answer": "נחש", "length": 3 }
    }
  ]'::jsonb
)
on conflict (id) do update set
  title = excluded.title,
  status = excluded.status,
  listed = excluded.listed,
  rows = excluded.rows,
  cols = excluded.cols,
  cells = excluded.cells,
  placements = excluded.placements;
