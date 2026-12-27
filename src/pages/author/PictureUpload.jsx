// The file input behind every "choose a picture" button. It stays mounted while the selection changes.

import { useAuthorCopy } from './authorCopy'

export default function PictureUpload({ upload }) {
  const a = useAuthorCopy()
  return (
    <input
      ref={upload.input}
      type="file"
      accept="image/*"
      hidden
      aria-label={a.editor.pictureFile}
      onChange={(e) => {
        upload.receive(e.target.files[0])
        e.target.value = '' // the same file can be chosen again
      }}
    />
  )
}
