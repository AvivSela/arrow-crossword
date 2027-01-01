// The clue form's definition: the choice between text and picture, and the fields of the one chosen.

import { cx } from '../../cx'
import { FITTING_CLUE_LENGTH } from '../../validateBoard'
import { useAuthorCopy } from './authorCopy'
import ClueField from './ClueField'
import PictureFields from './PictureFields'
import { BTN_GHOST } from './ui'

export default function DefinitionFields(props) {
  const { selected, inputRef, uploading, uploadStatus, pictureMissing, textField } = props
  const { onChoosePicture, onRemovePicture, canMovePicture, onMovePicture } = props
  const { form: a } = useAuthorCopy()
  const { keys, onEdit, onCommit } = textField
  const onPicture = Boolean(selected.pictureAt)
  // One of the two kinds of definition; pressing the other one changes it.
  const kind = (label, pressed, onClick) => (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={!pressed && !onClick}
      onClick={pressed ? undefined : onClick}
      className={cx(BTN_GHOST, 'au-toggle')}
    >
      {label}
    </button>
  )
  return (
    <>
      {(onChoosePicture || onPicture) && (
        <div className="au-bar" role="group" aria-label={a.definition}>
          {kind(a.kindText, !onPicture, onRemovePicture)}
          {kind(a.kindPicture, onPicture, onChoosePicture)}
        </div>
      )}
      {!onPicture && uploadStatus}
      {onPicture ? (
        <PictureFields
          placement={selected}
          uploading={uploading}
          uploadStatus={uploadStatus}
          missing={pictureMissing}
          canMove={canMovePicture}
          onMove={onMovePicture}
          onReplace={onChoosePicture}
          onDescribe={(text) => onEdit('clue', text)}
          onEnter={onCommit}
          keys={keys}
        />
      ) : (
        <>
          <ClueField {...textField} field="clue" value={selected.snapshot.clue} inputRef={inputRef} />
          {/* The field is one line and scrolls, and its cell may cut the text. Screen readers have the field. */}
          {selected.snapshot.clue.trim().length > FITTING_CLUE_LENGTH && (
            <p className="au-fulltext" dir="rtl" lang="he" aria-hidden="true">
              {selected.snapshot.clue}
            </p>
          )}
        </>
      )}
    </>
  )
}
