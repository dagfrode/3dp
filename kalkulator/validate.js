// @ts-check
/**
 * Validering og normalisering av data utenfra (localStorage, import, delte lenker).
 * Feiler tydelig på ting som ikke ser ut som et estimat, men fyller inn manglende
 * felt med standardverdier, så eldre eller ufullstendige data kan åpnes.
 */
import { LABOR_CATEGORIES, SCHEMA_VERSION, defaultSettings, migrate, newId } from './model.js';

const MAX_TEXT = 2000;
const MAX_ROWS = 200;
const MAX_NUM = 1e9;

export class ValidationError extends Error {}

/** @param {any} v @param {number} [fallback] */
function num(v, fallback = 0) {
  const x = typeof v === 'string' ? Number(v.replace(',', '.')) : v;
  if (typeof x !== 'number' || !Number.isFinite(x)) return fallback;
  return Math.min(Math.max(x, 0), MAX_NUM);
}

/** @param {any} v */
function str(v) {
  return typeof v === 'string' ? v.slice(0, MAX_TEXT) : '';
}

/** @param {any} v */
function id(v) {
  return typeof v === 'string' && v.length > 0 && v.length <= 100 ? v : newId();
}

/** @param {any} v */
function iso(v, fallback = new Date().toISOString()) {
  return typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : fallback;
}

/** @template T @param {any} v @param {(x: any) => T} fn @returns {T[]} */
function rows(v, fn) {
  if (!Array.isArray(v)) return [];
  return v.slice(0, MAX_ROWS).filter((x) => x && typeof x === 'object').map(fn);
}

/**
 * @param {any} raw
 * @returns {import('./model.js').Estimate}
 */
export function validateEstimate(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ValidationError('Data er ikke et estimat.');
  }
  const d = migrate(raw);
  if (typeof d.schemaVersion !== 'number' || d.schemaVersion > SCHEMA_VERSION) {
    throw new ValidationError('Estimatet er laget med en nyere versjon av kalkulatoren.');
  }
  if (!d.machine || typeof d.machine !== 'object' || !Array.isArray(d.filaments)) {
    throw new ValidationError('Data mangler maskintid eller materialer.');
  }
  const s = defaultSettings();
  const created = iso(d.createdAt);
  const mode = ['friend', 'normal', 'custom'].includes(d.pricingMode) ? d.pricingMode : 'normal';
  return {
    schemaVersion: SCHEMA_VERSION,
    id: id(d.id),
    name: str(d.name),
    description: str(d.description),
    customer: str(d.customer),
    quantity: Math.max(1, Math.floor(num(d.quantity, 1)) || 1),
    costScope: d.costScope === 'perUnit' ? 'perUnit' : 'project',
    createdAt: created,
    updatedAt: iso(d.updatedAt, created),
    machine: {
      hours: num(d.machine.hours),
      minutes: num(d.machine.minutes),
      ratePerHour: num(d.machine.ratePerHour, s.machineRate),
      jobs: num(d.machine.jobs, 1),
    },
    filaments: rows(d.filaments, (f) => ({
      id: id(f.id),
      name: str(f.name),
      pricePerKg: num(f.pricePerKg, s.filamentPricePerKg),
      grams: num(f.grams),
    })),
    components: rows(d.components, (c) => ({
      id: id(c.id),
      name: str(c.name),
      qty: num(c.qty, 1),
      unitPrice: num(c.unitPrice),
    })),
    labor: rows(d.labor, (l) => {
      const category = LABOR_CATEGORIES.includes(l.category) ? l.category : 'other';
      return { id: id(l.id), category, hours: num(l.hours), rate: num(l.rate, s.laborRates[category]) };
    }),
    otherCosts: rows(d.otherCosts, (o) => ({ id: id(o.id), description: str(o.description), amount: num(o.amount) })),
    oneTime: {
      designHours: num(d.oneTime?.designHours),
      designRate: num(d.oneTime?.designRate, s.laborRates.cad),
      testHours: num(d.oneTime?.testHours),
      testGrams: num(d.oneTime?.testGrams),
      testPricePerKg: num(d.oneTime?.testPricePerKg, s.filamentPricePerKg),
      other: rows(d.oneTime?.other, (o) => ({ id: id(o.id), description: str(o.description), amount: num(o.amount) })),
    },
    wastePercent: num(d.wastePercent),
    profit: {
      method: d.profit?.method === 'margin' ? 'margin' : d.profit?.method === 'fixed' ? 'fixed' : 'markup',
      percent: num(d.profit?.percent, s.markupPercent),
      perUnit: num(d.profit?.perUnit, s.fixedProfitPerUnit),
    },
    pricingMode: mode,
    includeLabor: {
      friend: d.includeLabor?.friend === true,
      normal: d.includeLabor?.normal !== false,
    },
    customPrice: num(d.customPrice),
  };
}

/**
 * @param {any} raw
 * @returns {import('./model.js').Settings}
 */
export function validateSettings(raw) {
  const s = defaultSettings();
  if (!raw || typeof raw !== 'object') return s;
  const d = migrate(raw);
  return {
    schemaVersion: SCHEMA_VERSION,
    machineRate: num(d.machineRate, s.machineRate),
    filamentPricePerKg: num(d.filamentPricePerKg, s.filamentPricePerKg),
    laborRates: {
      cad: num(d.laborRates?.cad, s.laborRates.cad),
      prep: num(d.laborRates?.prep, s.laborRates.prep),
      post: num(d.laborRates?.post, s.laborRates.post),
      other: num(d.laborRates?.other, s.laborRates.other),
    },
    wastePercent: num(d.wastePercent, s.wastePercent),
    markupPercent: num(d.markupPercent, s.markupPercent),
    fixedProfitPerUnit: num(d.fixedProfitPerUnit, s.fixedProfitPerUnit),
    pricingMode: ['friend', 'normal', 'custom'].includes(d.pricingMode) ? d.pricingMode : s.pricingMode,
  };
}
