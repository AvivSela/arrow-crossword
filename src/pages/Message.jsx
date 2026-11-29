import { Link } from 'react-router-dom'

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

export function Message({ children, retry }) {
  return (
    <div style={shell}>
      <p>{children}</p>
      {retry && (
        <button onClick={() => window.location.reload()} style={{ fontSize: 16, minHeight: 44, padding: '0 20px' }}>
          Retry
        </button>
      )}
    </div>
  )
}

// One exit on every failure: a message plus a link back (home by default).
export function NotFound({ message = 'Page not found.', action = { to: '/play', label: 'Back to puzzles' } }) {
  return (
    <div style={shell}>
      <p>{message}</p>
      <Link to={action.to}>{action.label}</Link>
      {action.to !== '/play' && <Link to="/play">Back to puzzles</Link>}
    </div>
  )
}
