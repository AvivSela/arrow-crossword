/* eslint-disable react-refresh/only-export-components -- a test helper, never hot-reloaded */
// Shared by the BoardEditor.*.test.jsx files: the editor with a parent that keeps its draft. The tests see only the
// rendered editor and its props, so that they stay valid when its code moves. Each file mocks ../../boardImages.

import { useEffect, useState } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { vi } from 'vitest'
import { AuthContext } from '../../auth/useAuth'
import { AUTHOR_COPY, AuthorCopyContext } from './authorCopy'
import BoardEditor from './BoardEditor'

export const en = AUTHOR_COPY.en

const media = { phone: false }

// jsdom lacks these; the editor's layout and the picker's sheet call them. The dialog hands focus back on close, as
// the browser's does.
export function stubBrowser({ phone = false } = {}) {
  media.phone = phone
  const observer = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal('IntersectionObserver', observer)
  vi.stubGlobal('ResizeObserver', observer)
  vi.stubGlobal('matchMedia', (query) => ({
    matches: media.phone && query === '(max-width: 640px)',
    addEventListener() {},
    removeEventListener() {},
  }))
  Element.prototype.scrollIntoView = () => {}
  const openers = new WeakMap()
  HTMLDialogElement.prototype.showModal = function () {
    openers.set(this, document.activeElement)
    this.open = true
    this.querySelector('button').focus()
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
    const opener = openers.get(this)
    // Nothing had focus when it opened, so nothing has now.
    if (opener === document.body) document.activeElement.blur()
    else opener.focus()
    this.dispatchEvent(new Event('close'))
  }
}

export function teardown() {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
}

export const clue = (r, c, over = {}) => ({
  clueCellPos: { r, c },
  path: [],
  snapshot: { clue: '', answer: '' },
  ...over,
})
export const path = (...cells) => cells.map(([r, c]) => ({ r, c }))
export const text = (clueText, answer) => ({ clue: clueText, answer })

export function makeDraft(placements = [], { blocks = [], ...over } = {}) {
  const cells = Array.from({ length: 5 }, (_, r) =>
    Array.from({ length: 5 }, (_, c) => ({ role: blocks.includes(`${r}-${c}`) ? 'block' : 'open' }))
  )
  return { id: 'b1', title: 'לוח', description: '', rows: 5, cols: 5, cells, placements, ...over }
}

function Host({ initial, parent, props }) {
  const [draft, setDraft] = useState(initial)
  useEffect(() => parent.bind(setDraft), [parent])
  return <BoardEditor value={draft} onChange={parent.take} {...props} />
}

// The returned `draft` is the last one the editor emitted and `changes` counts them; `replace` swaps the draft from
// outside; with `frozen` the parent stops taking the editor's drafts, as before a re-render.
export function mount(initial, props = {}) {
  let setDraft
  const parent = {
    draft: initial,
    changes: 0,
    frozen: false,
    bind(set) {
      setDraft = set
    },
    take(next) {
      parent.draft = next
      parent.changes += 1
      if (!parent.frozen) setDraft(next)
    },
    replace(next) {
      parent.draft = next
      act(() => setDraft(next))
    },
  }
  render(
    <AuthContext value={{ user: { id: 'u1' }, signIn: () => {} }}>
      <AuthorCopyContext value={en}>
        <Host initial={initial} parent={parent} props={props} />
      </AuthorCopyContext>
    </AuthContext>
  )
  return parent
}

export const cell = (r, c) => document.querySelector(`[data-cell="${r}-${c}"]`)
export const clickCell = (r, c) => fireEvent.click(cell(r, c))
export const press = (name) => fireEvent.click(screen.getByRole('button', { name }))
// The legend of the open clue form, or null.
export const openClue = () => document.querySelector('.au-fieldset legend')?.textContent ?? null
export const field = (name) => screen.getByLabelText(name, { selector: '.au-input--board' })
export const type = (name, value) => fireEvent.change(field(name), { target: { value } })
// Lets a resolved bank save land.
export const settle = () => act(async () => {})

export function held() {
  let resolve
  const reply = new Promise((r) => (resolve = r))
  return { reply, resolve }
}
