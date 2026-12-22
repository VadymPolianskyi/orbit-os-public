import { useRef, useState } from 'react';

export interface Point {
  x: number;
  y: number;
}

const DRAG_THRESHOLD = 4; // px a mouse must move before a press becomes a drag
const HOLD_MS = 260; // how long a finger must rest on a node before it picks it up (a quick swipe scrolls the page instead)
const TOUCH_SLOP = 10; // px a finger may wander during that hold before it counts as a scroll

type Handlers = {
  onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
};

interface Press {
  id: string;
  x: number;
  y: number;
  base: Point;
  type: string;
  active: boolean;
  timer?: ReturnType<typeof setTimeout>;
  el: HTMLElement;
  pointerId: number;
}

interface Options {
  /** The stage is drawn scaled down by this factor, so pointer movement has to be divided by it. */
  scale?: number;
  /** Where the node currently is, in stage pixels. */
  positionOf: (id: string) => Point;
  /** Adjust a dragged position: keep it on the stage, pull it onto a line. */
  clamp: (p: Point, id: string) => Point;
  /** The node was let go at `at`. Not called for a cancelled drag. */
  onDrop: (id: string, at: Point) => void;
}

/**
 * Press-and-drag for positioned nodes (the goal path, the sub-goal flow). A mouse picks a node up once it moves a
 * few pixels; a finger has to rest on it first, otherwise a swipe could never scroll past a node. Put
 * `handlers(id)` on the node's button; `live` is the node being dragged right now; and have its click handler
 * return early when `ignoreClick()` is true — the click that ends a drag isn't a click.
 */
export function useNodeDrag({ scale = 1, positionOf, clamp, onDrop }: Options) {
  const [live, setLive] = useState<{ id: string; at: Point } | null>(null);
  const press = useRef<Press | null>(null);
  const lastAt = useRef<Point | null>(null);
  const swallow = useRef(false);

  function begin(p: Press) {
    p.active = true;
    p.el.setPointerCapture?.(p.pointerId);
    lastAt.current = p.base;
    setLive({ id: p.id, at: p.base });
  }

  function finish(id: string, save: boolean) {
    const p = press.current;
    press.current = null;
    if (!p || p.id !== id) return;
    clearTimeout(p.timer);
    if (!p.active) return;
    swallow.current = true;
    setTimeout(() => (swallow.current = false), 0);
    if (save && lastAt.current) onDrop(id, lastAt.current);
    lastAt.current = null;
    setLive(null);
  }

  function handlers(id: string): Handlers {
    return {
      onPointerDown: (e) => {
        if (e.button !== 0) return;
        const p: Press = { id, x: e.clientX, y: e.clientY, base: positionOf(id), type: e.pointerType, active: false, el: e.currentTarget, pointerId: e.pointerId };
        press.current = p;
        if (e.pointerType !== 'mouse') p.timer = setTimeout(() => press.current === p && begin(p), HOLD_MS);
      },
      onPointerMove: (e) => {
        const p = press.current;
        if (!p || p.id !== id) return;
        const dx = (e.clientX - p.x) / scale; // screen pixels → stage pixels
        const dy = (e.clientY - p.y) / scale;
        if (!p.active) {
          if (p.type === 'mouse' && Math.hypot(dx * scale, dy * scale) > DRAG_THRESHOLD) begin(p);
          else if (p.type !== 'mouse' && Math.hypot(dx * scale, dy * scale) > TOUCH_SLOP) {
            clearTimeout(p.timer); // the finger moved before the hold finished — that's a scroll, not a drag
            press.current = null;
          }
          if (!p.active) return;
        }
        const at = clamp({ x: p.base.x + dx, y: p.base.y + dy }, id);
        lastAt.current = at;
        setLive({ id, at });
      },
      onPointerUp: () => finish(id, true),
      onPointerCancel: () => finish(id, false),
    };
  }

  return { live, handlers, ignoreClick: () => swallow.current };
}
