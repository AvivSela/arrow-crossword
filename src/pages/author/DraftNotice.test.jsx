// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthContext } from '../../auth/useAuth'
import { AUTHOR_COPY, AuthorCopyContext } from './authorCopy'
import DraftNotice from './DraftNotice'

const en = AUTHOR_COPY.en
const signIn = vi.fn()

afterEach(cleanup)

const ui = (props) => (
  <AuthContext value={{ signIn }}>
    <AuthorCopyContext value={en}>
      <MemoryRouter>
        <DraftNotice readOnly={false} restorable={null} status="saved" {...props} />
      </MemoryRouter>
    </AuthorCopyContext>
  </AuthContext>
)
const click = (name) => fireEvent.click(screen.getByRole('button', { name, exact: true }))

describe('DraftNotice', () => {
  it('shows the save state, with why a save was refused and that no copy is kept', () => {
    render(ui({ status: 'error', detail: { key: 'titleRequired' }, noCopy: true }))
    expect(screen.getByRole('status').textContent).toBe(
      `${en.editor.status.error}: ${en.messages.titleRequired} ${en.editor.noLocalCopy}`
    )
  })

  it('offers reload and overwrite on a conflict, and says when the overwrite failed', () => {
    const onReload = vi.fn()
    const onOverwrite = vi.fn()
    render(ui({ status: 'conflict', onReload, onOverwrite, overwriteFailed: true }))
    click(en.editor.reload)
    click(en.editor.overwrite)
    expect(onReload).toHaveBeenCalledOnce()
    expect(onOverwrite).toHaveBeenCalledOnce()
    expect(screen.getByRole('alert').textContent).toContain(en.messages.rereadFailed)
  })

  it('offers to sign in again when the session was rejected', () => {
    render(ui({ status: 'retrying', sessionRejected: true }))
    click(en.signIn.button)
    expect(signIn).toHaveBeenCalledOnce()
  })

  it('shows only the offer while edits can be restored', () => {
    const onRestore = vi.fn()
    const onDiscard = vi.fn()
    render(ui({ restorable: {}, onRestore, onDiscard }))
    expect(screen.queryByRole('status')).toBeNull()
    click(en.editor.restore)
    click(en.editor.discard)
    expect(onRestore).toHaveBeenCalledOnce()
    expect(onDiscard).toHaveBeenCalledOnce()
  })

  it('moves focus to the way back when the import notice is dismissed', () => {
    const onDismissImported = vi.fn()
    render(ui({ readOnly: true, imported: { pictures: [], textKept: false }, onDismissImported }))
    click(en.editor.dismiss)
    expect(onDismissImported).toHaveBeenCalledOnce()
    expect(document.activeElement).toBe(screen.getByRole('link', { name: en.backToBoards }))
  })
})
