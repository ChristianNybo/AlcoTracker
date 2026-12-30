// Blood alcohol model (Widmark, zero-order elimination). Pure functions, no DOM.
// All times are epoch milliseconds; concentrations are promille (g alcohol per kg blood).

export const MIN = 60_000;
export const HOUR = 60 * MIN;
const ETHANOL_DENSITY = 0.789; // g/ml
export const UNIT_GRAMS = 12; // one Danish "genstand"
const LOOKBACK = 7 * 24 * HOUR;

// "typical" is a mid-range guess. "cautious" deliberately errs towards a later
// drive time: slower burn-off, less body water, quick absorption.
export const SCENARIOS = {
  typical: { burn: 0.15, waterFactor: 1, absorbMin: 30 },
  cautious: { burn: 0.1, waterFactor: 0.9, absorbMin: 10 },
};

export const grams = (cl, abv) => cl * 10 * (abv / 100) * ETHANOL_DENSITY;
export const units = (cl, abv) => grams(cl, abv) / UNIT_GRAMS;

// Widmark distribution factor. With height and age we also estimate total body
// water (Watson 1980), and use it only when it is the more cautious of the two.
export function widmarkFactor({ sex, weight, height, age }) {
  const base = sex === "male" ? 0.68 : 0.55;
  if (!height || !age) return base;
  const water =
    sex === "male"
      ? 2.447 - 0.09516 * age + 0.1074 * height + 0.3362 * weight
      : -2.097 + 0.1069 * height + 0.2466 * weight;
  return Math.min(base, water / (0.8 * weight)); // blood is ~80% water by weight
}

// Minute-by-minute curve from the first relevant drink until all alcohol is gone.
// Returns [{ t, c }], empty when there is nothing to show.
export function simulate(drinks, profile, scenario, now = Date.now()) {
  const { burn, waterFactor, absorbMin } = SCENARIOS[scenario];
  const kg = profile.weight * widmarkFactor(profile) * waterFactor;
  const doses = drinks
    .filter((d) => d.t > now - LOOKBACK)
    .map((d) => ({ t: d.t, rise: grams(d.cl, d.abv) / kg / absorbMin }))
    .sort((a, b) => a.t - b.t);
  if (!doses.length) return [];

  const lastAbsorbed = doses[doses.length - 1].t + absorbMin * MIN;
  const curve = [{ t: doses[0].t, c: 0 }];
  let c = 0;
  let t = doses[0].t;
  while (t < lastAbsorbed || c > 0) {
    let rise = 0;
    for (const d of doses) {
      const overlap = Math.min(t + MIN, d.t + absorbMin * MIN) - Math.max(t, d.t);
      if (overlap > 0) rise += (d.rise * overlap) / MIN;
    }
    t += MIN;
    c = Math.max(0, c + rise - burn / 60);
    if (c < 1e-9) c = 0;
    curve.push({ t, c });
  }
  return curve;
}

export function valueAt(curve, t) {
  if (!curve.length || t <= curve[0].t || t >= curve[curve.length - 1].t) return 0;
  const i = Math.floor((t - curve[0].t) / MIN);
  const a = curve[i];
  const b = curve[i + 1] ?? a;
  return a.c + ((b.c - a.c) * (t - a.t)) / MIN;
}

// First moment from `now` after which the level never exceeds the limit again.
// Null when that is already the case, counting alcohol still being absorbed.
export function underLimitAt(curve, limit, now) {
  for (let i = curve.length - 1; i >= 0 && curve[i].t > now; i--) {
    if (curve[i].c > limit) return (curve[i + 1] ?? curve[i]).t;
  }
  return valueAt(curve, now) > limit ? now + MIN : null;
}

// Start of the drinking session that is still in the blood at `now`, or null.
export function sessionStart(curve, now) {
  if (!curve.length || curve[curve.length - 1].t <= now) return null;
  let i = Math.min(curve.length - 1, Math.max(1, Math.ceil((now - curve[0].t) / MIN)));
  while (i > 0 && curve[i].c > 0) i--;
  return curve[i].t;
}

// Turn "HH:MM" into the closest matching moment to `base` that is not in the future.
export function resolveClock(hhmm, base, now) {
  const [h, m] = hhmm.split(":").map(Number);
  let best = null;
  for (const offset of [-1, 0, 1]) {
    const d = new Date(base);
    d.setDate(d.getDate() + offset);
    d.setHours(h, m, 0, 0);
    const t = d.getTime();
    if (t <= now && (best === null || Math.abs(t - base) < Math.abs(best - base))) best = t;
  }
  return best;
}
