/* eslint-disable react-refresh/only-export-components -- a test helper, never hot-reloaded */
// Shared by the DraftEditorPage.*.test.jsx files: the page in a router, over DraftEditorPage.fakeSupabase.js. The tests
// see only the rendered page, the requests and localStorage, so that they stay valid when the page's code moves.

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { vi } from 'vitest'
import { AuthContext } from '../../auth/useAuth'
import { AUTHOR_COPY, AuthorCopyContext } from './authorCopy'
import DraftEditorPage from './DraftEditorPage'
import { server, USER } from './DraftEditorPage.fakeSupabase'

export * from './DraftEditorPage.fakeSupabase'

export const en = AUTHOR_COPY.en
// jsdom lacks these; the editor's layout code calls them.
export function stubBrowser() {
  const observer = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal('IntersectionObserver', observer)
  vi.stubGlobal('ResizeObserver', observer)
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  Element.prototype.scrollIntoView = () => {}
}

export function teardown() {
  cleanup()
  localStorage.clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
}

export const advance = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms))

function PlayerRoute() {
  return <p data-testid="player">{JSON.stringify(useLocation().state)}</p>
}

export async function open(state) {
  vi.useFakeTimers()
  const view = render(
    <AuthContext value={{ user: USER, signIn: () => {} }}>
      <AuthorCopyContext value={en}>
        <MemoryRouter initialEntries={[{ pathname: `/author/${server.row.id}`, state }]}>
          <Routes>
            <Route path="/author/:boardId" element={<DraftEditorPage />} />
            <Route path="/b/:id" element={<PlayerRoute />} />
          </Routes>
        </MemoryRouter>
      </AuthorCopyContext>
    </AuthContext>
  )
  await advance()
  return view
}

export const titleInput = () => screen.getByLabelText(en.editor.title, { exact: true })
export const typeTitle = (value) => fireEvent.change(titleInput(), { target: { value } })
export const button = (name) => screen.getByRole('button', { name, exact: true })
export const press = async (name) => {
  fireEvent.click(button(name))
  await advance()
}

// A reply the test sends when it chooses.
export function held() {
  let send
  const reply = new Promise((resolve) => (send = resolve))
  return { reply, send: (value) => act(async () => send(value)) }
}
