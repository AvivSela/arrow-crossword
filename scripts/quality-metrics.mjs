// Appends one row of code-quality numbers to docs/stories/quality/log.csv:
// date, lint warnings, statement coverage %, largest src file (lines), bundle size (bytes),
// then the JS, CSS and font (woff, woff2) bytes within it.
// Run: node scripts/quality-metrics.mjs   (runs eslint, vitest coverage and a vite build)
import { execSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const LOG = 'docs/stories/quality/log.csv'
const HEADER =
  'date,lint_warnings,coverage_statements_pct,largest_file,largest_file_lines,bundle_bytes,js_bytes,css_bytes,font_bytes'

// Runs a command and returns stdout; `allowFail` keeps the output of a non-zero exit
// (eslint exits 1 on errors but still prints its JSON).
const run = (cmd, allowFail = false) => {
  try {
    return execSync(cmd, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'inherit'] })
  } catch (e) {
    if (allowFail && e.stdout) return e.stdout
    throw e
  }
}

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })

// 1. Lint warnings (errors would fail `npm run quality` anyway; count them in too).
const lint = JSON.parse(run('npx eslint src -f json', true))
const lintWarnings = lint.reduce((n, f) => n + f.warningCount + f.errorCount, 0)

// 2. Statement coverage from the json-summary reporter, written outside the repo.
const covDir = mkdtempSync(join(tmpdir(), 'cov-'))
run(`npx vitest run --coverage --coverage.reporter=json-summary --coverage.reportsDirectory="${covDir}"`)
const coverage = JSON.parse(readFileSync(join(covDir, 'coverage-summary.json'), 'utf8')).total.statements.pct

// 3. Largest source file by line count.
let largest = { file: '', lines: 0 }
for (const file of walk('src').filter((f) => /\.(js|jsx)$/.test(f))) {
  const lines = readFileSync(file, 'utf8').split('\n').length
  if (lines > largest.lines) largest = { file: file.replaceAll('\\', '/'), lines }
}

// 4. Bundle size: total bytes of dist/assets after a production build, plus a split by
// file type so font files don't hide code growth. Other asset types count only in the total.
run('npx vite build')
const assets = walk('dist/assets')
const bytes = (pattern) => assets.filter((f) => pattern.test(f)).reduce((n, f) => n + statSync(f).size, 0)
const bundle = bytes(/./)
const js = bytes(/\.js$/)
const css = bytes(/\.css$/)
const fonts = bytes(/\.woff2?$/)

const row = [
  new Date().toISOString().slice(0, 10),
  lintWarnings,
  coverage,
  largest.file,
  largest.lines,
  bundle,
  js,
  css,
  fonts,
].join(',')
if (!existsSync(LOG)) writeFileSync(LOG, HEADER + '\n')
appendFileSync(LOG, row + '\n')
console.log(HEADER + '\n' + row)
