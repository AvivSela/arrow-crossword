import { describe, expect, it } from 'vitest'
import { isTyping, typingLayout } from './useTypingLayout'

const phone = { focused: true, coarse: true, height: 450, scale: 1 }

describe('isTyping', () => {
  it('is true on a touch screen with the field focused and little height', () => {
    expect(isTyping(phone)).toBe(true)
  })
  it('is false without focus, with a mouse, or with room to spare', () => {
    expect(isTyping({ ...phone, focused: false })).toBe(false)
    expect(isTyping({ ...phone, coarse: false })).toBe(false)
    expect(isTyping({ ...phone, height: 800 })).toBe(false)
  })
  it('ignores page zoom', () => {
    expect(isTyping({ ...phone, height: 400, scale: 2 })).toBe(false)
  })
})

describe('typingLayout', () => {
  it('is tight only when the keyboard leaves almost nothing', () => {
    expect(typingLayout(phone)).toBe('typing')
    expect(typingLayout({ ...phone, height: 132 })).toBe('tight')
    expect(typingLayout({ ...phone, height: 132, focused: false })).toBe(false)
  })
})
