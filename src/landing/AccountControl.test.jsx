// @vitest-environment jsdom
// What the header says when Google sends the player back with an error.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../auth/AuthProvider'
import en from '../copy/en'
import AccountControl from './AccountControl'

vi.mock('../supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: () => Promise.resolve({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
  },
}))

async function open(url) {
  window.history.replaceState(null, '', url)
  render(
    <MemoryRouter initialEntries={[window.location.pathname]}>
      <AuthProvider>
        <AccountControl t={en} />
      </AuthProvider>
    </MemoryRouter>
  )
  await screen.findByRole('button', { name: en.account.signIn })
}
const address = () => window.location.pathname + window.location.search + window.location.hash

afterEach(cleanup)

describe('a failed Google sign-in', () => {
  it('shows a fixed message and takes the error out of the address', async () => {
    const error = 'error=access_denied&error_code=x&error_description=Evil+text'
    await open(`/play?lang=en&${error}#${error}`)
    expect(screen.getByRole('alert').textContent).toBe(en.account.signInFailed)
    expect(address()).toBe('/play?lang=en')
  })

  it('says nothing without an error and leaves the address alone', async () => {
    await open('/play?lang=en#faq')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(address()).toBe('/play?lang=en#faq')
  })
})
