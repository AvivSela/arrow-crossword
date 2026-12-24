// @ts-check
// A board as an ipuz v2 ArrowWord (http://ipuz.org/v2). Pure (no Supabase import), so it runs under plain Node.
// ipuz positions are [column, row] from 0, and its first column is the left edge as seen on screen, so columns are
// flipped here. Stored coordinates are never changed.

import { answerLetters, cellKey, imageCells, normalizeLetter } from './boardRender.js'

const CHARSET = 'אבגדהוזחטיכלמנסעפצקרשת'

/** @param {string} text */
const escapeHtml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// The letter each path cell holds, or 0 while no answer through it has one.
/** @param {import('./types.js').Placement[]} placements */
function pathLetters(placements) {
  /** @type {Map<string, string | 0>} */
  const letters = new Map()
  for (const { path, snapshot } of placements) {
    const answer = answerLetters(snapshot.answer)
    path.forEach(({ r, c }, i) => {
      const key = cellKey(r, c)
      if (!letters.get(key)) letters.set(key, normalizeLetter(answer[i] ?? '') ?? 0)
    })
  }
  return letters
}

// `puzzle` and `solution`. A block wins over an answer, and an answer over a clue or a picture.
/** @param {import('./types.js').Draft} draft */
function grids({ cells, placements }) {
  const letters = pathLetters(placements)
  const taken = new Set(
    placements
      .flatMap((p) => [p.clueCellPos, ...(p.pictureAt ? imageCells(p.pictureAt) : [])])
      .map(({ r, c }) => cellKey(r, c))
  )
  const pairs = cells.map((row, r) =>
    row
      .map((cell, c) => {
        const key = cellKey(r, c)
        const letter = letters.get(key)
        if (cell.role === 'block') return ['#', '#']
        if (letter !== undefined) return [0, letter]
        return taken.has(key) ? ['#', '#'] : [0, 0]
      })
      .reverse()
  )
  return {
    puzzle: pairs.map((row) => row.map(([given]) => given)),
    solution: pairs.map((row) => row.map(([, value]) => value)),
  }
}

/**
 * Takes a finished or unfinished draft. No ids or author details are written.
 * @param {import('./types.js').Draft} draft
 * @param {{ imageUrl: (src: string) => string }} io
 * @returns {object} the ipuz object
 */
export function toIpuz(draft, { imageUrl }) {
  const { rows, cols, placements } = draft
  /** @param {import('./types.js').Pos} pos */
  const at = ({ r, c }) => [cols - 1 - c, r]

  const clues = placements.map(({ clueCellPos, path, snapshot }) => ({
    location: at(clueCellPos),
    cells: path.map(at),
    clue: escapeHtml(snapshot.clue),
    answer: snapshot.answer,
    ...(snapshot.image && { image: imageUrl(snapshot.image) }),
  }))
  // A picture's stored top-left cell is its top-right one after the flip.
  const zones = placements.flatMap(({ pictureAt, snapshot }) => {
    if (!pictureAt || !snapshot.image) return []
    const { r, c } = pictureAt
    return [{ rect: [cols - 2 - c, r, cols - 1 - c, r + 1], style: { image: imageUrl(snapshot.image) } }]
  })

  return {
    version: 'http://ipuz.org/v2',
    kind: ['http://ipuz.org/crossword/arrowword#1'],
    origin: 'arrow-crossword',
    title: escapeHtml(draft.title),
    intro: escapeHtml(draft.description ?? ''),
    charset: CHARSET,
    dimensions: { width: cols, height: rows },
    clueplacement: 'blocks',
    ...grids(draft),
    ...(zones.length && { zones }),
    clues: { Clues: clues },
  }
}
