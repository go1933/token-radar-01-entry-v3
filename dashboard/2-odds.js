/* 2 · Token odds: ridge logistic on the dated peers. A term stays only if the Brier
   score falls ten-fold AND older-to-newer. Peers are the snapshot's own record.
   v3: UNCHANGED from v2 (ridge λ=10, n=376 dated peers, ten-fold Brier 0.2082,
   walk 0.2242). The re-test confirmed no candidate beats it: the Hermes
   suggestions were never about odds, and the odds ladder already rejects the
   placebo, so nothing here moves. */
(function (root) {
const R = root.Radar, { solve, dot, median, clamp } = R;
const ODDS = { ridge: 10, folds: 10, newerShare: 1 / 3, steps: 60, boots: 100, seed: 758 };
const SECTORS = ['Vaults', 'Dollars', 'RWA', 'Trading', 'Lending', 'Network'];
const EXCL = new Set(['Chain', 'CEX', 'Cross Chain Bridge', 'Canonical Bridge', 'Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaking']);
const VERSIONED = /[-\s]v\d+$|\(v\d+\)| V\d+$/;
const WRAPPED_SUB = /^s[A-Z]|^w[A-Z][a-z]|^x[A-Z]/;
const EXCHANGE_V6 = /Exchange/i;
const ODDS_TERMS = [['age', 'Time running, per doubling', (f) => [f.age]], ['sector', 'Sector', (f) => SECTORS.map((s) => +(f.sector === s))],
  ['catshare', 'Token share of its category', (f) => [f.catshare]], ['size', 'Size, per 10x TVL', (f) => [f.size]],
  ['growth', '7-day growth vs market', (f) => [f.growth]], ['chains', 'Chain count', (f) => [f.chains]], ['placebo', 'Placebo (next row growth)', (f) => [f.placebo]]];
const hasToken = (p) => R.tokenStatus(p) !== 'none';
function shareMap(peers) {
  const byCat = new Map(); let totN = 0, totTok = 0;
  for (const q of peers) { const k = q.category ?? 'Uncategorised'; const e = byCat.get(k) ?? { n: 0, tok: 0 }; e.n++; if (q.has_token) e.tok++; byCat.set(k, e); totN++; if (q.has_token) totTok++; }
  const g = totN ? totTok / totN : 0, m = new Map();
  for (const [k, e] of byCat) m.set(k, (e.tok + 8 * g) / (e.n + 8));
  return { map: m, global: g };
}
function featuresOf(p, asOf, marketWeek, catshare) {
  const age = R.ageDays(asOf, p.listed_at);
  return { age: age == null ? 0 : Math.log2(Math.max(age, 30) / 365), sector: R.sectorOf(p.category), catshare, size: Math.log(Math.max(1, p.tvl_usd) / 1e8), growth: R.excessGrowth(p.change_7d, marketWeek) * 10, chains: Math.log(1 + p.chains.length), placebo: 0 };
}
const rowOf = (f, terms) => [1, ...ODDS_TERMS.filter(([k]) => terms.has(k)).flatMap(([, , cols]) => cols(f))];
function oddsModel(snapshot, marketWeek) {
  const raw = snapshot.protocols.filter((p) => p.listed_at !== null && !(p.category !== null && EXCL.has(p.category)) && !VERSIONED.test(p.name) && !WRAPPED_SUB.test(p.name) && !EXCHANGE_V6.test(p.name));
  const sm = shareMap(raw.map((p) => ({ category: p.category, has_token: hasToken(p) })));
  const peers = raw.map((p, i) => {
    const f = featuresOf(p, snapshot.as_of, marketWeek, sm.map.get(p.category ?? 'Uncategorised') ?? sm.global);
    f.placebo = clamp((raw[(i + 1) % raw.length].change_7d == null ? 0 : raw[(i + 1) % raw.length].change_7d), -60, 120) / 100;
    return { slug: p.slug, y: +hasToken(p), listed: p.listed_at || '', f };
  });
  const lad = oddsLadder(peers), w = fitLogistic(peers.map((q) => rowOf(q.f, lad.terms)), peers.map((q) => q.y));
  const names = ['Intercept', ...ODDS_TERMS.filter(([k]) => lad.terms.has(k)).flatMap(([k, label]) => k === 'sector' ? SECTORS : [label])];
  return { ...lad, w, names, n: peers.length, tokens: peers.filter((q) => q.y).length, peers, catshare: sm,
    launchOdds: (p) => sigmoid(dot(w, rowOf(featuresOf(p, snapshot.as_of, marketWeek, sm.map.get(p.category ?? 'Uncategorised') ?? sm.global), lad.terms))) };
}
const byListed = (a, b) => ((a.listed || '') < (b.listed || '') ? -1 : (a.listed || '') > (b.listed || '') ? 1 : (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
function oddsLadder(peers) {
  const order = [...peers].sort(byListed), cut = Math.round(order.length * (1 - ODDS.newerShare));
  const older = order.slice(0, cut), newer = order.slice(cut);
  const score = (terms) => {
    const guess = (train, test) => {
      if (!terms) { const rate = train.reduce((s, q) => s + q.y, 0) / train.length; return test.map(() => rate); }
      const w = fitLogistic(train.map((q) => rowOf(q.f, terms)), train.map((q) => q.y));
      return test.map((q) => sigmoid(dot(w, rowOf(q.f, terms))));
    };
    let sq = 0;
    for (let k = 0; k < ODDS.folds; k++) { const test = peers.filter((_, i) => i % ODDS.folds === k), p = guess(peers.filter((_, i) => i % ODDS.folds !== k), test); test.forEach((q, i) => { sq += (p[i] - q.y) ** 2; }); }
    const pn = guess(older, newer);
    return { ten: sq / peers.length, walk: newer.reduce((s, q, i) => s + (pn[i] - q.y) ** 2, 0) / newer.length };
  };
  const base = score(null);
  let terms = new Set(), standing = base;
  const ladder = [{ name: 'Base rate, no terms', ...base, base: true }, ...ODDS_TERMS.map(([key, label]) => {
    const t = score(new Set([...terms, key])), kept = t.ten < standing.ten && t.walk < standing.walk && key !== 'placebo';
    if (kept) { standing = t; terms.add(key); }
    return { name: '+ ' + label, key, ...t, kept };
  })];
  const full = fitLogistic(peers.map((q) => rowOf(q.f, terms)), peers.map((q) => q.y));
  const called = peers.filter((q) => (sigmoid(dot(full, rowOf(q.f, terms))) >= 0.5) === !!q.y).length / peers.length;
  return { ladder, terms, base, full: standing, older: older.length, newer: newer.length, called };
}
function fitLogistic(X, y, ridge = ODDS.ridge) {
  const k = X[0].length, mean = y.reduce((s, v) => s + v, 0) / y.length, w = Array(k).fill(0);
  w[0] = Math.log((mean + 1e-3) / (1 - mean + 1e-3));
  for (let step = 0; step < ODDS.steps; step++) {
    const g = Array(k).fill(0), H = Array.from({ length: k }, () => Array(k).fill(0));
    for (let i = 0; i < X.length; i++) { const x = X[i], p = sigmoid(dot(w, x)), r = p * (1 - p); for (let a = 0; a < k; a++) { g[a] += (y[i] - p) * x[a]; for (let b = 0; b <= a; b++) H[a][b] += r * x[a] * x[b]; } }
    for (let a = 0; a < k; a++) { for (let b = 0; b < a; b++) H[b][a] = H[a][b]; if (a) { g[a] -= ridge * w[a]; H[a][a] += ridge; } }
    const d = solve(H, g); if (!d) return w;
    let big = 0; d.forEach((v, a) => { w[a] += v; big = Math.max(big, Math.abs(v)); });
    if (big < 1e-9) break;
  }
  return w;
}
function bootstrapSE(comps, valueTerms, odds) {
  const rand = mulberry32(ODDS.seed), pick = (list) => list.map(() => list[Math.floor(rand() * list.length)]);
  const vb = { b: [], chains: [] }, w = odds.w.map(() => []);
  for (let i = 0; i < ODDS.boots; i++) {
    const f = R.fitValue(pick(comps), valueTerms);
    if (f) { vb.b.push(f.beta[1]); vb.chains.push(f.beta[2] || 0); }
    const s = pick(odds.peers), wi = fitLogistic(s.map((q) => rowOf(q.f, odds.terms)), s.map((q) => q.y));
    wi.forEach((v, j) => w[j].push(v));
  }
  const sd = (list) => { const m = list.reduce((s, v) => s + v, 0) / Math.max(1, list.length); return Math.sqrt(list.reduce((s, v) => s + (v - m) ** 2, 0) / Math.max(1, list.length - 1)); };
  return { boots: ODDS.boots, seed: ODDS.seed, value: { b: sd(vb.b), chains: sd(vb.chains) }, odds: w.map(sd) };
}
const sigmoid = (z) => 1 / (1 + Math.exp(-z));
function mulberry32(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
Object.assign(R, { oddsModel, bootstrapSE, ODDS });
})(globalThis);
