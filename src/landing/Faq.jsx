import { Link } from 'react-router-dom'
import { CONTACT_EMAIL } from '../siteConfig'

// Replaces the {email} and {privacy} tokens of an answer with real links.
function Answer({ item }) {
  return item.a.split(/(\{email\}|\{privacy\})/).map((part, i) => {
    if (part === '{email}')
      return (
        <a key={i} href={`mailto:${CONTACT_EMAIL}`}>
          <bdi>{CONTACT_EMAIL}</bdi>
        </a>
      )
    if (part === '{privacy}')
      return (
        <Link key={i} to="/privacy">
          {item.privacyLabel}
        </Link>
      )
    return part
  })
}

export default function Faq({ t }) {
  return (
    <section id="faq" className="lp-section lp-faq" aria-labelledby="faq-title">
      <h2 id="faq-title" className="lp-h2">
        {t.faq.title}
      </h2>
      {/* Keyed by position, which both languages share: a key from the text would close answers on a language switch. */}
      {t.faq.items.map((item, i) => (
        <details key={i} className="lp-details">
          <summary>{item.q}</summary>
          <p>
            <Answer item={item} />
          </p>
        </details>
      ))}
    </section>
  )
}
