import { useEffect, useMemo } from 'react';
import { useBodyStore } from '../store/bodyStore';
import { buildBodyProfile } from './bodyProfile';
import { isFromHub, postToHub } from './orbitHub';

function send(payload: ReturnType<typeof buildBodyProfile>) {
  postToHub({ source: 'orbit-fitness', type: 'body-profile', payload });
}

/**
 * Pushes the latest weight/body fat and the Profile's height/birth year/gender to the
 * hub, which caches it and relays it to Saúde (root CLAUDE.md § 8). Re-sends only when
 * one of those values changes — editing a waist measurement doesn't re-post — and
 * replies to the hub's `request-body-profile`. No-op standalone.
 */
export function BodyProfileBridge() {
  const entries = useBodyStore((s) => s.entries);
  const profile = useBodyStore((s) => s.profile);

  // Serialised so the effect below depends on the values, not on array/object identity.
  const key = useMemo(() => JSON.stringify(buildBodyProfile(entries, profile)), [entries, profile]);

  useEffect(() => {
    if (window.parent === window) return;
    send(JSON.parse(key));
  }, [key]);

  useEffect(() => {
    if (window.parent === window) return;
    function onMessage(e: MessageEvent) {
      if (!isFromHub(e)) return;
      if (e.data?.source !== 'orbit-hub' || e.data?.type !== 'request-body-profile') return;
      const { entries, profile } = useBodyStore.getState();
      send(buildBodyProfile(entries, profile));
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  return null;
}
