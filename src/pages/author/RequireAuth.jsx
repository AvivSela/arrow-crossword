// @ts-check
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/useAuth'
import PageMessage from '../../landing/PageMessage'
import { useAuthorCopy } from './authorCopy'

/** @param {{ children: import('react').ReactNode }} props */
export default function RequireAuth({ children }) {
  const { user, loading, signIn } = useAuth()
  const a = useAuthorCopy()
  if (loading) return null
  if (!user) {
    return (
      <PageMessage title={a.signIn.prompt} name={a.editor.heading}>
        <button type="button" onClick={signIn} className="lp-cta">
          {a.signIn.button}
        </button>
        <Link to="/play" className="lp-cta lp-cta--ghost">
          {a.backToPuzzles}
        </Link>
      </PageMessage>
    )
  }
  return children
}
