// Runs scripts/validate-board.mjs on files holding more than one board script.

import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { boardToSql } from './boardSql.js'

const script = fileURLToPath(new URL('../scripts/validate-board.mjs', import.meta.url))
const dir = mkdtempSync(join(tmpdir(), 'validate-board-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

const board = (id, answer) => ({
  id,
  // Text that looks like another insert must not be read as one.
  title: 'insert into boards (',
  rows: 1,
  cols: 4,
  cells: [Array.from({ length: 4 }, () => ({ role: 'open' }))],
  placements: [
    {
      clueCellPos: { r: 0, c: 0 },
      path: [1, 2, 3].map((c) => ({ r: 0, c })),
      snapshot: { clue: 'כוכב יום', answer },
    },
  ],
})

const validate = (...boards) => validateSql(boards.map(boardToSql).join('\n'))

function validateSql(sql) {
  const file = join(dir, 'boards.sql')
  writeFileSync(file, sql)
  try {
    return { code: 0, out: execFileSync(process.execPath, [script, file], { encoding: 'utf8' }) }
  } catch (e) {
    return { code: e.status, out: e.stdout }
  }
}

describe('validate-board.mjs on a .sql file', () => {
  it('checks every insert, not only the first', () => {
    const { code, out } = validate(board('good', 'שמש'), board('bad', 'שלום'))
    expect(out).toContain('(good): OK')
    expect(out).toContain('(bad): FAILED')
    expect(code).toBe(1)
  })

  it('passes when every board is valid', () => {
    const { code, out } = validate(board('one', 'שמש'), board('two', 'שמש'))
    expect(out.match(/: OK/g)).toHaveLength(2)
    expect(code).toBe(0)
  })

  it('fails an insert with more than one row, which it cannot check', () => {
    const second = boardToSql(board('bad', 'שלום'))
    const tuple = second.slice(second.indexOf('values (') + 'values '.length, second.indexOf('\non conflict'))
    const sql = boardToSql(board('good', 'שמש')).replace('\non conflict', () => `, ${tuple}\non conflict`)
    const { code, out } = validateSql(sql)
    expect(out).toContain('more than one row')
    expect(code).toBe(1)
  })

  it.each(['public.boards', '"boards"', 'public."boards"', '"public".boards', '"public" . "boards"'])(
    'checks an insert into %s',
    (table) => {
      const bad = boardToSql(board('bad', 'שלום')).replace('\ninsert into boards', `\ninsert into ${table}`)
      const { code, out } = validateSql(`${boardToSql(board('good', 'שמש'))}\n${bad}`)
      expect(out).toContain('(bad): FAILED')
      expect(code).toBe(1)
    }
  )
})
