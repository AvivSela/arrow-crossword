// @ts-check
// An author's name in a moderation row. Names and emails are user text in either language: isolated with bdi and
// wrapped, so they cannot break the layout. The hint (email and short id) is shown beside the name, so authors with the same name differ on touch screens too.

import { authorOf } from '../../admin'

/** @param {{ row: Parameters<typeof authorOf>[0], fallback?: string }} props */
export default function Author({ row, fallback }) {
  const { label, hint } = authorOf(row)
  return (
    <>
      <bdi className="ad-author">{label ?? fallback}</bdi>
      {hint && (
        <>
          {' '}
          <bdi className="au-meta ad-author">({hint})</bdi>
        </>
      )}
    </>
  )
}
