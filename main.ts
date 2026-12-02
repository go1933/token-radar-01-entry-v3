// Token Radar v3 · main.ts
// snapshot in -> the model prices it -> the plans cost it -> the gate's own rules are checked -> files out.
// dashboard/1-model.js (launch value, valueLadder), 2-odds.js (launch odds, oddsLadder, bootstrapSE)
// and 3-plans.js (farm plans) do the work; the page loads the same files on the same bytes and
// checkBoard() compares every row with board.json.
//
//   node main.ts [--input <dir or snapshot.json>] [--output <dir>] [--no-dossier]
//   MAKEFUN_INPUT_DIR and MAKEFUN_OUTPUT_DIR stand in for the flags; defaults /input and /output
//
// v3 vs v2: the model is UNCHANGED (OLS [size, chains] n=85 — every Hermes
// candidate failed the offline re-test: n=128, growth-rank, Theil-Sen/ensemble,
// fold-internal category effects). What changed is the presentation: evidence
// ladders + 758 ledger on the cover, "How the figure is made" + net waterfall +
// sensitivity matrix + benchmarks in the detail, a farm planner, and a
// "What changed vs v2" panel. Implied total is reported as an ALARM (Pareto
// rule), not a veto: it is printed at every build with top-1 and the median.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const load = createRequire(import.meta.url);
load('./dashboard/1-model.js');
load('./dashboard/2-odds.js');
load('./dashboard/3-plans.js');
const model = (globalThis as any).Radar;

type Snapshot = { as_of: string; source: string; floor_usd: number; watchlist: string[]; protocols: Array<{ slug: string }> };
type Row = {
  rank: number; slug: string; name: string;
  implied_value_usd: number; implied_low_usd: number; implied_high_usd: number;
  launch_value_usd: number; launch_odds: number;
  tier: string; sector: string; kinship: string;
  verdict: string; ticket_usd: number; net_usd: number; hours: number;
  farm_steps: string[];
};

function option(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
function locations() {
  const given = option('--input') ?? process.env.MAKEFUN_INPUT_DIR ?? '/input';
  return {
    snapshot: given.endsWith('.json') ? given : path.join(given, 'snapshot.json'),
    output: option('--output') ?? process.env.MAKEFUN_OUTPUT_DIR ?? '/output',
    dossier: !process.argv.includes('--no-dossier'),
  };
}
function readSnapshot(file: string): Snapshot {
  const s = JSON.parse(fs.readFileSync(file, 'utf8'));
  const shaped = typeof s.as_of === 'string' && Array.isArray(s.protocols) && Array.isArray(s.watchlist);
  if (!shaped) fail(2, `${file} is not a snapshot: it needs as_of, protocols and watchlist`);
  return s;
}
function toRow(r: any): Row {
  const { plan } = r;
  const cents = (x: number) => Math.round(x * 100) / 100;
  return {
    rank: r.rank, slug: r.slug, name: r.name,
    implied_value_usd: r.value, implied_low_usd: r.low, implied_high_usd: r.high,
    launch_value_usd: Math.round(r.launch), launch_odds: Math.round(r.chance * 1e4) / 1e4,
    tier: r.tier, sector: r.sector, kinship: r.kin,
    verdict: plan.verdict, ticket_usd: plan.capital, net_usd: cents(plan.net), hours: cents(plan.minutes / 60),
    farm_steps: model.stepStrings(plan),
  };
}
function gateProblems(snap: Snapshot, rows: Row[]): string[] {
  const problems: string[] = [];
  const known = new Set(snap.protocols.map((p) => p.slug));
  const slugs = new Set(rows.map((r) => r.slug));
  if (rows.length < 100 || rows.length > 4000) problems.push(`${rows.length} rows; the gate takes 100 to 4,000`);
  if (slugs.size !== rows.length) problems.push('a slug is on the board twice');
  const uncovered = snap.watchlist.filter((w) => !slugs.has(w));
  if (uncovered.length) problems.push(`watchlist not covered: ${uncovered.slice(0, 5).join(', ')}`);
  rows.forEach((r, i) => {
    const where = `${r.slug} (place ${i + 1})`;
    if (!known.has(r.slug)) problems.push(`${where}: not a snapshot protocol`);
    if (r.rank !== i + 1) problems.push(`${where}: rank ${r.rank}`);
    const v = r.implied_value_usd;
    if (!Number.isSafeInteger(v) || v < 1 || v > 1e14) problems.push(`${where}: implied value ${v}`);
    if (i > 0 && v > rows[i - 1]!.implied_value_usd) problems.push(`${where}: value rises down the board`);
    if (!(r.launch_odds > 0 && r.launch_odds < 1) || !(r.launch_value_usd > 0)) problems.push(`${where}: launch value ${r.launch_value_usd}, odds ${r.launch_odds}`);
    const n = r.farm_steps.length;
    if (n < 3 || n > 12) problems.push(`${where}: ${n} farm steps`);
    for (const step of r.farm_steps) {
      const len = step.trim().length;
      if (len < 20 || len > 600) problems.push(`${where}: a ${len}-character farm step`);
    }
  });
  if (rows.length > 1 && new Set(rows.map((r) => r.implied_value_usd)).size === 1) problems.push('every implied value is the same');
  return problems;
}
function mirror(from: string, to: string): string[] {
  if (!fs.existsSync(from)) return [];
  fs.mkdirSync(to, { recursive: true });
  const names = fs.readdirSync(from).sort().filter((n) => !n.startsWith('.') && fs.statSync(path.join(from, n)).isFile());
  for (const n of names) fs.copyFileSync(path.join(from, n), path.join(to, n));
  return names;
}
function writeAll(out: string, snap: Snapshot, rows: Row[], withDossier: boolean): string[] {
  fs.mkdirSync(out, { recursive: true });
  const board = { as_of: snap.as_of, source: snap.source, model: model.CONFIG.version, rows };
  fs.writeFileSync(path.join(out, 'board.json'), JSON.stringify(board) + '\n');
  const pageData = {
    snapshot: { as_of: snap.as_of, source: snap.source, floor_usd: snap.floor_usd, watchlist: snap.watchlist, protocols: snap.protocols },
    board: rows.map((r) => [r.slug, r.rank, r.implied_value_usd, model.digest(r.farm_steps)]),
  };
  fs.writeFileSync(path.join(out, 'data.js'), `window.RADAR_INPUT=${JSON.stringify(pageData)};\n`);
  mirror(path.join(ROOT, 'dashboard'), path.join(out, 'dashboard'));
  const shots = mirror(path.join(ROOT, 'screenshots'), path.join(out, 'screenshots'));
  if (withDossier && shots.length < 3) fail(1, `screenshots/ holds ${shots.length} images; the gate wants 3 (board, detail, filtered)`);
  if (withDossier) {
    const dossier = buildDossier(out, { text_max_bytes: 65_536, screenshots: { max: 4, max_bytes: 524_288 }, dashboard: { max_files: 400, max_bytes: 4_194_304 } });
    fs.writeFileSync(path.join(out, 'dossier.json'), dossier);
  }
  return shots;
}
function report(snap: Snapshot, radar: any, rows: Row[]): string {
  const { tests, ranges, odds, se } = radar;
  const count = (v: string) => rows.filter((r) => r.verdict === v).length;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const fmt = (x: number | null | undefined) => (x == null || !Number.isFinite(x) ? 'n/a' : `x${x.toFixed(2)}`);
  const sorted = rows.map((r) => r.implied_value_usd).sort((a, b) => a - b);
  const medianImplied = Math.round((sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2);
  const lines = [
    `token radar: ${snap.protocols.length} protocols, ${rows.length} ranked (${snap.watchlist.length} watchlist), ${radar.comps.length} comps, ${radar.aside.length} set aside`,
    `ledger: ${radar.ledger.map((g: [string, number]) => `${g[1]} ${g[0].toLowerCase()}`).join(' + ')}`,
    `valueLadder (median miss, left-out | older half -> newer | 900d -> newer):`,
    ...tests.rows.map((t: any) => `  ${t.name.padEnd(28)} ${fmt(t.loo)} | ${fmt(t.wf50)} | ${fmt(t.wf900)}  ${t.base ? 'base' : t.kept ? 'kept' : 'not kept'}`),
    `oddsLadder (Brier, ten-fold | older 2/3 -> newer 1/3), ${odds.tokens} of ${odds.n} peers carry a token; called right ${pct(odds.called)}:`,
    ...odds.ladder.map((t: any) => `  ${t.name.padEnd(32)} ${t.ten.toFixed(4)} | ${t.walk.toFixed(4)}  ${t.base ? 'base' : t.kept ? 'kept' : 'not kept'}`),
    `rangeHonesty: 50% range holds ${pct(ranges.each50)} left out, ${pct(ranges.later50)} newer; 80% range ${pct(ranges.each80)} and ${pct(ranges.later80)}`,
    `bootstrapSE (${se.boots} refits, seed ${se.seed}): size slope ${radar.fit.beta[1].toFixed(3)} ± ${se.value.b.toFixed(3)}; chains slope ${(radar.fit.beta[2] || 0).toFixed(3)} ± ${se.value.chains.toFixed(3)}`,
    `board total $${rows.reduce((s, r) => s + r.implied_value_usd, 0).toLocaleString('en-US')} implied, $${rows.reduce((s, r) => s + r.launch_value_usd, 0).toLocaleString('en-US')} launch`,
    `implied alarm (Pareto rule, NOT a veto): total $${rows.reduce((s, r) => s + r.implied_value_usd, 0).toLocaleString('en-US')} · top-1 ${rows[0].name} $${rows[0].implied_value_usd.toLocaleString('en-US')} · median $${medianImplied.toLocaleString('en-US')} · v2 was $723,051,683 / $19,787,963 / $2,841,597`,
    `at the suggested tickets: ${count('FARM')} FARM, ${count('THIN')} THIN, ${count('SKIP')} SKIP`,
    ...rows.slice(0, 15).map((r) => `${String(r.rank).padStart(3)}  ${r.name}  $${r.launch_value_usd} x ${r.launch_odds} = $${r.implied_value_usd}  ${r.kinship}  ${r.verdict}`),
  ];
  return lines.join('\n') + '\n';
}
function fail(code: number, why: string): never {
  process.stderr.write(`token radar: ${why}\n`);
  process.exit(code);
}
const where = locations();
const snap = readSnapshot(where.snapshot);
const radar = model.buildRadar(snap);
model.addPlans(radar.rows);
const rows: Row[] = radar.rows.map(toRow);
const problems = gateProblems(snap, rows);
if (problems.length) fail(1, `the board would fail the gate: ${problems.slice(0, 3).join('; ')}`);
writeAll(where.output, snap, rows, where.dossier);
process.stdout.write(report(snap, radar, rows));
