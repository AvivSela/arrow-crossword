// Keeps docs/adr/ consistent: status lines, the index, links and the ADRs cited from code.
// It cannot tell that a record is out of date when nothing on it says so.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (path) => readFileSync(root + path, 'utf8')

const names = readdirSync(root + 'docs/adr').filter((name) => /^\d{4}-.+\.md$/.test(name))
const adrs = new Map(names.map((name) => [name.slice(0, 4), { name, text: read(`docs/adr/${name}`) }]))
const index = read('docs/adr/README.md')

// What the other record of a pair must say back.
const REVERSE = {
  'superseded by': 'supersedes',
  supersedes: 'superseded by',
  'added to by': 'adds to',
  'adds to': 'added to by',
}

const statusLine = (text) => text.split('\n').find((line) => line.startsWith('> **Status:**')) ?? ''

// "Superseded in part by [0041](file) (why)." -> { relation: 'superseded by', part: true, to: '0041' }
const CLAUSE = /(Superseded|Supersedes|Added to|Adds to)( in part)?( by)? \[(\d{4})\]\(([^)]+)\)/g
const relations = (line) =>
  [...line.matchAll(CLAUSE)].map(([, verb, part, by = '', to, file]) => ({
    relation: verb.toLowerCase() + by,
    part: Boolean(part),
    to,
    file,
  }))

// "accepted; superseded in part by 0041, 0048; adds to 0016" -> ['superseded by 0041', ...]
const cellRelations = (cell) =>
  cell
    .split('; ')
    .slice(1)
    .flatMap((piece) => {
      const [, words, numbers] = piece.match(/^(.+?) (\d{4}(?:, \d{4})*)$/) ?? [null, piece, '?']
      return numbers.split(', ').map((number) => `${words.replace(' in part', '')} ${number}`)
    })

describe('decision records', () => {
  it('have unique numbers', () => {
    expect(adrs.size).toBe(names.length)
  })

  it('have one status line, directly under the title', () => {
    const wrong = [...adrs.values()].filter(({ text }) => {
      const lines = text.split('\n')
      return !lines[2].startsWith('> **Status:** accepted') || text.match(/Status:\*\*|^## Status/gm).length !== 1
    })
    expect(wrong.map((adr) => adr.name)).toEqual([])
  })

  it('name other records only as a relation, written on both', () => {
    const problems = []
    for (const [number, { name, text }] of adrs) {
      const line = statusLine(text)
      const found = relations(line)
      if (found.length !== (line.match(/\]\(/g) ?? []).length) problems.push(`${name}: a link without a relation`)
      for (const { relation, part, to, file } of found) {
        const other = adrs.get(to)
        if (other?.name !== file) problems.push(`${name}: ${to} does not link to its file`)
        const back = relations(statusLine(other?.text ?? '')).some(
          (r) => r.to === number && r.relation === REVERSE[relation] && r.part === part
        )
        if (!back) problems.push(`${name}: ${to} lacks "${REVERSE[relation]} ${number}"`)
      }
    }
    expect(problems).toEqual([])
  })

  it('each have one index row that names the same relations', () => {
    const rows = [...index.matchAll(/^\| \[(\d{4})\]\(([^)]+)\) \|.*\| ([^|]+) \|$/gm)]
    expect(rows.map((row) => row[1]).sort()).toEqual([...adrs.keys()].sort())
    for (const [, number, file, cell] of rows) {
      const { name, text } = adrs.get(number)
      expect(file).toBe(name)
      const inFile = relations(statusLine(text)).map((r) => `${r.relation} ${r.to}`)
      expect(cellRelations(cell).sort(), `index row ${number}`).toEqual(inFile.sort())
    }
  })

  it('have relative links that resolve', () => {
    const broken = []
    for (const name of [...names, 'README.md']) {
      for (const [, target] of read(`docs/adr/${name}`)
        .replace(/`[^`]*`/g, '') // not the examples in code spans
        .matchAll(/\]\((?!https?:|#)([^)#]+)/g)) {
        if (!existsSync(`${root}docs/adr/${target}`)) broken.push(`${name}: ${target}`)
      }
    }
    expect(broken).toEqual([])
  })

  it('do not reuse a retired number', () => {
    const retired = [...index.match(/^Retired .+$/m)[0].matchAll(/(\d{4}(?:, \d{4})*) →/g)]
    const numbers = retired.flatMap((match) => match[1].split(', '))
    expect(numbers.length).toBeGreaterThan(0)
    expect(numbers.filter((number) => adrs.has(number))).toEqual([])
  })

  it('exist when code cites them', () => {
    const missing = []
    for (const dir of ['src', 'scripts', 'supabase', '.github']) {
      for (const entry of readdirSync(root + dir, { recursive: true, withFileTypes: true })) {
        if (!entry.isFile()) continue
        const path = `${entry.parentPath}/${entry.name}`
        const text = readFileSync(path, 'utf8')
        // "ADR 0009" and "ADRs 0009, 0054"
        for (const [, numbers] of text.matchAll(/\bADRs? (\d{4}(?:, \d{4})*)/g)) {
          for (const number of numbers.split(', ')) if (!adrs.has(number)) missing.push(`${path}: ${number}`)
        }
        // A path to a record, with or without the rest of the file name
        for (const [, number, rest] of text.matchAll(/docs\/adr\/(\d{4})(-[\w-]+\.md)?/g)) {
          const name = adrs.get(number)?.name
          if (!name || (rest && name !== number + rest)) missing.push(`${path}: ${number}${rest ?? ''}`)
        }
      }
    }
    expect(missing).toEqual([])
  })
})
