// The file input behind every "choose a picture" button, with the upload's state. It stays mounted while the
// selection changes.

import { useAuth } from '../../auth/useAuth'
import { useAuthorCopy } from './authorCopy'
import Msg from './Msg'
import { BTN } from './ui'

export default function PictureUpload({ upload }) {
  const a = useAuthorCopy()
  const { signIn } = useAuth()
  const { input, uploading, message } = upload
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        aria-label={a.editor.pictureFile}
        onChange={(e) => {
          upload.receive(e.target.files[0])
          e.target.value = '' // the same file can be chosen again
        }}
      />
      {/* The disabled Export button points here while a picture uploads. */}
      <p id="au-upload-status" role="status">
        {uploading && a.editor.uploading}
        {message && <Msg m={message} />}
      </p>
      {/* Signing out to sign back in would delete the browser copy of the draft (ADR 0034). */}
      {message?.key === 'imageSession' && (
        <button type="button" onClick={signIn} className={BTN}>
          {a.signIn.button}
        </button>
      )}
    </>
  )
}
