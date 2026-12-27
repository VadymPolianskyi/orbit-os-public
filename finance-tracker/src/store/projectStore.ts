import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { guardedStorage } from '../utils/guardedStorage';
import { nanoid } from './nanoid';
import type { Project, ProjectContent, ProjectCost, ProjectSource, ProjectStage } from '../types/projects';

interface ProjectState {
  projects: Project[];
  addProject: (p: Pick<Project, 'name' | 'color' | 'createdAt'> & Partial<Project>) => string;
  updateProject: (id: string, patch: Partial<Project>) => void;
  deleteProject: (id: string) => void;
  addStage: (projectId: string, s: Pick<ProjectStage, 'name'> & Partial<ProjectStage>) => string;
  updateStage: (projectId: string, stageId: string, patch: Partial<ProjectStage>) => void;
  deleteStage: (projectId: string, stageId: string) => void;
  /** Adds (no id) or replaces a cost of a stage. */
  saveCost: (projectId: string, stageId: string, c: Omit<ProjectCost, 'id'> & { id?: string }) => void;
  deleteCost: (projectId: string, stageId: string, costId: string) => void;
  /** Adds (no id) or replaces a money source. Deleting one keeps the costs, without a source. */
  saveSource: (projectId: string, s: Omit<ProjectSource, 'id'> & { id?: string }) => void;
  deleteSource: (projectId: string, sourceId: string) => void;
  /** Changes the notes, lists, links or files of the plan itself (no stageId) or of a stage. */
  editContent: (projectId: string, stageId: string | undefined, fn: (c: ProjectContent) => Partial<ProjectContent>) => void;
  importData: (projects: Project[]) => void;
}

const emptyContent = (): ProjectContent => ({ notes: [], lists: [], links: [], files: [] });
const upsert = <T extends { id: string }>(list: T[], row: Omit<T, 'id'> & { id?: string }): T[] =>
  row.id && list.some((x) => x.id === row.id)
    ? list.map((x) => (x.id === row.id ? (row as T) : x))
    : [...list, { ...row, id: row.id ?? nanoid() } as T];

export const useProjectStore = create<ProjectState>()(
  persist(
    (set) => {
      const edit = (id: string, fn: (p: Project) => Project) =>
        set((s) => ({ projects: s.projects.map((p) => (p.id === id ? fn(p) : p)) }));
      const editStage = (id: string, stageId: string, fn: (s: ProjectStage) => ProjectStage) =>
        edit(id, (p) => ({ ...p, stages: p.stages.map((s) => (s.id === stageId ? fn(s) : s)) }));

      return {
        projects: [],

        addProject: (p) => {
          const id = nanoid();
          set((s) => ({ projects: [...s.projects, { ...emptyContent(), sources: [], stages: [], ...p, id }] }));
          return id;
        },
        updateProject: (id, patch) => edit(id, (p) => ({ ...p, ...patch })),
        deleteProject: (id) => set((s) => ({ projects: s.projects.filter((p) => p.id !== id) })),

        addStage: (projectId, stage) => {
          const id = nanoid();
          edit(projectId, (p) => ({
            ...p,
            stages: [...p.stages, { ...emptyContent(), costs: [], status: 'planned', ...stage, id }],
          }));
          return id;
        },
        updateStage: (projectId, stageId, patch) => editStage(projectId, stageId, (s) => ({ ...s, ...patch })),
        deleteStage: (projectId, stageId) =>
          edit(projectId, (p) => ({ ...p, stages: p.stages.filter((s) => s.id !== stageId) })),

        saveCost: (projectId, stageId, c) => editStage(projectId, stageId, (s) => ({ ...s, costs: upsert(s.costs, c) })),
        deleteCost: (projectId, stageId, costId) =>
          editStage(projectId, stageId, (s) => ({ ...s, costs: s.costs.filter((c) => c.id !== costId) })),

        saveSource: (projectId, src) => edit(projectId, (p) => ({ ...p, sources: upsert(p.sources, src) })),
        deleteSource: (projectId, sourceId) =>
          edit(projectId, (p) => ({
            ...p,
            sources: p.sources.filter((s) => s.id !== sourceId),
            stages: p.stages.map((s) => ({
              ...s,
              costs: s.costs.map((c) => ({
                ...c,
                sourceId: c.sourceId === sourceId ? undefined : c.sourceId,
                payments: c.payments.map((x) => (x.sourceId === sourceId ? { ...x, sourceId: undefined } : x)),
              })),
            })),
          })),

        editContent: (projectId, stageId, fn) =>
          stageId
            ? editStage(projectId, stageId, (s) => ({ ...s, ...fn(s) }))
            : edit(projectId, (p) => ({ ...p, ...fn(p) })),

        importData: (projects) => set({ projects }),
      };
    },
    {
      name: 'finance-projects',
      storage: createJSONStorage(() => guardedStorage),
      version: 1,
      migrate: (persisted) => persisted as ProjectState,
    }
  )
);
