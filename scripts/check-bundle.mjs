// Run after `vite build`: the dev-only local editor (/author/local) must not be in dist/.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
// Text only src/pages/AuthorPage.jsx has, kept as is by the minifier.
const MARKER = 'Discard the current draft and start a new board?'

function fail(message) {
  console.error(`check-bundle: ${message}`)
  process.exit(1)
}

if (!readFileSync(join(root, 'src/pages/AuthorPage.jsx'), 'utf8').includes(MARKER))
  fail('the marker is no longer in AuthorPage.jsx: pick another one')

const built = readdirSync(join(root, 'dist'), { recursive: true }).filter((file) => file.endsWith('.js'))
if (!built.length) fail('no JavaScript in dist/: run `npm run build` first')

const leaked = built.filter((file) => readFileSync(join(root, 'dist', file), 'utf8').includes(MARKER))
if (leaked.length) fail(`the dev-only editor is in ${leaked.join(', ')}`)
console.log(`check-bundle: the dev-only editor is not in ${built.length} built files`)
