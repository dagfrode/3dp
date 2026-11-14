// @ts-check
/**
 * localStorage for estimater og innstillinger. Alt er pakket i try/catch:
 * privat modus, blokkerte data eller full kvote skal ikke krasje appen.
 * Nøklene har prefiks 3dp. fordi origin deles med resten av dagfrode.com.
 */
import { validateEstimate, validateSettings } from './validate.js';

const KEY_ESTIMATES = '3dp.estimates';
const KEY_SETTINGS = '3dp.settings';

/** @param {string} key */
function read(key) {
  try {
    const s = localStorage.getItem(key);
    return s ? JSON.parse(s) : null;
  } catch {
    return null;
  }
}

/** @param {string} key @param {unknown} value @returns {boolean} */
function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** @returns {import('./model.js').Estimate[]} */
export function loadEstimates() {
  const raw = read(KEY_ESTIMATES);
  if (!Array.isArray(raw)) return [];
  /** @type {import('./model.js').Estimate[]} */
  const out = [];
  for (const r of raw) {
    try {
      out.push(validateEstimate(r));
    } catch {
      // hopp over ødelagte poster
    }
  }
  return out;
}

/** @param {import('./model.js').Estimate[]} list */
export const saveEstimates = (list) => write(KEY_ESTIMATES, list);

export const loadSettings = () => validateSettings(read(KEY_SETTINGS));

/** @param {import('./model.js').Settings} s */
export const saveSettings = (s) => write(KEY_SETTINGS, s);

/** Om lagring i det hele tatt virker i denne nettleseren. */
export function storageAvailable() {
  try {
    const k = '3dp.__test';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}
