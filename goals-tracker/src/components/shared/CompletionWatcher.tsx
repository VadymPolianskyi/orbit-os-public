import { useEffect, useRef } from 'react';
import { useRoadmapData, type RoadmapNode } from '../../hooks/useRoadmapData';
import { toast } from '../../store/toastStore';
import { t } from '../../i18n';

/**
 * A small celebration when a goal or sub-goal flips to completed. Renders nothing.
 * (More than a couple at once means a backup was restored or similar — no confetti then.)
 */
export function CompletionWatcher() {
  const goals = useRoadmapData();
  const done = useRef<Set<string> | null>(null);

  useEffect(() => {
    const now = new Map<string, RoadmapNode>();
    const walk = (n: RoadmapNode) => {
      if (n.status === 'completed') now.set(n.id, n);
      n.subGoals.forEach(walk);
    };
    goals.forEach(walk);

    const before = done.current;
    done.current = new Set(now.keys()); // first run just records what's already done
    if (!before) return;
    const fresh = [...now.values()].filter((n) => !before.has(n.id));
    if (fresh.length === 0 || fresh.length > 2) return;
    for (const n of fresh) toast(n.kind === 'goal' ? t('shared.goalCompleted', { title: n.title }) : t('shared.nodeDone', { title: n.title }), { tone: 'success', duration: 4500 });
  }, [goals]);

  return null;
}
