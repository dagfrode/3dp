import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateEstimate, validateSettings, ValidationError } from '../kalkulator/validate.js';
import { compute } from '../kalkulator/calc.js';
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
  assert.equal(e.machine.ratePerHour, 6);
  assert.equal(e.filaments[0].grams, 200);
  assert.equal(e.filaments[0].pricePerKg, 250);
  assert.equal(e.quantity, 1);
  assert.equal(e.pricingMode, 'normal');
  assert.equal(e.schemaVersion, 2);
  assert.equal(e.costScope, 'project');
  assert.equal(e.oneTime.designHours, 0);
});

test('migrate uten schemaVersion løfter til gjeldende versjon', () => {
  assert.equal(migrate({}).schemaVersion, 2);
});

test('migrering av gammelt v1-estimat beholder betydningen (hele oppdraget)', () => {
  const old = {
    schemaVersion: 1, id: 'a', name: 'Gammel', quantity: 4,
    machine: { hours: 2, minutes: 0, ratePerHour: 10, jobs: 1 },
    filaments: [{ id: 'f', name: 'PLA', pricePerKg: 200, grams: 100 }],
    components: [], otherCosts: [{ id: 'o', description: 'Frakt', amount: 30 }],
    labor: [{ id: 'l', category: 'cad', hours: 1, rate: 500 }],
    wastePercent: 10, profit: { method: 'markup', percent: 20 },
    pricingMode: 'normal', includeLabor: { friend: false, normal: true }, customPrice: 0,
  };
  const m = migrate(old);
  assert.equal(m.schemaVersion, 2);
  assert.equal(m.costScope, 'project');
  const e = validateEstimate(old);
  assert.equal(e.costScope, 'project');
  assert.equal(e.oneTime.designHours, 0);
  assert.deepEqual(e.oneTime.other, []);
  assert.equal(e.profit.method, 'markup');
  // maskin 20, filament 20, svinn 4, frakt 30, arbeid 500
  const r = compute(e);
  assert.ok(Math.abs(r.total - (20 + 20 + 30 + 4 + 500) * 1.2) < 1e-9);
  assert.ok(Math.abs(r.perUnit - r.total / 4) < 1e-9);
});

test('fast fortjeneste og engangskostnader overlever validering', () => {
  const e = newEstimate();
  e.costScope = 'perUnit';
  e.profit = { method: 'fixed', percent: 20, perUnit: 100 };
  e.oneTime.designHours = 3;
  e.oneTime.other.push({ id: 'x', description: 'Tegning', amount: 50 });
  assert.deepEqual(validateEstimate(JSON.parse(JSON.stringify(e))), e);
});

test('innstillinger: standard ved søppel', () => {
  assert.deepEqual(validateSettings(null), defaultSettings());
  assert.equal(validateSettings({ machineRate: 20 }).machineRate, 20);
});

test('endrede innstillinger påvirker ikke eksisterende estimat', () => {
  const s = defaultSettings();
  const e = newEstimate(s);
  s.machineRate = 99;
  assert.equal(e.machine.ratePerHour, 6);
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
