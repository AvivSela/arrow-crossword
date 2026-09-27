-- Adds a vertical placement to board-1, crossing the existing "APPLE"
-- placement (p1) at its second letter, 'P' — cell (r:0, c:2).
--
-- New placement p2: clue "למעלה" (up/upward), answer "UP", 2 letters.
-- clueCellPos (r:2, c:2), path [(r:1,c:2), (r:0,c:2)] — arrow points up,
-- from the clue cell toward the crossing cell.
--
-- Grid grows from 1x6 to 3x6. Cells not used by either word are marked
-- "block". Run this in the Supabase SQL editor (RLS blocks anon writes,
-- matching clue_bank's pattern — see 0001_create_clue_bank.sql header).

update boards
set
  rows = 3,
  cells = '[
    [ {"role":"open"}, {"role":"open"}, {"role":"open"}, {"role":"open"}, {"role":"open"}, {"role":"open"} ],
    [ {"role":"block"}, {"role":"block"}, {"role":"open"}, {"role":"block"}, {"role":"block"}, {"role":"block"} ],
    [ {"role":"block"}, {"role":"block"}, {"role":"open"}, {"role":"block"}, {"role":"block"}, {"role":"block"} ]
  ]'::jsonb,
  placements = placements || '[
    {
      "id": "p2",
      "clueCellPos": {"r": 2, "c": 2},
      "path": [
        {"r": 1, "c": 2},
        {"r": 0, "c": 2}
      ],
      "snapshot": {
        "clue": "למעלה",
        "answer": "UP",
        "length": 2
      }
    }
  ]'::jsonb
where id = 'board-1';
