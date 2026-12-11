// The side panel of picture mode: upload state, and the selected picture's description and removal.

import { MAX_ALT_LENGTH } from '../../validateBoard'
import { useAuthorCopy } from './authorCopy'
import Msg from './Msg'
import { BTN_GHOST } from './ui'

const oneLine = (text) => text.replace(/[\r\n\t]/g, ' ')

export default function PicturePanel({ pictures }) {
  const a = useAuthorCopy().editor
  const { input, selected, uploading, message } = pictures
  return (
    <div className="au-stack">
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        aria-label={a.pictureFile}
        onChange={(e) => {
          pictures.choose(e.target.files[0])
          e.target.value = '' // the same file can be chosen again
        }}
      />
      <p role="status">
        {uploading && a.uploading}
        {message && <Msg m={message} />}
      </p>
      {selected && (
        <>
          <label className="au-field">
            {a.pictureAlt}
            <input
              value={selected.alt ?? ''}
              dir="rtl"
              maxLength={MAX_ALT_LENGTH}
              onChange={(e) => pictures.describe(oneLine(e.target.value))}
              className="au-input"
            />
          </label>
          <p className="au-hint">{a.pictureAltHint}</p>
          <div className="au-bar">
            <button type="button" onClick={pictures.remove} className={BTN_GHOST}>
              {a.removePicture}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
