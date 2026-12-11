// Asserts the editor draft <-> boards row mapping in src/boardDrafts.js is lossless, using a fixture with
// inline text and a two-clue cell (ported from scripts/draft-roundtrip.mjs).

import { strict as assert } from 'node:assert'
import { describe, it } from 'vitest'
import { forkRow, fromRow, toRow } from './boardDrafts.js'
import { pairKey } from './clueBankRules.js'

const open = { role: 'open' }
const draft = {
  id: 'b-0123456789',
  title: 'לוח בדיקה',
  description: 'תיאור קצר',
  rows: 3,
  cols: 4,
  cells: [
    [open, open, open, open],
    [open, open, open, { role: 'block' }],
    [open, open, open, open],
  ],
  placements: [
    // Two clues share the clue cell (0,0).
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
    // Unfinished placement (no path yet) must survive too.
    { clueCellPos: { r: 2, c: 0 }, path: [], snapshot: { clue: '', answer: '' } },
  ],
}

const row = toRow(draft)

// A published row (frozen snapshots).
const published = {
  id: 'b-x',
  ...row,
  placements: draft.placements.map((p, i) => ({
    id: `p${i + 1}`,
    clueCellPos: p.clueCellPos,
    path: p.path,
    snapshot: { clue: p.snapshot.clue, answer: p.snapshot.answer, length: p.path.length },
  })),
}

const bank = new Map([
  ['c-1', { clue: 'מילת ברכה', answer: 'שלום' }],
  ['c-2', { clue: 'כוכב יום', answer: 'שמש' }],
])
const linked = {
  ...draft,
  placements: [
    { ...draft.placements[0], clueId: 'c-1' },
    { ...draft.placements[1], clueId: 'c-2' },
    draft.placements[2], // pending
  ],
}
const linkedRow = toRow(linked)

describe('toRow / fromRow', () => {
  it('a pending placement is written as exactly { clueCellPos, path }, no text', () => {
    assert.deepEqual(Object.keys(row).sort(), ['cells', 'cols', 'description', 'placements', 'rows', 'title'])
    for (const p of row.placements) assert.deepEqual(Object.keys(p).sort(), ['clueCellPos', 'path'])
  })

  it('legacy inline fields on a stored row are ignored; the placement loads blank', () => {
    const legacy = {
      id: draft.id,
      ...row,
      placements: draft.placements.map((p) => ({
        clueCellPos: p.clueCellPos,
        path: p.path,
        clue: p.snapshot.clue,
        answer: p.snapshot.answer,
      })),
    }
    for (const p of fromRow(legacy).placements) assert.deepEqual(p.snapshot, { clue: '', answer: '' })
  })

  it('a published row (frozen snapshots) still reads into the editor shape', () => {
    assert.deepEqual(fromRow(published).placements, draft.placements)
  })

  it('a linked placement is written as exactly { clueCellPos, path, clueId }; a pending one carries no text', () => {
    assert.deepEqual(Object.keys(linkedRow.placements[0]).sort(), ['clueCellPos', 'clueId', 'path'])
    assert.equal(linkedRow.placements[0].clueId, 'c-1')
    assert.deepEqual(Object.keys(linkedRow.placements[2]).sort(), ['clueCellPos', 'path'])
  })

  it('stored clueId in the bank -> snapshot filled from the bank, clueId kept', () => {
    assert.deepEqual(fromRow({ id: draft.id, ...linkedRow }, bank), linked)
  })

  it('stored clueId not in the bank (or no bank) -> blank snapshot, clueId kept, no throw', () => {
    for (const b of [new Map(), undefined]) {
      const orphan = fromRow({ id: 'b-o', ...linkedRow }, b).placements[0]
      assert.equal(orphan.clueId, 'c-1')
      assert.deepEqual(orphan.snapshot, { clue: '', answer: '' })
      assert.deepEqual(orphan.path, linked.placements[0].path)
    }
  })

  it('saving a draft whose clues did not resolve keeps their ids', () => {
    assert.deepEqual(toRow(fromRow({ id: 'b-o', ...linkedRow }, new Map())), linkedRow)
  })

  it('a published row that also carries clueId reads its snapshot, not the bank, and keeps the id', () => {
    const publishedWithId = {
      id: 'b-p',
      ...row,
      placements: published.placements.map((p, i) => ({ ...p, clueId: `c-${i}` })),
    }
    assert.deepEqual(
      fromRow(publishedWithId, bank).placements,
      draft.placements.map((p, i) => ({ ...p, clueId: `c-${i}` }))
    )
  })
})

describe('description', () => {
  it('a row without the column reads as an empty description', () => {
    const { description: _, ...old } = row
    assert.equal(fromRow({ id: 'b-old', ...old }).description, '')
  })
})

describe('forkRow (B5)', () => {
  // A published row becomes a draft row whose placements are { clueCellPos, path, clueId }, with ids from the
  // forker's bank (pair -> id); no ids, snapshot or inline text carry over.
  const idByPair = new Map([
    [pairKey({ clue: 'מילת ברכה', answer: 'שלום' }), 'f-1'],
    [pairKey({ clue: 'כוכב יום', answer: 'שמש' }), 'f-2'],
    [pairKey({ clue: '', answer: '' }), 'f-3'],
  ])
  const fork = forkRow(published, idByPair)

  it('writes only the grant-allowed columns and { clueCellPos, path, clueId } placements', () => {
    assert.deepEqual(Object.keys(fork).sort(), ['cells', 'cols', 'description', 'placements', 'rows', 'title'])
    for (const p of fork.placements) assert.deepEqual(Object.keys(p).sort(), ['clueCellPos', 'clueId', 'path'])
    assert.deepEqual(
      fork.placements.map((p) => p.clueId),
      ['f-1', 'f-2', 'f-3']
    )
    assert.equal(fork.title, published.title)
    assert.equal(fork.description, published.description)
  })

  it('opens in the editor with the same clues and answers once the bank holds those ids', () => {
    const forkBank = new Map([
      ['f-1', { clue: 'מילת ברכה', answer: 'שלום' }],
      ['f-2', { clue: 'כוכב יום', answer: 'שמש' }],
      ['f-3', { clue: '', answer: '' }],
    ])
    assert.deepEqual(
      fromRow({ id: 'b-new', ...fork }, forkBank).placements.map((p) => p.snapshot),
      fromRow(published).placements.map((p) => p.snapshot)
    )
  })

  it('throws when a pair has no bank id (a bug, not a silent blank)', () => {
    assert.throws(() => forkRow(published, new Map()), /no clue bank id/)
  })

  it('forks a source with no placements to an empty draft', () => {
    assert.deepEqual(forkRow({ ...published, placements: [] }, new Map()).placements, [])
  })
})

describe('missing optional columns', () => {
  it('reads a row without placements as having none', () => {
    const { placements: _, ...bare } = row
    assert.deepEqual(fromRow({ id: 'b-bare', ...bare }).placements, [])
  })

  it('forks a source without a description to an empty one', () => {
    const { description: _, ...old } = published
    assert.equal(forkRow({ ...old, placements: [] }, new Map()).description, '')
  })
})

describe('pictures', () => {
  const images = [{ r: 0, c: 0, src: 'u/a.webp' }]
  const row = { id: 'b', title: 't', rows: 2, cols: 2, cells: [], placements: [], images }

  it('survive loading, saving and copying', () => {
    assert.deepEqual(toRow(fromRow(row)).images, images)
    assert.deepEqual(forkRow(row, new Map()).images, images)
  })

  it('are not written back to a row without the column', () => {
    const { images: _, ...old } = row
    assert.equal('images' in toRow(fromRow(old)), false)
    assert.equal('images' in forkRow(old, new Map()), false)
  })
})

describe('fromRow: pictures', () => {
  it('gives a pending picture clue its fixed text', () => {
    const row = {
      ...draft,
      images: [{ r: 0, c: 0, src: 'u/a.webp' }],
      placements: [{ clueCellPos: { r: 1, c: 1 }, path: [] }],
    }
    assert.deepEqual(fromRow(row).placements[0].snapshot, { clue: 'תמונה', answer: '' })
  })

  it('unlinks a picture clue whose bank text was changed', () => {
    const row = {
      ...draft,
      images: [{ r: 0, c: 0, src: 'u/a.webp' }],
      placements: [{ clueCellPos: { r: 0, c: 0 }, path: [], clueId: 'c1' }],
    }
    const bank = new Map([['c1', { clue: 'מי', answer: 'אב' }]])
    assert.deepEqual(fromRow(row, bank).placements[0], {
      clueCellPos: { r: 0, c: 0 },
      path: [],
      snapshot: { clue: 'תמונה', answer: 'אב' },
    })
  })
})
