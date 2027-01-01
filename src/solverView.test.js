import { describe, expect, it } from 'vitest'
import { analyzeBoard } from './boardRender'
import { fillNotice, showsCheckLine, squareText } from './solverView'

const pos = (r, c) => ({ r, c })
const word = { id: 'w', clueCellPos: pos(0, 0), path: [pos(0, 1), pos(0, 2)], snapshot: { clue: 'שמש', answer: 'אב' } }
const board = { id: 'b', title: 't', rows: 1, cols: 3, cells: [], placements: [word] }
const s = { pencilNotCounted: 'pencil', fullNotSolved: 'wrong' }

describe('fillNotice', () => {
  const session = { board, analysis: analyzeBoard(board), filled: {}, pencil: {}, solved: false, pendingCells: [] }
  const notice = (values) => fillNotice(s, { ...session, ...values })

  it('tells a full wrong board from one with pencil letters', () => {
    expect(notice({ filled: { '0,1': 'א', '0,2': 'ג' } })).toEqual({ mistake: true, text: 'wrong' })
    expect(notice({ filled: { '0,1': 'א' }, pencil: { '0,2': 'ב' } })).toEqual({ mistake: false, text: 'pencil' })
  })

  it.each([
    ['there are empty squares', {}],
    ['the letters are right', { filled: { '0,1': 'א', '0,2': 'ב' } }],
    ['the board is solved', { filled: { '0,1': 'א', '0,2': 'ג' }, solved: true }],
    ['letters are not saved', { filled: { '0,1': 'א', '0,2': 'ג' }, pendingCells: ['0,2'] }],
  ])('says nothing when %s', (_, values) => {
    expect(notice(values).mistake).toBe(false)
    expect(notice(values).text).toBeFalsy()
  })
})

describe('squareText', () => {
  const words = { square: (...args) => args.join('|') }
  const keyAt = (p, i) => `${p.path[i].r},${p.path[i].c}`
  const cursor = { active: { i: 1 }, activePlacement: word, keyAt }

  it('is empty without a cursor', () => {
    expect(squareText(words, { active: null, activePlacement: null, keyAt }, { filled: {}, pencil: {} })).toBe('')
  })

  it('names the square and its letter, in ink or in pencil', () => {
    expect(squareText(words, cursor, { filled: { '0,2': 'ב' }, pencil: {} })).toBe('2|2|ב|false')
    expect(squareText(words, cursor, { filled: {}, pencil: { '0,2': 'ג' } })).toBe('2|2|ג|true')
  })
})

describe('showsCheckLine', () => {
  const result = { n: 2, penciled: ['0,1'] }

  it('shows while a passed-over letter is still in pencil and the time is not over', () => {
    expect(showsCheckLine(result, 1, { '0,1': 'א' })).toBe(true)
    expect(showsCheckLine(result, 2, { '0,1': 'א' })).toBe(false)
    expect(showsCheckLine(result, 1, {})).toBe(false)
    expect(showsCheckLine(null, 0, {})).toBe(false)
  })
})
