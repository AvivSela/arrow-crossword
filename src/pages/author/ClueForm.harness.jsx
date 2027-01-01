/* eslint-disable react-refresh/only-export-components -- a test helper, never hot-reloaded */
// Shared by the ClueForm.*.test.jsx files: the form with a parent that keeps the selected placement. The tests see only
// the form's props and what it renders, so that they stay valid when its code moves. Each file mocks ../../boardImages.

import { createRef, useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { vi } from 'vitest'
import { AUTHOR_COPY, AuthorCopyContext } from './authorCopy'
import ClueForm from './ClueForm'

export const en = AUTHOR_COPY.en

const drawn = [
  { r: 0, c: 1 },
  { r: 0, c: 2 },
]
export const placement = ({ clue = '', answer = '', image, ...over } = {}) => ({
  clueCellPos: { r: 0, c: 0 },
  path: drawn,
  snapshot: { clue, answer, ...(image && { image }) },
  ...over,
})
export const picture = (over) => placement({ pictureAt: { r: 2, c: 2 }, image: 'cat.png', ...over })
export const entry = (id, clue, answer, over) => ({ id, clue, answer, created_at: '2027-01-01', ...over })

const CALLBACKS = [
  'onRemovePicture',
  'onMovePicture',
  'onFieldFocus',
  'onEdit',
  'onCommit',
  'onPick',
  'onClearPath',
  'onToggleExtend',
  'onDelete',
  'onAddSecond',
  'onOtherClue',
  'onDone',
  'onBackToGrid',
  'onSheetOpen',
  'onSheetClose',
]

const defaults = () => ({
  ...Object.fromEntries(CALLBACKS.map((name) => [name, vi.fn()])),
  selected: placement(),
  index: 0,
  sharedCell: [0],
  uploading: false,
  uploadStatus: null,
  pictureMissing: false,
  canMovePicture: () => true,
  readOnly: false,
  inputRef: createRef(),
  pattern: [null, null],
  usedHere: new Set(),
  clashes: [],
  placements: [],
  ready: false,
  committing: false,
  finished: false,
  extending: false,
  otherClueRef: createRef(),
  phone: false,
  sheetOpen: false,
})

// What a bank-backed editor passes on top.
export const withBank = (bank = []) => ({ bank, onCommitClue: vi.fn() })

function Host({ initial, expose }) {
  const [props, setProps] = useState(initial)
  expose(setProps)
  const edit = (field, value) => {
    props.onEdit(field, value)
    setProps((p) => ({ ...p, selected: { ...p.selected, snapshot: { ...p.selected.snapshot, [field]: value } } }))
  }
  return (
    <>
      <ClueForm {...props} onEdit={edit} />
      <button type="button">outside</button>
    </>
  )
}

// `props` are the ones first passed; `update` re-renders with others over the current ones.
export function mount(over = {}) {
  const props = { ...defaults(), ...over }
  let setProps
  const view = render(
    <AuthorCopyContext value={en}>
      <Host initial={props} expose={(set) => (setProps = set)} />
    </AuthorCopyContext>
  )
  const update = (next = {}) => act(() => setProps((p) => ({ ...p, ...next })))
  return { props, update, ...view }
}

export const button = (name) => screen.getByRole('button', { name })
export const queryButton = (name) => screen.queryByRole('button', { name })
export const field = (name) => screen.getByLabelText(name, { selector: '.au-input--board' })
export const search = () => screen.getByLabelText(en.form.search)
export const outside = () => button('outside')
export const focus = (el) => act(() => el.focus())
export const type = (el, value) => fireEvent.change(el, { target: { value } })
// The texts an element is described by, in the order it names them.
export const described = (el) =>
  (el.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter(Boolean)
    .map((id) => document.getElementById(id).textContent)
