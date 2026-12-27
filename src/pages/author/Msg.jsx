import { useAuthorCopy } from './authorCopy'

// A message descriptor (see messages.js) as text.
export default function Msg({ m }) {
  const a = useAuthorCopy()
  if (m.clues) return a.messages[m.key](m.clues)
  if (m.key) return a.messages[m.key]
  return (
    <bdi dir="ltr" lang="en">
      {m.raw}
    </bdi>
  )
}
