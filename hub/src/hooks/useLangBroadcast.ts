import { useEffect } from 'react';
import { LANG_MESSAGE_TYPE, getLang, subscribeLang } from '../i18n/lang';
import { ORBIT_MESSAGE_SOURCE } from '../utils/theme';
import { isTrustedOrigin, targetOriginFor } from '../utils/origin';

/** Tell every embedded app the current language (like the theme). */
export function broadcastLang(lang = getLang()): void {
  const message = { source: ORBIT_MESSAGE_SOURCE, type: LANG_MESSAGE_TYPE, lang };
  document.querySelectorAll('iframe').forEach((frame) => {
    const origin = targetOriginFor(frame.src);
    if (isTrustedOrigin(origin)) frame.contentWindow?.postMessage(message, origin);
  });
}

/**
 * The hub is the source of truth while apps are embedded: whenever the language changes
 * (picked here, picked inside an app and posted up, or the server's answer at boot), every
 * iframe hears it.
 */
export function useLangBroadcast(): void {
  useEffect(() => subscribeLang(() => broadcastLang()), []);
}
