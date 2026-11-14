import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeEstimate, encodeEstimate, readHash, buildShareUrl } from '../kalkulator/share.js';
import { compute } from '../kalkulator/calc.js';
import { newEstimate } from '../kalkulator/model.js';

function sample() {
  const e = newEstimate();
  e.name = 'Reservedel';
  e.description = 'Testbeskrivelse æøå';
  e.customer = 'Kunde A';
  e.filaments[0].grams = 200;
  e.labor[0].hours = 1;
  return e;
}

test('tur-retur gir identisk beregning, kunde utelatt som standard', async () => {
  const e = sample();
  const decoded = await decodeEstimate(await encodeEstimate(e));
  assert.equal(decoded.customer, '');
  assert.equal(decoded.name, 'Reservedel');
  assert.equal(decoded.description, 'Testbeskrivelse æøå');
  assert.notEqual(decoded.id, e.id);
  assert.deepEqual(compute(decoded), compute(e));
});

test('kunde kan tas med aktivt', async () => {
  const decoded = await decodeEstimate(await encodeEstimate(sample(), { includeCustomer: true }));
  assert.equal(decoded.customer, 'Kunde A');
});

test('lenken er URL-sikker og rimelig kort', async () => {
  const enc = await encodeEstimate(sample());
  assert.match(enc, /^[A-Za-z0-9_-]+$/);
  assert.ok(enc.length < 1000, `lengde ${enc.length}`);
});

test('ugyldige lenker kaster, men krasjer ikke', async () => {
  for (const bad of ['', 'abc', '!!!', 'AAAA', 'x'.repeat(50)]) {
    await assert.rejects(decodeEstimate(bad));
  }
});

test('readHash', () => {
  assert.equal(readHash('#estimate=abc'), 'abc');
  assert.equal(readHash('#foo'), null);
  assert.equal(readHash(''), null);
  assert.equal(buildShareUrl('https://x/k/', 'abc'), 'https://x/k/#estimate=abc');
});
