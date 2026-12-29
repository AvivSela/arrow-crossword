import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DEMO_BOARD } from './demoPuzzle'

// The two JSON values of the script: cells, then placements.
const [cells, placements] = readFileSync('supabase/boards/add_board_4_6x6.sql', 'utf8')
  .split("'::jsonb")
  .slice(0, 2)
  .map((part) => JSON.parse(part.slice(part.lastIndexOf("'[") + 1)))

describe('the demo board', () => {
  it('is board-4 as its script creates it', () => {
    expect(DEMO_BOARD.cells).toEqual(cells)
    expect(DEMO_BOARD.placements).toEqual(placements)
  })
})
