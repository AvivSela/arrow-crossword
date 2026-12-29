// Pure rules for a player's name and identity in a shared session; usePlayers.js owns the storage and presence I/O.

export const MAX_NAME = 12
export const MAX_PLAYERS = 100
// Automatic renames per mounted page. Presence allows 5 updates per client in 30 s, so this leaves room for the
// join and the first pick.
export const MAX_CLASH_RENAMES = 2

// Chip and cursor colours, as class suffixes. Names are written on them in --ink, so each is light enough for it.
export const SLOTS = ['sky', 'pink', 'sunshine', 'teal', 'orange', 'green', 'violet', 'orchid', 'tan', 'silver']

// The colour of everyone in the game, by clientId: ranked by id, so every browser computes the same ones and they
// differ while there are colours left. A player's colour may change when another joins or leaves.
export function pickSlots(clientIds) {
  return new Map([...new Set(clientIds)].sort().map((id, rank) => [id, SLOTS[rank % SLOTS.length]]))
}

// What stands for a name in a cursor marker: a number (up to two digits), else the first character.
export const initial = (name) => (/^\p{N}+$/u.test(name) ? name.slice(0, 2) : [...name][0])

export const clean = (s) =>
  String(s ?? '')
    .trim()
    .replace(/\s+/g, ' ')
// Uniqueness is compared on this form, so "Dana" and "dana " are the same name.
export const norm = (s) => clean(s).toLowerCase()
const validName = (s) => typeof s === 'string' && s.length >= 1 && s.length <= MAX_NAME && /^[\p{L}\p{N} ]+$/u.test(s)

// Reads a stored identity. Stored as JSON { name, clientId }. Older formats: { n, clientId } and a bare number;
// both keep their number as the name. Returns { name, clientId } with null for what is missing or invalid
// (name is null until one has been picked on first join).
export function parseIdentity(raw) {
  let name = null
  let clientId = null
  try {
    if (raw != null) {
      const parsed = JSON.parse(raw)
      if (typeof parsed === 'number') name = String(parsed)
      else if (parsed && typeof parsed === 'object') {
        name = typeof parsed.name === 'string' ? parsed.name : parsed.n != null ? String(parsed.n) : null
        clientId = parsed.clientId
      }
    }
  } catch {
    /* corrupt: use a fresh identity */
  }
  name = name == null ? null : clean(name)
  if (!validName(name)) name = null
  return { name, clientId: clientId || null }
}

// The other players in a Presence state. Anyone with the link can send presence, so ids and names are filtered here.
// One entry per clientId: several tabs of the same browser share one. At most MAX_PLAYERS are returned.
export function roster(presenceState, myClientId) {
  const byId = new Map()
  for (const metas of Object.values(presenceState)) {
    for (const m of metas) {
      if (typeof m.clientId !== 'string' || !m.clientId || m.clientId === myClientId || !validName(m.name)) continue
      byId.set(m.clientId, { clientId: m.clientId, name: m.name })
    }
  }
  return [...byId.values()]
    .sort((a, b) => a.name.localeCompare(b.name) || (a.clientId < b.clientId ? -1 : 1))
    .slice(0, MAX_PLAYERS)
}

// Whether I must give up my name: another client holds it and has the smaller clientId. Exactly one of two clients
// with the same name sees this as true, so exactly one renames.
export const loses = (mine, clientId, others) =>
  mine != null && others.some((o) => norm(o.name) === norm(mine) && clientId > o.clientId)

// The name to switch to after a clash, or null to keep mine: there is no clash for me to resolve, the renames are
// used up, or no number is free. A duplicate name is harmless, since players are told apart by clientId.
export function resolveClash(mine, clientId, others, renamesUsed) {
  if (renamesUsed >= MAX_CLASH_RENAMES || !loses(mine, clientId, others)) return null
  return pickFree(new Set(others.map((o) => norm(o.name))))
}

// Why `raw` cannot be my new name ('empty' | 'long' | 'invalid' | 'taken'), or null if it can.
export function nameError(raw, mine, others) {
  const next = clean(raw)
  if (!next) return 'empty'
  if (next.length > MAX_NAME) return 'long'
  if (!validName(next)) return 'invalid'
  if (norm(next) !== norm(mine) && others.some((o) => norm(o.name) === norm(next))) return 'taken'
  return null
}

// Random 1-99 as text, avoiding names already in use (`taken` holds normalised names), or null if all are.
export function pickFree(taken) {
  const free = []
  for (let i = 1; i <= 99; i++) if (!taken.has(String(i))) free.push(String(i))
  return free.length ? free[Math.floor(Math.random() * free.length)] : null
}
