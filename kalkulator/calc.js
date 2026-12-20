// @ts-check
/**
 * Rene beregningsfunksjoner. Full presisjon, avrunding skjer kun ved visning.
 * @typedef {import('./model.js').Estimate} Estimate
 */

/** @param {unknown} v */
const n = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

/**
 * @param {Estimate} est
 */
export function compute(est) {
  const quantity = Math.max(1, Math.floor(n(est.quantity)) || 1);
  // «Per sett»: løpende kostnader gjelder ett sett og ganges med antall.
  const perUnitScope = est.costScope === 'perUnit';
  const scale = perUnitScope ? quantity : 1;

  const m = est.machine;
  const printHours = n(m.hours) + n(m.minutes) / 60;
  const machine = printHours * n(m.ratePerHour) * n(m.jobs) * scale;

  const filament = est.filaments.reduce((s, f) => s + (n(f.grams) / 1000) * n(f.pricePerKg), 0) * scale;
  const components = est.components.reduce((s, c) => s + n(c.qty) * n(c.unitPrice), 0) * scale;
  const materials = filament + components;

  const other = est.otherCosts.reduce((s, o) => s + n(o.amount), 0) * scale;
  const waste = (machine + materials) * (n(est.wastePercent) / 100);

  // Engangskostnader: betales én gang uansett antall.
  const ot = est.oneTime ?? { designHours: 0, designRate: 0, testHours: 0, testGrams: 0, testPricePerKg: 0, other: [] };
  const design = n(ot.designHours) * n(ot.designRate);
  const testMachine = n(ot.testHours) * n(m.ratePerHour);
  const testFilament = (n(ot.testGrams) / 1000) * n(ot.testPricePerKg);
  const oneTimeOther = (ot.other ?? []).reduce((s, o) => s + n(o.amount), 0);
  const oneTimeDirect = testMachine + testFilament + oneTimeOther;

  const laborLines = est.labor.reduce((s, l) => s + n(l.hours) * n(l.rate), 0) * scale;
  // Design er arbeid, men er alltid med i prisen: det er det kunden bestiller.
  const labor = laborLines + design;
  const laborHours = est.labor.reduce((s, l) => s + n(l.hours), 0) * scale + n(ot.designHours);

  const costExclLabor = machine + materials + other + waste + oneTimeDirect;
  const costInclLabor = costExclLabor + labor;

  const mode = est.pricingMode;
  /** @type {string|null} */
  let error = null;

  const laborIncluded =
    mode === 'friend' ? !!est.includeLabor.friend : mode === 'normal' ? !!est.includeLabor.normal : true;
  const laborInPrice = (laborIncluded ? laborLines : 0) + design;
  const base = costExclLabor + laborInPrice;

  let total = base;
  if (mode === 'normal') {
    const p = Number.isFinite(est.profit.percent) ? est.profit.percent : 0;
    if (est.profit.method === 'fixed') {
      const f = est.profit.perUnit ?? 0;
      if (!Number.isFinite(f) || f < 0) error = 'Fortjeneste kan ikke være negativ.';
      else total = base + f * quantity;
    } else if (p < 0) {
      error = 'Fortjeneste kan ikke være negativ.';
    } else if (est.profit.method === 'margin') {
      if (p >= 100) {
        error = 'Margin må være mindre enn 100 %.';
      } else {
        total = base / (1 - p / 100);
      }
    } else {
      total = base * (1 + p / 100);
    }
  } else if (mode === 'custom') {
    total = Number.isFinite(est.customPrice) && est.customPrice >= 0 ? est.customPrice : 0;
  }

  const profit = total - base;
  return {
    printHours,
    machine,
    filament,
    components,
    materials,
    other,
    waste,
    labor,
    laborHours,
    scale,
    perUnitScope,
    design,
    testMachine,
    testFilament,
    oneTimeOther,
    oneTimeDirect,
    oneTime: oneTimeDirect + design,
    laborIncluded,
    laborInPrice,
    costExclLabor,
    costInclLabor,
    base,
    profit,
    total,
    quantity,
    perUnit: total / quantity,
    /** Fortjeneste i prosent av salgspris (margin). */
    marginPercent: total > 0 ? (profit / total) * 100 : 0,
    /** Fortjeneste i prosent av grunnlaget (påslag). */
    markupPercent: base > 0 ? (profit / base) * 100 : 0,
    /** Differanse mot kostpris inkl. arbeid (relevant for egendefinert pris). */
    diffVsCostInclLabor: total - costInclLabor,
    groups: {
      direct: materials + other + oneTimeDirect,
      imputed: machine + waste,
      labor: laborInPrice,
      profit,
    },
    error,
  };
}

/** Antall sett i tabellen over stykkpris. */
export const PRICE_TABLE_QUANTITIES = [1, 5, 10, 25];

/**
 * Stykkpris ved ulike antall. Gir bare mening når kostnadene gjelder per sett
 * og prisen regnes ut fra kostnader (ikke egendefinert totalpris).
 * @param {Estimate} est
 * @returns {{ quantity: number, total: number, perUnit: number, current: boolean }[]}
 */
export function priceTable(est) {
  if (est.costScope !== 'perUnit' || est.pricingMode === 'custom') return [];
  const current = compute(est).quantity;
  const qs = [...new Set([...PRICE_TABLE_QUANTITIES, current])].sort((a, b) => a - b);
  return qs.map((q) => {
    const r = compute({ ...est, quantity: q });
    return { quantity: q, total: r.total, perUnit: r.perUnit, current: q === current };
  });
}
