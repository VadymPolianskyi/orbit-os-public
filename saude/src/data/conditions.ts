// The health conditions a person can mark live in server/data/conditions.json: the server
// validates against them, the frontend renders them. One file, so they can never disagree.
import raw from '../../server/data/conditions.json';
import type { ConditionId, LocalizedText } from '../types';

export interface Condition {
  id: ConditionId;
  emoji: string;
  label: LocalizedText;
}

export const CONDITIONS: Condition[] = raw.conditions as Condition[];
export const CONDITIONS_BY_ID = Object.fromEntries(CONDITIONS.map((c) => [c.id, c])) as Record<ConditionId, Condition>;
