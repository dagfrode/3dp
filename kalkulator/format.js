// @ts-check
const kr = new Intl.NumberFormat('nb-NO', { style: 'currency', currency: 'NOK', minimumFractionDigits: 0, maximumFractionDigits: 0 });
const krOre = new Intl.NumberFormat('nb-NO', { style: 'currency', currency: 'NOK', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = new Intl.NumberFormat('nb-NO', { maximumFractionDigits: 2 });
const pct = new Intl.NumberFormat('nb-NO', { maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat('nb-NO', { dateStyle: 'medium', timeStyle: 'short' });

/** Hele kroner. Under 100 kr vises øre, så små beløp ikke forsvinner. @param {number} v */
export function formatKr(v) {
  if (!Number.isFinite(v)) return '–';
  return Math.abs(v) < 100 && Math.round(v) !== v ? krOre.format(v) : kr.format(v);
}

/** @param {number} v */
export const formatNumber = (v) => (Number.isFinite(v) ? num.format(v) : '–');

/** @param {number} v */
export const formatPercent = (v) => (Number.isFinite(v) ? pct.format(v) + ' %' : '–');

/** @param {string} iso */
export function formatDate(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : date.format(d);
}

/**
 * Leser et tall fra et inputfelt. Godtar komma og mellomrom.
 * @param {string} raw
 * @returns {{ value: number, error: string|null }}
 */
export function parseNumber(raw, { integer = false, allowEmpty = true } = {}) {
  const s = String(raw ?? '').trim().replace(/\s| /g, '').replace(',', '.');
  if (s === '') return { value: 0, error: allowEmpty ? null : 'Feltet må fylles ut.' };
  if (!/^-?\d*\.?\d+$|^-?\d+\.$/.test(s)) return { value: 0, error: 'Ugyldig tall.' };
  const v = Number(s);
  if (!Number.isFinite(v)) return { value: 0, error: 'Ugyldig tall.' };
  if (v < 0) return { value: 0, error: 'Kan ikke være negativt.' };
  if (integer && !Number.isInteger(v)) return { value: Math.floor(v), error: 'Må være et heltall.' };
  return { value: v, error: null };
}

/** Tall til visning i inputfelt (komma som desimaltegn, ingen tusenskille). @param {number} v */
export function toInputValue(v) {
  if (!Number.isFinite(v)) return '';
  return String(Math.round(v * 1e6) / 1e6).replace('.', ',');
}
