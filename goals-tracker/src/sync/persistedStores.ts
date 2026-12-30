// Every persisted store in this person's document (see appSync.ts). Kept apart from
// appSync.ts so main.tsx loads the stores only after the sync boot.
import { useGoalStore } from '../store/goalStore';
import { useHabitStore } from '../store/habitStore';
import { useHobbyStore } from '../store/hobbyStore';

export const ALL_PERSISTED_STORES = [useGoalStore, useHabitStore, useHobbyStore];
