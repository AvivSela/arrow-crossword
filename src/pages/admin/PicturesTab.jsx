// The Pictures tab of /admin: storage use overall and per author, and a paged list of the files with the boards and
// clues that use them. Only the page of the list on screen is read; each preview loads its own file.

import { useCallback, useEffect, useRef, useState } from 'react'
import { authorOf, kilobytes, listPictures, pictureStats, takeDownPicture } from '../../admin'
import { removeImages } from '../../boardImages'
import { BTN, BTN_GHOST } from '../author/ui'
import Author from './Author'
import PictureRow from './PictureRow'

const PAGE = 50 // the page size of admin_pictures

// Every unused file of one author, page after page (an author has at most 200 files).
async function allUnusedOf(owner) {
  const rows = []
  for (;;) {
    const { data, error } = await listPictures({ unused: true, owner, after: rows[rows.length - 1] })
    if (error) return { error }
    rows.push(...data)
    if (data.length < PAGE) return { rows }
  }
}

export default function PicturesTab({ a }) {
  const [stats, setStats] = useState({ phase: 'loading' })
  const [unused, setUnused] = useState(false)
  const [list, setList] = useState({ phase: 'loading', rows: [], more: false })
  const [removed, setRemoved] = useState(false) // something was removed in this visit: show the cache note
  const [batch, setBatch] = useState(null) // { owner, rows, error, busy }
  const latest = useRef(0)
  const preparing = useRef(0) // the newest prepare; an older answer is dropped

  const loadStats = useCallback(
    () =>
      pictureStats().then(({ data, error }) => {
        if (error) console.error('admin_picture_stats failed', error)
        setStats(error ? { phase: 'error' } : { phase: 'ready', authors: data })
      }),
    []
  )

  // Replaces the list, or adds the next page after the last row. Only the newest request is applied.
  const load = useCallback((onlyUnused, after) => {
    const mine = ++latest.current
    return listPictures({ unused: onlyUnused, after }).then(({ data, error }) => {
      if (mine !== latest.current) return
      if (error) console.error('admin_pictures failed', error)
      setList((was) =>
        error
          ? { ...was, phase: 'error' }
          : { phase: 'ready', rows: after ? [...was.rows, ...data] : data, more: data.length === PAGE }
      )
    })
  }, [])

  useEffect(() => {
    loadStats()
    load(false, null)
  }, [loadStats, load])

  // The list is shown again from the first page, while the rows stay on screen until it arrives.
  function reload(onlyUnused) {
    setList((was) => ({ ...was, phase: 'loading' }))
    load(onlyUnused, null)
  }

  // A removed file leaves the list without reloading it, so the moderator keeps the place.
  function changed(names) {
    setRemoved(true)
    loadStats()
    setList((was) => ({ ...was, rows: was.rows.filter((r) => !names.includes(r.name)) }))
  }

  async function prepare(author) {
    if (batch?.busy) return
    const mine = ++preparing.current
    const owner = author.owner_short
    const name = `${authorOf(author).label} (${owner})`
    setBatch({ owner, name, rows: [], busy: true })
    const { rows, error } = await allUnusedOf(owner)
    if (mine !== preparing.current) return
    if (error) console.error('admin_pictures failed', error)
    setBatch({ owner, name, rows: rows ?? [], error, busy: false })
  }

  // Only the files shown in the confirmation are deleted. The list is read again first, and a file that has been
  // used or deleted since is left alone; a file that has become unused since was never confirmed, so it is left
  // too. The clues that still carry a file go with it, as in a take-down.
  async function removeBatch() {
    const confirmed = new Set(batch.rows.map((r) => r.name))
    setBatch((was) => ({ ...was, busy: true, error: null }))
    const fresh = await allUnusedOf(batch.owner)
    const rows = (fresh.rows ?? []).filter((r) => confirmed.has(r.name))
    let error = fresh.error
    for (const r of rows) {
      if (error) break
      if (r.clues > 0) error = (await takeDownPicture(r.name)).error
    }
    if (!error) error = (await removeImages(rows.map((r) => r.name))).error
    if (error) {
      console.error('batch delete failed', error)
      setBatch((was) => ({ ...was, busy: false, error }))
      return
    }
    setBatch(null)
    changed(rows.map((r) => r.name))
  }

  const authors = stats.phase === 'ready' ? stats.authors : []
  const totalFiles = authors.reduce((n, x) => n + Number(x.pictures), 0)
  const totalBytes = authors.reduce((n, x) => n + Number(x.bytes), 0)

  return (
    <div className="au-stack">
      {removed && (
        <p role="status" className="au-meta">
          {a.cacheNote}
        </p>
      )}
      {stats.phase === 'error' && (
        <p role="alert" className="au-error">
          {a.picturesLoadError}
        </p>
      )}
      {stats.phase === 'ready' && (
        <>
          <p>{a.storageTotal(totalFiles, kilobytes(totalBytes))}</p>
          <ul className="ad-authors">
            {authors.map((x) => (
              <li key={x.owner_short}>
                <Author row={x} /> · {a.storageTotal(Number(x.pictures), kilobytes(Number(x.bytes)))}{' '}
                <button type="button" className={BTN_GHOST} disabled={batch?.busy} onClick={() => prepare(x)}>
                  {a.removeUnusedOf(`${authorOf(x).label} (${x.owner_short})`)}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {batch && !batch.busy && (
        <p role="alert" className="au-confirm">
          {batch.error ? (
            <span className="au-error">
              {a.pictureActionFailed}{' '}
              <bdi dir="ltr" lang="en">
                {batch.error.message}
              </bdi>
            </span>
          ) : (
            <span>
              {batch.rows.length === 0
                ? a.nothingToRemove(batch.name)
                : a.confirmBatch(
                    batch.name,
                    batch.rows.length,
                    kilobytes(batch.rows.reduce((n, r) => n + Number(r.size), 0))
                  )}
            </span>
          )}
          {batch.rows.length > 0 && (
            <button type="button" className={BTN} onClick={removeBatch}>
              {a.deletePicture}
            </button>
          )}
          <button type="button" className={BTN_GHOST} onClick={() => setBatch(null)}>
            {a.cancel}
          </button>
        </p>
      )}
      <label>
        <input
          type="checkbox"
          checked={unused}
          onChange={(e) => {
            setUnused(e.target.checked)
            reload(e.target.checked)
          }}
        />{' '}
        {a.unusedOnly}
      </label>
      {list.phase === 'error' && (
        <p role="alert" className="au-error">
          {a.picturesLoadError}
        </p>
      )}
      {list.phase === 'loading' && <p>{a.loading}</p>}
      {list.phase === 'ready' && list.rows.length === 0 && <p>{a.noPictures}</p>}
      <ul className="lp-list">
        {list.rows.map((row) => (
          <PictureRow key={row.name} a={a} row={row} onChanged={(name) => changed([name])} />
        ))}
      </ul>
      {list.phase === 'ready' && list.more && (
        <button type="button" className={BTN_GHOST} onClick={() => load(unused, list.rows[list.rows.length - 1])}>
          {a.loadMore}
        </button>
      )}
    </div>
  )
}
