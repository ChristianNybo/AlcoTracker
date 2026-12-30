import { HOUR, MIN, grams, units, simulate, valueAt, underLimitAt, sessionStart, resolveClock } from "./model.js";

const $ = (id) => document.getElementById(id);
const KEY = "alcotracker.v1";

const TYPES = {
  beer: { name: "Beer", abv: 4.6, cl: 33, sizes: [25, 33, 40, 50], icon: '<path class="fill" d="M7 12h12v15H7z"/><path d="M7 7h12v20H7zM19 12h3.5a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H19M7 12h12"/>' },
  strong: { name: "Strong beer", abv: 7.5, cl: 33, sizes: [25, 33, 44, 50], icon: '<path class="fill" d="M11 16h10v11H11z"/><path d="M13.5 4h5v6l2.5 4v13H11V14l2.5-4zM11 18h10"/>' },
  wine: { name: "Wine", abv: 13, cl: 15, sizes: [12, 15, 20, 75], icon: '<path class="fill" d="M10 11h12c0 5-2 8-6 8s-6-3-6-8z"/><path d="M10.5 4h11c1.5 9 0 15-5.5 15S9 13 10.5 4zM16 19v8M11 27h10"/>' },
  bubbles: { name: "Bubbles", abv: 12, cl: 12, sizes: [10, 12, 15, 75], icon: '<path class="fill" d="M12.5 10h7c.5 6-1 10-3.5 10s-4-4-3.5-10z"/><path d="M12.5 4h7c1 10 0 16-3.5 16s-4.5-6-3.5-16zM16 20v7M12 27h8"/>' },
  shot: { name: "Shot", abv: 40, cl: 4, sizes: [2, 3, 4, 6], icon: '<path class="fill" d="M9.5 15h13L21 26H11z"/><path d="M8 9h16l-3 17H11zM9.5 15h13"/>' },
  cocktail: { name: "Cocktail", abv: 14, cl: 20, sizes: [10, 15, 20, 30], icon: '<path class="fill" d="M9 11h14l-7 7z"/><path d="M5 7h22L16 18zM16 18v9M11 27h10"/>' },
  cider: { name: "Cider, RTD", abv: 4.5, cl: 33, sizes: [27.5, 33, 44, 50], icon: '<path class="fill" d="M10 14h12v12H10z"/><path d="M11 5h10l1.5 3v17L21 27H11l-1.5-2V8zM9.5 8h13M9.5 14h13"/>' },
  other: { name: "Other", abv: 20, cl: 8, sizes: [], icon: '<path d="M16 8v16M8 16h16"/>' },
};
const AGO = [[0, "Now"], [15, "15 min ago"], [30, "30 min"], [60, "1 hour"], [120, "2 hours"], [180, "3 hours"]];

// ---- State -------------------------------------------------------------

const inRange = (n, lo, hi) => Number.isFinite(n) && n >= lo && n <= hi;
const validProfile = (p) => p && (p.sex === "male" || p.sex === "female") && inRange(p.weight, 35, 300) && (p.limit === 0.2 || p.limit === 0.5);
const validDrink = (d) => d && typeof d.id === "string" && TYPES[d.type] && Number.isFinite(d.t) && inRange(d.cl, 0.5, 300) && inRange(d.abv, 0.1, 96);

function load() {
  let raw = {};
  try { raw = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* unreadable or blocked: start empty */ }
  return {
    profile: validProfile(raw.profile) ? raw.profile : null,
    drinks: Array.isArray(raw.drinks) ? raw.drinks.filter(validDrink) : [],
  };
}
let state = load();

function commit() {
  state.drinks.sort((a, b) => b.t - a.t);
  let saved = true;
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { saved = false; }
  render();
  return saved;
}

// ---- Formatting --------------------------------------------------------

const pad = (n) => String(n).padStart(2, "0");
const clock = (t) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const midnight = (t) => new Date(t).setHours(0, 0, 0, 0);
const num = (n, digits = 1) => String(+n.toFixed(digits));
const unitText = (n) => `${num(n)} ${num(n) === "1" ? "unit" : "units"}`;
// Levels round up, so the app never shows less than it estimates.
const level2 = (c) => (Math.ceil(c * 100 - 1e-6) / 100).toFixed(2);
const roundUp = (t) => Math.ceil(t / (5 * MIN)) * 5 * MIN; // whole 5 minutes, always later
function day(t, now = Date.now()) {
  const diff = Math.round((midnight(t) - midnight(now)) / (24 * HOUR));
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  if (diff === -1) return "yesterday";
  return new Date(t).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}
const when = (t, now) => (day(t, now) === "today" ? clock(t) : `${clock(t)} ${day(t, now)}`);
function duration(ms) {
  const m = Math.max(1, Math.round(ms / MIN));
  const h = Math.floor(m / 60);
  return [h && `${h} h`, m % 60 && `${m % 60} min`].filter(Boolean).join(" ");
}

// ---- Main screen -------------------------------------------------------

function render() {
  const now = Date.now();
  const { profile, drinks } = state;
  const cautious = profile ? simulate(drinks, profile, "cautious", now) : [];
  const typical = profile ? simulate(drinks, profile, "typical", now) : [];
  const start = sessionStart(cautious, now);
  renderHero(now, cautious, start);
  renderAgain();
  renderLog(now, start);
  $("chartSection").hidden = start === null;
  if (start !== null) renderChart(now, cautious, typical, start);
}

function renderHero(now, cautious, start) {
  const { profile } = state;
  const level = valueAt(cautious, now);
  const until = profile && underLimitAt(cautious, profile.limit, now);
  $("signValue").textContent = level2(level);
  $("sign").classList.toggle("stop", Boolean(until));
  $("verdictTime").classList.toggle("words", !until);
  let label, big, note;
  if (!profile) {
    label = "First,"; big = "add your details"; note = "Weight and sex are needed for the estimate.";
  } else if (until) {
    const at = roundUp(until);
    label = "Don't drive before"; big = clock(at);
    note = `${day(at, now) === "today" ? "" : `${day(at, now)}, `}in ${duration(at - now)}`;
    if (level <= profile.limit) note += ". Your level is still rising.";
    if (level >= 2.5) note += ". This is a dangerous level. If someone can't be woken, call 112.";
  } else if (start !== null) {
    label = "Estimated"; big = `Under ${profile.limit} ‰`; note = "Still don't drive if you feel affected.";
  } else {
    label = "Estimated"; big = "No alcohol"; note = "Tap a drink below when you've had one.";
  }
  // Only touch changed text, so screen readers aren't interrupted every refresh.
  for (const [id, text] of [["verdictLabel", label], ["verdictTime", big], ["verdictNote", note]]) {
    const capped = text.charAt(0).toUpperCase() + text.slice(1);
    if ($(id).textContent !== capped) $(id).textContent = capped;
  }
}

const describe = (d) => `${num(d.cl)} cl, ${num(d.abv)}%`;

function renderAgain() {
  const last = state.drinks[0];
  $("again").innerHTML = last && Date.now() - last.t < 12 * HOUR
    ? `<button type="button">Same again, now: ${TYPES[last.type].name.toLowerCase()} ${num(last.cl)} cl</button>` : "";
}
$("again").onclick = (e) => {
  if (!e.target.closest("button")) return;
  const { type, cl, abv } = state.drinks[0];
  addDrink({ type, cl, abv, t: Date.now() });
};

function renderLog(now, start) {
  const cutoff = Math.min(now - 12 * HOUR, start ?? Infinity);
  const row = (d) => `<li><button type="button" data-id="${encodeURIComponent(d.id)}"><time>${clock(d.t)}</time>
    <span class="what">${TYPES[d.type].name}<small>${describe(d)}, ${unitText(units(d.cl, d.abv))}${day(d.t, now) === "today" ? "" : `, ${day(d.t, now)}`}</small></span>
    <span class="edit">Edit</span></button></li>`;
  const recent = state.drinks.filter((d) => d.t >= cutoff);
  const old = state.drinks.filter((d) => d.t < cutoff);
  const total = recent.reduce((sum, d) => sum + units(d.cl, d.abv), 0);
  $("logTitle").textContent = recent.length ? `Drinks: ${unitText(total)}` : "Drinks";
  $("log").innerHTML = recent.map(row).join("") || '<li class="empty">Nothing logged. Forgot one? You can set the time when you add it.</li>';
  $("earlier").hidden = !old.length;
  $("earlierLog").innerHTML = old.slice(0, 200).map(row).join("");
}
for (const id of ["log", "earlierLog"]) {
  $(id).onclick = (e) => {
    const b = e.target.closest("[data-id]");
    if (b) openDrink(state.drinks.find((d) => encodeURIComponent(d.id) === b.dataset.id));
  };
}

// ---- Chart -------------------------------------------------------------

function renderChart(now, cautious, typical, start) {
  const { limit } = state.profile;
  const end = cautious[cautious.length - 1].t;
  const W = $("chart").clientWidth || 340, H = 210, L = 30, R = 8, T = 20, B = 24;
  const pts = cautious.filter((p) => p.t >= start);
  const peak = Math.max(limit, ...pts.map((p) => p.c));
  const yStep = [0.1, 0.25, 0.5, 1, 2, 5].find((s) => (peak * 1.1) / s <= 5) ?? 10;
  const top = Math.ceil((peak * 1.1) / yStep) * yStep;
  const x = (t) => L + ((t - start) / (end - start)) * (W - L - R);
  const y = (c) => H - B - (c / top) * (H - T - B);
  const every = Math.max(1, Math.floor(pts.length / 400));
  const sample = pts.filter((_, i) => i % every === 0 || i === pts.length - 1);
  const path = (fn, list) => list.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)} ${y(fn(p)).toFixed(1)}`).join("");
  const lineC = path((p) => p.c, sample);
  const lineT = path((p) => valueAt(typical, p.t), sample);
  const band = lineC + path((p) => valueAt(typical, p.t), [...sample].reverse()).replace("M", "L") + "Z";

  let svg = "";
  for (let c = 0; c <= top + 1e-9; c += yStep) {
    svg += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(c)}" y2="${y(c)}"/><text x="0" y="${y(c) + 4}">${num(c, 2)}</text>`;
  }
  const hStep = [1, 2, 3, 4, 6, 12, 24].find((h) => (end - start) / (h * HOUR) <= W / 60) ?? 48;
  const tick = new Date(start);
  tick.setMinutes(0, 0, 0);
  while (tick.getTime() < start || tick.getHours() % hStep) tick.setHours(tick.getHours() + 1);
  for (; tick.getTime() <= end; tick.setHours(tick.getHours() + hStep)) {
    const px = x(tick.getTime());
    if (px > L + 14 && px < W - 16) svg += `<text x="${px}" y="${H - 5}" text-anchor="middle">${clock(tick)}</text>`;
  }
  svg += `<path class="band" d="${band}"/><path class="typical" d="${lineT}"/><path class="cautious" d="${lineC}"/>
    <line class="limit" x1="${L}" x2="${W - R}" y1="${y(limit)}" y2="${y(limit)}"/>
    <line class="cursor" y1="${T - 4}" y2="${H - B}"/><circle class="dot" r="5"/><text class="tag" y="11"></text>`;
  $("chart").innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Estimated blood alcohol over time. Key figures follow below.">${svg}</svg>`;

  const cursor = $("chart").querySelector(".cursor");
  const dot = $("chart").querySelector(".dot");
  const tag = $("chart").querySelector(".tag");
  const point = (t, label) => {
    const c = valueAt(cautious, t), px = x(t);
    cursor.setAttribute("x1", px); cursor.setAttribute("x2", px);
    dot.setAttribute("cx", px); dot.setAttribute("cy", y(c));
    tag.textContent = label;
    tag.setAttribute("x", Math.min(W - 24, Math.max(L + 10, px)));
    tag.setAttribute("text-anchor", "middle");
    $("readout").textContent = `${label === "Now" ? "Now" : `At ${when(t)}`}: up to ${level2(c)} ‰, typically ${level2(valueAt(typical, t))} ‰`;
  };
  point(now, "Now");
  $("chart").onpointermove = $("chart").onpointerdown = (e) => {
    const box = $("chart").getBoundingClientRect();
    const f = ((e.clientX - box.left) * (W / box.width) - L) / (W - L - R);
    const t = start + Math.min(1, Math.max(0, f)) * (end - start);
    point(t, clock(t));
  };
  $("chart").onpointerleave = $("chart").onpointercancel = () => point(Date.now(), "Now");

  const likely = underLimitAt(typical, limit, now);
  const until = underLimitAt(cautious, limit, now);
  const at = (t) => (t ? when(roundUp(t), now) : "Now");
  $("stats").innerHTML = [
    [`Under ${limit} ‰, cautious`, at(until)],
    [`Under ${limit} ‰, typical`, at(likely)],
    ["All alcohol gone, cautious", at(end)],
  ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
}

// ---- Add / edit a drink ------------------------------------------------

let draft = null; // { id?, type, cl, abv, t }

$("tiles").innerHTML = Object.entries(TYPES)
  .map(([k, d]) => `<button type="button" data-type="${k}"><svg viewBox="0 0 32 32" aria-hidden="true">${d.icon}</svg>${d.name}</button>`).join("");
$("tiles").onclick = (e) => {
  const type = e.target.closest("[data-type]")?.dataset.type;
  if (!type) return;
  if (!state.profile) return openProfile(() => openDrink({ type }));
  openDrink({ type });
};
$("agoChips").innerHTML = AGO.map(([m, label]) => `<button type="button" data-ago="${m}">${label}</button>`).join("");

function openDrink(d) {
  const type = TYPES[d.type];
  // Reuse the size and strength last logged for this type.
  const last = state.drinks.find((x) => x.type === d.type) ?? type;
  draft = { cl: last.cl, abv: last.abv, t: Date.now(), ...d };
  $("drinkTitle").textContent = type.name;
  $("sizes").innerHTML = type.sizes.map((s) => `<button type="button" data-cl="${s}">${s} cl</button>`).join("");
  $("cl").value = draft.cl;
  $("abv").value = draft.abv;
  $("deleteDrink").hidden = !d.id;
  $("saveDrink").textContent = d.id ? "Save" : "Add drink";
  syncDrink();
  $("drinkDialog").showModal();
  $("saveDrink").focus({ preventScroll: true });
}

function syncDrink(keepTimeInput = false) {
  const now = Date.now();
  if (!keepTimeInput) $("time").value = clock(draft.t);
  const ago = Math.floor((now - draft.t) / MIN);
  $("timeNote").textContent = `${day(draft.t, now)}${ago < 1 ? ", now" : ago < 24 * 60 ? `, ${duration(ago * MIN)} ago` : ""}`;
  for (const b of $("agoChips").children) b.setAttribute("aria-pressed", Math.abs(ago - b.dataset.ago) < 1);
  for (const b of $("sizes").children) b.setAttribute("aria-pressed", +b.dataset.cl === draft.cl);

  let text = "";
  if (validDrink({ ...draft, id: "draft" })) {
    text = `${unitText(units(draft.cl, draft.abv))} (${Math.round(grams(draft.cl, draft.abv))} g alcohol). `;
    const under = (drinks) => underLimitAt(simulate(drinks, state.profile, "cautious", now), state.profile.limit, now);
    const before = under(state.drinks);
    const after = under([...state.drinks.filter((d) => d.id !== draft.id), draft]);
    const show = (t) => (t ? when(roundUp(t), now) : "now");
    if (show(before) !== show(after)) text += after ? `Don't drive before ${show(after)}${before ? `, instead of ${show(before)}` : ""}.` : `This puts you under ${state.profile.limit} ‰.`;
    else text += after ? `Drive time stays at ${show(after)}.` : `You stay under ${state.profile.limit} ‰.`;
  }
  $("impact").textContent = text;
}

$("sizes").onclick = (e) => {
  const cl = e.target.closest("[data-cl]")?.dataset.cl;
  if (cl) { draft.cl = +cl; $("cl").value = cl; syncDrink(); }
};
$("cl").oninput = $("abv").oninput = (e) => { draft[e.target.id] = e.target.valueAsNumber; syncDrink(); };
$("agoChips").onclick = (e) => {
  const ago = e.target.closest("[data-ago]")?.dataset.ago;
  if (ago) { draft.t = Date.now() - ago * MIN; syncDrink(); }
};
$("time").oninput = (e) => {
  if (!e.target.value) return;
  const now = Date.now();
  // A clock time means the last 24 hours, unless an older drink is being edited.
  draft.t = resolveClock(e.target.value, now - draft.t > 24 * HOUR ? draft.t : now, now);
  syncDrink(true);
};
document.querySelector(".clock").onclick = (e) => {
  const step = e.target.closest("[data-step]")?.dataset.step;
  if (step) { draft.t = Math.min(Date.now(), draft.t + step * MIN); syncDrink(); }
};

function addDrink(d) {
  const drink = { ...d, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` };
  state.drinks.push(drink);
  const saved = commit();
  toast(saved ? `${TYPES[d.type].name} added at ${clock(d.t)}` : "Added, but this browser won't save it", () => {
    state.drinks = state.drinks.filter((x) => x.id !== drink.id);
    commit();
  });
}
$("drinkForm").onsubmit = () => {
  if (!draft.id) return addDrink(draft);
  state.drinks = state.drinks.map((d) => (d.id === draft.id ? draft : d));
  commit();
};
$("deleteDrink").onclick = () => {
  const gone = state.drinks.find((d) => d.id === draft.id);
  state.drinks = state.drinks.filter((d) => d !== gone);
  $("drinkDialog").close();
  commit();
  toast(`${TYPES[gone.type].name} deleted`, () => { state.drinks.push(gone); commit(); });
};

// ---- Profile -----------------------------------------------------------

let afterProfile = null;
function openProfile(next = null) {
  afterProfile = next;
  const f = $("profileForm").elements;
  for (const k of ["sex", "weight", "height", "age", "limit"]) f[k].value = state.profile?.[k] ?? "";
  $("profileDialog").showModal();
}
$("openProfile").onclick = () => openProfile();
$("profileForm").onsubmit = (e) => {
  const data = Object.fromEntries(new FormData(e.target));
  state.profile = {
    sex: data.sex, weight: +data.weight, limit: +data.limit,
    height: +data.height || null, age: +data.age || null,
  };
  commit();
  if (afterProfile) setTimeout(afterProfile);
};

// ---- Shared bits -------------------------------------------------------

for (const dialog of document.querySelectorAll("dialog")) {
  dialog.onclick = (e) => {
    if (e.target.closest("[data-close]")) dialog.close();
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect(); // a tap outside the panel closes it
    if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) dialog.close();
  };
}

let toastTimer;
function toast(text, undo) {
  $("toast").firstElementChild.textContent = text;
  $("toast").lastElementChild.onclick = () => { $("toast").hidden = true; undo(); };
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, 6000);
}

setInterval(render, 30_000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) render(); });
window.addEventListener("resize", render);
window.addEventListener("storage", (e) => { if (e.key === KEY) { state = load(); render(); } });

render();
if (!state.profile) openProfile();
navigator.serviceWorker?.register("sw.js").catch(() => { /* offline support is optional */ });
