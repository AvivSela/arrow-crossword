// @ts-check
import { useEffect, useState } from 'react'
import { checkImage, imageUrl } from '../../boardImages'

/** @import { AdminCopy } from '../../types.js' */

// Moderators review the pictures too; each opens at full size, with a warning when the file is not a still picture.
/** @param {{ a: AdminCopy, src: string, alt: string }} props */
export default function Picture({ a, src, alt }) {
  // 'checking' until the file has been read, so that it never looks like a pass.
  const [problem, setProblem] = useState(/** @type {keyof AdminCopy['pictureProblem'] | null} */ ('checking'))
  const url = imageUrl(src)

  useEffect(() => {
    let current = true
    checkImage(src).then(
      (found) => current && setProblem(/** @type {'unchecked' | 'animated' | 'type' | null} */ (found))
    )
    return () => {
      current = false
    }
  }, [src])

  return (
    <>
      <a className="ad-picture" href={url} target="_blank" rel="noreferrer">
        <img src={url} alt={alt} />
      </a>
      {problem && <span className={problem === 'checking' ? 'au-meta' : 'au-error'}> {a.pictureProblem[problem]}</span>}
    </>
  )
}
