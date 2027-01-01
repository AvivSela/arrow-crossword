// @ts-check
// An author section of the personal area: the author copy and styles around one author page. Loaded lazily, so only
// a visitor who opens such a section gets any of it.

import { AUTHOR_COPY, AuthorCopyContext } from '../author/authorCopy'
import MyBoardsPage from '../author/MyBoardsPage'
import MyCluesPage from '../author/MyCluesPage'
import '../../styles/author.css'

const SECTIONS = { boards: MyBoardsPage, clues: MyCluesPage }

// lang is the frame's language.
/** @param {{ lang: 'he' | 'en', section: keyof typeof SECTIONS }} props */
export default function AuthorSection({ lang, section }) {
  const Page = SECTIONS[section]
  return (
    <AuthorCopyContext.Provider value={AUTHOR_COPY[lang]}>
      <Page />
    </AuthorCopyContext.Provider>
  )
}
