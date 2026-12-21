import type { DismissReason, Tag } from '../types';
import { t, type TKey } from '../i18n';

// Mirrors server/ranking/tags.js — a label (dict key, dict/meta.ts) + an icon per tag, for the chips
// on cards and the "O que aprendi sobre você" panel.
export const TAG_META: Record<Tag, { labelKey: TKey; icon: string }> = {
  jazz: { labelKey: 'tag.jazz', icon: '🎷' },
  classical: { labelKey: 'tag.classical', icon: '🎻' },
  rock: { labelKey: 'tag.rock', icon: '🎸' },
  mpb: { labelKey: 'tag.mpb', icon: '🎶' },
  big_show: { labelKey: 'tag.big_show', icon: '🏟️' },
  comedy: { labelKey: 'tag.comedy', icon: '😂' },
  theater: { labelKey: 'tag.theater', icon: '🎭' },
  dance: { labelKey: 'tag.dance', icon: '💃' },
  cinema: { labelKey: 'tag.cinema', icon: '🎬' },
  festival: { labelKey: 'tag.festival', icon: '🎪' },
  sea: { labelKey: 'tag.sea', icon: '🌊' },
  sunset: { labelKey: 'tag.sunset', icon: '🌅' },
  outdoor: { labelKey: 'tag.outdoor', icon: '🌳' },
  romantic: { labelKey: 'tag.romantic', icon: '💞' },
  free: { labelKey: 'tag.free', icon: '🎟️' },
  public: { labelKey: 'tag.public', icon: '🏛️' },
  heritage: { labelKey: 'tag.heritage', icon: '🏺' },
  exhibition: { labelKey: 'tag.exhibition', icon: '🖼️' },
  gastronomy: { labelKey: 'tag.gastronomy', icon: '🍷' },
  family: { labelKey: 'tag.family', icon: '👨‍👩‍👧' },
  nightlife: { labelKey: 'tag.nightlife', icon: '🪩' },
  dj: { labelKey: 'tag.dj', icon: '🎧' },
  sports_watch: { labelKey: 'tag.sports_watch', icon: '🏟' },
  sports_do: { labelKey: 'tag.sports_do', icon: '🏃' },
  tech: { labelKey: 'tag.tech', icon: '💻' },
  workshop: { labelKey: 'tag.workshop', icon: '🛠️' },
  tour: { labelKey: 'tag.tour', icon: '🥾' },
  religious: { labelKey: 'tag.religious', icon: '⛪' },
  funk: { labelKey: 'tag.funk', icon: '🔊' },
};

/** Label (current language) and icon of a tag; an unknown tag from the server shows as is. */
export function tagMeta(tag: string): { label: string; icon: string } {
  const meta = TAG_META[tag as Tag];
  return meta ? { label: t(meta.labelKey), icon: meta.icon } : { label: tag, icon: '•' };
}

// Chips on a card: the user's matching favourites first, then the "scene"
// tags that say most about what the event is like.
const SCENE_TAGS: Tag[] = ['sunset', 'sea', 'outdoor', 'romantic', 'free', 'festival', 'public'];
export function cardTags(tags: Tag[] = [], matchTags: Tag[] = [], max = 4): Tag[] {
  const out: Tag[] = [...matchTags];
  for (const tag of SCENE_TAGS) if (tags.includes(tag) && !out.includes(tag)) out.push(tag);
  for (const tag of tags) if (!out.includes(tag)) out.push(tag);
  return out.slice(0, max);
}

export const DISMISS_REASONS: { id: DismissReason; labelKey: TKey; hintKey: TKey }[] = (
  ['not_my_type', 'too_far', 'bad_date', 'already_know', 'bad_info'] as const
).map((id) => ({ id, labelKey: `dismiss.${id}` as TKey, hintKey: `dismiss.${id}.hint` as TKey }));
