import { useEffect, useState } from 'react'
import { checkImage, imageUrl } from '../../boardImages'

// Moderators review the pictures too; each opens at full size, with a warning when the file is not a still picture.
export default function Picture({ a, src, alt }) {
  // 'checking' until the file has been read, so that it never looks like a pass.
  const [problem, setProblem] = useState('checking')
  const url = imageUrl(src)

  useEffect(() => {
    let current = true
    checkImage(src).then((found) => current && setProblem(found))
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
