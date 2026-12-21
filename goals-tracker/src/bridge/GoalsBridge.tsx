import { useEffect } from 'react';
import { useGoalsSummary } from '../hooks/useGoalsSummary';
import { postToHub } from './orbitHub';

export function GoalsBridge() {
  const summary = useGoalsSummary();

  useEffect(() => {
    if (window.parent === window) return;
    postToHub({ source: 'orbit-goals', type: 'summary', payload: summary });
  }, [summary]);

  return null;
}
