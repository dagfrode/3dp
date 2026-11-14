// @ts-check
/**
 * Delingslenker: JSON → deflate-raw (CompressionStream) → base64url i #estimate=.
 * Bruker bare innebygde nettleser-API-er (finnes også i Node 18+).
 */
import { validateEstimate } from './validate.js';

export const HASH_KEY = 'estimate';
/** Over denne lengden anbefales JSON-eksport i stedet. */
export const MAX_URL_LENGTH = 2000;

/** @param {Uint8Array} bytes */
function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** @param {string} s */
function fromBase64Url(s) {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error('Ugyldige tegn i lenken.');
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** @param {Uint8Array} data @param {CompressionStream|DecompressionStream} stream */
async function pipe(data, stream) {
  const res = new Response(new Blob([data]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

/**
 * Lager det som skal deles. Kunde utelates som standard, og lokal id tas ikke med.
 * @param {import('./model.js').Estimate} est
 * @param {{ includeCustomer?: boolean }} [opts]
 */
export function sharePayload(est, opts = {}) {
  const { id: _id, ...rest } = structuredClone(est);
  if (!opts.includeCustomer) rest.customer = '';
  return rest;
}

/**
 * @param {import('./model.js').Estimate} est
 * @param {{ includeCustomer?: boolean }} [opts]
 * @returns {Promise<string>} verdien som skal stå etter `#estimate=`
 */
export async function encodeEstimate(est, opts = {}) {
  const json = JSON.stringify(sharePayload(est, opts));
  const packed = await pipe(new TextEncoder().encode(json), new CompressionStream('deflate-raw'));
  return toBase64Url(packed);
}

/**
 * @param {string} encoded
 * @returns {Promise<import('./model.js').Estimate>} kaster ved ugyldig lenke
 */
export async function decodeEstimate(encoded) {
  const bytes = fromBase64Url(encoded);
  const raw = await pipe(bytes, new DecompressionStream('deflate-raw'));
  const data = JSON.parse(new TextDecoder().decode(raw));
  return validateEstimate(data);
}

/**
 * Leser #estimate=… fra en hash. Returnerer null hvis hashen ikke er en delingslenke.
 * @param {string} hash
 * @returns {string|null}
 */
export function readHash(hash) {
  const h = hash.startsWith('#') ? hash.slice(1) : hash;
  const params = new URLSearchParams(h);
  const v = params.get(HASH_KEY);
  return v === null ? null : v;
}

/**
 * @param {string} baseUrl adressen til kalkulatoren uten hash
 * @param {string} encoded
 */
export const buildShareUrl = (baseUrl, encoded) => `${baseUrl}#${HASH_KEY}=${encoded}`;
