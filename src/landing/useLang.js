// @ts-check
import { useEffect, useState } from 'react'
import he from '../copy/he'
import en from '../copy/en'

const COPY = { he, en }
const KEY = 'landing:lang'

/** @returns {'he' | 'en'} */
function initialLang() {
  try {
    return localStorage.getItem(KEY) === 'en' ? 'en' : 'he'
  } catch {
    return 'he'
  }
}

// Language shared by every page in the site frame (Hebrew default, remembered in localStorage).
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
  // Restore the static <html lang="he"> (no dir) on leave, e.g. while a lazy page is still loading.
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
