import { describe, expect, it } from 'vitest'
import { initialDocked } from './sidebarLayout'

describe('initialDocked', () => {
  it('docks the sidebar on a computer and hides it on a touch screen by default', () => {
    expect(initialDocked(null, false)).toBe(true)
    expect(initialDocked(null, true)).toBe(false)
  })

  it('keeps the choice the person made on this browser', () => {
    expect(initialDocked('hidden', false)).toBe(false)
    expect(initialDocked('docked', true)).toBe(true)
  })

  it('ignores a stored value it does not know', () => {
    expect(initialDocked('weird', true)).toBe(false)
  })
})
