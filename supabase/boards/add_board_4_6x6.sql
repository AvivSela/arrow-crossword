-- Creates (or replaces) board-4: a 6x6 Hebrew arrow crossword, listed. The home page's demo board is a
-- copy of it (src/landing/demoPuzzle.js).
--
-- The grid renders RTL: c = 0 is drawn at the RIGHT edge. Cells are (row, column).
--
-- Placements (all answers use regular letters, no finals):
--   p1   clue (1,2)  "בן הנכד"  נינ
--   p2   clue (1,1)  "מלכת הפופ"  מדונה
--   p3   clue (3,1)  "נמצא מעל הצוואר"  ראש
--   p4   clue (5,0)  "נברשות ואהילים, למשל"  מנורות
--   p5   clue (5,0)  "אומה"  עמ
--   p6   clue (5,3)  "צד, היבט"  פנ
--   p7   clue (2,0)  "מי שילדה"  אמ
--   p8   clue (3,1)  "זז"  נע
--   p9   clue (1,2)  "מול הצפון"  דרומ
--   p10  clue (0,2)  "החודש הראשון"  ינואר
--   p11  clue (0,4)  "עוף לילה חכם"  ינשופ
--   p12  clue (0,4)  "צומח על הגדה"  קנה
--   p13  clue (3,5)  "יללן ממשפחת הכלביים"  תנ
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
    [{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}],
    [{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}],
    [{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}],
    [{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}],
    [{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}],
    [{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}]
  ]'::jsonb,
  '[
    {"id":"p1","clueCellPos":{"r":1,"c":2},"path":[{"r":1,"c":3},{"r":1,"c":4},{"r":1,"c":5}],"snapshot":{"clue":"בן הנכד","answer":"נינ","length":3}},
    {"id":"p2","clueCellPos":{"r":1,"c":1},"path":[{"r":2,"c":1},{"r":2,"c":2},{"r":2,"c":3},{"r":2,"c":4},{"r":2,"c":5}],"snapshot":{"clue":"מלכת הפופ","answer":"מדונה","length":5}},
    {"id":"p3","clueCellPos":{"r":3,"c":1},"path":[{"r":3,"c":2},{"r":3,"c":3},{"r":3,"c":4}],"snapshot":{"clue":"נמצא מעל הצוואר","answer":"ראש","length":3}},
    {"id":"p4","clueCellPos":{"r":5,"c":0},"path":[{"r":4,"c":0},{"r":4,"c":1},{"r":4,"c":2},{"r":4,"c":3},{"r":4,"c":4},{"r":4,"c":5}],"snapshot":{"clue":"נברשות ואהילים, למשל","answer":"מנורות","length":6}},
    {"id":"p5","clueCellPos":{"r":5,"c":0},"path":[{"r":5,"c":1},{"r":5,"c":2}],"snapshot":{"clue":"אומה","answer":"עמ","length":2}},
    {"id":"p6","clueCellPos":{"r":5,"c":3},"path":[{"r":5,"c":4},{"r":5,"c":5}],"snapshot":{"clue":"צד, היבט","answer":"פנ","length":2}},
    {"id":"p7","clueCellPos":{"r":2,"c":0},"path":[{"r":3,"c":0},{"r":4,"c":0}],"snapshot":{"clue":"מי שילדה","answer":"אמ","length":2}},
    {"id":"p8","clueCellPos":{"r":3,"c":1},"path":[{"r":4,"c":1},{"r":5,"c":1}],"snapshot":{"clue":"זז","answer":"נע","length":2}},
    {"id":"p9","clueCellPos":{"r":1,"c":2},"path":[{"r":2,"c":2},{"r":3,"c":2},{"r":4,"c":2},{"r":5,"c":2}],"snapshot":{"clue":"מול הצפון","answer":"דרומ","length":4}},
    {"id":"p10","clueCellPos":{"r":0,"c":2},"path":[{"r":0,"c":3},{"r":1,"c":3},{"r":2,"c":3},{"r":3,"c":3},{"r":4,"c":3}],"snapshot":{"clue":"החודש הראשון","answer":"ינואר","length":5}},
    {"id":"p11","clueCellPos":{"r":0,"c":4},"path":[{"r":1,"c":4},{"r":2,"c":4},{"r":3,"c":4},{"r":4,"c":4},{"r":5,"c":4}],"snapshot":{"clue":"עוף לילה חכם","answer":"ינשופ","length":5}},
    {"id":"p12","clueCellPos":{"r":0,"c":4},"path":[{"r":0,"c":5},{"r":1,"c":5},{"r":2,"c":5}],"snapshot":{"clue":"צומח על הגדה","answer":"קנה","length":3}},
    {"id":"p13","clueCellPos":{"r":3,"c":5},"path":[{"r":4,"c":5},{"r":5,"c":5}],"snapshot":{"clue":"יללן ממשפחת הכלביים","answer":"תנ","length":2}}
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
