import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseNumber, toInputValue, formatKr } from '../kalkulator/format.js';

test('parseNumber godtar komma og mellomrom', () => {
  assert.deepEqual(parseNumber('1,5'), { value: 1.5, error: null });
  assert.deepEqual(parseNumber(' 1 000 '), { value: 1000, error: null });
  assert.deepEqual(parseNumber(''), { value: 0, error: null });
});

test('parseNumber avviser negative og ugyldige', () => {
  assert.ok(parseNumber('-1').error);
  assert.ok(parseNumber('abc').error);
  assert.ok(parseNumber('1,2,3').error);
  assert.ok(parseNumber('1,5', { integer: true }).error);
});

test('toInputValue', () => {
  assert.equal(toInputValue(0.5), '0,5');
  assert.equal(toInputValue(0.1 + 0.2), '0,3');
});

test('formatKr bruker norsk format', () => {
  assert.match(formatKr(984), /984/);
  assert.match(formatKr(1234), /1\s234/);
});
