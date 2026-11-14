// @ts-check
/**
 * Datamodell, standardverdier og migrering.
 *
 * @typedef {'cad'|'prep'|'post'|'other'} LaborCategory
 * @typedef {'friend'|'normal'|'custom'} PricingMode
 * @typedef {'markup'|'margin'} ProfitMethod
 *
 * @typedef {{ id: string, name: string, pricePerKg: number, grams: number }} Filament
 * @typedef {{ id: string, name: string, qty: number, unitPrice: number }} Component
 * @typedef {{ id: string, category: LaborCategory, hours: number, rate: number }} Labor
 * @typedef {{ id: string, description: string, amount: number }} OtherCost
 *
 * @typedef {{
 *   schemaVersion: number,
 *   id: string,
 *   name: string,
 *   description: string,
 *   customer: string,
 *   quantity: number,
 *   createdAt: string,
 *   updatedAt: string,
 *   machine: { hours: number, minutes: number, ratePerHour: number, jobs: number },
 *   filaments: Filament[],
 *   components: Component[],
 *   labor: Labor[],
 *   otherCosts: OtherCost[],
 *   wastePercent: number,
 *   profit: { method: ProfitMethod, percent: number },
 *   pricingMode: PricingMode,
 *   includeLabor: { friend: boolean, normal: boolean },
 *   customPrice: number,
 * }} Estimate
 *
 * @typedef {{
 *   schemaVersion: number,
 *   machineRate: number,
 *   filamentPricePerKg: number,
 *   laborRates: Record<LaborCategory, number>,
 *   wastePercent: number,
 *   markupPercent: number,
 *   pricingMode: PricingMode,
 * }} Settings
 */

export const SCHEMA_VERSION = 1;

/** @type {LaborCategory[]} */
export const LABOR_CATEGORIES = ['cad', 'prep', 'post', 'other'];

/** @type {Record<LaborCategory, string>} */
export const LABOR_LABELS = {
  cad: '3D-modellering / CAD',
  prep: 'Klargjøring / slicing',
  post: 'Etterbehandling / montering',
  other: 'Annet arbeid',
};

/** @type {Record<PricingMode, string>} */
export const MODE_LABELS = {
  friend: 'Vennepris',
  normal: 'Normalpris',
  custom: 'Egendefinert pris',
};

/** @returns {Settings} */
export function defaultSettings() {
  return {
    schemaVersion: SCHEMA_VERSION,
    machineRate: 15,
    filamentPricePerKg: 250,
    laborRates: { cad: 500, prep: 300, post: 300, other: 300 },
    wastePercent: 0,
    markupPercent: 20,
    pricingMode: 'normal',
  };
}

export function newId() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

/**
 * Nytt, tomt estimat med satser kopiert fra innstillingene.
 * @param {Settings} [settings]
 * @param {Date} [now]
 * @returns {Estimate}
 */
export function newEstimate(settings = defaultSettings(), now = new Date()) {
  const ts = now.toISOString();
  return {
    schemaVersion: SCHEMA_VERSION,
    id: newId(),
    name: '',
    description: '',
    customer: '',
    quantity: 1,
    createdAt: ts,
    updatedAt: ts,
    machine: { hours: 8, minutes: 0, ratePerHour: settings.machineRate, jobs: 1 },
    filaments: [{ id: newId(), name: 'PLA', pricePerKg: settings.filamentPricePerKg, grams: 0 }],
    components: [],
    labor: LABOR_CATEGORIES.map((category) => ({
      id: newId(),
      category,
      hours: 0,
      rate: settings.laborRates[category],
    })),
    otherCosts: [],
    wastePercent: settings.wastePercent,
    profit: { method: 'markup', percent: settings.markupPercent },
    pricingMode: settings.pricingMode,
    includeLabor: { friend: false, normal: true },
    customPrice: 0,
  };
}

/**
 * Løfter data fra eldre schemaVersion til gjeldende. Returnerer et nytt objekt.
 * Ukjente fremtidige versjoner godtas som de er (validering tar resten).
 * @param {any} raw
 * @returns {any}
 */
export function migrate(raw) {
  if (!raw || typeof raw !== 'object') return raw;
  const out = structuredClone(raw);
  if (out.schemaVersion === undefined) out.schemaVersion = 1;
  // Fremtidige migreringer: if (out.schemaVersion === 1) { ...; out.schemaVersion = 2; }
  return out;
}

/**
 * Kopi med ny id og nye tidsstempler (dupliser / lagre delt kopi).
 * @param {Estimate} est
 * @param {{ nameSuffix?: string, now?: Date }} [opts]
 * @returns {Estimate}
 */
export function cloneEstimate(est, opts = {}) {
  const ts = (opts.now ?? new Date()).toISOString();
  const copy = structuredClone(est);
  copy.id = newId();
  copy.createdAt = ts;
  copy.updatedAt = ts;
  if (opts.nameSuffix) copy.name = (copy.name || 'Uten navn') + opts.nameSuffix;
  return copy;
}
