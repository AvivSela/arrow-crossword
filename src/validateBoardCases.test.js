// The structural cases shared with the SQL check (see src/__fixtures__/boardCases.js).

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { boardCasesSql } from '../scripts/gen-board-cases-sql.mjs'
import { boardCases } from './__fixtures__/boardCases.js'
import { validateBoard } from './validateBoard.js'

describe('shared board cases', () => {
  it.each(boardCases)('$name', ({ board, rules }) => {
    const got = [...new Set(validateBoard(board).errors.map((e) => e.rule))].sort()
    expect(got).toEqual([...rules].sort())
  })

  it('supabase/tests/board-structure-check.sql is up to date (run node scripts/gen-board-cases-sql.mjs)', () => {
    const file = readFileSync(new URL('../supabase/tests/board-structure-check.sql', import.meta.url), 'utf8')
    expect(file).toBe(boardCasesSql())
  })
})
