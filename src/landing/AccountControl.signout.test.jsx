// @vitest-environment jsdom
// Signing out deletes the local draft copies, and asks first when one holds unsaved edits (ADR 0034).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../auth/AuthProvider'
import en from '../copy/en'
import AccountControl from './AccountControl'

const auth = vi.hoisted(() => ({ listener: null, signOut: null }))

vi.mock('../supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: () => Promise.resolve({ data: { session: { user: { id: 'u1' } } } }),
      onAuthStateChange: (fn) => {
        auth.listener = fn
        return { data: { subscription: { unsubscribe() {} } } }
      },
      signOut: () => auth.signOut(),
    },
  },
}))

async function open() {
  render(
    <MemoryRouter>
      <AuthProvider>
        <AccountControl t={en} />
      </AuthProvider>
    </MemoryRouter>
  )
  return screen.findByRole('button', { name: en.account.signOut })
}

beforeEach(() => {
  // The real client ends the session and then tells its listeners.
  auth.signOut = vi.fn(async () => {
    auth.listener('SIGNED_OUT', null)
    return { error: null }
  })
  localStorage.setItem('landing:lang', 'en')
})
afterEach(() => {
  cleanup()
  localStorage.clear()
})

const keys = () => Object.keys(localStorage).sort()

describe('sign-out and local drafts', () => {
  it('signs out at once and clears the copies when none has unsaved edits', async () => {
    localStorage.setItem('author:draft:a', JSON.stringify({ draft: {}, dirty: false }))
    fireEvent.click(await open())
    expect(auth.signOut).toHaveBeenCalled()
    await screen.findByRole('button', { name: en.account.signIn })
    expect(keys()).toEqual(['landing:lang'])
  })

  it('warns first when a copy has unsaved edits; Cancel keeps the session and the copy', async () => {
    localStorage.setItem('author:draft:a', JSON.stringify({ draft: {}, dirty: true }))
    fireEvent.click(await open())
    expect(screen.getByRole('alert').textContent).toBe(en.account.draftWarning)
    expect(auth.signOut).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: en.account.cancel }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(keys()).toEqual(['author:draft:a', 'landing:lang'])
  })

  it('signs out and clears the copy after the warning is accepted', async () => {
    localStorage.setItem('author:draft:a', JSON.stringify({ draft: {}, dirty: true }))
    fireEvent.click(await open())
    fireEvent.click(screen.getByRole('button', { name: en.account.signOutAnyway }))
    await screen.findByRole('button', { name: en.account.signIn })
    expect(keys()).toEqual(['landing:lang'])
  })

  it('clears the copies when the session ends elsewhere', async () => {
    localStorage.setItem('author:draft:a', JSON.stringify({ draft: {}, dirty: true }))
    await open()
    act(() => auth.listener('SIGNED_OUT', null))
    expect(keys()).toEqual(['landing:lang'])
  })
})
