import { useState } from 'react'

// Native share sheet on phones (WhatsApp etc.); clipboard copy elsewhere.
export default function InviteButton({ title }) {
  const [copied, setCopied] = useState(false)

  const invite = async () => {
    const url = window.location.href
    if (navigator.share) {
      try {
        await navigator.share({ title, url })
        return
      } catch (err) {
        if (err.name === 'AbortError') return // user closed the sheet
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt('Copy this link:', url)
    }
  }

  return (
    <button onClick={invite} style={{ fontSize: 16, padding: '8px 16px', minHeight: 44 }}>
      {copied ? 'הקישור הועתק ✓' : 'הזמן חברים'}
    </button>
  )
}
