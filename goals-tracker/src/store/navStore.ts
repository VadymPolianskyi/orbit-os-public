import { create } from 'zustand';

// Where the user is in the roadmap — kept outside the Roadmap page so other parts of
// the app (the search palette, notifications…) can send the user somewhere in it.
// Not persisted by zustand: only the two preferences below are remembered, in
// localStorage, exactly as before.

export type RoadmapView = 'map' | 'list';

const VIEW_KEY = 'goals-roadmap-view';
const PATH_KEY = 'goals-roadmap-path';

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage unavailable — the choice just won't be remembered
  }
};

interface NavState {
  view: RoadmapView;
  pathId: string | null; // the path tab; may be stale (deleted) — the page falls back to the first path
  focusId: string | null; // the goal/sub-goal whose flow is open
  selectedId: string | null; // the goal whose quick-look dock is open on the path
  paletteOpen: boolean;

  setView: (view: RoadmapView) => void;
  setPathId: (id: string) => void;
  setFocusId: (id: string | null) => void;
  setSelectedId: (id: string | null) => void;
  openPalette: () => void;
  closePalette: () => void;
}

export const useNavStore = create<NavState>()((set) => ({
  view: read(VIEW_KEY) === 'list' ? 'list' : 'map',
  pathId: read(PATH_KEY),
  focusId: null,
  selectedId: null,
  paletteOpen: false,

  setView: (view) => {
    write(VIEW_KEY, view);
    set({ view });
  },
  setPathId: (pathId) => {
    write(PATH_KEY, pathId);
    set({ pathId });
  },
  setFocusId: (focusId) => set({ focusId }),
  setSelectedId: (selectedId) => set({ selectedId }),
  openPalette: () => set({ paletteOpen: true }),
  closePalette: () => set({ paletteOpen: false }),
}));
