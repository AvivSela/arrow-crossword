// @ts-check
import { WHATSAPP_NUMBER } from '../siteConfig'

/** @import { SiteCopy } from '../types.js' */

// A personal crossword, asked for over WhatsApp. Nothing is sent until the link is tapped.
/** @param {{ t: SiteCopy }} props */
export default function Gift({ t }) {
  const g = t.gift
  return (
    <section className="lp-section lp-gift" aria-labelledby="gift-title">
      <h2 id="gift-title" className="lp-h2">
        {g.title}
      </h2>
      <p>{g.text}</p>
      {/* Quieter than the hero's buttons. */}
      <a
        className="lp-cta lp-cta--ghost lp-cta--sm"
        href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(g.message)}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        {g.button}
      </a>
    </section>
  )
}
