// i18n-ignore-file: the default categories below are seed data; once stored they are the household's own names.
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { guardedStorage } from '../utils/guardedStorage';
import { nanoid } from './nanoid';
import { useFinancialStore } from './financialStore';
import { useTemplateStore } from './templateStore';
import { useInstallmentStore } from './installmentStore';
import { withLimit, type LimitChange } from '../selectors/categoryPlan';
import type { Category, CategoryLimit, Subcategory } from '../types';

// A category/subcategory that's still referenced anywhere can't be deleted —
// checked across every place a categoryId/subcategoryId is stored, not just
// MonthlyEntry, so a recurring template or installment plan can't be silently
// orphaned either. subcategoryId undefined = "the whole category, any subcategory".
function isCategoryInUse(categoryId: string, subcategoryId?: string): boolean {
  const matches = (c: string, s: string | undefined) =>
    c === categoryId && (subcategoryId === undefined || s === subcategoryId);
  if (useFinancialStore.getState().entries.some((e) => matches(e.categoryId, e.subcategoryId))) return true;
  if (useTemplateStore.getState().templates.some((t) => matches(t.categoryId, t.subcategoryId))) return true;
  if (useInstallmentStore.getState().plans.some((p) => matches(p.categoryId, p.subcategoryId))) return true;
  return false;
}

const SEED_CATEGORIES: Category[] = [
  { id: 'cat-casa', name: 'Casa', color: '#3b82f6', icon: '🏠' },
  { id: 'cat-dividas', name: 'Dívidas', color: '#ef4444', icon: '💳' },
  { id: 'cat-assinaturas', name: 'Assinaturas', color: '#8b5cf6', icon: '📱' },
  { id: 'cat-saude', name: 'Saúde', color: '#06b6d4', icon: '💊' },
  { id: 'cat-educacao', name: 'Educação', color: '#f59e0b', icon: '📚' },
  { id: 'cat-transporte', name: 'Transporte', color: '#f97316', icon: '🚗' },
  { id: 'cat-lazer', name: 'Lazer/Esporte', color: '#ec4899', icon: '🎾' },
  { id: 'cat-alimentacao', name: 'Alimentação', color: '#84cc16', icon: '🛒' },
  { id: 'cat-restaurantes', name: 'Restaurantes', color: '#fb923c', icon: '🍔' },
  { id: 'cat-combustivel', name: 'Combustível', color: '#eab308', icon: '⛽' },
  { id: 'cat-viagem', name: 'Viagem', color: '#0ea5e9', icon: '✈️' },
  { id: 'cat-vestuario', name: 'Vestuário', color: '#a855f7', icon: '👕' },
  { id: 'cat-cuidados-pessoais', name: 'Cuidados Pessoais', color: '#f43f5e', icon: '💇' },
  { id: 'cat-presentes', name: 'Presentes', color: '#d946ef', icon: '🎁' },
  { id: 'cat-impostos', name: 'Impostos', color: '#78716c', icon: '🧾' },
  { id: 'cat-manutencao', name: 'Manutenção', color: '#0891b2', icon: '🔧' },
  { id: 'cat-seguros', name: 'Seguros', color: '#14b8a6', icon: '🛡️' },
  { id: 'cat-doacoes', name: 'Doações', color: '#e11d48', icon: '❤️' },
  { id: 'cat-outros', name: 'Outros', color: '#6b7280', icon: '📦' },
  { id: 'cat-eletronicos', name: 'Eletrônicos', color: '#10b981', icon: '🔌' },
];

const SEED_SUBCATEGORIES: Subcategory[] = [
  { id: 'sub-condominio', categoryId: 'cat-casa', name: 'Condomínio' },
  { id: 'sub-energia', categoryId: 'cat-casa', name: 'Energia' },
  { id: 'sub-internet', categoryId: 'cat-casa', name: 'Internet' },
  { id: 'sub-iptu', categoryId: 'cat-casa', name: 'IPTU' },
  { id: 'sub-seguro', categoryId: 'cat-casa', name: 'Seguro' },
  { id: 'sub-aluguel', categoryId: 'cat-casa', name: 'Aluguel' },
  { id: 'sub-agua', categoryId: 'cat-casa', name: 'Água' },
  { id: 'sub-gas', categoryId: 'cat-casa', name: 'Gás' },
  { id: 'sub-manutencao-domestica', categoryId: 'cat-casa', name: 'Manutenção doméstica' },
  { id: 'sub-reforma', categoryId: 'cat-casa', name: 'Reforma' },
  { id: 'sub-diarista', categoryId: 'cat-casa', name: 'Diarista/Faxina' },

  { id: 'sub-cartao-credito', categoryId: 'cat-dividas', name: 'Cartão de crédito' },
  { id: 'sub-emprestimo-pessoal', categoryId: 'cat-dividas', name: 'Empréstimo pessoal' },
  { id: 'sub-financiamento', categoryId: 'cat-dividas', name: 'Financiamento' },
  { id: 'sub-cheque-especial', categoryId: 'cat-dividas', name: 'Cheque especial' },

  { id: 'sub-streaming-video', categoryId: 'cat-assinaturas', name: 'Streaming de vídeo' },
  { id: 'sub-streaming-musica', categoryId: 'cat-assinaturas', name: 'Streaming de música' },
  { id: 'sub-software-apps', categoryId: 'cat-assinaturas', name: 'Software/Apps' },
  { id: 'sub-armazenamento-nuvem', categoryId: 'cat-assinaturas', name: 'Armazenamento em nuvem' },
  { id: 'sub-jornal-revista', categoryId: 'cat-assinaturas', name: 'Jornal/Revista' },

  { id: 'sub-consulta-medica', categoryId: 'cat-saude', name: 'Consulta médica' },
  { id: 'sub-exames', categoryId: 'cat-saude', name: 'Exames' },
  { id: 'sub-farmacia', categoryId: 'cat-saude', name: 'Farmácia' },
  { id: 'sub-fisioterapia', categoryId: 'cat-saude', name: 'Fisioterapia' },

  { id: 'sub-mensalidade', categoryId: 'cat-educacao', name: 'Mensalidade' },
  { id: 'sub-cursos-online', categoryId: 'cat-educacao', name: 'Cursos online' },
  { id: 'sub-material-escolar', categoryId: 'cat-educacao', name: 'Material escolar' },
  { id: 'sub-livros', categoryId: 'cat-educacao', name: 'Livros' },
  { id: 'sub-idiomas', categoryId: 'cat-educacao', name: 'Idiomas' },

  { id: 'sub-estacionamento', categoryId: 'cat-transporte', name: 'Estacionamento' },
  { id: 'sub-pedagio', categoryId: 'cat-transporte', name: 'Pedágio' },
  { id: 'sub-uber-app', categoryId: 'cat-transporte', name: 'Uber/App de transporte' },
  { id: 'sub-manutencao-carro', categoryId: 'cat-transporte', name: 'Manutenção do carro' },
  { id: 'sub-acessorios-carro', categoryId: 'cat-transporte', name: 'Acessórios' },
  { id: 'sub-pecas-carro', categoryId: 'cat-transporte', name: 'Peças' },
  { id: 'sub-multas', categoryId: 'cat-transporte', name: 'Multas' },
  { id: 'sub-lavagem-carro', categoryId: 'cat-transporte', name: 'Lavagem' },

  { id: 'sub-cinema-teatro', categoryId: 'cat-lazer', name: 'Cinema/Teatro' },
  { id: 'sub-streaming-jogos', categoryId: 'cat-lazer', name: 'Jogos' },
  { id: 'sub-equipamento-esportivo', categoryId: 'cat-lazer', name: 'Equipamento esportivo' },
  { id: 'sub-hobbies', categoryId: 'cat-lazer', name: 'Hobbies' },
  { id: 'sub-bar-balada', categoryId: 'cat-lazer', name: 'Bar/Balada' },
  { id: 'sub-shows-eventos', categoryId: 'cat-lazer', name: 'Shows/Eventos' },

  { id: 'sub-supermercado', categoryId: 'cat-alimentacao', name: 'Supermercado' },
  { id: 'sub-feira-hortifruti', categoryId: 'cat-alimentacao', name: 'Feira/Hortifruti' },
  { id: 'sub-acougue', categoryId: 'cat-alimentacao', name: 'Açougue' },
  { id: 'sub-padaria', categoryId: 'cat-alimentacao', name: 'Padaria' },
  { id: 'sub-delivery-mercado', categoryId: 'cat-alimentacao', name: 'Delivery de mercado' },

  { id: 'sub-fast-food', categoryId: 'cat-restaurantes', name: 'Fast-food' },
  { id: 'sub-delivery-comida', categoryId: 'cat-restaurantes', name: 'Delivery de comida' },
  { id: 'sub-restaurante-a-la-carte', categoryId: 'cat-restaurantes', name: 'Restaurante à la carte' },
  { id: 'sub-rodizio-buffet', categoryId: 'cat-restaurantes', name: 'Rodízio/Buffet' },
  { id: 'sub-cafeteria', categoryId: 'cat-restaurantes', name: 'Cafeteria' },
  { id: 'sub-lanchonete', categoryId: 'cat-restaurantes', name: 'Lanchonete' },

  { id: 'sub-gasolina', categoryId: 'cat-combustivel', name: 'Gasolina' },
  { id: 'sub-etanol', categoryId: 'cat-combustivel', name: 'Etanol' },
  { id: 'sub-diesel', categoryId: 'cat-combustivel', name: 'Diesel' },
  { id: 'sub-gnv', categoryId: 'cat-combustivel', name: 'GNV' },

  { id: 'sub-passagem-aerea', categoryId: 'cat-viagem', name: 'Passagem aérea' },
  { id: 'sub-hospedagem', categoryId: 'cat-viagem', name: 'Hospedagem' },
  { id: 'sub-aluguel-carro-viagem', categoryId: 'cat-viagem', name: 'Aluguel de carro' },
  { id: 'sub-passeios-turismo', categoryId: 'cat-viagem', name: 'Passeios/Turismo' },
  { id: 'sub-seguro-viagem', categoryId: 'cat-viagem', name: 'Seguro viagem' },

  { id: 'sub-roupas', categoryId: 'cat-vestuario', name: 'Roupas' },
  { id: 'sub-calcados', categoryId: 'cat-vestuario', name: 'Calçados' },
  { id: 'sub-acessorios-vestuario', categoryId: 'cat-vestuario', name: 'Acessórios' },
  { id: 'sub-roupas-intimas', categoryId: 'cat-vestuario', name: 'Roupas íntimas' },

  { id: 'sub-corte-cabelo', categoryId: 'cat-cuidados-pessoais', name: 'Corte de cabelo' },
  { id: 'sub-lavagem-escova', categoryId: 'cat-cuidados-pessoais', name: 'Lavagem/Escova' },
  { id: 'sub-tratamento-capilar', categoryId: 'cat-cuidados-pessoais', name: 'Tratamento capilar' },
  { id: 'sub-unhas', categoryId: 'cat-cuidados-pessoais', name: 'Unhas' },
  { id: 'sub-depilacao-laser', categoryId: 'cat-cuidados-pessoais', name: 'Depilação a laser' },
  { id: 'sub-estetica-facial', categoryId: 'cat-cuidados-pessoais', name: 'Estética facial' },
  { id: 'sub-maquiagem', categoryId: 'cat-cuidados-pessoais', name: 'Maquiagem' },
  { id: 'sub-perfumaria', categoryId: 'cat-cuidados-pessoais', name: 'Perfumaria/Cosméticos' },
  { id: 'sub-barbearia', categoryId: 'cat-cuidados-pessoais', name: 'Barbearia' },
  { id: 'sub-spa-massagem', categoryId: 'cat-cuidados-pessoais', name: 'Spa/Massagem' },

  { id: 'sub-aniversario', categoryId: 'cat-presentes', name: 'Aniversário' },
  { id: 'sub-casamento-presente', categoryId: 'cat-presentes', name: 'Casamento' },
  { id: 'sub-natal-datas', categoryId: 'cat-presentes', name: 'Natal/Datas comemorativas' },
  { id: 'sub-outros-presentes', categoryId: 'cat-presentes', name: 'Outros presentes' },

  { id: 'sub-imposto-renda', categoryId: 'cat-impostos', name: 'Imposto de renda' },
  { id: 'sub-iss-autonomo', categoryId: 'cat-impostos', name: 'ISS/Autônomo' },
  { id: 'sub-taxas-municipais', categoryId: 'cat-impostos', name: 'Taxas municipais' },

  { id: 'sub-eletrodomesticos', categoryId: 'cat-manutencao', name: 'Eletrodomésticos' },
  { id: 'sub-encanador-eletrica', categoryId: 'cat-manutencao', name: 'Encanador/Elétrica' },
  { id: 'sub-jardim', categoryId: 'cat-manutencao', name: 'Jardim' },
  { id: 'sub-pintura', categoryId: 'cat-manutencao', name: 'Pintura' },

  { id: 'sub-seguro-vida', categoryId: 'cat-seguros', name: 'Seguro de vida' },
  { id: 'sub-seguro-residencial', categoryId: 'cat-seguros', name: 'Seguro residencial' },
  { id: 'sub-seguro-carro', categoryId: 'cat-seguros', name: 'Seguro do carro' },
  { id: 'sub-seguro-saude', categoryId: 'cat-seguros', name: 'Seguro saúde' },

  { id: 'sub-caridade', categoryId: 'cat-doacoes', name: 'Caridade' },
  { id: 'sub-igreja-dizimo', categoryId: 'cat-doacoes', name: 'Igreja/Dízimo' },
  { id: 'sub-ajuda-familiares', categoryId: 'cat-doacoes', name: 'Ajuda a familiares' },

  { id: 'sub-acessorios-eletronicos', categoryId: 'cat-eletronicos', name: 'Acessórios' },
  { id: 'sub-aparelhos', categoryId: 'cat-eletronicos', name: 'Aparelhos' },
  { id: 'sub-reparo-assistencia', categoryId: 'cat-eletronicos', name: 'Reparo/Assistência técnica' },
];

interface CategoryState {
  categories: Category[];
  subcategories: Subcategory[];
  /**
   * Plano por categoria. In this store, not one of its own, so that deleting a category takes its
   * limits along, and a tab still running an older build (which keeps fields it doesn't know, but
   * drops a storage key it doesn't know) can't wipe them when it saves.
   */
  categoryLimits: CategoryLimit[];
  setCategoryLimit: (change: LimitChange) => void;
  addCategory: (c: Omit<Category, 'id'>) => string;
  updateCategory: (id: string, c: Partial<Category>) => void;
  // Returns false (and deletes nothing) if any transaction, planned entry,
  // recurring template, or installment plan still uses this category.
  deleteCategory: (id: string) => boolean;
  addSubcategory: (s: Omit<Subcategory, 'id'>) => string;
  updateSubcategory: (id: string, s: Partial<Subcategory>) => void;
  // Same guard as deleteCategory, scoped to this one subcategory.
  deleteSubcategory: (id: string) => boolean;
  getCategoryById: (id: string) => Category | undefined;
  getSubcategoriesByCategory: (categoryId: string) => Subcategory[];
}

export const useCategoryStore = create<CategoryState>()(
  persist(
    (set, get) => ({
      categories: SEED_CATEGORIES,
      subcategories: SEED_SUBCATEGORIES,
      categoryLimits: [],

      setCategoryLimit: (change) => set((s) => ({ categoryLimits: withLimit(s.categoryLimits, change) })),

      addCategory: (c) => {
        const id = nanoid();
        set((s) => ({ categories: [...s.categories, { ...c, id }] }));
        return id;
      },
      updateCategory: (id, c) =>
        set((s) => ({
          categories: s.categories.map((x) => (x.id === id ? { ...x, ...c } : x)),
        })),
      deleteCategory: (id) => {
        if (isCategoryInUse(id)) return false;
        set((s) => ({
          categories: s.categories.filter((x) => x.id !== id),
          subcategories: s.subcategories.filter((x) => x.categoryId !== id),
          categoryLimits: s.categoryLimits.filter((x) => x.categoryId !== id),
        }));
        return true;
      },

      addSubcategory: (s) => {
        const id = nanoid();
        set((st) => ({ subcategories: [...st.subcategories, { ...s, id }] }));
        return id;
      },
      updateSubcategory: (id, s) =>
        set((st) => ({
          subcategories: st.subcategories.map((x) => (x.id === id ? { ...x, ...s } : x)),
        })),
      deleteSubcategory: (id) => {
        const sub = get().subcategories.find((x) => x.id === id);
        if (!sub || isCategoryInUse(sub.categoryId, sub.id)) return false;
        set((s) => ({
          subcategories: s.subcategories.filter((x) => x.id !== id),
          categoryLimits: s.categoryLimits.filter((x) => x.subcategoryId !== id),
        }));
        return true;
      },

      getCategoryById: (id) => get().categories.find((c) => c.id === id),
      getSubcategoriesByCategory: (categoryId) =>
        get().subcategories.filter((s) => s.categoryId === categoryId),
    }),
    {
      name: 'finance-categories',
      storage: createJSONStorage(() => guardedStorage),
      version: 3,
      // Backfills the richer subcategory set (Beauty, Restaurantes, Transporte, etc.)
      // into stores that were seeded before it existed — additive only: never
      // touches a category/subcategory the user already has, so nothing needs
      // remapping on existing MonthlyEntry data.
      //
      // Resolves the target by category NAME, not the seed's hardcoded id: several
      // categories (Alimentação, Restaurantes, Cuidados Pessoais, etc.) were added
      // to this store via the UI — with a random nanoid — before this seed list was
      // extended to include them, so their live id never matches SEED_CATEGORIES'
      // id for the same name. Matching by name is what actually finds them.
      // Also skips a name that's an exact match (accent/case-insensitive) of a
      // subcategory the user already created by hand, so nothing gets doubled up.
      migrate: (persisted) => {
        const state = persisted as CategoryState;
        if (state?.subcategories && state?.categories) {
          const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
          const categoryIdByName = new Map(state.categories.map((c) => [normalize(c.name), c.id]));
          const seedCategoryNameById = new Map(SEED_CATEGORIES.map((c) => [c.id, c.name]));
          const existingIds = new Set(state.subcategories.map((s) => s.id));
          const existingKeys = new Set(state.subcategories.map((s) => `${s.categoryId}::${normalize(s.name)}`));

          const toAdd: Subcategory[] = [];
          for (const seedSub of SEED_SUBCATEGORIES) {
            if (existingIds.has(seedSub.id)) continue; // id already present (possibly renamed since) — never touch it
            const categoryName = seedCategoryNameById.get(seedSub.categoryId);
            const realCategoryId = categoryName ? categoryIdByName.get(normalize(categoryName)) : undefined;
            if (!realCategoryId) continue;
            const key = `${realCategoryId}::${normalize(seedSub.name)}`;
            if (existingKeys.has(key)) continue;
            existingKeys.add(key);
            toAdd.push({ ...seedSub, categoryId: realCategoryId });
          }
          state.subcategories = [...state.subcategories, ...toAdd];
        }
        return state;
      },
    }
  )
);
