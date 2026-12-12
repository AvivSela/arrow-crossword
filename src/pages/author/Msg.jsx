import { useAuthorCopy } from './authorCopy'

// A message descriptor (see messages.js) as text.
export default function Msg({ m }) {
  const a = useAuthorCopy()
  if (m.key && m.detail) {
    return (
      <>
        {a.messages[m.key]}{' '}
        <bdi dir="ltr" lang="en">
          {m.detail}
        </bdi>
      </>
    )
  }
  if (m.key) return a.messages[m.key]
  return (
    <bdi dir="ltr" lang="en">
      {m.raw}
    </bdi>
  )
}
