// @ts-check
// The author area's copy in the frame's language. AuthorRoutes and the personal area's AuthorSection
// provide it; pages read it with useAuthorCopy().

import { createContext, useContext } from 'react'
import he from '../../copy/author.he'
import en from '../../copy/author.en'

export const AUTHOR_COPY = { he, en }
export const AuthorCopyContext = createContext(he)
export const useAuthorCopy = () => useContext(AuthorCopyContext)
