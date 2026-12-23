// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, renderHook } from '@testing-library/react'
import { createElement } from 'react'
import { SiteNameContext, useDocumentTitle } from './useDocumentTitle'

afterEach(cleanup)

const render = (name) => {
  let site = 'Site'
  const hook = renderHook((props) => useDocumentTitle(props.name), {
    initialProps: { name },
    wrapper: ({ children }) => createElement(SiteNameContext.Provider, { value: site }, children),
  })
  return {
    rerender: (next, nextSite = site) => {
      site = nextSite
      hook.rerender({ name: next })
    },
  }
}

describe('useDocumentTitle', () => {
  it('names the page and then the site', () => {
    render('Board')
    expect(document.title).toBe('Board – Site')
  })

  it('names the site alone for a page with no name', () => {
    render('  ')
    expect(document.title).toBe('Site')
  })

  it('follows the page name and the site name', () => {
    const hook = render()
    hook.rerender('Board')
    expect(document.title).toBe('Board – Site')
    hook.rerender('לוח', 'אתר')
    expect(document.title).toBe('לוח – אתר')
  })
})
