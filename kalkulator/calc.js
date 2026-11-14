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
  const m = est.machine;
  const printHours = n(m.hours) + n(m.minutes) / 60;
  const machine = printHours * n(m.ratePerHour) * n(m.jobs);

  const filament = est.filaments.reduce((s, f) => s + (n(f.grams) / 1000) * n(f.pricePerKg), 0);
  const components = est.components.reduce((s, c) => s + n(c.qty) * n(c.unitPrice), 0);
  const materials = filament + components;

  const other = est.otherCosts.reduce((s, o) => s + n(o.amount), 0);
  const waste = (machine + materials) * (n(est.wastePercent) / 100);

  const labor = est.labor.reduce((s, l) => s + n(l.hours) * n(l.rate), 0);
  const laborHours = est.labor.reduce((s, l) => s + n(l.hours), 0);

  const costExclLabor = machine + materials + other + waste;
  const costInclLabor = costExclLabor + labor;

  const mode = est.pricingMode;
  /** @type {string|null} */
  let error = null;

  const laborIncluded =
    mode === 'friend' ? !!est.includeLabor.friend : mode === 'normal' ? !!est.includeLabor.normal : true;
  const laborInPrice = laborIncluded ? labor : 0;
  const base = costExclLabor + laborInPrice;

  let total = base;
  if (mode === 'normal') {
    const p = Number.isFinite(est.profit.percent) ? est.profit.percent : 0;
    if (p < 0) {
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
  const quantity = Math.max(1, Math.floor(n(est.quantity)) || 1);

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
      direct: materials + other,
      imputed: machine + waste,
      labor: laborInPrice,
      profit,
    },
    error,
  };
}
