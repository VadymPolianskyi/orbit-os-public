import type { ActivityCategory, Category, EventCategory } from '../types';
import { t, type TKey } from '../i18n';

interface CategoryMeta {
  /** Dictionary key of the label (translated at display time by categoryLabel). */
  labelKey: TKey;
  icon: string;
  color: string;
}

export const EVENT_CATEGORY_META: Record<EventCategory, CategoryMeta> = {
  sports: { labelKey: 'category.sports', icon: '🏃', color: '#16a34a' },
  music: { labelKey: 'category.music', icon: '🎵', color: '#db2777' },
  theater: { labelKey: 'category.theater', icon: '🎭', color: '#7c3aed' },
  comedy: { labelKey: 'category.comedy', icon: '😂', color: '#f43f5e' },
  professional: { labelKey: 'category.professional', icon: '💼', color: '#2563eb' },
  government: { labelKey: 'category.government', icon: '🏛️', color: '#0891b2' },
  culture: { labelKey: 'category.culture', icon: '🎨', color: '#d97706' },
  other: { labelKey: 'category.other', icon: '✨', color: '#64748b' },
};

export const ACTIVITY_CATEGORY_META: Record<ActivityCategory, CategoryMeta> = {
  tour: { labelKey: 'category.tour', icon: '🥾', color: '#0d9488' },
  workshop: { labelKey: 'category.workshop', icon: '🖌️', color: '#ea580c' },
  gastronomy: { labelKey: 'category.gastronomy', icon: '🍷', color: '#be123c' },
  other: { labelKey: 'category.other', icon: '✨', color: '#64748b' },
};

export const CATEGORY_META: Record<Category, CategoryMeta> = {
  ...EVENT_CATEGORY_META,
  ...ACTIVITY_CATEGORY_META,
};

export const EVENT_CATEGORIES = Object.keys(EVENT_CATEGORY_META) as EventCategory[];
export const ACTIVITY_CATEGORIES = Object.keys(ACTIVITY_CATEGORY_META) as ActivityCategory[];

// The category an event is grouped/filtered under within one kind's list. The
// model can tag a dated event with an activity category (or vice versa); such
// events fall into the shared 'other' bucket instead of silently vanishing.
export function categoryWithin(category: Category, categories: readonly Category[]): Category {
  return categories.includes(category) ? category : 'other';
}

/** The category's label in the current language; an unknown value from the server shows as is. */
export function categoryLabel(category: string): string {
  const meta = CATEGORY_META[category as Category];
  return meta ? t(meta.labelKey) : category;
}
