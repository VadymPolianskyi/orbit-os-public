// Own module so the sync boot (src/sync/appSync.ts) can name the version without
// importing the store itself, which would read localStorage before the boot wrote it.

/** Current `goals-habits` persist schema version — bump alongside a real step in `migrateHabitStore`. */
export const HABIT_STORE_VERSION = 1;
