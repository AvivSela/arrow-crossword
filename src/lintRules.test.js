// The lint rules that keep raw HTML, code from strings and leaky links out of src/.
import { fileURLToPath } from 'node:url'
import { ESLint } from 'eslint'
import { describe, expect, it } from 'vitest'

const eslint = new ESLint({ cwd: fileURLToPath(new URL('..', import.meta.url)) })

async function errors(code) {
  const [result] = await eslint.lintText(code, { filePath: 'src/probe.jsx' })
  return result.messages.filter((m) => m.severity === 2).map((m) => m.ruleId)
}

describe('security lint rules', () => {
  it.each([
    ['react/no-danger', 'export const A = (p) => <div dangerouslySetInnerHTML={{ __html: p.html }} />'],
    ['react/jsx-no-target-blank', 'export const A = (p) => <a href={p.url} target="_blank">x</a>'],
    ['no-eval', 'export const f = (s) => eval(s)'],
    ['no-implied-eval', "export const f = () => setTimeout('go()', 1)"],
    ['no-new-func', "export const f = () => new Function('return 1')"],
    ['no-restricted-syntax', 'export const f = (el, s) => (el.innerHTML = s)'],
    ['no-restricted-syntax', "export const f = (el, s) => (el['innerHTML'] = s)"],
    ['no-restricted-syntax', 'export const f = (el, s) => (el.outerHTML = s)'],
    ['no-restricted-syntax', "export const f = (el, s) => el.insertAdjacentHTML('beforeend', s)"],
  ])('%s rejects %s', { timeout: 20000 }, async (rule, code) => {
    expect(await errors(code)).toContain(rule)
  })
})
