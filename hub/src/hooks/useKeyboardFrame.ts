import { useEffect, useState, type CSSProperties } from 'react';
import { keyboardFrameStyle } from '../utils/keyboardFrame';

/** The style for the visible app frame while an on-screen keyboard is open, else null. */
export function useKeyboardFrame(): CSSProperties | null {
  const [style, setStyle] = useState<CSSProperties | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const next = keyboardFrameStyle(vv, window.innerHeight);
      setStyle((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);
  return style;
}
