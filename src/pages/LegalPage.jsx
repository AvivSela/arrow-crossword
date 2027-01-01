// @ts-check
import SiteShell from '../landing/SiteShell'
import legalHe from '../copy/legal.he'
import legalEn from '../copy/legal.en'
import Rich from './Rich'
import { DocumentTitle } from '../useDocumentTitle'

const DOCS = { he: legalHe, en: legalEn }

/** @typedef {'privacy' | 'terms' | 'storage' | 'accessibility'} LegalDocId */
// What the page reads of a document: each one has only some of the optional parts.
/** @typedef {{ id: string, h: string, p?: string[], ul?: string[], en?: string }} LegalSection */
/** @typedef {{ title: string, intro: string, updated?: string, sections: LegalSection[] }} LegalText */

// One legal document (privacy | terms | storage | accessibility), in the language chosen with the page toggle.
/** @param {{ doc: LegalDocId }} props */
export default function LegalPage({ doc }) {
  return (
    <SiteShell account>
      {({ lang }) => {
        const all = DOCS[lang]
        /** @type {LegalText} */
        const d = all[doc]
        return (
          <article className="lp-section lp-legal" aria-labelledby="legal-title">
            <DocumentTitle name={d.title} />
            <h1 id="legal-title" className="lp-title">
              {d.title}
            </h1>
            {doc !== 'storage' && (
              <p className="lp-note">
                {all.updatedLabel}: <Rich text={d.updated ?? all.updated} />
              </p>
            )}
            <p className="lp-note">
              <Rich text={all.draftNote} />
            </p>
            <p className="lp-lead">
              <Rich text={d.intro} />
            </p>
            {d.sections.map((s) => (
              <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`}>
                <h2 id={`${s.id}-h`} className="lp-h3 lp-legal__h">
                  {s.h}
                </h2>
                {s.p?.map((t) => (
                  <p key={t}>
                    <Rich text={t} />
                  </p>
                ))}
                {s.en && (
                  <p lang="en" dir="ltr">
                    <Rich text={s.en} />
                  </p>
                )}
                {s.ul && (
                  <ul className="lp-legal__list">
                    {s.ul.map((t) => (
                      <li key={t}>
                        <Rich text={t} />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </article>
        )
      }}
    </SiteShell>
  )
}
