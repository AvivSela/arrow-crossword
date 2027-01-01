// @ts-check
import './buildTag.css'

export default function BuildTag() {
  const sha = import.meta.env.VITE_COMMIT_SHA || 'dev'
  return (
    <aside className="build-tag" aria-label="Build version" title={sha} dir="ltr">
      {sha.slice(0, 8)}
    </aside>
  )
}
