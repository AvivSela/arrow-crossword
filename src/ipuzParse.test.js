// parseIpuz, bankPairs and cleanTitle (src/ipuz.js). Files are built as data here; the column flip itself is fixed by
// the golden file in ipuz.test.js.

import { strict as assert } from 'node:assert'
import { describe, it } from 'vitest'
import { bankPairs, cleanTitle, parseIpuz, toIpuz } from './ipuz.js'

const BASE = 'https://example.test/board-images/'
const io = {
  imageUrl: (src) => BASE + src,
  imageSrc: (url) => (url.startsWith(BASE) ? url.slice(BASE.length) : null),
}
const parse = (data) => parseIpuz(typeof data === 'string' ? data : JSON.stringify(data), io)

const open = { role: 'open' }
const block = { role: 'block' }
const at = (r, c) => ({ r, c })
const clue = (clueCellPos, path, text, answer, over = {}) => ({
  clueCellPos,
  path,
  snapshot: { clue: text, answer },
  ...over,
})
const board = (rows, cols, placements, over = {}) => ({
  title: 'לוח',
  description: '',
  rows,
  cols,
  cells: Array.from({ length: rows }, () => Array.from({ length: cols }, () => open)),
  placements,
  ...over,
})

// A 4 wide, 3 high file of another tool, counted from 0, with one clue along the top row.
const file = (over = {}) => ({
  version: 'http://ipuz.org/v2',
  kind: ['http://ipuz.org/crossword/arrowword#1'],
  dimensions: { width: 4, height: 3 },
  puzzle: [
    [0, 0, 0, '#'],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ],
  clues: { Clues: [entry()] },
  ...over,
})
const entry = (over = {}) => ({
  location: [3, 0],
  cells: [
    [2, 0],
    [1, 0],
    [0, 0],
  ],
  clue: 'כוכב יום',
  answer: 'שמש',
  ...over,
})
const withClues = (...list) => file({ clues: { Clues: list } })
const clues = (...list) => parse(withClues(...list)).draft.placements

describe('round trip', () => {
  const picture = `${'a'.repeat(36)}/${'b'.repeat(36)}.webp`
  const roundTrip = (draft) => {
    const result = parse(toIpuz(draft, io))
    assert.deepEqual(result.draft, draft)
    assert.deepEqual(result.leftOut, {
      fields: [],
      formatting: false,
      pictures: [],
      titleCut: false,
      descriptionCut: false,
    })
  }

  it('two clues in one cell, a bent path and a final letter at a crossing', () => {
    roundTrip(
      board(4, 4, [
        clue(at(0, 0), [at(0, 1), at(0, 2), at(0, 3)], 'א', 'שלם'),
        clue(at(0, 0), [at(1, 0), at(1, 1), at(1, 2)], 'ב', 'אבג'),
        clue(at(1, 3), [at(0, 3)], 'ג', 'מ'),
      ])
    )
  })

  it('spaces in an answer, blocks and unused cells, and HTML characters in text', () => {
    const text = 'a<b> & &lt; >'
    roundTrip(
      board(3, 5, [clue(at(0, 0), [at(0, 1), at(0, 2), at(0, 3), at(0, 4)], text, 'על יד')], {
        title: text,
        description: text,
        cells: [
          [open, open, open, open, open],
          [block, open, open, block, open],
          [open, open, block, open, open],
        ],
      })
    )
  })

  it('a picture', () => {
    roundTrip(
      board(3, 5, [
        {
          clueCellPos: at(1, 1),
          pictureAt: at(0, 0),
          path: [at(1, 2), at(1, 3)],
          snapshot: { clue: 'חתול', answer: 'אב', image: picture },
        },
      ])
    )
  })

  it('a clue with no path, one with no answer, and a path over a blocked cell', () => {
    roundTrip(
      board(2, 3, [clue(at(0, 0), [], 'א', 'אב'), clue(at(1, 0), [at(1, 1), at(1, 2)], 'ב', '')], {
        cells: [
          [open, open, open],
          [open, block, open],
        ],
      })
    )
  })
})

describe('positions and cells', () => {
  const first = (over) => parse(file(over)).draft

  it('flips columns', () => {
    const [p] = first().placements
    assert.deepEqual(p.clueCellPos, at(0, 0))
    assert.deepEqual(p.path, [at(0, 1), at(0, 2), at(0, 3)])
    assert.deepEqual(first({ clues: {} }).cells[0], [block, open, open, open])
  })

  it('reads a file with no 0 coordinate as counted from 1', () => {
    const one = {
      clues: {
        Clues: [
          entry({
            location: [4, '1'],
            cells: [
              [3, 1],
              [2, 1],
              ['1', 1],
            ],
          }),
        ],
      },
    }
    assert.deepEqual(first(one).placements[0].path, [at(0, 1), at(0, 2), at(0, 3)])
  })

  it('reads one of ours with nothing in the first row or column as counted from 0', () => {
    const ours = { origin: 'arrow-crossword', clues: { Clues: [entry({ location: [3, 1], cells: [[2, 1]] })] } }
    assert.deepEqual(first(ours).placements[0].clueCellPos, at(1, 0))
  })

  it('takes a 0 in a zone as counted from 0', () => {
    const zones = [{ rect: [0, 0, 1, 1] }]
    const { draft } = parse(file({ zones, clues: { Clues: [entry({ location: [3, 1], cells: [[2, 1]] })] } }))
    assert.deepEqual(draft.placements[0].clueCellPos, at(1, 0))
  })

  it('reads cells written as objects, custom block and empty, and a short grid', () => {
    const draft = first({
      block: 'X',
      empty: '.',
      puzzle: [
        [{ cell: '.' }, '.', {}, { cell: 'X' }],
        ['X', null, { cell: null }, '#'],
      ],
      clues: {},
    })
    assert.deepEqual(draft.cells, [
      [block, open, open, open],
      [open, block, block, block],
      [block, block, block, block],
    ])
  })

  it('compares block and empty as text', () => {
    const puzzle = [['0', 0, '7', 7]]
    const { draft, leftOut } = parse(file({ block: 7, puzzle, clues: {} }))
    assert.deepEqual(draft.cells[0], [block, block, open, open])
    assert.deepEqual(leftOut.fields, [])
  })

  it('reads a missing clues as none', () => {
    assert.deepEqual(first({ clues: undefined }).placements, [])
  })

  it('reads a missing answer from the solution', () => {
    const solution = [['ש', { value: 'מ' }, 'ש', '#']]
    assert.equal(
      first({ solution, clues: { Clues: [entry({ answer: undefined })] } }).placements[0].snapshot.answer,
      'שמש'
    )
  })

  it('gives no answer when a path cell holds no letter, or there is no path', () => {
    for (const solution of [
      undefined,
      [['ש', 'מ', 0, '#']],
      [['ש', 'מ', '#']],
      [['ש', { style: {} }, 'ש']],
      [[null]],
    ]) {
      const [p] = first({ solution, clues: { Clues: [entry({ answer: undefined })] } }).placements
      assert.equal(p.snapshot.answer, '')
    }
    const [p] = first({ solution: [], clues: { Clues: [entry({ answer: undefined, cells: [] })] } }).placements
    assert.equal(p.snapshot.answer, '')
  })

  it('takes only one letter from a solution cell', () => {
    const solution = [['שמ', 'מ', 'ש']]
    const [p] = first({ solution, clues: { Clues: [entry({ answer: undefined })] } }).placements
    assert.equal(p.snapshot.answer, '')
  })

  it('reports solution values it could not read an answer from', () => {
    const listed = (row, over) =>
      parse(file({ solution: [row], clues: { Clues: [entry({ answer: undefined })] }, ...over })).leftOut.fields
    for (const row of [
      ['a', 'b', 'c'],
      ['ש', 0, 'ש'],
      ['שמ', 'מ', 'ש'],
      [['ש', 'מ'], 'מ', 'ש'],
    ]) {
      assert.deepEqual(listed(row), ['solution'], JSON.stringify(row))
    }
    for (const row of [
      [0, '0', null],
      ['#', { style: {} }],
      ['ש', 'מ', 'ש'],
    ]) {
      assert.deepEqual(listed(row), [], JSON.stringify(row))
    }
    assert.deepEqual(listed(['.', 'X', '.'], { block: 'X', empty: '.', puzzle: [] }), [])
  })

  it('accepts any clue set name, several sets, and dimensions as strings', () => {
    const { draft } = parse(
      file({ dimensions: { width: '4', height: '3' }, clues: { Across: [entry()], Down: [entry({ clue: 'ב' })] } })
    )
    assert.deepEqual(
      draft.placements.map((p) => p.snapshot.clue),
      ['כוכב יום', 'ב']
    )
  })

  it('reads a file that starts with a byte order mark and names a revision', () => {
    const data = file({ version: 'http://ipuz.org/v2#1', kind: ['x', 'http://ipuz.org/crossword/arrowword'] })
    assert.equal(parse(`\uFEFF${JSON.stringify(data)}`).draft.rows, 3)
  })

  it('gives a clue with no text an empty one', () => {
    assert.equal(clues(entry({ clue: undefined }))[0].snapshot.clue, '')
  })
})

describe('text', () => {
  const text = (value) => clues(entry({ clue: value }))[0].snapshot.clue

  it('decodes entities once, after removing tags', () => {
    assert.equal(text('&lt;b&gt; &amp;lt; &quot;&apos;&nbsp;&hellip;'), '<b> &lt; "\'\u00a0…')
    assert.equal(text('&#1488;&#x5D1;&#X5d2;'), 'אבג')
  })

  it('leaves entities it does not know and invalid characters as written', () => {
    const value = '&unknown; &constructor; &#0; &#xD800; &#1114112; &#99999999999; & &;'
    assert.equal(text(value), value)
  })

  it('removes U+0000 and unpaired surrogates, and turns line breaks and tabs into spaces', () => {
    assert.equal(text('a\u0000b\uD800c\uDC00d😀'), 'abcd😀')
    assert.equal(text('a\r\nb\nc\td&#10;e'), 'a b c d e')
    assert.equal(clues(entry({ answer: 'ש\u0000מ\uD800ש' }))[0].snapshot.answer, 'שמש')
  })

  it('keeps control and bidi characters in a clue', () => {
    assert.equal(text('a‮b'), 'a‮b')
  })

  it('reports removed formatting, but not a br alone or other angle brackets', () => {
    const read = (value) => {
      const { draft, leftOut } = parse(withClues(entry({ clue: value })))
      return [draft.placements[0].snapshot.clue, leftOut.formatting]
    }
    assert.deepEqual(read('a<br>b<BR />c<br/>d'), ['a b c d', false])
    assert.deepEqual(read('<b>a</b><span>'), ['a<span>', true])
    assert.deepEqual(read('<i class="x">a</I> 1<2 <bx>'), ['a 1<2 <bx>', true])
  })

  it('reads title and description as HTML too', () => {
    const { draft, leftOut } = parse(file({ title: '<em>א</em> &amp; ב', intro: 'ג<br>ד' }))
    assert.deepEqual([draft.title, draft.description], ['א & ב', 'ג ד'])
    assert.equal(leftOut.formatting, true)
  })

  it('cuts a long title and description without splitting a surrogate pair', () => {
    const { draft, leftOut } = parse(file({ title: 'א'.repeat(79) + '😀', intro: 'ב'.repeat(301) }))
    assert.equal(draft.title, 'א'.repeat(79))
    assert.equal(draft.description, 'ב'.repeat(300))
    assert.deepEqual([leftOut.titleCut, leftOut.descriptionCut], [true, true])
  })

  it('removes line breaks, control and bidi characters from title and description', () => {
    const value = 'a\nb\u0001c‮d⁦e'
    const { draft } = parse(file({ title: value, intro: value }))
    assert.deepEqual([draft.title, draft.description], ['a bcde', 'a bcde'])
  })

  it('counts a title or description with nothing visible as missing', () => {
    const { draft, leftOut } = parse(file({ title: ' ​‮ ', intro: '  ' }))
    assert.equal('title' in draft, false)
    assert.equal(draft.description, '')
    assert.equal(leftOut.titleCut, false)
    assert.equal('title' in parse(file()).draft, false)
  })

  it('cleanTitle applies the same rules to a file name, without reading HTML', () => {
    assert.equal(cleanTitle('a\u0000\t<b>‮&amp;'), 'a<b>&amp;')
    assert.equal(cleanTitle('א'.repeat(90)), 'א'.repeat(80))
    assert.equal(cleanTitle(' ​ '), '')
    assert.equal(cleanTitle(undefined), '')
  })
})

describe('left out', () => {
  const leftOut = (over) => parse(file(over)).leftOut

  it('lists fields we do not read, also in clues and cells', () => {
    const { fields } = leftOut({
      author: 'x',
      copyright: 'x',
      saved: [],
      'com.example:ext': 1,
      showenumerations: true,
      puzzle: [['1', { cell: 2, style: { shapebg: 'circle' } }, { cell: 0, value: 'א', style: {} }, '#']],
      solution: [[{ value: 'ש', style: 'x' }]],
      clues: { Clues: [entry({ hints: ['x'], enumeration: '3', style: null })] },
    })
    assert.deepEqual(fields.sort(), [
      'author',
      'com.example:ext',
      'copyright',
      'enumeration',
      'hints',
      'numbers',
      'saved',
      'showenumerations',
      'style',
      'value',
    ])
  })

  it('does not list the ignored fields', () => {
    const over = { origin: 'x', charset: 'x', clueplacement: 'x', volatile: {}, showenumerations: false }
    assert.deepEqual(leftOut(over).fields, [])
  })

  it('cleans and cuts field names', () => {
    const { fields } = leftOut({ ['a‮\u0000' + 'b'.repeat(80)]: 1 })
    assert.deepEqual(fields, ['a' + 'b'.repeat(59)])
  })

  it('takes a __proto__ key as any other field', () => {
    const data = JSON.stringify(file()).replace('{', '{"__proto__":{"polluted":true},')
    assert.deepEqual(parse(data).leftOut.fields, ['__proto__'])
    assert.equal({}.polluted, undefined)
  })
})

describe('pictures', () => {
  const ours = BASE + 'u/p.webp'
  const elsewhere = 'https://other.test/p.webp'
  const zone = (image, rect = [2, 1, 3, 2]) => ({ rect, style: { image } })
  const pictured = (image) => entry({ location: [3, 1], cells: [[1, 1]], answer: 'א', image })
  const read = (image, zones, over) => parse(file({ zones, clues: { Clues: [entry(), pictured(image)] }, ...over }))

  it('reads a picture of ours with its zone', () => {
    const { draft, leftOut } = read(ours, [zone(ours)])
    assert.deepEqual(draft.placements[1].pictureAt, at(1, 0))
    assert.equal(draft.placements[1].snapshot.image, 'u/p.webp')
    assert.deepEqual([leftOut.pictures, leftOut.fields], [[], []])
  })

  it('reads a zone given as cells, in any order', () => {
    const cells = [
      [3, 2],
      [2, 1],
      [3, 1],
      [2, 2],
    ]
    assert.deepEqual(read(ours, [{ cells, style: { image: ours } }]).draft.placements[1].pictureAt, at(1, 0))
  })

  it('leaves out a picture from elsewhere and opens the cells of its zone', () => {
    const puzzle = [
      [0, 0, 0, '#'],
      [0, 0, '#', '#'],
      ['#', 0, null, '#'],
    ]
    const { draft, leftOut } = read(elsewhere, [zone(elsewhere)], { puzzle })
    assert.deepEqual(draft.placements[1].snapshot, { clue: 'כוכב יום', answer: 'א' })
    assert.equal('pictureAt' in draft.placements[1], false)
    assert.deepEqual([leftOut.pictures, leftOut.fields], [[2], []])
    assert.deepEqual(draft.cells[1], [open, open, open, open])
    assert.deepEqual(draft.cells[2], [open, open, open, block])
  })

  it('lists a picture with no matching zone, and the zone', () => {
    const cases = [
      [zone(elsewhere)],
      [zone(ours, [0, 1, 1, 2])], // does not hold the clue
      [zone(ours, [2, 1, 3, 1])],
      [zone(ours, [2, 1, 4, 2])],
      [zone(ours, [3, 2, 2, 1])],
      [zone(ours, [2, 1, 3])],
      [zone(ours, [2, 1, 'x', 2])],
      [{ cells: [[3, 1]], style: { image: ours } }],
      [
        {
          cells: [
            [3, 1],
            [3, 1],
            [2, 2],
            [2, 2],
          ],
          style: { image: ours },
        },
      ],
      [
        {
          cells: [
            [2, 1],
            [2, 6],
            [3, 1],
            [3, 2],
          ],
          style: { image: ours },
        },
      ],
      [{ cells: [[2, 1], [3, 1], [2, 2], 'x'], style: { image: ours } }],
      [{ style: { image: ours } }],
      [{ rect: [2, 1, 3, 2], style: 'x' }],
      [null],
    ]
    for (const zones of cases) {
      const { draft, leftOut } = read(ours, zones)
      assert.deepEqual([leftOut.pictures, leftOut.fields], [[2], ['zones']], JSON.stringify(zones))
      assert.equal('image' in draft.placements[1].snapshot, false)
    }
    assert.deepEqual(read(ours, undefined).leftOut.pictures, [2])
    assert.deepEqual(read(ours, 'x').leftOut.fields, ['zones'])
  })

  it('lists what a matched zone holds besides its picture', () => {
    const zones = [{ ...zone(ours), name: 'x', style: { image: ours, color: 'FF0000' } }]
    const { draft, leftOut } = read(ours, zones)
    assert.equal(draft.placements[1].snapshot.image, 'u/p.webp')
    assert.deepEqual(leftOut.fields.sort(), ['color', 'name'])
  })

  it('uses a zone once', () => {
    const zones = [zone(ours)]
    const { draft, leftOut } = parse(file({ zones, clues: { Clues: [pictured(ours), pictured(ours), entry()] } }))
    assert.deepEqual(leftOut.pictures, [2])
    assert.deepEqual(draft.placements[0].pictureAt, at(1, 0))
  })

  it('counts an image that is not a string as from elsewhere, and an empty one as none', () => {
    assert.deepEqual(read(5, []).leftOut.pictures, [2])
    assert.deepEqual(read('', []).leftOut.pictures, [])
    assert.deepEqual(read(null, []).leftOut.pictures, [])
  })
})

describe('refused', () => {
  const error = (data) => parse(data).error
  const long = Array.from({ length: 31 }, () => [0, 0])

  it('text that is not JSON', () => {
    assert.deepEqual(error('{'), { key: 'ipuzNotJson' })
  })

  it('not ipuz v2', () => {
    for (const data of ['null', '1', '[]', '{}', file({ version: 'http://ipuz.org/v1' }), file({ version: 2 })]) {
      assert.deepEqual(error(data), { key: 'ipuzVersion' })
    }
  })

  it('not an arrow word', () => {
    for (const kind of [undefined, 'x', [], ['http://ipuz.org/crossword#1'], [5]]) {
      assert.deepEqual(error(file({ kind })), { key: 'ipuzKind' })
    }
  })

  it('a bad size', () => {
    const sizes = [undefined, {}, { width: 4 }, { width: 0, height: 3 }, { width: 22, height: 3 }]
    for (const dimensions of [...sizes, { width: 4.5, height: 3 }, { width: '-4', height: 3 }]) {
      assert.deepEqual(error(file({ dimensions })), { key: 'ipuzSize' })
    }
    assert.deepEqual(error(file({ puzzle: [[0], [0], [0], [0]] })), { key: 'ipuzSize' })
    assert.deepEqual(error(file({ puzzle: [[0, 0, 0, 0, 0]] })), { key: 'ipuzSize' })
  })

  it('a fault of type', () => {
    const faults = [
      { puzzle: undefined },
      { puzzle: {} },
      { puzzle: [null] },
      { solution: {} },
      { solution: [1] },
      { clues: null },
      { clues: [] },
      { clues: { Clues: {} } },
      { clues: { Clues: [null] } },
      { clues: { Clues: [5] } },
      { clues: { Clues: [entry({ clue: 5 })] } },
      { clues: { Clues: [entry({ answer: ['א'] })] } },
      { clues: { Clues: [entry({ cells: 'x' })] } },
      { title: 5 },
      { intro: {} },
    ]
    for (const fault of faults) assert.deepEqual(error(file(fault)), { key: 'ipuzInvalid' }, JSON.stringify(fault))
  })

  it('a fault nothing expects, from imageSrc', () => {
    const bad = () => {
      throw new Error('boom')
    }
    const data = withClues(entry({ image: 'x' }))
    assert.deepEqual(parseIpuz(JSON.stringify(data), { imageSrc: bad }), { error: { key: 'ipuzInvalid' } })
    assert.deepEqual(parseIpuz(undefined, io), { error: { key: 'ipuzNotJson' } })
  })

  it('more than 150 clues', () => {
    assert.deepEqual(error(withClues(...Array(151).fill(entry()))), { key: 'ipuzTooMany' })
    assert.equal(parse(withClues(...Array(150).fill(entry()))).draft.placements.length, 150)
  })

  it('a clue with no positions, named by number and text', () => {
    const cases = [
      [entry({ location: undefined, clue: '<b>ב</b> &amp;‮' }), 'ב &'],
      [entry({ cells: null, clue: 'ג' }), 'ג'],
      ['טקסט', 'טקסט'],
      [[1, 'ד'], 'ד'],
      [[1], ''],
    ]
    for (const [bad, text] of cases) {
      assert.deepEqual(error(withClues(entry(), bad)), { key: 'ipuzNoPositions', clue: { n: 2, text } })
    }
  })

  it('cuts the clue text it names to 60 characters', () => {
    const bad = entry({ location: undefined, clue: 'א'.repeat(59) + '😀' })
    assert.equal(error(withClues(bad)).clue.text, 'א'.repeat(59))
  })

  it('a clue with more than 30 cells', () => {
    assert.deepEqual(error(withClues(entry({ cells: long }))), {
      key: 'ipuzTooLong',
      clue: { n: 1, text: 'כוכב יום' },
    })
    assert.equal(clues(entry({ cells: long.slice(1) }))[0].path.length, 30)
  })

  it('a clue or path outside the grid, or a bad position', () => {
    const bad = [[4, 0], [0, 3], [-1, 0], [0], [0, 0, 0], [0.5, 0], ['a', 0], null, 'x', {}]
    for (const pos of bad) {
      for (const over of [{ location: pos ?? 5 }, { cells: [[0, 0], pos] }]) {
        assert.deepEqual(error(withClues(entry(over))), { key: 'ipuzOutside', clue: { n: 1, text: 'כוכב יום' } })
      }
    }
  })

  it('a picture outside the grid', () => {
    const image = BASE + 'u/p.webp'
    const zones = [{ rect: [3, 2, 4, 3], style: { image } }]
    const data = file({ zones, clues: { Clues: [entry(), entry({ location: [3, 2], cells: [], image })] } })
    assert.equal(error(data).key, 'ipuzOutside')
  })

  it('reports the first fault in the order of the table', () => {
    const noPositions = entry({ location: undefined })
    const tooLong = entry({ cells: long })
    const outside = entry({ location: [9, 9] })
    const many = Array(150).fill(outside)
    assert.equal(error(file({ version: 'x', kind: [] })).key, 'ipuzVersion')
    assert.equal(error(file({ kind: [], dimensions: {} })).key, 'ipuzKind')
    assert.equal(error(file({ dimensions: {}, puzzle: 5 })).key, 'ipuzSize')
    assert.equal(error(withClues(...many, noPositions, entry({ clue: 5 }))).key, 'ipuzInvalid')
    assert.equal(error(withClues(...many, noPositions)).key, 'ipuzTooMany')
    assert.equal(error(withClues(outside, tooLong, noPositions)).key, 'ipuzNoPositions')
    assert.deepEqual(error(withClues(outside, tooLong)).clue.n, 2)
    assert.equal(error(withClues(outside, tooLong)).key, 'ipuzTooLong')
  })
})

describe('bankPairs', () => {
  const p = (text, answer, image) => ({ snapshot: { clue: text, answer, ...(image && { image }) } })

  it('returns each valid clue once, cleaned', () => {
    const list = [p(' א ', 'אב  גד'), p('א', 'אב גד'), p('', 'אב'), p('ב', 'ab'), p('', 'אב', 'u/p.webp')]
    assert.deepEqual(bankPairs(list, []), [
      { clue: 'א', answer: 'אב גד' },
      { clue: '', answer: 'אב', image: 'u/p.webp' },
    ])
  })

  it('leaves out a clue whose picture was left out, without dropping the others', () => {
    assert.deepEqual(bankPairs([p('א', 'אב'), p('ב', 'גד')], [1]), [{ clue: 'ב', answer: 'גד' }])
  })
})
