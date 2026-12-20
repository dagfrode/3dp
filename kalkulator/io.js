// @ts-check
/**
 * JSON-eksport/-import og tekstoppsummering.
 */
import { compute, priceTable } from './calc.js';
import { formatKr, formatNumber, formatPercent } from './format.js';
import { LABOR_LABELS, MODE_LABELS, SCHEMA_VERSION, newId } from './model.js';
import { ValidationError, validateEstimate } from './validate.js';

export const EXPORT_FORMAT = '3dp-estimates';

/**
 * @param {import('./model.js').Estimate[]} estimates
 * @param {Date} [now]
 */
export function buildExport(estimates, now = new Date()) {
  return {
    format: EXPORT_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    estimates,
  };
}

/**
 * Leser en eksportfil (eller et enkelt estimat-objekt) og returnerer gyldige estimater.
 * @param {string} text
 * @returns {{ estimates: import('./model.js').Estimate[], skipped: number }}
 */
export function parseImport(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ValidationError('Filen er ikke gyldig JSON.');
  }
  /** @type {unknown[]} */
  let list;
  if (data && data.format === EXPORT_FORMAT && Array.isArray(data.estimates)) {
    list = data.estimates;
  } else if (data && typeof data === 'object' && !Array.isArray(data) && data.machine) {
    list = [data];
  } else {
    throw new ValidationError('Filen ser ikke ut som en eksport fra kalkulatoren.');
  }
  const estimates = [];
  let skipped = 0;
  for (const r of list) {
    try {
      estimates.push(validateEstimate(r));
    } catch {
      skipped++;
    }
  }
  if (estimates.length === 0) throw new ValidationError('Fant ingen gyldige estimater i filen.');
  return { estimates, skipped };
}

/**
 * Deler importerte estimater i nye og konflikter (samme id som et lokalt estimat).
 * @param {import('./model.js').Estimate[]} existing
 * @param {import('./model.js').Estimate[]} incoming
 */
export function splitConflicts(existing, incoming) {
  const ids = new Set(existing.map((e) => e.id));
  return {
    fresh: incoming.filter((e) => !ids.has(e.id)),
    conflicts: incoming.filter((e) => ids.has(e.id)),
  };
}

/**
 * Slår sammen import. `resolution` gjelder alle konflikter.
 * @param {import('./model.js').Estimate[]} existing
 * @param {import('./model.js').Estimate[]} incoming
 * @param {'replace'|'keep-both'} resolution
 */
export function mergeImport(existing, incoming, resolution) {
  const { fresh, conflicts } = splitConflicts(existing, incoming);
  let result = [...existing];
  if (resolution === 'replace') {
    const byId = new Map(conflicts.map((e) => [e.id, e]));
    result = result.map((e) => byId.get(e.id) ?? e);
  } else {
    result.push(...conflicts.map((e) => ({ ...e, id: newId() })));
  }
  result.push(...fresh);
  return result;
}

/** @param {string} name */
export function safeFilename(name) {
  const base = (name || 'estimat')
    .toLowerCase()
    .replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/å/g, 'a')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return base || 'estimat';
}

/**
 * Prisoverslag som ren tekst.
 * @param {import('./model.js').Estimate} est
 */
export function summaryText(est) {
  const r = compute(est);
  const lines = [];
  lines.push(`Prisoverslag: ${est.name || 'Uten navn'}`);
  if (est.description) lines.push(est.description);
  if (est.customer) lines.push(`Kunde/mottaker: ${est.customer}`);
  lines.push(`Prismodus: ${MODE_LABELS[est.pricingMode]}`);
  if (r.perUnitScope) lines.push(`Kostnadene gjelder per sett (${r.quantity} sett)`);
  lines.push('');
  lines.push(`Maskintid (${formatNumber(r.printHours)} t × ${formatNumber(est.machine.jobs)} jobb): ${formatKr(r.machine)}`);
  lines.push(`Materialer: ${formatKr(r.materials)}`);
  if (r.other) lines.push(`Andre kostnader: ${formatKr(r.other)}`);
  if (r.oneTimeDirect) lines.push(`Engangskostnader (testprint m.m.): ${formatKr(r.oneTimeDirect)}`);
  if (r.design) lines.push(`Design (engang, ${formatNumber(est.oneTime.designHours)} t): ${formatKr(r.design)}`);
  if (r.waste) lines.push(`Svinnreserve (${formatPercent(est.wastePercent)}): ${formatKr(r.waste)}`);
  const laborLines = r.labor - r.design;
  if (laborLines > 0) {
    const parts = est.labor
      .filter((l) => l.hours > 0)
      .map((l) => `${LABOR_LABELS[l.category]} ${formatNumber(l.hours * r.scale)} t`)
      .join(', ');
    lines.push(`Egen arbeidstid${r.laborIncluded ? '' : ' (ikke med i pris)'}: ${formatKr(laborLines)}${parts ? ` (${parts})` : ''}`);
  }
  if (est.pricingMode !== 'friend') {
    const fixed = est.pricingMode === 'normal' && est.profit.method === 'fixed';
    lines.push(`Fortjeneste${fixed ? ` (${formatKr(est.profit.perUnit)} per stk)` : ''}: ${formatKr(r.profit)}`);
  }
  lines.push('');
  lines.push(`Total: ${formatKr(r.total)}`);
  if (r.perUnitScope || r.quantity > 1) lines.push(`Stykkpris (${r.quantity} sett): ${formatKr(r.perUnit)}`);
  const table = priceTable(est);
  if (table.length > 1) {
    lines.push('');
    lines.push('Stykkpris ved ulike antall:');
    for (const row of table) lines.push(`${row.quantity} sett: ${formatKr(row.perUnit)} per sett, ${formatKr(row.total)} totalt`);
  }
  return lines.join('\n');
}
