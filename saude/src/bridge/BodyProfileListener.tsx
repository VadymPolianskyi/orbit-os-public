import { useEffect } from 'react';
import { isFromHub, postToHub } from './orbitHub';
import { useCabinet } from '../store/cabinetStore';
import { bodyChanges, parseBodyProfile } from './bodyProfile';

/**
 * Fitness → hub → Saúde: your weight, height, birth year, sex and body fat.
 * Asks once on mount; the hub answers from its cache or asks fitness-tracker.
 * Written to the server (the AI worker needs it) for every person whose body
 * source is "fitness" — only values that actually changed, so no write storm.
 * A weight change never triggers an AI call (see worker.js / PLAN §3).
 */
export function BodyProfileListener() {
  const loaded = useCabinet((s) => s.loaded && !s.offline);

  useEffect(() => {
    if (window.parent === window || !loaded) return;
    const onMessage = (e: MessageEvent) => {
      if (!isFromHub(e) || e.data?.source !== 'orbit-fitness' || e.data?.type !== 'body-profile') return;
      const incoming = parseBodyProfile(e.data.payload);
      if (!incoming) return;
      const { data, mutate } = useCabinet.getState();
      for (const person of data?.people ?? []) {
        if (person.bodySource !== 'fitness') continue;
        const changes = bodyChanges(person, incoming);
        if (Object.keys(changes).length === 0) continue;
        void mutate('PATCH', `/people/${person.id}`, { ...changes, fromFitness: true }).catch(() => {});
      }
    };
    window.addEventListener('message', onMessage);
    postToHub({ source: 'orbit-saude', type: 'request-body-profile' });
    return () => window.removeEventListener('message', onMessage);
  }, [loaded]);

  return null;
}
