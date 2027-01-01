import { expect, it, vi } from 'vitest'
import { answerCellClass, answerCellLabel } from './gridText'

const entry = (id, clue, answer) => ({ placement: { id, snapshot: { clue, answer } } })

const label = (cell) => {
  const cellLabel = vi.fn(() => 'label')
  answerCellLabel({
    cellLabel,
    row: 1,
    col: 2,
    letter: undefined,
    pencilLetter: undefined,
    pendingText: '',
    entries: [],
    activePid: undefined,
    pictureText: 'picture',
    wordLengthsText: (lengths) => `words ${lengths.join('+')}`,
    players: [],
    revealed: false,
    ...cell,
  })
  return cellLabel.mock.calls[0]
}

it('adds the word lengths to a clue of several words, and names a wordless picture', () => {
  const [, , , , , clues] = label({ entries: [entry('a', 'ברכה', 'שם טוב'), entry('b', '', 'אב')] })
  expect(clues).toEqual(['ברכה, words 2+3', 'picture'])
})

it('marks every cell state with its class', () => {
  const on = { inWord: true, isCursor: true, isRight: true, isWrong: true, isPending: true }
  expect(answerCellClass(on)).toBe('sv-cell sv-cell--answer is-word is-cursor is-right is-wrong is-pending')
  const off = { inWord: false, isCursor: false, isRight: false, isWrong: false, isPending: false }
  expect(answerCellClass(off)).toBe('sv-cell sv-cell--answer')
})
