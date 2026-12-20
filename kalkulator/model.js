// @ts-check
/**
 * Datamodell, standardverdier og migrering.
 *
 * @typedef {'cad'|'prep'|'post'|'other'} LaborCategory
 * @typedef {'friend'|'normal'|'custom'} PricingMode
 * @typedef {'markup'|'margin'|'fixed'} ProfitMethod
 * @typedef {'project'|'perUnit'} CostScope
 *
 * @typedef {{ id: string, name: string, pricePerKg: number, grams: number }} Filament
 * @typedef {{ id: string, name: string, qty: number, unitPrice: number }} Component
 * @typedef {{ id: string, category: LaborCategory, hours: number, rate: number }} Labor
 * @typedef {{ id: string, description: string, amount: number }} OtherCost
 * @typedef {{ designHours: number, designRate: number, testHours: number, testGrams: number, testPricePerKg: number, other: OtherCost[] }} OneTime
 *
 * @typedef {{
 *   schemaVersion: number,
 *   id: string,
 *   name: string,
 *   description: string,
 *   customer: string,
 *   quantity: number,
 *   costScope: CostScope,
 *   createdAt: string,
 *   updatedAt: string,
 *   machine: { hours: number, minutes: number, ratePerHour: number, jobs: number },
 *   filaments: Filament[],
 *   components: Component[],
 *   labor: Labor[],
 *   otherCosts: OtherCost[],
 *   oneTime: OneTime,
 *   wastePercent: number,
 *   profit: { method: ProfitMethod, percent: number, perUnit: number },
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
 *   fixedProfitPerUnit: number,
 *   pricingMode: PricingMode,
 * }} Settings
 */

export const SCHEMA_VERSION = 2;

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
    machineRate: 6,
    filamentPricePerKg: 250,
    laborRates: { cad: 500, prep: 300, post: 300, other: 300 },
    wastePercent: 0,
    markupPercent: 20,
    fixedProfitPerUnit: 100,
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
    costScope: 'project',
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
    oneTime: {
      designHours: 0,
      designRate: settings.laborRates.cad,
      testHours: 0,
      testGrams: 0,
      testPricePerKg: settings.filamentPricePerKg,
      other: [],
    },
    wastePercent: settings.wastePercent,
    profit: { method: 'markup', percent: settings.markupPercent, perUnit: settings.fixedProfitPerUnit },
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
  if (out.schemaVersion === 1) {
    // v2: engangskostnader, kostnadsomfang og fast fortjeneste per stk.
    // Eldre estimater beholder sin betydning: alle kostnader gjelder hele oppdraget.
    if ('machine' in out || 'filaments' in out) {
      out.costScope = 'project';
      out.oneTime = {
        designHours: 0,
        designRate: out.labor?.find?.((l) => l?.category === 'cad')?.rate ?? defaultSettings().laborRates.cad,
        testHours: 0,
        testGrams: 0,
        testPricePerKg: out.filaments?.[0]?.pricePerKg ?? defaultSettings().filamentPricePerKg,
        other: [],
      };
      if (out.profit && typeof out.profit === 'object') out.profit.perUnit = defaultSettings().fixedProfitPerUnit;
    }
    out.schemaVersion = 2;
  }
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
