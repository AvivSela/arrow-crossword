-- Raises the maximum board size from 15 x 15 to 21 x 21 (matches MAX_SIZE in src/boardRender.js).
-- Same constraint as 0002_boards_authoring.sql, only the rows/cols bounds and the
-- cells row-count bound change. Run after 0002. The bidi-override range is written
-- as characters (U+202A-202E, U+2066-2069), as in 0002.
alter table boards drop constraint if exists boards_limits_check;
alter table boards add  constraint boards_limits_check check (
      rows between 1 and 21 and cols between 1 and 21
  and char_length(title) between 1 and 80
  and title !~ '[\u0001-\u001F\u202A-\u202E\u2066-\u2069]'   -- control + bidi-override chars
  and jsonb_typeof(cells) = 'array'      and jsonb_array_length(cells) <= 21
  and jsonb_typeof(placements) = 'array' and jsonb_array_length(placements) <= 150
  and octet_length(cells::text) <= 20000
  and octet_length(placements::text) <= 150000
);
