import test from "node:test";
import assert from "node:assert/strict";
import * as m from "../model.js";

const T0 = new Date(2026, 0, 10, 20, 0).getTime();
const man = { sex: "male", weight: 80 };
const beer = (min = 0) => ({ t: T0 + min * m.MIN, cl: 33, abv: 4.6 });
const near = (a, b, eps) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);

test("a 33 cl pilsner is one Danish unit", () => near(m.units(33, 4.6), 1, 0.01));

test("matches the hand-calculated Widmark formula", () => {
  const drinks = Array.from({ length: 5 }, () => beer());
  const expected = (5 * m.grams(33, 4.6)) / (80 * 0.68) - 0.15 * 2;
  near(m.valueAt(m.simulate(drinks, man, "typical", T0), T0 + 2 * m.HOUR), expected, 0.002);
});

test("under-limit time matches the formula, typical and cautious", () => {
  const drinks = Array.from({ length: 6 }, () => beer());
  const g = 6 * m.grams(33, 4.6);
  for (const [name, r, burn] of [["typical", 0.68, 0.15], ["cautious", 0.612, 0.1]]) {
    const at = m.underLimitAt(m.simulate(drinks, man, name, T0), 0.5, T0);
    near((at - T0) / m.HOUR, (g / (80 * r) - 0.5) / burn, 0.05);
  }
});

test("alcohol still being absorbed counts before the level has risen", () => {
  const drinks = Array.from({ length: 5 }, () => beer());
  const c = m.simulate(drinks, man, "cautious", T0);
  assert.equal(m.valueAt(c, T0), 0);
  assert.ok(m.underLimitAt(c, 0.5, T0) > T0 + 2 * m.HOUR);
});

test("cautious is never below typical", () => {
  const drinks = [beer(0), beer(20), beer(45), beer(200), beer(600)];
  const a = m.simulate(drinks, man, "typical", T0);
  const b = m.simulate(drinks, man, "cautious", T0);
  for (const p of a) assert.ok(m.valueAt(b, p.t) >= p.c - 0.002, `at +${(p.t - T0) / m.MIN} min`);
});

test("0.2 limit takes longer than 0.5; zero drinks give null", () => {
  const c = m.simulate([beer(), beer(), beer(), beer()], man, "cautious", T0);
  assert.ok(m.underLimitAt(c, 0.2, T0) > m.underLimitAt(c, 0.5, T0));
  assert.equal(m.underLimitAt([], 0.5, T0), null);
  assert.equal(m.underLimitAt(c, 0.5, T0 + 48 * m.HOUR), null);
});

test("height and age only ever lower the distribution factor", () => {
  assert.equal(m.widmarkFactor({ sex: "male", weight: 75, height: 190, age: 25 }), 0.68);
  assert.ok(m.widmarkFactor({ sex: "male", weight: 130, height: 175, age: 50 }) < 0.68);
});

test("session start ignores a drink that burned off long ago", () => {
  const c = m.simulate([beer(-1200), beer(0), beer(10)], man, "cautious", T0 + m.HOUR);
  near(m.sessionStart(c, T0 + m.HOUR), T0, m.MIN);
  assert.equal(m.sessionStart(c, T0 + 40 * m.HOUR), null);
});

test("clock times resolve to the most recent sensible day", () => {
  const at = (d, h, min = 0) => new Date(2026, 0, d, h, min).getTime();
  const now = at(10, 1); // 01:00
  assert.equal(m.resolveClock("23:30", now, now), at(9, 23, 30));
  assert.equal(m.resolveClock("00:45", now, now), at(10, 0, 45));
  assert.equal(m.resolveClock("22:00", at(5, 21), now), at(5, 22)); // editing an old drink
});
