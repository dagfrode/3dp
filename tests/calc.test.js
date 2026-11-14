import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compute } from '../kalkulator/calc.js';
import { newEstimate } from '../kalkulator/model.js';

/** Eksempelet fra kravspesifikasjonen kap. 14. */
function example() {
  const e = newEstimate();
  e.name = 'Reservedel';
  e.machine.hours = 8;
  e.machine.ratePerHour = 15; // kravspek kap. 14 bruker 15 kr/t
  e.filaments[0].grams = 200;
  e.labor.find((l) => l.category === 'cad').hours = 1;
  e.labor.find((l) => l.category === 'post').hours = 0.5;
  return e;
}

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

test('eksempel: kostnader', () => {
  const r = compute(example());
  close(r.machine, 120);
  close(r.materials, 50);
  close(r.labor, 650);
  close(r.costExclLabor, 170);
  close(r.costInclLabor, 820);
});

test('eksempel: vennepris 170', () => {
  const e = example();
  e.pricingMode = 'friend';
  const r = compute(e);
  close(r.total, 170);
  close(r.profit, 0);
  assert.equal(r.laborIncluded, false);
});

test('eksempel: normalpris 20 % påslag = 984, fortjeneste 164', () => {
  const e = example();
  e.pricingMode = 'normal';
  const r = compute(e);
  close(r.total, 984);
  close(r.profit, 164);
  close(r.groups.labor, 650);
});

test('margin: kostpris / (1 - m)', () => {
  const e = example();
  e.profit = { method: 'margin', percent: 20 };
  const r = compute(e);
  close(r.total, 820 / 0.8);
  close(r.marginPercent, 20);
});

test('margin ≥ 100 % avvises', () => {
  const e = example();
  e.profit = { method: 'margin', percent: 100 };
  const r = compute(e);
  assert.ok(r.error);
  assert.ok(Number.isFinite(r.total));
});

test('svinn beregnes kun av maskin + materialer', () => {
  const e = example();
  e.wastePercent = 10;
  e.otherCosts.push({ id: 'x', description: 'Frakt', amount: 100 });
  const r = compute(e);
  close(r.waste, 17);
  close(r.costExclLabor, 120 + 50 + 100 + 17);
});

test('komponenter teller som materialer', () => {
  const e = example();
  e.components.push({ id: 'm', name: 'Magnet', qty: 4, unitPrice: 2.5 });
  close(compute(e).materials, 60);
});

test('printtid i timer og minutter, flere jobber', () => {
  const e = newEstimate();
  e.machine = { hours: 1, minutes: 30, ratePerHour: 10, jobs: 2 };
  e.filaments = [];
  close(compute(e).machine, 30);
});

test('egendefinert pris: fortjeneste i kr og %', () => {
  const e = example();
  e.pricingMode = 'custom';
  e.customPrice = 1000;
  const r = compute(e);
  close(r.profit, 180);
  close(r.marginPercent, 18);
  close(r.diffVsCostInclLabor, 180);
});

test('pris per produkt', () => {
  const e = example();
  e.pricingMode = 'friend';
  e.quantity = 4;
  close(compute(e).perUnit, 42.5);
});

test('arbeid kan tas med i vennepris', () => {
  const e = example();
  e.pricingMode = 'friend';
  e.includeLabor.friend = true;
  close(compute(e).total, 820);
});

test('negative og ugyldige tall regnes som 0', () => {
  const e = newEstimate();
  e.machine.hours = -5;
  e.filaments[0].grams = NaN;
  const r = compute(e);
  close(r.machine, 0);
  close(r.materials, 0);
});
