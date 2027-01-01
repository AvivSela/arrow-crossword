// @ts-check
// A list in a section of the personal area that failed to load: what failed, the server's own words and a retry. The
// section links above are the way out.

import LoadFailed from '../../landing/LoadFailed'
import { useAuthorCopy } from './authorCopy'

/** @param {{ message: string, detail: string }} props */
export default function SectionLoadFailed({ message, detail }) {
  const a = useAuthorCopy()
  return (
    <LoadFailed
      message={
        <>
          {message}{' '}
          <bdi className="au-detail" dir="ltr" lang="en">
            {detail}
          </bdi>
        </>
      }
      retry={a.retry}
    />
  )
}
