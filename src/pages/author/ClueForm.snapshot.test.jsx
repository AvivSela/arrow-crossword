// @vitest-environment jsdom
// DOM snapshots of ClueForm, to hold its markup while it is split. Temporary: deleted when the chain ends.

import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { stubBrowser, teardown } from './BoardEditor.harness'
import { entry, mount, picture, placement, withBank } from './ClueForm.harness'

vi.mock('../../boardImages', () => ({ imageUrl: (name) => name }))

beforeEach(() => stubBrowser())
afterEach(teardown)

// React's generated ids depend on where useId is called: number them by first appearance instead.
const withStableIds = (container) => {
  const ids = new Map()
  const stable = (id) => {
    if (!ids.has(id)) ids.set(id, `id${ids.size}`)
    return ids.get(id)
  }
  for (const el of container.querySelectorAll('*'))
    for (const { name, value } of [...el.attributes])
      if (value.includes('_r_')) el.setAttribute(name, value.replace(/_r_[0-9a-z]+_/g, stable))
  return container
}

const bank = () => withBank([entry('a', 'חתול', 'אב'), entry('b', '', 'גד', { image: 'dog.png' })])
const clashes = [
  {
    cell: { r: 0, c: 1 },
    sides: [
      { index: 0, letter: 'a', at: 1 },
      { index: 1, letter: 'ג', at: 2 },
    ],
  },
]

it.each([
  [
    'a text clue with the list, everything wrong',
    () => ({
      ...bank(),
      selected: placement({ clue: 'שאלה ארוכה מאוד '.repeat(4), answer: 'ab' }),
      clashes,
      placements: [placement(), placement({ clue: 'שני' })],
      commitError: { key: 'clueDuplicate' },
      finished: true,
      sharedCell: [0, 1],
      onChoosePicture: () => {},
      uploadStatus: <p>status</p>,
    }),
  ],
  [
    'a picture clue',
    () => ({
      ...bank(),
      selected: picture({ answer: 'אב' }),
      onChoosePicture: () => {},
      uploadStatus: <p>status</p>,
    }),
  ],
  ['the phone sheet', () => ({ ...bank(), phone: true, sheetOpen: true })],
  ['read-only without a bank', () => ({ readOnly: true, selected: placement({ clue: 'שאלה', answer: 'אב' }) })],
])('%s', (_, props) => {
  expect(withStableIds(mount(props()).container)).toMatchSnapshot()
})
