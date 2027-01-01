// Every app file is type-checked or listed as still to do, so a new file can't slip in unmarked.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (path) => readFileSync(root + path, 'utf8')

// Tests, harnesses, fakes and fixtures stay unchecked.
const SUPPORT = [
  /\.test\.jsx?$/,
  /(Harness|\.harness)\.jsx?$/,
  /\.fakeSupabase\.js$/,
  /Follows\.js$/,
  /\.fixtures\.js$/,
  /^src\/__fixtures__\//,
  /^src\/testSetup/,
]

const appFiles = readdirSync(root + 'src', { recursive: true })
  .map((path) => 'src/' + path.replaceAll('\\', '/'))
  .filter((path) => /\.jsx?$/.test(path) && !SUPPORT.some((pattern) => pattern.test(path)))

const isMarked = (path) => read(path).split('\n', 1)[0].trimEnd() === '// @ts-check'

const lists = ['solver', 'author', 'site', 'admin'].map((chain) =>
  read(`src/typecheckTodo/${chain}.txt`).split(/\r?\n/).filter(Boolean)
)
const listed = lists.flat()

describe('type-check ratchet', () => {
  it('has every app file marked or listed', () => {
    expect(appFiles.filter((path) => !isMarked(path) && !listed.includes(path))).toEqual([])
  })

  it('lists only files that exist', () => {
    expect(listed.filter((path) => !existsSync(root + path))).toEqual([])
  })

  it('lists only app files still unmarked', () => {
    const done = listed.filter((path) => existsSync(root + path) && (!appFiles.includes(path) || isMarked(path)))
    expect(done).toEqual([])
  })

  it('lists each file once', () => {
    expect(listed.filter((path, i) => listed.indexOf(path) !== i)).toEqual([])
  })

  it('keeps each list sorted', () => {
    for (const list of lists) expect(list).toEqual([...list].sort())
  })
})
