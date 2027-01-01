// @ts-check
// The sections of the personal area as links, so each has a URL. NavLink marks the current one with aria-current.

import { NavLink } from 'react-router-dom'

/** @param {{ t: import('../../types.js').SiteCopy }} props */
export default function MeNav({ t }) {
  const links = [
    { to: '/me', name: t.me.nav.liked },
    { to: '/me/boards', name: t.me.nav.boards },
    { to: '/me/clues', name: t.me.nav.clues },
  ]
  return (
    <nav className="me-nav" aria-label={t.me.nav.label}>
      {links.map((link) => (
        // `end`: /me is the start of every other section's path.
        <NavLink key={link.to} to={link.to} end className="me-nav__link">
          {link.name}
        </NavLink>
      ))}
    </nav>
  )
}
