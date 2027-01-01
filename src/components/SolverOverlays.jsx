import InviteDialog from '../InviteDialog'
import PictureViewer from '../PictureViewer'
import SolvedOverlay from '../SolvedOverlay'

// What opens over the solver page: the large picture, the invite dialog and the solved dialog.
export function SolverOverlays({ t, title, viewing, onCloseViewer, invite, celebrate, solvedDialog }) {
  return (
    <>
      {/* Outside the clue bar, which is a live region. */}
      {viewing && (
        <PictureViewer
          t={t}
          image={viewing.image}
          description={viewing.clue}
          alt={viewing.clue || t.solver.picture}
          onClose={onCloseViewer}
        />
      )}
      <InviteDialog t={t} title={title} open={invite.open} onClose={invite.close} />
      {celebrate && <SolvedOverlay t={t} {...solvedDialog} />}
    </>
  )
}
