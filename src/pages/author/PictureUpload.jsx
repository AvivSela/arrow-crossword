// The file input behind every "choose a picture" button. It stays mounted while the selection changes.

import { useAuthorCopy } from './authorCopy'

export default function PictureUpload({ upload }) {
  const a = useAuthorCopy()
  const { input, receive } = upload
  return (
    <input
      ref={input}
      type="file"
      accept="image/*"
      hidden
      aria-label={a.editor.pictureFile}
      onChange={(e) => {
        receive(e.target.files[0])
        e.target.value = '' // the same file can be chosen again
      }}
    />
  )
}
