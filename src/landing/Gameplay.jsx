import Placeholder from './Placeholder'

export default function Gameplay({ t }) {
  return (
    <section className="lp-section" aria-labelledby="shots-title">
      <h2 id="shots-title" className="lp-h2">
        {t.shots.title}
      </h2>
      <ul className="lp-shots">
        {t.shots.items.map((s) => (
          <li key={s.key}>
            <figure className="lp-shot">
              {/* assets: src/assets/shots/<key>.avif/.webp, phone 1080x1920 and desktop 1440x900 */}
              <Placeholder name={`shots/${s.key}`} width={1080} height={1920} />
              <figcaption>{s.caption}</figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </section>
  )
}
