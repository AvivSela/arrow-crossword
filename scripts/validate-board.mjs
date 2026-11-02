// Checks a board against the spec's validation rules before you paste it into
// Supabase (see src/validateBoard.js for the rules).
//
//   node scripts/validate-board.mjs supabase/boards/add_board_2_4x4.sql other.json ...
//   node scripts/validate-board.mjs --board board-1     (needs VITE_SUPABASE_* exported)
//   node scripts/validate-board.mjs --legacy ...        (ignore the Hebrew-only answer-charset rule)
//
// .sql files must be a full `insert into boards (...) values (...)`; incremental
// `update boards ... placements = placements || ...` scripts are skipped since
// the resulting board depends on what's already in the database.
// Exits 1 if any board has errors.

import { readFileSync } from 'node:fs'
import { validateBoard } from '../src/validateBoard.js'

// Drops `--` comments, ignoring dashes inside '...' literals.
function stripSqlComments(sql) {
  let out = ''
  let inString = false
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i]
    if (ch === "'") inString = !inString
    if (!inString && ch === '-' && sql[i + 1] === '-') {
      while (i < sql.length && sql[i] !== '\n') i++
      out += '\n'
      continue
    }
    out += ch
  }
  return out
}

// Splits on top-level commas, respecting '...' literals (with '' escapes) and
// brackets. Returns trimmed pieces.
function splitTopLevel(text) {
  const parts = []
  let depth = 0
  let inString = false
  let start = 0
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === "'") inString = !inString
    else if (!inString) {
      if ('([{'.includes(ch)) depth++
      else if (')]}'.includes(ch)) depth--
      else if (ch === ',' && depth === 0) {
        parts.push(text.slice(start, i).trim())
        start = i + 1
      }
    }
  }
  parts.push(text.slice(start).trim())
  return parts
}

// Finds the `(...)` group starting at or after `from`; returns [inner, endIndex].
function parenGroup(text, from) {
  const open = text.indexOf('(', from)
  let depth = 0
  let inString = false
  for (let i = open; i < text.length; i++) {
    const ch = text[i]
    if (ch === "'") inString = !inString
    else if (!inString) {
      if (ch === '(') depth++
      else if (ch === ')' && --depth === 0) return [text.slice(open + 1, i), i]
    }
  }
  throw new Error('unbalanced parentheses in insert statement')
}

function sqlValue(raw) {
  const jsonb = raw.match(/^'([\s\S]*)'\s*::jsonb$/)
  if (jsonb) return JSON.parse(jsonb[1].replace(/''/g, "'"))
  const str = raw.match(/^'([\s\S]*)'$/)
  if (str) return str[1].replace(/''/g, "'")
  if (/^-?\d+$/.test(raw)) return Number(raw)
  return raw
}

// Returns { board } or { skip: reason }.
function boardFromSql(sql) {
  const text = stripSqlComments(sql)
  const insert = text.match(/insert\s+into\s+boards\s*\(/i)
  if (!insert) {
    return { skip: 'not a full `insert into boards` (incremental update scripts depend on existing data)' }
  }
  const [colsText, colsEnd] = parenGroup(text, insert.index)
  const valuesAt = text.slice(colsEnd).search(/values\s*\(/i)
  if (valuesAt < 0) return { skip: 'no `values (...)` after the column list' }
  const [valuesText] = parenGroup(text, colsEnd + valuesAt)

  const cols = splitTopLevel(colsText)
  const values = splitTopLevel(valuesText)
  if (cols.length !== values.length) {
    throw new Error(`${cols.length} columns but ${values.length} values in insert`)
  }
  const board = {}
  cols.forEach((col, i) => {
    board[col] = sqlValue(values[i])
  })
  return { board }
}

function report(name, board) {
  const result = validateBoard(board)
  const { warnings } = result
  // --legacy: skip the Hebrew-only answer rule so old English boards (board-1) still pass.
  const errors = legacy ? result.errors.filter((e) => e.rule !== 'answer-charset') : result.errors
  const line =
    (kind) =>
    ({ rule, placementId, message }) =>
      console.log(`  ${kind} [${rule}]${placementId ? ` ${placementId}:` : ''} ${message}`)
  console.log(`${name}${board.id ? ` (${board.id})` : ''}: ${errors.length ? 'FAILED' : 'OK'}`)
  errors.forEach(line('error'))
  warnings.forEach(line('warn '))
  return errors.length
}

async function fetchBoard(id) {
  const { createClient } = await import('@supabase/supabase-js')
  const supabase = createClient(process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_ANON_KEY)
  const { data, error } = await supabase.from('boards').select('*').eq('id', id).single()
  if (error) throw new Error(`fetching ${id}: ${error.message}`)
  return data
}

const legacy = process.argv.includes('--legacy')
const args = process.argv.slice(2).filter((a) => a !== '--legacy')
if (args.length === 0) {
  console.error('usage: node scripts/validate-board.mjs [--legacy] <file.sql|file.json>... | --board <id>')
  process.exit(2)
}

let failed = 0
for (let i = 0; i < args.length; i++) {
  const arg = args[i]
  try {
    if (arg === '--board') {
      const id = args[++i]
      failed += report(`board ${id}`, await fetchBoard(id)) > 0 ? 1 : 0
    } else if (arg.endsWith('.json')) {
      failed += report(arg, JSON.parse(readFileSync(arg, 'utf8'))) > 0 ? 1 : 0
    } else {
      const { board, skip } = boardFromSql(readFileSync(arg, 'utf8'))
      if (skip) console.log(`${arg}: skipped — ${skip}`)
      else failed += report(arg, board) > 0 ? 1 : 0
    }
  } catch (e) {
    console.log(`${arg}: could not be read — ${e.message}`)
    failed++
  }
}

if (failed) {
  console.log(`\n${failed} of ${args.length} failed`)
  process.exit(1)
}
