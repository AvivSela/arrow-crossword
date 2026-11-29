import { useEffect, useState } from 'react'
import he from '../copy/he'
import en from '../copy/en'

const COPY = { he, en }
const KEY = 'landing:lang'

function initialLang() {
  try {
    return localStorage.getItem(KEY) === 'en' ? 'en' : 'he'
  } catch {
    return 'he'
  }
}

// Language shared by the landing, board list and legal pages (Hebrew default, remembered in localStorage).
export function useLang() {
  const [lang, setLang] = useState(initialLang)

  function toggle() {
    const next = lang === 'he' ? 'en' : 'he'
    setLang(next)
    try {
      localStorage.setItem(KEY, next)
    } catch {
      // storage unavailable: the choice just lasts for this visit
    }
  }

  const t = COPY[lang]

  // Keep <html lang dir> in step with the page language (screen readers, hyphenation, form controls).
  // The app's other routes expect the static <html lang="he"> without dir, so restore it on leave.
  useEffect(() => {
    const root = document.documentElement
    const prev = { lang: root.getAttribute('lang'), dir: root.getAttribute('dir') }
    root.setAttribute('lang', lang)
    root.setAttribute('dir', t.dir)
    return () => {
      for (const [attr, value] of Object.entries(prev)) {
        if (value === null) root.removeAttribute(attr)
        else root.setAttribute(attr, value)
      }
    }
  }, [lang, t.dir])

  return { lang, t, toggle }
}
