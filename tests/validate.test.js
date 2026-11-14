import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateEstimate, validateSettings, ValidationError } from '../kalkulator/validate.js';
import { newEstimate, defaultSettings, migrate, cloneEstimate } from '../kalkulator/model.js';
import { buildExport, parseImport, mergeImport, splitConflicts, summaryText, safeFilename } from '../kalkulator/io.js';

test('gyldig estimat går gjennom uendret', () => {
  const e = newEstimate();
  assert.deepEqual(validateEstimate(JSON.parse(JSON.stringify(e))), e);
});

test('søppel avvises', () => {
  for (const bad of [null, 1, 'x', [], {}, { machine: {} }]) {
    assert.throws(() => validateEstimate(bad), ValidationError);
  }
});

test('nyere schemaVersion avvises', () => {
  const e = { ...newEstimate(), schemaVersion: 99 };
  assert.throws(() => validateEstimate(e), /nyere versjon/);
});

test('manglende felt fylles inn, negative tall nulles', () => {
  const e = validateEstimate({ machine: { hours: -3 }, filaments: [{ grams: '200' }] });
  assert.equal(e.machine.hours, 0);
  assert.equal(e.machine.ratePerHour, 15);
  assert.equal(e.filaments[0].grams, 200);
  assert.equal(e.filaments[0].pricePerKg, 250);
  assert.equal(e.quantity, 1);
  assert.equal(e.pricingMode, 'normal');
  assert.equal(e.schemaVersion, 1);
});

test('migrate uten schemaVersion setter 1', () => {
  assert.equal(migrate({}).schemaVersion, 1);
});

test('innstillinger: standard ved søppel', () => {
  assert.deepEqual(validateSettings(null), defaultSettings());
  assert.equal(validateSettings({ machineRate: 20 }).machineRate, 20);
});

test('endrede innstillinger påvirker ikke eksisterende estimat', () => {
  const s = defaultSettings();
  const e = newEstimate(s);
  s.machineRate = 99;
  assert.equal(e.machine.ratePerHour, 15);
});

test('eksport/import tur-retur', () => {
  const a = newEstimate();
  a.name = 'A';
  const { estimates, skipped } = parseImport(JSON.stringify(buildExport([a])));
  assert.equal(skipped, 0);
  assert.deepEqual(estimates[0], a);
});

test('import av enkelt estimat-objekt', () => {
  assert.equal(parseImport(JSON.stringify(newEstimate())).estimates.length, 1);
});

test('import: ugyldig fil', () => {
  assert.throws(() => parseImport('ikke json'), ValidationError);
  assert.throws(() => parseImport('{"foo":1}'), ValidationError);
});

test('import-konflikter: erstatt eller behold begge', () => {
  const a = newEstimate();
  a.name = 'Original';
  const changed = { ...a, name: 'Endret' };
  const b = newEstimate();
  assert.deepEqual(splitConflicts([a], [changed, b]).conflicts.map((e) => e.id), [a.id]);

  const replaced = mergeImport([a], [changed, b], 'replace');
  assert.equal(replaced.length, 2);
  assert.equal(replaced[0].name, 'Endret');

  const both = mergeImport([a], [changed, b], 'keep-both');
  assert.equal(both.length, 3);
  assert.equal(both[0].name, 'Original');
  assert.equal(new Set(both.map((e) => e.id)).size, 3);
});

test('dupliser gir ny id', () => {
  const a = newEstimate();
  const c = cloneEstimate(a, { nameSuffix: ' (kopi)' });
  assert.notEqual(c.id, a.id);
  assert.equal(c.name, 'Uten navn (kopi)');
});

test('tekstoppsummering og filnavn', () => {
  const e = newEstimate();
  e.name = 'Reservedel';
  e.filaments[0].grams = 200;
  const t = summaryText(e);
  assert.match(t, /Prisoverslag: Reservedel/);
  assert.match(t, /Total:/);
  assert.equal(safeFilename('Blåbær Øl!'), 'blabaer-ol');
});
