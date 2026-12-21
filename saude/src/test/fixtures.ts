import type { CabinetData, Medicine, MedicineInfo, Package, Person } from '../types';

export const L = (pt: string, en = pt, uk = pt) => ({ pt, uk, en });

export function info(over: Partial<MedicineInfo> = {}): MedicineInfo {
  return {
    displayName: L('Tylenol 750'),
    summary: L('Analgésico'),
    ingredients: [{ inn: 'paracetamol', name: L('paracetamol'), amount: 750, unit: 'mg', per: 'unit' }],
    drugClass: L('Analgésico'),
    prescription: 'otc',
    form: 'tablet',
    unitLabel: L('comprimido'),
    scored: false,
    indications: [{ symptomId: 'headache', role: 'primary', howItHelps: L('Alivia') }],
    dosing: [{ population: 'adult', minAgeYears: 12, fixedUnits: 1, intervalMinHours: 6, maxUnitsPer24h: 4, maxMgPer24h: 3000, maxMgIngredient: 'paracetamol' }],
    administration: { food: 'either', timeOfDay: 'any', notes: [] },
    contraindications: [],
    warnings: [],
    confidence: 'high',
    forPerson: {},
    ...over,
  };
}

export function med(id: string, over: Partial<Medicine> = {}): Medicine {
  return { id, name: id, photoIds: [], status: 'verified', createdAt: '2026-01-01T00:00:00Z', info: info(), ...over };
}

export function pkg(id: string, medicineId: string, expiresOn: string, over: Partial<Package> = {}): Package {
  return { id, medicineId, expiresOn, addedAt: '2026-01-01T00:00:00Z', ...over };
}

export const ME: Person = { id: 'p1', name: 'Vadym', color: 'teal', bodySource: 'fitness', weightKg: 82, birthYear: 1992, gender: 'male' };
export const WIFE: Person = { id: 'p2', name: 'Esposa', color: 'rose', bodySource: 'manual', weightKg: 58, birthYear: 1994, gender: 'female' };

export function data(over: Partial<CabinetData> = {}): CabinetData {
  return {
    version: 1,
    medicines: [],
    packages: [],
    doseLog: [],
    documents: [],
    people: [ME, WIFE],
    settings: { lang: 'pt', activePersonId: 'p1', expiringWithinDays: 60, autoClassifyOnAdd: true, aiReadDocuments: true, notifications: true, lastNotifiedOn: null },
    ...over,
  };
}
