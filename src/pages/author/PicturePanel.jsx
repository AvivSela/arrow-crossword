// Upload state, in every mode, and in picture mode the selected picture's description, replacement and removal.

import { MAX_ALT_LENGTH } from '../../validateBoard'
import { useAuthorCopy } from './authorCopy'
import Msg from './Msg'
import { BTN_GHOST } from './ui'

const oneLine = (text) => text.replace(/[\r\n\t]/g, ' ')

export default function PicturePanel({ pictures, active, onRemove }) {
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
      {active && selected && (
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
            <button type="button" onClick={pictures.replace} disabled={uploading} className={BTN_GHOST}>
              {a.replacePicture}
            </button>
            <button type="button" onClick={onRemove} className={BTN_GHOST}>
              {a.removePicture}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
