// Golden output for the author editor's pure helpers: boardToSql(draft) plus the validateBoard result for one
// fixed draft (a two-clue cell and a bent path). The expected text is the old scripts/author-golden.expected.txt,
// so a refactor of the editor UI that changes the export or validation fails here.

import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { boardToSql, toBoardRow } from './boardSql.js'
import { validateBoard } from './validateBoard.js'

const open = { role: 'open' }
const draft = {
  id: 'golden-board',
  title: 'לוח בדיקה',
  rows: 3,
  cols: 4,
  cells: [
    [open, open, open, open],
    [open, open, open, { role: 'block' }],
    [open, open, open, open],
  ],
  placements: [
    // Two clues share the clue cell (0,0): straight right, then bent (down, then right).
    {
      clueCellPos: { r: 0, c: 0 },
      path: [
        { r: 0, c: 1 },
        { r: 0, c: 2 },
        { r: 0, c: 3 },
      ],
      snapshot: { clue: 'מילת ברכה', answer: 'שלום' },
    },
    {
      clueCellPos: { r: 0, c: 0 },
      path: [
        { r: 1, c: 0 },
        { r: 1, c: 1 },
        { r: 1, c: 2 },
      ],
      snapshot: { clue: 'כוכב יום', answer: 'שמש' },
    },
    // Wrong length on purpose, so the validation output is non-trivial.
    {
      clueCellPos: { r: 2, c: 0 },
      path: [
        { r: 2, c: 1 },
        { r: 2, c: 2 },
      ],
      snapshot: { clue: 'חיה', answer: 'חתול' },
    },
  ],
}

const norm = (s) => s.replace(/\r\n/g, '\n')

describe('author golden', () => {
  it('boardToSql and validateBoard output match the recorded golden text', () => {
    const actual = `${boardToSql(draft)}\n${JSON.stringify(validateBoard(toBoardRow(draft)), null, 2)}\n`
    const expected = norm(readFileSync(new URL('./__fixtures__/author-golden.expected.txt', import.meta.url), 'utf8'))
    expect(actual).toBe(expected)
  })
})

describe('boardToSql description', () => {
  it('writes the description, escaping quotes', () => {
    const sql = boardToSql({ ...draft, description: "על ה'" })
    expect(sql).toContain('(id, title, description, status,')
    expect(sql).toContain("'על ה'''")
    expect(sql).toContain('description = excluded.description')
  })

  it('writes an empty description too, so that a re-run clears the old one', () => {
    const sql = boardToSql(draft)
    expect(sql).toContain("  'לוח בדיקה',\n  '',\n  'published',")
    expect(sql).toContain('description = excluded.description')
  })
})

describe('boardToSql header comment', () => {
  it('keeps a title or id with line breaks inside the comment', () => {
    for (const br of ['\n', '\r', '\r\n', '\u2028', '\u2029']) {
      const text = `x${br}drop table boards; --`
      const sql = boardToSql({ ...draft, id: text, title: text })
      const header = sql.slice(0, sql.indexOf('insert into'))
      for (const line of header.split(/\r\n|[\n\r\u2028\u2029]/)) expect(line).toMatch(/^(--|$)/)
      // The stored values are untouched.
      expect(sql).toContain(`values (\n  '${text}',\n  '${text}',`)
    }
  })

  it('says that only the first run publishes and lists the board', () => {
    expect(boardToSql(draft)).toMatch(/^-- .*listed = true.*\n-- .*status and listed/m)
  })

  it('publishes and lists a new board, and leaves both alone on a re-run', () => {
    const [insert, update] = boardToSql(draft).split('on conflict (id) do update set')
    expect(insert).toContain("'published',\n  true,")
    expect(update).not.toContain('listed')
    expect(update).not.toContain('status')
  })
})

describe('toBoardRow clueId', () => {
  it('keeps the clueId of a linked placement', () => {
    const [first, ...rest] = draft.placements
    const row = toBoardRow({ ...draft, placements: [{ ...first, clueId: 'k' }, ...rest] })
    expect(row.placements[0].clueId).toBe('k')
    expect(row.placements[1]).not.toHaveProperty('clueId')
  })
})

describe('pictures in the SQL export', () => {
  const images = [{ r: 0, c: 0, src: 'u/a.webp' }]

  it('writes the column only for a draft that has it', () => {
    expect(boardToSql(draft)).not.toContain('images')
    const sql = boardToSql({ ...draft, images })
    expect(sql).toContain('cells, placements, images)')
    expect(sql).toContain('"src": "u/a.webp"')
    expect(sql).toContain('images = excluded.images;')
    expect(boardToSql({ ...draft, images: [] })).toContain("'[]'::jsonb")
  })
})
