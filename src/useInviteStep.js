import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

// The invite step of a game opened with "open and invite" on the home page. The request comes in the router's
// state: it is read once, then cleared, so a reload doesn't ask again. Closing gives focus to `buttonRef`.
// A solved game has its own dialog instead.
export function useInviteStep(solved) {
  const location = useLocation()
  const navigate = useNavigate()
  const [invited] = useState(() => !!location.state?.invite)
  const [closed, setClosed] = useState(false)
  const buttonRef = useRef(null)

  useEffect(() => {
    const { pathname, search, hash } = location
    if (invited) navigate({ pathname, search, hash }, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only: clear the router state once
  }, [])

  // As with the large picture: focus moves once the modal dialog has gone.
  useEffect(() => {
    if (closed) buttonRef.current?.focus()
  }, [closed])

  return { open: invited && !closed && !solved, close: () => setClosed(true), buttonRef }
}
