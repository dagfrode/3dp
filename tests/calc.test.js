import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compute, priceTable } from '../kalkulator/calc.js';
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

/** Brettspill: 1 t / 20 g per sett, maskin 10 kr/t, ingen svinn. */
function game() {
  const e = newEstimate();
  e.machine = { hours: 1, minutes: 0, ratePerHour: 10, jobs: 1 };
  e.filaments[0].grams = 20;
  e.filaments[0].pricePerKg = 250; // 5 kr
  e.components.push({ id: 'c', name: 'Terning', qty: 2, unitPrice: 5 }); // 10 kr
  e.otherCosts.push({ id: 'o', description: 'Eske', amount: 20 });
  e.labor.forEach((l) => { l.hours = 0; });
  return e;
}

test('engangskostnader: design, testprint og andre', () => {
  const e = game();
  e.oneTime = { designHours: 2, designRate: 500, testHours: 3, testGrams: 100, testPricePerKg: 250,
    other: [{ id: 'x', description: 'Tegning', amount: 40 }] };
  e.pricingMode = 'normal';
  e.profit = { method: 'markup', percent: 0, perUnit: 0 };
  const r = compute(e);
  close(r.design, 1000);
  close(r.testMachine, 30);
  close(r.testFilament, 25);
  close(r.oneTimeOther, 40);
  close(r.oneTimeDirect, 95);
  // sett: 10 + 5 + 10 + 20 = 45 (hele oppdraget, qty 1)
  close(r.costExclLabor, 45 + 95);
  close(r.total, 45 + 95 + 1000);
});

test('design er alltid med i prisen, også uten egen arbeidstid', () => {
  const e = game();
  e.oneTime.designHours = 2;
  e.oneTime.designRate = 500;
  e.pricingMode = 'friend';
  close(compute(e).total, 1045);
  e.includeLabor.friend = true;
  close(compute(e).total, 1045);
});

test('hele oppdraget: antall endrer ikke kostnadene', () => {
  const e = game();
  e.pricingMode = 'friend';
  e.quantity = 10;
  const r = compute(e);
  close(r.total, 45);
  close(r.perUnit, 4.5);
});

test('per sett: løpende kostnader ganges med antall, engangskostnader ikke', () => {
  const e = game();
  e.costScope = 'perUnit';
  e.quantity = 10;
  e.pricingMode = 'friend';
  e.oneTime.testHours = 2; // 20 kr, én gang
  e.wastePercent = 20; // av maskin + materialer
  e.labor[1].hours = 0.1; e.labor[1].rate = 300; // 30 kr per sett
  e.includeLabor.friend = true;
  const r = compute(e);
  close(r.machine, 100);
  close(r.materials, 150);
  close(r.other, 200);
  close(r.waste, (100 + 150) * 0.2);
  close(r.labor, 300);
  close(r.total, 100 + 150 + 200 + 50 + 20 + 300);
});

test('stykkpris = (engang + per sett × antall + fortjeneste) / antall', () => {
  const e = game();
  e.costScope = 'perUnit';
  e.quantity = 5;
  e.oneTime.designHours = 1;
  e.oneTime.designRate = 500;
  e.pricingMode = 'normal';
  e.profit = { method: 'fixed', percent: 20, perUnit: 100 };
  const r = compute(e);
  close(r.total, 500 + 45 * 5 + 100 * 5);
  close(r.perUnit, (500 + 45 * 5 + 500) / 5);
  close(r.profit, 500);
});

test('fast fortjeneste per stk: ikke påslag på engangskostnader', () => {
  const e = game();
  e.costScope = 'perUnit';
  e.oneTime.other.push({ id: 'x', description: 'Verktøy', amount: 1000 });
  e.pricingMode = 'normal';
  e.profit = { method: 'fixed', percent: 50, perUnit: 100 };
  e.quantity = 1;
  close(compute(e).total, 45 + 1000 + 100);
  e.quantity = 10;
  close(compute(e).profit, 1000);
});

test('negativ fast fortjeneste gir feil', () => {
  const e = game();
  e.profit = { method: 'fixed', percent: 20, perUnit: -5 };
  assert.ok(compute(e).error);
});

test('prisfall-tabell: 1, 5, 10, 25 pluss valgt antall', () => {
  const e = game();
  e.costScope = 'perUnit';
  e.quantity = 7;
  e.oneTime.designHours = 1;
  e.oneTime.designRate = 450;
  e.profit = { method: 'fixed', percent: 0, perUnit: 100 };
  const t = priceTable(e);
  assert.deepEqual(t.map((r) => r.quantity), [1, 5, 7, 10, 25]);
  assert.equal(t.find((r) => r.current).quantity, 7);
  close(t[0].perUnit, 450 + 45 + 100);
  assert.ok(t[4].perUnit < t[0].perUnit);
  e.costScope = 'project';
  assert.deepEqual(priceTable(e), []);
});
