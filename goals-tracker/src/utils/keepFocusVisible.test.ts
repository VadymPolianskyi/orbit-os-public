// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isTextField, isVisible, keepFocusedFieldVisible } from './keepFocusVisible'

function input(type = 'text') {
  const el = document.createElement('input')
  el.type = type
  document.body.appendChild(el)
  return el
}

function placeAt(el: HTMLElement, top: number, height = 30) {
  el.getBoundingClientRect = () => ({ top, bottom: top + height, left: 0, right: 100, width: 100, height, x: 0, y: top, toJSON: () => ({}) })
}

describe('isTextField', () => {
  it('is true for fields the keyboard opens for', () => {
    expect(isTextField(input('text'))).toBe(true)
    expect(isTextField(input('number'))).toBe(true)
    expect(isTextField(input('date'))).toBe(true)
    expect(isTextField(document.createElement('textarea'))).toBe(true)
  })

  it('is false for buttons, checkboxes and non-fields', () => {
    expect(isTextField(input('checkbox'))).toBe(false)
    expect(isTextField(input('button'))).toBe(false)
    expect(isTextField(document.createElement('div'))).toBe(false)
    expect(isTextField(null)).toBe(false)
  })
})

describe('isVisible', () => {
  it('needs the whole box inside the visible area', () => {
    expect(isVisible({ top: 100, bottom: 130 }, { top: 0, bottom: 400 })).toBe(true)
    expect(isVisible({ top: 390, bottom: 420 }, { top: 0, bottom: 400 })).toBe(false)
    expect(isVisible({ top: -5, bottom: 25 }, { top: 0, bottom: 400 })).toBe(false)
  })
})

describe('keepFocusedFieldVisible', () => {
  let stop: () => void
  beforeEach(() => {
    vi.useFakeTimers()
    document.body.innerHTML = ''
    stop = keepFocusedFieldVisible(window, 100)
  })
  afterEach(() => {
    stop()
    vi.useRealTimers()
  })

  it('scrolls a focused field that the keyboard covers back into view', () => {
    const el = input()
    el.scrollIntoView = vi.fn()
    placeAt(el, window.innerHeight + 50)
    el.focus()
    vi.advanceTimersByTime(100)
    expect(el.scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ block: 'center' }))
  })

  it('re-checks when the window shrinks (keyboard opening around a focused field)', () => {
    const el = input()
    el.scrollIntoView = vi.fn()
    placeAt(el, 100)
    el.focus()
    vi.advanceTimersByTime(100)
    expect(el.scrollIntoView).not.toHaveBeenCalled()

    placeAt(el, window.innerHeight - 10)
    window.dispatchEvent(new Event('resize'))
    vi.advanceTimersByTime(100)
    expect(el.scrollIntoView).toHaveBeenCalledTimes(1)
  })

  it('leaves a visible field and non-text controls alone', () => {
    const field = input()
    field.scrollIntoView = vi.fn()
    placeAt(field, 100)
    field.focus()
    const box = input('checkbox')
    box.scrollIntoView = vi.fn()
    placeAt(box, window.innerHeight + 50)
    box.focus()
    vi.advanceTimersByTime(100)
    expect(field.scrollIntoView).not.toHaveBeenCalled()
    expect(box.scrollIntoView).not.toHaveBeenCalled()
  })

  it('stops listening once stopped', () => {
    stop()
    const el = input()
    el.scrollIntoView = vi.fn()
    placeAt(el, window.innerHeight + 50)
    el.focus()
    vi.advanceTimersByTime(100)
    expect(el.scrollIntoView).not.toHaveBeenCalled()
    stop = () => {}
  })
})
