// Every persisted store in this person's document (see appSync.ts). Kept apart from
// appSync.ts so main.tsx loads the stores only after the sync boot.
import { useFoodStore } from '../store/foodStore'
import { useWorkoutStore } from '../store/workoutStore'
import { useBodyStore } from '../store/bodyStore'
import { useSupplementStore } from '../store/supplementStore'
import { useGoalStore } from '../store/goalStore'
import { useRecipeStore } from '../store/recipeStore'
import { usePhotoStore } from '../store/photoStore'

export const ALL_PERSISTED_STORES = [useFoodStore, useWorkoutStore, useBodyStore, useSupplementStore, useGoalStore, useRecipeStore, usePhotoStore]
