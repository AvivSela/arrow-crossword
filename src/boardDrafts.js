// Maps between a `boards` row and the editor's draft. Pure (no Supabase import) so
// scripts/draft-roundtrip.mjs can run it under plain Node.
//
// Stored draft placement: { clueCellPos, path, clue, answer } (inline text).
// Editor placement:       { clueCellPos, path, snapshot: { clue, answer } }.
// A published row's placements already carry `snapshot`, so fromRow reads those too
// (that is how a published board opens read-only).

export function fromRow(row) {
  return {
    id: row.id,
    title: row.title,
    rows: row.rows,
    cols: row.cols,
    cells: row.cells,
    placements: (row.placements ?? []).map((p) => ({
      clueCellPos: p.clueCellPos,
      path: p.path,
      snapshot: { clue: p.snapshot?.clue ?? p.clue ?? '', answer: p.snapshot?.answer ?? p.answer ?? '' },
    })),
  }
}

// Only the columns an author may write (design §2); id/owner/status stay server-side.
export function toRow(draft) {
  return {
    title: draft.title,
    rows: draft.rows,
    cols: draft.cols,
    cells: draft.cells,
    placements: draft.placements.map((p) => ({
      clueCellPos: p.clueCellPos,
      path: p.path,
      clue: p.snapshot.clue,
      answer: p.snapshot.answer,
    })),
  }
}

// A published row as a new draft's writable columns (design §3, "Fork is client-side"):
// the frozen snapshot text becomes inline text, and no ids or `snapshot` carry over.
export function forkRow(publishedRow) {
  return {
    title: publishedRow.title,
    rows: publishedRow.rows,
    cols: publishedRow.cols,
    cells: publishedRow.cells,
    placements: publishedRow.placements.map((p) => ({
      clueCellPos: p.clueCellPos,
      path: p.path,
      clue: p.snapshot.clue,
      answer: p.snapshot.answer,
    })),
  }
}
