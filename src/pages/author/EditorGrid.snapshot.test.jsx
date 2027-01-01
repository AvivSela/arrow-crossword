// @vitest-environment jsdom
// DOM snapshots of EditorGrid, to hold its markup while it is split. Temporary: deleted when the chain ends.

import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mount, resize, stubBrowser, teardown } from './EditorGrid.harness'
import { board } from './EditorGrid.fixtures'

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

const counts = new Map([
  [3, 2],
  [4, 1],
])

it.each([
  [
    'narrow cells, a selected path and every mark',
    0,
    {
      sel: 0,
      counts,
      nextKeys: new Set(['1,4']),
      clashes: [{ cell: { r: 0, c: 2 }, sides: [{ letter: 'ב' }, { letter: 'א' }] }],
      flash: { cell: { r: 1, c: 4 }, n: 1 },
    },
  ],
  [
    'wide cells with the slot and a missing picture',
    500,
    {
      sel: 0,
      counts,
      missingPictures: new Set(['cat.png']),
    },
  ],
  ['the selected picture, cells edited', 500, { sel: 1, mode: 'cells' }],
  ['read-only', 500, { sel: 2, readOnly: true }],
])('%s', (_, width, props) => {
  const { container } = mount(board(), props)
  resize(width)
  expect(withStableIds(container)).toMatchSnapshot()
})
