// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { AUTHOR_COPY, AuthorCopyContext } from './authorCopy'
import { downloadText } from './downloadText'
import ExportFile from './ExportFile'

vi.mock('./downloadText', () => ({ downloadText: vi.fn(), ipuzFileName: (title) => `${title}.ipuz` }))
vi.mock('../../boardImages', () => ({ imageUrl: (name) => name }))
vi.mock('../../ipuz', () => ({ toIpuz: (draft) => ({ title: draft.title }) }))

const en = AUTHOR_COPY.en

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const press = (props) => {
  render(
    <AuthorCopyContext value={en}>
      <ExportFile draft={{ title: 't' }} {...props} />
    </AuthorCopyContext>
  )
  const button = screen.getByRole('button', { name: en.editor.exportFile })
  fireEvent.click(button)
  return button
}

describe('ExportFile', () => {
  it('saves what is on screen', () => {
    press({ restoring: false, uploading: false })
    expect(downloadText).toHaveBeenCalledWith(
      't.ipuz',
      JSON.stringify({ title: 't' }, null, 2),
      'application/octet-stream'
    )
  })

  it('gives the reason while a restore is offered', () => {
    const button = press({ restoring: true, uploading: false })
    expect(downloadText).not.toHaveBeenCalled()
    expect(button.getAttribute('aria-describedby')).toBe('au-export-blocked')
  })

  it('waits for an upload', () => {
    const button = press({ restoring: false, uploading: true })
    expect(downloadText).not.toHaveBeenCalled()
    expect(button.getAttribute('aria-disabled')).toBe('true')
  })
})
