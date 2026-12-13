import { describe, it, expect } from 'vitest'
import { flashKeys } from './flashKeys.js'

describe('flashKeys', () => {
  it('returns a list of cell keys', () => {
    expect(flashKeys({ keys: ['0,1', '20,20'] })).toEqual(['0,1', '20,20'])
  })
  it.each([
    ['no payload', undefined],
    ['a null payload', null],
    ['no keys', {}],
    ['null keys', { keys: null }],
    ['a string', { keys: '0,1' }],
    ['a number among the keys', { keys: ['0,1', 2] }],
    ['a null key', { keys: [null] }],
    ['a key of another shape', { keys: ['__proto__'] }],
    ['more keys than a board has cells', { keys: Array(442).fill('0,1') }],
  ])('returns nothing for %s', (_name, payload) => {
    expect(flashKeys(payload)).toEqual([])
  })
})
