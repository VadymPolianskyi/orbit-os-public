/**
 * Keeps the field you are typing in on screen when a tablet's or phone's on-screen keyboard
 * opens. Embedded in the hub, the app's iframe is shrunk to the area above the keyboard (see
 * hub/src/utils/keyboardFrame.ts), so the window resizes; standalone, the visual viewport
 * shrinks. Either way the focused field may end up under the keyboard: scroll it back to the
 * middle of what is still visible, inside whatever scrolls (a modal's body or the page).
 *
 * Identical in every embedded app (the suite shares no code): edit one, copy to the others.
 */

const NOT_TYPED = new Set(['button', 'checkbox', 'radio', 'submit', 'reset', 'range', 'color', 'file', 'image', 'hidden'])

/** A field the on-screen keyboard opens for. */
export function isTextField(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) return false
  if (el.isContentEditable || el.getAttribute('contenteditable') === 'true') return true
  if (el instanceof HTMLTextAreaElement) return true
  if (el instanceof HTMLInputElement) return !NOT_TYPED.has(el.type)
  return false
}

/** The part of the window that is actually visible, in layout-viewport coordinates. */
export function visibleArea(win: Window): { top: number; bottom: number } {
  const vv = win.visualViewport
  if (!vv) return { top: 0, bottom: win.innerHeight }
  return { top: vv.offsetTop, bottom: vv.offsetTop + vv.height }
}

/** Whether a box sits inside the visible area, with a small margin. */
export function isVisible(rect: { top: number; bottom: number }, area: { top: number; bottom: number }, margin = 12): boolean {
  return rect.top >= area.top + margin && rect.bottom <= area.bottom - margin
}

/** Starts watching; returns the function that stops. */
export function keepFocusedFieldVisible(win: Window = window, delayMs = 280): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined

  function reveal() {
    const el = win.document.activeElement
    if (!isTextField(el)) return
    if (isVisible(el.getBoundingClientRect(), visibleArea(win))) return
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' })
  }
  // The keyboard animates in: wait for the resize to settle before measuring.
  function schedule() {
    clearTimeout(timer)
    timer = setTimeout(reveal, delayMs)
  }

  win.addEventListener('resize', schedule)
  win.visualViewport?.addEventListener('resize', schedule)
  win.document.addEventListener('focusin', schedule)
  return () => {
    clearTimeout(timer)
    win.removeEventListener('resize', schedule)
    win.visualViewport?.removeEventListener('resize', schedule)
    win.document.removeEventListener('focusin', schedule)
  }
}
