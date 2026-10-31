import { useAuth } from '../../auth/useAuth'

const shell = {
  minHeight: '100dvh',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 12,
  padding: 16,
  textAlign: 'center',
}

export default function RequireAuth({ children }) {
  const { user, loading, signIn } = useAuth()
  if (loading) return null
  if (!user) {
    return (
      <div style={shell}>
        <p>Sign in to author boards.</p>
        <button onClick={signIn} style={{ fontSize: 16, minHeight: 44, padding: '0 20px' }}>
          Sign in with Google
        </button>
      </div>
    )
  }
  return children
}
