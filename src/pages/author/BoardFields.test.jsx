// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { AUTHOR_COPY, AuthorCopyContext } from './authorCopy'
import BoardFields from './BoardFields'

const a = AUTHOR_COPY.en.editor
afterEach(cleanup)

const draft = { id: 'b1', title: 't', rows: 3, cols: 4 }
const show = (props) =>
  render(
    <AuthorCopyContext value={AUTHOR_COPY.en}>
      <BoardFields draft={draft} {...props} />
    </AuthorCopyContext>
  )

describe('BoardFields', () => {
  it('changes the id and asks for the new size', () => {
    const onChange = vi.fn()
    const onResize = vi.fn()
    show({ onChange, onResize })
    fireEvent.change(screen.getByLabelText(a.id), { target: { value: ' b2 ' } })
    expect(onChange).toHaveBeenCalledWith({ id: 'b2' })
    const rows = screen.getByLabelText(a.rows)
    fireEvent.change(rows, { target: { value: '5' } })
    fireEvent.blur(rows)
    expect(onResize).toHaveBeenCalledWith(5, 4)
  })

  it('leaves out a fixed id and takes other text fields', () => {
    show({ fixedId: true, textFields: <p>text</p> })
    expect(screen.queryByLabelText(a.id)).toBeNull()
    expect(screen.getByText('text')).toBeTruthy()
    expect(screen.queryByLabelText(a.title)).toBeNull()
  })
})
