'use strict';
const test = require('node:test');
const assert = require('node:assert');
const C = require('../lib/challenge');

const mk = (mode, days, mult = 1, startDate = '2027-01-01') => ({
  plan: { mode, multiplier: mult, startDate, goal: '' },
  marks: Object.fromEntries(days.map(d => [d, { note: '', at: '' }])), bonus: [],
});
const range = n => Array.from({ length: n }, (_, i) => i + 1);

test('classic amounts and total', () => {
  assert.equal(C.amountForDay(1, 'classic', 1), 1);
  assert.equal(C.amountForDay(365, 'classic', 1), 365);
  assert.equal(C.goalTotal(1), 66795);
  assert.equal(C.goalTotal(2), 133590);
});
test('reverse amounts', () => {
  assert.equal(C.amountForDay(1, 'reverse', 1), 365);
  assert.equal(C.amountForDay(365, 'reverse', 1), 1);
});
test('classic 29 days = 435', () => {
  const s = C.computeStats(mk('classic', range(29)), '2027-01-29');
  assert.equal(s.saved, 435); assert.equal(s.daysDone, 29); assert.equal(s.currentStreak, 29);
});
test('reverse 20 days = 7110', () => {
  const s = C.computeStats(mk('reverse', range(20)), '2027-01-20');
  assert.equal(s.saved, 7110); assert.equal(s.percent, 10.6);
});
test('missed days and catch-up amount', () => {
  const s = C.computeStats(mk('classic', [1, 2, 4]), '2027-01-05');
  assert.deepEqual(s.missedDays, [3, 5]);
  assert.equal(s.catchUpAmount, 8);
  assert.equal(s.paceDiff, 7 - 15);
});
test('streak survives unmarked today, breaks on gap', () => {
  assert.equal(C.computeStats(mk('classic', range(5)), '2027-01-06').currentStreak, 5);
  assert.equal(C.computeStats(mk('classic', [1, 2, 3, 5, 6, 7, 8]), '2027-01-08').bestStreak, 4);
});
test('multiplier scales amounts, goal, milestones', () => {
  const s = C.computeStats(mk('classic', range(10), 5), '2027-01-10');
  assert.equal(s.saved, 275); assert.equal(s.goal, 333975);
  assert.equal(s.milestones[0].amount, 5000);
});
test('bonus adds to saved but not pace', () => {
  const p = mk('classic', range(3)); p.bonus = [{ amount: 500, note: '', at: '' }];
  const s = C.computeStats(p, '2027-01-03');
  assert.equal(s.saved, 506); assert.equal(s.bonusTotal, 500); assert.equal(s.paceDiff, 0);
});
test('dates: day numbers and end date', () => {
  assert.equal(C.dayNumberFor('2027-01-01', '2027-01-01'), 1);
  assert.equal(C.dayDate('2027-01-01', 365), '2027-12-31');
  assert.equal(C.parseDate('2027-02-30'), null);
});
test('monthly breakdown sums to goal', () => {
  const s = C.computeStats(mk('classic', []), '2026-12-30');
  assert.equal(s.months.reduce((a, m) => a + m.planned, 0), 66795);
  assert.equal(s.todayNum < 1, true);
});
