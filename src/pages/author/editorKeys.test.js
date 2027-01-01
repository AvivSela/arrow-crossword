import { describe, expect, it } from 'vitest'
import { clamp, editorKey } from './editorKeys'

const at = { r: 1, c: 1, rows: 3, cols: 4, onCell: true, readOnly: false, mode: 'clues', oneClue: true }
const press = (key, over, mods) => editorKey({ key, ...mods }, { ...at, ...over })

describe('clamp', () => {
  it('keeps a number inside a size', () => {
    expect([clamp(-1, 3), clamp(1, 3), clamp(5, 3)]).toEqual([0, 1, 2])
  })
})

describe('editorKey', () => {
  it('moves as seen on a right-to-left grid, and to the ends of a row', () => {
    for (const [key, r, c] of [
      ['ArrowUp', 0, 1],
      ['ArrowDown', 2, 1],
      ['ArrowLeft', 1, 2],
      ['ArrowRight', 1, 0],
      ['Home', 1, 0],
      ['End', 1, 3],
    ])
      expect(press(key)).toEqual({ type: 'move', r, c })
    expect(press('ArrowUp', { r: 0 })).toEqual({ type: 'move', r: 0, c: 1 })
  })

  it('edits on F2, and clicks on Enter and Space', () => {
    expect(press('F2', { onCell: false })).toEqual({ type: 'edit' })
    expect(press('Enter')).toEqual({ type: 'click' })
    expect(press(' ', {}, { shiftKey: true })).toEqual({ type: 'click' })
  })

  it('adds a second clue with Shift+Enter, only in clues mode on a one-clue cell', () => {
    const shift = { shiftKey: true }
    expect(press('Enter', {}, shift)).toEqual({ type: 'second' })
    expect(press('Enter', { mode: 'cells' }, shift)).toEqual({ type: 'click' })
    expect(press('Enter', { oneClue: false }, shift)).toEqual({ type: 'click' })
  })

  it('only takes Enter from a read-only board', () => {
    expect(press('Enter', { readOnly: true })).toEqual({ type: 'none' })
  })

  it('leaves other keys alone', () => {
    expect(press('a')).toBeNull()
    expect(press('Enter', { onCell: false })).toBeNull()
    for (const mod of ['altKey', 'ctrlKey', 'metaKey']) expect(press('ArrowUp', {}, { [mod]: true })).toBeNull()
  })
})
