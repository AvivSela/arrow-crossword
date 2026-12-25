// The file input behind every "choose a picture" button, with the upload's state. It stays mounted while the
// selection changes.

import { useAuthorCopy } from './authorCopy'
import Msg from './Msg'

export default function PictureUpload({ upload }) {
  const a = useAuthorCopy().editor
  const { input, uploading, message } = upload
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        aria-label={a.pictureFile}
        onChange={(e) => {
          upload.receive(e.target.files[0])
          e.target.value = '' // the same file can be chosen again
        }}
      />
      {/* The disabled Export button points here while a picture uploads. */}
      <p id="au-upload-status" role="status">
        {uploading && a.uploading}
        {message && <Msg m={message} />}
      </p>
    </>
  )
}
