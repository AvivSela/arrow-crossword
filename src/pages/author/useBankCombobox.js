// @ts-check
// State of the bank picker's combobox: one list, driven by the clue, answer and search inputs. The query is
// whatever was typed last in any of them; DOM focus never leaves the input.

import { useEffect, useId, useMemo, useState } from 'react'
import { nextActive, offerClues } from '../../clueBankRules'

// `inSheet`: the list sits in the phone's dialog, where Escape belongs to the dialog.
/**
 * @template {import('../../types.js').BankEntry} T
 * @param {{
 *   bank: T[],
 *   length: number,
 *   pattern?: (string | null)[],
 *   usedHere?: Set<string>,
 *   lastUsed?: Map<string, string>,
 *   onPick: (entry: T) => void,
 *   inSheet?: boolean,
 * }} options
 */
export function useBankCombobox({ bank, length, pattern, usedHere, lastUsed, onPick, inSheet = false }) {
  const listId = useId()
  const [query, setQuery] = useState('')
  const [activeId, setActiveId] = useState(/** @type {string | null} */ (null))
  const [dismissed, setDismissed] = useState(false)
  const [focused, setFocused] = useState(/** @type {string | null} */ (null)) // which input has focus
  const [showClashes, setShowClashes] = useState(false)
  const offer = useMemo(
    () => offerClues(bank, { length, query, pattern, usedHere, lastUsed, showClashes }),
    [bank, length, query, pattern, usedHere, lastUsed, showClashes]
  )
  const expanded = !dismissed && !offer.empty
  const active = expanded ? (offer.shown.find((o) => o.entry.id === activeId)?.entry ?? null) : null
  const optionId = (/** @type {string} */ id) => `${listId}-${id}`
  const activeOption = active ? optionId(active.id) : undefined

  useEffect(() => {
    if (activeOption) document.getElementById(activeOption)?.scrollIntoView({ block: 'nearest' })
  }, [activeOption])

  const type = (/** @type {string} */ text) => {
    setQuery(text)
    setActiveId(null)
    setDismissed(false)
  }
  const pick = (/** @type {T} */ entry) => {
    onPick(entry)
    setQuery('')
    setActiveId(null)
  }
  // Returns true when the key belonged to the list, so the input must not act on it.
  const onKeyDown = (/** @type {import('react').KeyboardEvent} */ e) => {
    if (e.nativeEvent.isComposing) return true
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      setDismissed(false)
      const ids = offer.shown.map((o) => o.entry.id)
      setActiveId(nextActive(ids, active?.id ?? null, e.key))
    } else if (e.key === 'Enter' && active) {
      pick(active)
    } else if (e.key === 'Escape' && expanded && !inSheet) {
      setDismissed(true)
      setActiveId(null)
    } else return false
    e.preventDefault()
    return true
  }
  /** @type {(name: string) => import('react').InputHTMLAttributes<HTMLInputElement>} */
  const inputProps = (name) => ({
    role: 'combobox',
    autoComplete: 'off',
    'aria-autocomplete': 'list',
    'aria-controls': listId,
    'aria-expanded': expanded,
    'aria-activedescendant': focused === name ? activeOption : undefined,
    onFocus: () => setFocused(name),
  })

  const toggleClashes = () => setShowClashes((v) => !v)

  return {
    ...offer,
    showClashes,
    toggleClashes,
    listId,
    optionId,
    query,
    expanded,
    active,
    type,
    pick,
    onKeyDown,
    inputProps,
  }
}

/**
 * @template {import('../../types.js').BankEntry} [T=import('../../types.js').BankEntry]
 * @typedef {ReturnType<typeof useBankCombobox<T>>} BankCombobox
 */
