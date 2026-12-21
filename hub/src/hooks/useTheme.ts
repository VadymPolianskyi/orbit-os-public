import { useCallback, useEffect, useState } from 'react';
import {
  applyTheme,
  getInitialTheme,
  isTheme,
  ORBIT_MESSAGE_SOURCE,
  THEME_MESSAGE_TYPE,
  type Theme,
  type ThemeMessage,
} from '../utils/theme';
import { isTrustedOrigin, targetOriginFor } from '../utils/origin';

function broadcastToFrames(theme: Theme) {
  const message: ThemeMessage = { source: ORBIT_MESSAGE_SOURCE, type: THEME_MESSAGE_TYPE, theme };
  document.querySelectorAll('iframe').forEach((frame) => {
    // Target each frame's own origin (from its src) instead of '*'
    const origin = targetOriginFor(frame.src);
    if (isTrustedOrigin(origin)) frame.contentWindow?.postMessage(message, origin);
  });
}

// Orbit is the source of truth for theme while apps are embedded — toggling
// here applies locally and pushes to every iframe. Toggling *inside* an
// embedded app posts back up (see each app's own useTheme), and this hook
// picks that up below and re-applies + re-broadcasts so every surface agrees.
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(getInitialTheme);

  useEffect(() => {
    applyTheme(theme);
    broadcastToFrames(theme);
  }, [theme]);

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (!isTrustedOrigin(e.origin)) return;
      if (!e.data || e.data.type !== THEME_MESSAGE_TYPE || e.data.source === ORBIT_MESSAGE_SOURCE) return;
      if (!isTheme(e.data.theme)) return;
      setTheme(e.data.theme);
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const toggle = useCallback(() => {
    setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  }, []);

  return { theme, toggle };
}
