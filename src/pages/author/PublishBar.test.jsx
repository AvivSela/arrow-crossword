// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { AUTHOR_COPY, AuthorCopyContext } from './authorCopy'
import PublishBar from './PublishBar'

const en = AUTHOR_COPY.en

afterEach(cleanup)

const show = (props) =>
  render(
    <AuthorCopyContext value={en}>
      <PublishBar errors={0} pending={0} {...props} />
    </AuthorCopyContext>
  )
const button = (name) => screen.getByRole('button', { name, exact: true })

describe('PublishBar', () => {
  it('asks for confirmation', () => {
    const onConfirming = vi.fn()
    show({ confirming: false, onConfirming })
    fireEvent.click(button(en.editor.publish))
    expect(onConfirming).toHaveBeenCalledWith(true)
  })

  it('gives the first reason publishing is blocked', () => {
    show({ confirming: false, blocked: true, errors: 2, unsaved: true, pending: 1 })
    expect(button(en.editor.publish).disabled).toBe(true)
    expect(screen.getByText(en.editor.fixErrors(2))).toBeTruthy()
    expect(screen.queryByText(en.editor.waitingSave)).toBeNull()
  })

  it('publishes or backs out from the confirmation, with focus on the way back', () => {
    const onPublish = vi.fn()
    const onConfirming = vi.fn()
    show({ confirming: true, onPublish, onConfirming, pending: 1 })
    expect(document.activeElement).toBe(button(en.cancel))
    expect(screen.getByText(en.editor.savedOnLeave)).toBeTruthy()
    fireEvent.click(button(en.editor.publish))
    fireEvent.click(button(en.cancel))
    expect(onPublish).toHaveBeenCalledOnce()
    expect(onConfirming).toHaveBeenCalledWith(false)
  })
})
