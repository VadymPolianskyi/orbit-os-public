import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'

/**
 * Whether the sidebar is docked (always on screen, pushing the page right) or a drawer
 * (hidden behind a menu button, sliding over the page). Copied in finance-tracker,
 * investment-tracker and fitness-tracker (the suite shares no code): edit one, copy the others.
 *
 * - Below 1024px it is always a drawer: a 224px sidebar leaves no room on a phone or a
 *   portrait tablet.
 * - From 1024px it is docked on a computer and a drawer on a touch screen (a landscape
 *   tablet), until the person docks or hides it themself; that choice is remembered per browser.
 */

export const DOCK_MIN_WIDTH = 1024
const WIDE_QUERY = `(min-width: ${DOCK_MIN_WIDTH}px)`

export type SidebarChoice = 'docked' | 'hidden'

/** A stored choice wins; otherwise docked with a mouse, hidden on a touch screen. */
export function initialDocked(stored: string | null, coarsePointer: boolean): boolean {
  if (stored === 'docked') return true
  if (stored === 'hidden') return false
  return !coarsePointer
}

function media(query: string): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query) : null
}

function subscribeWide(onChange: () => void) {
  const mq = media(WIDE_QUERY)
  mq?.addEventListener('change', onChange)
  return () => mq?.removeEventListener('change', onChange)
}
const isWide = () => media(WIDE_QUERY)?.matches ?? true
const isCoarse = () => media('(pointer: coarse)')?.matches ?? false

function readChoice(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function writeChoice(key: string, choice: SidebarChoice) {
  try {
    localStorage.setItem(key, choice)
  } catch {
    /* private mode: the choice just isn't remembered */
  }
}

export function useSidebarLayout(storageKey: string) {
  const wide = useSyncExternalStore(subscribeWide, isWide, () => true)
  const [docked, setDocked] = useState(() => initialDocked(readChoice(storageKey), isCoarse()))
  const [drawerOpen, setDrawerOpen] = useState(false)
  const showDocked = wide && docked
  // Rotating a tablet can turn the drawer into a docked sidebar: it is then not "open".
  const drawerShown = drawerOpen && !showDocked

  useEffect(() => {
    if (!drawerShown) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawerOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawerShown])

  const dock = useCallback(() => {
    setDocked(true)
    setDrawerOpen(false)
    writeChoice(storageKey, 'docked')
  }, [storageKey])
  const undock = useCallback(() => {
    setDocked(false)
    writeChoice(storageKey, 'hidden')
  }, [storageKey])
  const openDrawer = useCallback(() => setDrawerOpen(true), [])
  const closeDrawer = useCallback(() => setDrawerOpen(false), [])

  return { showDocked, canDock: wide, drawerOpen: drawerShown, openDrawer, closeDrawer, dock, undock }
}
