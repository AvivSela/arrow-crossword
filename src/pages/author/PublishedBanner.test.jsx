// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { AUTHOR_COPY, AuthorCopyContext } from './authorCopy'
import PublishedBanner from './PublishedBanner'

const en = AUTHOR_COPY.en

afterEach(cleanup)

const show = (props) =>
  render(
    <AuthorCopyContext value={en}>
      <PublishedBanner row={{ status: 'published', listed: true }} stale={[]} refreshing="" {...props} />
    </AuthorCopyContext>
  )

describe('PublishedBanner', () => {
  it('lets the owner fork and refresh a stale clue', () => {
    const onFork = vi.fn()
    const onRefresh = vi.fn()
    show({ canFork: true, onFork, onRefresh, stale: [{ id: 'p1', n: 1, from: 'old', to: 'new' }] })
    fireEvent.click(screen.getByRole('button', { name: en.boards.fork }))
    fireEvent.click(screen.getByRole('button', { name: en.editor.refresh }))
    expect(onFork).toHaveBeenCalledOnce()
    expect(onRefresh).toHaveBeenCalledWith('p1')
  })

  it('names the status of a board that is not published, with no fork for others', () => {
    show({ row: { status: 'odd' }, canFork: false })
    expect(screen.getByRole('status').textContent).toBe(en.editor.otherReadOnly('odd'))
    expect(screen.queryByRole('button')).toBeNull()
  })
})
