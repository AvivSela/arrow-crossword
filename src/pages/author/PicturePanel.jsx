// Upload state, and for the picture whose clue is selected: moving, describing, replacing and removing it.

import { MAX_ALT_LENGTH } from '../../validateBoard'
import { useAuthorCopy } from './authorCopy'
import Msg from './Msg'
import { BTN_GHOST } from './ui'

const oneLine = (text) => text.replace(/[\r\n\t]/g, ' ')

// Directions as seen on screen: logical column 0 is on the right.
const MOVES = [
  ['moveUp', -1, 0],
  ['moveDown', 1, 0],
  ['moveRight', 0, -1],
  ['moveLeft', 0, 1],
]

export default function PicturePanel({ pictures, image, onRemove }) {
  const a = useAuthorCopy().editor
  const { input, uploading, message } = pictures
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
      {image && (
        <>
          <div className="au-bar" role="group" aria-label={a.movePicture}>
            {MOVES.map(([key, dr, dc]) => {
              const to = { r: image.r + dr, c: image.c + dc }
              return (
                <button
                  type="button"
                  key={key}
                  aria-disabled={!pictures.canMove(image, to)}
                  onClick={() => pictures.move(image, to)}
                  className={BTN_GHOST}
                >
                  {a[key]}
                </button>
              )
            })}
          </div>
          <label className="au-field">
            {a.pictureAlt}
            <input
              value={image.alt ?? ''}
              dir="rtl"
              maxLength={MAX_ALT_LENGTH}
              onChange={(e) => pictures.describe(image, oneLine(e.target.value))}
              className="au-input"
            />
          </label>
          <p className="au-hint">{a.pictureAltHint}</p>
          <div className="au-bar">
            <button
              type="button"
              onClick={() => pictures.replace(image.src)}
              disabled={uploading}
              className={BTN_GHOST}
            >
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
