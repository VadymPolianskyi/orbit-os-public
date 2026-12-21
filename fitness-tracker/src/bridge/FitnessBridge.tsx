import { useEffect } from 'react';
import { useFitnessSummary } from '../hooks/useFitnessSummary';
import { postToHub } from './orbitHub';

export function FitnessBridge() {
  const summary = useFitnessSummary();

  useEffect(() => {
    if (window.parent === window) return;
    postToHub({ source: 'orbit-fitness', type: 'summary', payload: summary });
  }, [summary]);

  return null;
}
