import type { VehicleExpenseType } from '../types';
import { t } from '../i18n';

export interface ExpenseTypeMeta {
  /** Display name, in the current language (read at render time). */
  readonly label: string;
  icon: string;
  color: string;
  /** Default budget category/subcategory when linking — resolved by id, then by name. */
  budget: { categoryId: string; categoryName: string; subcategoryId?: string; subcategoryName?: string };
}

const MAINTENANCE = {
  categoryId: 'cat-transporte',
  categoryName: 'Transporte',
  subcategoryId: 'sub-manutencao-carro',
  subcategoryName: 'Manutenção do carro', // i18n-ignore (budget data, matched by name)
};
const TRANSPORT = { categoryId: 'cat-transporte', categoryName: 'Transporte' };

export const EXPENSE_TYPES: Record<VehicleExpenseType, ExpenseTypeMeta> = {
  revisao: { get label() { return t('garage.type.revisao'); }, icon: '🔧', color: '#3b82f6', budget: MAINTENANCE },
  manutencao: { get label() { return t('garage.type.manutencao'); }, icon: '🛠️', color: '#6366f1', budget: MAINTENANCE },
  pecas: { get label() { return t('garage.type.pecas'); }, icon: '⚙️', color: '#8b5cf6', budget: MAINTENANCE },
  pneus: { get label() { return t('garage.type.pneus'); }, icon: '🛞', color: '#64748b', budget: MAINTENANCE },
  bateria: { get label() { return t('garage.type.bateria'); }, icon: '🔋', color: '#10b981', budget: MAINTENANCE },
  // i18n-ignore (budget category name, matched as data)
  combustivel: { get label() { return t('garage.type.combustivel'); }, icon: '⛽', color: '#f59e0b', budget: { categoryId: 'cat-combustivel', categoryName: 'Combustível' } },
  ipva: { get label() { return t('garage.type.ipva'); }, icon: '🏛️', color: '#ef4444', budget: TRANSPORT },
  licenciamento: { get label() { return t('garage.type.licenciamento'); }, icon: '📄', color: '#f97316', budget: TRANSPORT },
  seguro: {
    get label() {
      return t('garage.type.seguro');
    },
    icon: '🛡️',
    color: '#14b8a6',
    // i18n-ignore (budget category names, matched as data)
    budget: { categoryId: 'cat-seguros', categoryName: 'Seguros', subcategoryId: 'sub-seguro-carro', subcategoryName: 'Seguro do carro' },
  },
  multa: { get label() { return t('garage.type.multa'); }, icon: '🚨', color: '#e11d48', budget: TRANSPORT },
  lavagem: { get label() { return t('garage.type.lavagem'); }, icon: '🧽', color: '#06b6d4', budget: TRANSPORT },
  estacionamento: { get label() { return t('garage.type.estacionamento'); }, icon: '🅿️', color: '#a855f7', budget: TRANSPORT },
  pedagio: { get label() { return t('garage.type.pedagio'); }, icon: '🛣️', color: '#84cc16', budget: TRANSPORT },
  acessorios: { get label() { return t('garage.type.acessorios'); }, icon: '🧰', color: '#d946ef', budget: MAINTENANCE },
  outro: { get label() { return t('garage.type.outro'); }, icon: '📦', color: '#94a3b8', budget: TRANSPORT },
};

export const EXPENSE_TYPE_ORDER = Object.keys(EXPENSE_TYPES) as VehicleExpenseType[];
