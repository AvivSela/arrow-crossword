// @ts-check
import '../solver.css'

/** @import { SiteCopy } from '../types.js' */

// Board pieces as a game draws other players: a colour each, with their mark, and their chips. Four is how many
// colours this shows (there are more, in playerIdentity.js). The names are numbers, as the app gives a new player.
const PLAYERS = [
  ['sky', '7', 'ב'],
  ['pink', '24', 'י'],
  ['sunshine', '41', 'ח'],
  ['teal', '86', 'ד'],
]

/** @param {{ t: SiteCopy }} props */
export default function Together({ t }) {
  const h = t.together
  return (
    <section className="lp-section lp-together" aria-labelledby="together-title">
      <h2 id="together-title" className="lp-h2">
        {h.title}
      </h2>
      <p>{h.text}</p>
      <div
        className="sv-grid"
        dir="rtl"
        lang="he"
        role="img"
        aria-label={h.boardAlt}
        style={{ gridTemplateColumns: `repeat(${PLAYERS.length}, 1fr)` }}
      >
        {PLAYERS.map(([slot, name, letter]) => (
          <div key={slot} className="sv-cell sv-cell--answer">
            <span className="sv-letter">{letter}</span>
            <span className={`sv-peer sv-peer--${slot}`}>
              <bdi className={`sv-peer-mark sv-peer--${slot}`}>{name}</bdi>
            </span>
          </div>
        ))}
      </div>
      <ul className="sv-chips">
        {PLAYERS.map(([slot, name]) => (
          <li key={slot} className={`sv-chip sv-chip--${slot}`}>
            {t.solver.playerLabel(name)}
          </li>
        ))}
      </ul>
    </section>
  )
}
