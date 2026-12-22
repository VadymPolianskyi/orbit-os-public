import { useRef, forwardRef } from 'react';
import { targetOriginFor } from '../utils/origin';
import { ORBIT_MESSAGE_SOURCE, THEME_MESSAGE_TYPE, type Theme, type ThemeMessage } from '../utils/theme';
import { LANG_MESSAGE_TYPE, getLang } from '../i18n/lang';

interface Props {
  src: string;
  title: string;
  initialPath?: string; // reopens the embedded app where it was left, not its root
  theme: Theme;
  onLoaded?: () => void;
}

// Plain full-size iframe — the parent controls visibility/positioning via the
// wrapping element, so there's exactly one instance of each iframe at a time.
// The initial path is baked into `src` once (via useRef) and never changed
// afterward — the child app's own router owns navigation from then on; we
// only need the *first* URL right after a hub refresh to land in the right
// place.
export const AppFrame = forwardRef<HTMLIFrameElement, Props>(function AppFrame(
  { src, title, initialPath, theme, onLoaded },
  ref
) {
  const fullSrc = useRef(`${src}${initialPath || ''}`).current;

  function handleLoad(e: React.SyntheticEvent<HTMLIFrameElement>) {
    // A freshly (re)loaded app gets the hub's theme and language at once, before its own sync runs.
    const target = targetOriginFor(src);
    const message: ThemeMessage = { source: ORBIT_MESSAGE_SOURCE, type: THEME_MESSAGE_TYPE, theme };
    e.currentTarget.contentWindow?.postMessage(message, target);
    e.currentTarget.contentWindow?.postMessage({ source: ORBIT_MESSAGE_SOURCE, type: LANG_MESSAGE_TYPE, lang: getLang() }, target);
    onLoaded?.();
  }

  return <iframe ref={ref} src={fullSrc} title={title} onLoad={handleLoad} className="w-full h-full border-0" />;
});
