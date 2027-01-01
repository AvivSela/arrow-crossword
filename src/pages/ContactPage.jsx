// @ts-check
import SiteShell from '../landing/SiteShell'
import legalHe from '../copy/legal.he'
import legalEn from '../copy/legal.en'
import { CONTACT_EMAIL, OPERATOR_NAME } from '../siteConfig'
import Rich from './Rich'
import { DocumentTitle } from '../useDocumentTitle'

const DOCS = { he: legalHe, en: legalEn }

// Contact details only: no form, no data collected (docs/guides/launch.md).
export default function ContactPage() {
  return (
    <SiteShell account>
      {({ lang }) => {
        const d = DOCS[lang].contact
        return (
          <article className="lp-section lp-legal" aria-labelledby="legal-title">
            <DocumentTitle name={d.title} />
            <h1 id="legal-title" className="lp-title">
              {d.title}
            </h1>
            <p className="lp-lead">{d.intro}</p>
            <dl className="lp-contact">
              <dt>{d.nameLabel}</dt>
              <dd>{OPERATOR_NAME}</dd>
              <dt>{d.emailLabel}</dt>
              <dd>
                <a href={`mailto:${CONTACT_EMAIL}`}>
                  <bdi>{CONTACT_EMAIL}</bdi>
                </a>
              </dd>
              <dt>{d.responseLabel}</dt>
              <dd>
                <Rich text={d.response} />
              </dd>
            </dl>
            {d.sections.map((s) => (
              <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`}>
                <h2 id={`${s.id}-h`} className="lp-h3 lp-legal__h">
                  {s.h}
                </h2>
                {s.p.map((t) => (
                  <p key={t}>
                    <Rich text={t} />
                  </p>
                ))}
              </section>
            ))}
          </article>
        )
      }}
    </SiteShell>
  )
}
