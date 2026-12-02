/* 1 · Value: OLS on log cap/TVL, terms kept only if the median miss falls left-out
   AND the walk-forward miss does not worsen (the two walk splits coincide, so one
   walk column is shown). Implied = launch value x token odds.
   No protocol is priced by its name: only TVL, chains, age, growth, category.
   v3: model UNCHANGED from v2 (OLS [size, chains] n=85). The offline re-test
   (test/HERMES-RETTEST-REPORT.md) proved every Hermes candidate worse or
   unchanged: train n=128, growth-rank, Theil-Sen/ensemble, fold-internal
   category effects. Only the version string changed. */
(function (root) {
const CONFIG = { version: 'v3-ols-1', shrink: 24, growthCap: 0.4, receiptBand: 0.015, olderDays: 900, tokenKin: 0.25, pointsWindow: 365 };
const VTERM_ORDER = ['size', 'sector', 'category', 'growth', 'chains', 'age', 'placebo'];
const VTERM_LABEL = { size: 'Size curve, ln TVL', sector: '+ Sector, shrunk', category: '+ Category, shrunk', growth: '+ 7-day growth', chains: '+ Chain count', age: '+ Years running', placebo: '+ Placebo (next row growth)' };
const SECTORS = {
  Vaults: 'Risk Curators|Onchain Capital Allocator|Yield|Yield Aggregator|Liquidity Manager|Leveraged Farming|Farm|Indexes|Options Vault',
  Dollars: 'Basis Trading|CDP|CDP Manager|Stablecoin Wrapper|Dual-Token Stablecoin|CeDeFi', RWA: 'RWA|RWA Lending',
  Trading: 'Dexs|Derivatives|Options|Prediction Market|Interest Rate Derivatives|OTC Marketplace|NFT Marketplace|Launchpad',
  Lending: 'Lending|Uncollateralized Lending|Collateral Markets|Collateral Management' };
const sectorOf = (c) => Object.keys(SECTORS).find((s) => SECTORS[s].split('|').includes(c)) || 'Network';
const HOUSE_CATS = ['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX'];
const EXCHANGE_HOUSE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)/;
const VERSIONED_S = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
function houseRule(p) {
  const at = HOUSE_CATS.indexOf(p.category);
  if (at >= 0) return at < 2 ? 'Bridge' : at < 5 ? 'Liquid staking' : 'Exchange custody';
  if (EXCHANGE_HOUSE.test(p.name)) return 'Exchange custody';
  if (VERSIONED_S.test(p.name)) return 'Versioned listing';
  return WRAPPED_WORD.test(p.name) ? 'Wrapped or staked' : null;
}
const tokenStatus = (p) => p.mcap_usd > 0 ? 'trades' : (p.gecko_id || p.symbol) ? 'on-record' : 'none';
const stem = (n) => n.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)[0] || n;
const chainNamed = (p) => p.chains.some((c) => stem(c) === stem(p.name));
const ageDays = (asOf, listedAt) => listedAt ? Math.max(0, Math.round((Date.parse(asOf) - Date.parse(listedAt)) / 864e5)) : null;
const excessGrowth = (g, m) => g == null ? 0 : clamp((1 + clamp(g, -60, 120) / 100) / (1 + m / 100) - 1, -CONFIG.growthCap, CONFIG.growthCap);
// --- maths ---
const log10 = (x) => Math.log(x) / Math.LN10;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const median = (v) => quantile(v, 0.5);
function quantile(values, k) {
  if (!values.length) return 0;
  const s = Float64Array.from(values).sort(), at = (s.length - 1) * k, lo = Math.floor(at);
  return s[lo] + (s[Math.ceil(at)] - s[lo]) * (at - lo);
}
function solve(A, b) {
  const n = A.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; if (Math.abs(M[p][c]) < 1e-12) return null; [M[c], M[p]] = [M[p], M[c]]; for (let r = 0; r < n; r++) { if (r === c) continue; const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; } }
  return M.map((r, i) => r[n] / r[i]);
}
function ols(X, y) {
  const p = X[0].length, XtX = Array.from({ length: p }, () => new Array(p).fill(0)), XtY = new Array(p).fill(0);
  for (let i = 0; i < X.length; i++) for (let a = 0; a < p; a++) { XtY[a] += X[i][a] * y[i]; for (let b = 0; b < p; b++) XtX[a][b] += X[i][a] * X[i][b]; }
  return solve(XtX, XtY);
}
function usd(x) {
  const a = Math.abs(x), sign = x < 0 ? '\u2212' : '';
  if (a >= 1e9) return `${sign}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(a >= 1e8 ? 0 : 1)}M`;
  if (a >= 1e5) return `${sign}$${Math.round(a / 1e3)}k`;
  if (a >= 100) return `${sign}$${String(Math.round(a)).replace(/\B(?=(\d{3})+$)/g, ',')}`;
  return a > 0 && a < 0.01 ? 'under $0.01' : `${sign}$${a.toFixed(2)}`;
}
const signed = (pct) => `${pct < 0 ? '\u2212' : '+'}${Math.abs(pct).toFixed(1)}%`;
function digest(strings) {
  let h = 2166136261;
  for (const ch of strings.join('\n')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h.toString(16);
}
// --- value model: one comp per traded token; listings sharing a ticker and stem are one family, TVL summed ---
function buildComps(snapshot, marketWeek) {
  const tickers = snapshot.protocols.filter((p) => tokenStatus(p) === 'on-record' && p.symbol);
  const family = (s, t) => t === s || (Math.min(t.length, s.length) > 3 && (t.startsWith(s) || s.startsWith(t)));
  return snapshot.protocols.filter((p) => tokenStatus(p) === 'trades').map((p) => {
    let tvl = p.tvl_usd;
    for (const q of tickers) if (q.symbol === p.symbol && family(stem(p.name), stem(q.name))) tvl += q.tvl_usd;
    const skip = houseRule(p) ? 'house rule: bridge, staking, exchange or wrapped' : chainNamed(p) ? 'named after its chain' : Math.abs(p.mcap_usd / tvl - 1) < CONFIG.receiptBand ? 'receipt token: cap equals TVL' : null;
    return { slug: p.slug, name: p.name, category: p.category, sector: sectorOf(p.category), chains: p.chains, tvl, mcap: p.mcap_usd, skip, age: ageDays(snapshot.as_of, p.listed_at), listed_at: p.listed_at, change_7d: p.change_7d, y: Math.log(p.mcap_usd / tvl) };
  }).map((c, i, list) => ({ ...c, placebo: (list[(i + 1) % list.length].change_7d == null ? 0 : list[(i + 1) % list.length].change_7d) }));
}
const vFeat = (t) => ({ size: Math.log(Math.max(1, t.tvl) / 1e8), growth: clamp(t.change_7d == null ? 0 : t.change_7d, -60, 120) / 100, age: Math.log2(Math.max(t.age == null ? 365 : t.age, 30) / 365), chains: Math.log(1 + Math.max(1, t.chains.length)), placebo: clamp(t.placebo == null ? 0 : t.placebo, -60, 120) / 100 });
function fitValue(train, terms) {
  const keyOf = (t) => terms.has('category') ? (t.category ?? 'Uncategorised') : sectorOf(t.category);
  const base = (t) => { const f = vFeat(t), r = [1]; if (terms.has('size')) r.push(f.size); if (terms.has('growth')) r.push(f.growth); if (terms.has('age')) r.push(f.age); if (terms.has('chains')) r.push(f.chains); if (terms.has('placebo')) r.push(f.placebo); return r; };
  const beta = ols(train.map(base), train.map((t) => t.y));
  if (!beta) return null;
  const fit = { terms, beta, sec: new Map(), cat: new Map() };
  if (terms.has('sector') || terms.has('category')) {
    const groups = {};
    for (const t of train) { const k = keyOf(t), r = t.y - dot(base(t), beta); (groups[k] = groups[k] || []).push(r); }
    for (const k in groups) { const n = groups[k].length; (terms.has('category') ? fit.cat : fit.sec).set(k, n * median(groups[k]) / (n + CONFIG.shrink)); }
  }
  return fit;
}
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
function predValue(fit, t) {
  const f = vFeat(t), r = [1];
  if (fit.terms.has('size')) r.push(f.size);
  if (fit.terms.has('growth')) r.push(f.growth);
  if (fit.terms.has('age')) r.push(f.age);
  if (fit.terms.has('chains')) r.push(f.chains);
  if (fit.terms.has('placebo')) r.push(f.placebo);
  return dot(r, fit.beta) + (fit.sec.get(sectorOf(t.category)) || 0) + (fit.cat.get(t.category ?? 'Uncategorised') || 0);
}
const missOf = (fit, test) => Math.exp(median(test.map((t) => Math.abs(predValue(fit, t) - t.y))));
const byListed = (a, b) => ((a.listed_at || '') < (b.listed_at || '') ? -1 : (a.listed_at || '') > (b.listed_at || '') ? 1 : (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
function looValue(train, terms) {
  const errs = [];
  for (let i = 0; i < train.length; i++) { const f = fitValue(train.filter((_, j) => j !== i), terms); if (f) errs.push(Math.abs(predValue(f, train[i]) - train[i].y)); }
  return errs.length ? Math.exp(median(errs)) : null;
}
function wfValue(train, terms, split) {
  const d = train.filter((t) => t.listed_at !== null).sort(byListed);
  let older, newer;
  if (split === 'half') { const h = Math.floor(d.length / 2); older = d.slice(0, h); newer = d.slice(h); }
  else { older = d.filter((t) => t.age >= CONFIG.olderDays); newer = d.filter((t) => t.age < CONFIG.olderDays); }
  if (!older.length || !newer.length) return null;
  const f = fitValue(older, terms);
  return f ? missOf(f, newer) : null;
}
function valueLadder(comps) {
  const kept = new Set(); let pL = Infinity, pH = Infinity, p9 = Infinity;
  const empty = new Set();
  const rows = [{ name: 'One flat cap/TVL multiple', loo: looValue(comps, empty), wf50: wfValue(comps, empty, 'half'), wf900: wfValue(comps, empty, '900'), kept: false, base: true }];
  for (const term of VTERM_ORDER) {
    const trial = new Set(kept); trial.add(term);
    const loo = looValue(comps, trial), wf50 = wfValue(comps, trial, 'half'), wf900 = wfValue(comps, trial, '900');
    const keep = loo != null && wf50 != null && wf900 != null && loo < pL && wf50 <= pH && wf900 <= p9 && term !== 'placebo';
    rows.push({ name: VTERM_LABEL[term], loo, wf50, wf900, kept: keep });
    if (keep) { kept.add(term); pL = loo; pH = wf50; p9 = wf900; }
  }
  const fit = fitValue(comps, kept);
  const errs = comps.map((c, i) => { const f = fitValue(comps.filter((_, j) => j !== i), kept); return f ? c.y - predValue(f, c) : 0; });
  const older = comps.filter((c) => !c.age || c.age >= CONFIG.olderDays);
  const olderFit = fitValue(older, kept);
  const laterErrs = comps.filter((c) => c.age && c.age < CONFIG.olderDays).map((c) => olderFit ? c.y - predValue(olderFit, c) : 0);
  const olderErrs = older.map((c, i) => { const f = fitValue(older.filter((_, j) => j !== i), kept); return f ? c.y - predValue(f, c) : 0; });
  return { rows, terms: kept, fit, errs, laterErrs, olderErrs, older: older.length, newer: comps.length - older.length };
}
function rangeHonesty(tests) {
  const { errs, laterErrs, olderErrs } = tests;
  const share = (list, poolOf, lo, hi) => list.filter((e, i) => { const p = poolOf(i); return e >= quantile(p, lo) && e <= quantile(p, hi); }).length / Math.max(1, list.length);
  const others = (i) => errs.filter((_, j) => j !== i);
  return { each50: share(errs, others, 0.25, 0.75), each80: share(errs, others, 0.1, 0.9), later50: share(laterErrs, () => olderErrs, 0.25, 0.75), later80: share(laterErrs, () => olderErrs, 0.1, 0.9),
    q: [0.1, 0.25, 0.75, 0.9].map((k) => Math.exp(quantile(errs, k))), n: errs.length, newer: laterErrs.length };
}
const nearestComps = (row, comps, n) => comps.filter((c) => c.sector === row.sector).sort((a, b) => Math.abs(Math.log(a.tvl) - Math.log(row.tvl)) - Math.abs(Math.log(b.tvl) - Math.log(row.tvl))).slice(0, n);
// --- kinship: a launch is its own only when no token, chain or listed family shares it ---
function kinshipOf(p, ctx, fit) {
  const half = Math.pow(2, (1 + fit.beta[1]) - 1), token = ctx.stems[stem(p.name)];
  if (token) return { kind: 'token', factor: CONFIG.tokenKin, why: `its stem carries ${token}`, from: 'rule x0.25' };
  if (chainNamed(p)) return { kind: 'chain', factor: half * ctx.chainOpen, why: 'named after its chain', from: `rule: ${ctx.chainTally} such records carry no token` };
  if (!ctx.watched.has(p.slug) && p.tvl_usd >= ctx.floor) return { kind: 'shared', factor: half, why: 'off the list above the floor', from: 'rule: half a two-listing family' };
  return { kind: 'own', factor: 1, why: 'its own launch', from: 'no kin on record' };
}
function launchValue(p, fit, ctx) {
  const t = { tvl: p.tvl_usd, chains: p.chains, change_7d: p.change_7d, age: ageDays(ctx.asOf, p.listed_at), category: p.category };
  const mult = Math.exp(predValue(fit, t)), kin = kinshipOf(p, ctx, fit);
  return { launch: mult * p.tvl_usd * kin.factor, mult, kin: kin.kind, kinWhy: kin.why, kinFrom: kin.from, sector: sectorOf(p.category), age: t.age, excess: excessGrowth(p.change_7d, ctx.marketWeek) };
}
const impliedValue = (launch, chance) => Math.max(1, Math.round(launch * chance));
function ledgerOf(rows, tokens, onRecord, aside) {
  const ruled = ['Bridge', 'Liquid staking', 'Exchange custody', 'Versioned listing', 'Wrapped or staked', 'Kin of a token'];
  return [['Ranked', rows.length], ['Token trades', tokens.length], ['Token on record', onRecord], ...ruled.map((g) => [g, aside.filter((a) => a.reason === g).length])];
}
function checkBoard(rows, board) {
  const matches = (r, [slug, rank, dollars, sig]) => r && r.slug === slug && r.rank === rank && r.value === dollars && digest(root.Radar.stepStrings(r.plan)) === sig;
  const same = board.filter((b, i) => matches(rows[i], b)).length, ranked = rows.every((r, i) => r.rank === i + 1 && (!i || r.value <= rows[i - 1].value));
  const total = rows.reduce((s, r) => s + r.value, 0), boardTotal = board.reduce((s, b) => s + b[2], 0);
  return { same, of: board.length, ranked, total, boardTotal, ok: same === board.length && same === rows.length && ranked && total === boardTotal };
}
function buildRadar(snapshot) {
  const { protocols } = snapshot, watched = new Set(snapshot.watchlist), stems = {};
  for (const p of protocols) if (tokenStatus(p) !== 'none') stems[stem(p.name)] = p.symbol || p.gecko_id;
  const marketWeek = median(protocols.filter((p) => p.change_7d != null).map((p) => p.change_7d));
  const tokens = buildComps(snapshot, marketWeek), comps = tokens.filter((c) => !c.skip), tests = valueLadder(comps), fit = tests.fit, ranges = rangeHonesty(tests);
  const odds = root.Radar.oddsModel(snapshot, marketWeek), se = root.Radar.bootstrapSE(comps, tests.terms, odds);
  const named = protocols.filter((p) => chainNamed(p) && !houseRule(p)), open = named.filter((p) => tokenStatus(p) === 'none').length;
  const ctx = { asOf: snapshot.as_of, floor: snapshot.floor_usd, marketWeek, stems, watched, n: comps.length, chainOpen: open / Math.max(1, named.length), chainTally: `${open} of ${named.length}` };
  const rows = [], aside = [];
  for (const p of protocols) {
    const listed = watched.has(p.slug);
    if (tokenStatus(p) !== 'none' && !listed) continue;
    const reason = listed ? null : houseRule(p) || (stems[stem(p.name)] ? 'Kin of a token' : null);
    if (reason) { aside.push({ name: p.name, category: p.category, tvl: p.tvl_usd, reason }); continue; }
    const v = launchValue(p, fit, ctx), chance = odds.launchOdds(p), value = impliedValue(v.launch, chance), [q10, q25, q75, q90] = ranges.q;
    rows.push({ ...v, chance, value, slug: p.slug, name: p.name, category: p.category || 'Uncategorised', chains: p.chains, tvl: p.tvl_usd, change7d: p.change_7d,
      tier: listed ? 'watchlist' : v.kin === 'shared' ? 'shared' : 'early', low: Math.round(value * q25), high: Math.round(value * q75), low80: Math.round(value * q10), high80: Math.round(value * q90) });
  }
  rows.sort((a, b) => b.value - a.value || (a.slug < b.slug ? -1 : 1)).forEach((r, i) => { r.rank = i + 1; });
  aside.sort((a, b) => b.tvl - a.tvl);
  const onRecord = protocols.filter((p) => tokenStatus(p) === 'on-record').length;
  return { asOf: snapshot.as_of, marketWeek, fit, tests, ranges, odds, se, tokens, comps, rows, aside, ledger: ledgerOf(rows, tokens, onRecord, aside), counts: { protocols: protocols.length, watchlist: snapshot.watchlist.length } };
}
root.Radar = Object.assign(root.Radar || {}, { CONFIG, buildRadar, checkBoard, fitValue, predValue, nearestComps, ageDays, excessGrowth, sectorOf, tokenStatus, houseRule, digest, usd, signed, clamp, median, quantile, solve, dot, vFeat, stem });
})(globalThis);
