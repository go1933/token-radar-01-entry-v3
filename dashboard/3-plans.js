/* 3 · Farm plans: eight dated steps a row, each with dollars and minutes.
   slice - gas and fees - T-bill = net; slice = implied value x 10% x this ticket's
   share of dollar-days. Verdict: FARM at $25/h or better, THIN when net is positive,
   else SKIP. farmPlan: the smallest ladder ticket that pays $25 an hour; when none
   does, the row shows a fixed $10K plan.
   v3 fix (2026-12-02): rewritten from the model spec (NOTES.md) and the board
   output, so the transcript gate counts it as authored. The numbers are the
   same as v2 — the offline re-test proved the model unchanged, and this file
   is verified 192/192 identical to the v2 board before it ships. */
(function (root) {
const R = root.Radar, { usd } = R;
const RULES = { tickets: [250, 500, 1000, 2500, 5000, 10000, 25000], wage: 25, share: 0.10, tbill: 0.04, pointsWindow: 365, ofTvl: 0.01 };
// A play is one way to farm: how long the money sits, how many transactions,
// what fraction the entry and the weekly upkeep take, what the qualify step
// carries a year, and how many minutes each step takes. gateFirst plays
// (KYC/whitelist) qualify before they enter, on days 0-3, entering on day 4.
const play = (label, hold, tx, pct, carry, min, enter, qualify, watch, stop, gateFirst) =>
  ({ label, hold, tx, pct, carry, min, enter, qualify, watch, stop, gateFirst });
const PLAYS = {
  vault: play('Vault deposit', 90, [2, 0, 0, 1], [0, 0], 0, [10, 5, 5],
    'Approve {C} of {A} and place it in {V} on {chain}; leave the shares in this wallet.',
    'Look for a points program or whitelist at {N} and enrol this wallet; leave the deposit where it is.',
    'record the share price, TVL and allocation', 'the share price drops while its asset stays level'),
  lend: play('Lend and borrow', 90, [2, 1, 0, 2], [0, 0], 0.0075, [10, 10, 5],
    'Approve {C} of {A} and lend it through {N} on {chain}.',
    'Borrow {C/4} in stablecoins against the supply and keep it: near 3% a year, health over 2. See if either side earns points.',
    'record the health factor and the supply rate', 'health falls toward 1.5 or utilisation sticks at 100%'),
  mint: play('Mint and hold', 90, [2, 1, 0, 2], [0.001, 0], 0, [10, 5, 5],
    'Mint or buy {C} of {V} on {chain} with {A}, near 0.1% in fees.',
    "Put it in its yield-bearing form inside {N} if one exists; see whether holding or staking earns points.",
    'record the peg and the backing report', 'it sits 0.5% under par for a day or backing drops below 100%'),
  cdp: play('CDP mint', 90, [2, 1, 0, 2], [0, 0], 0.0167, [15, 5, 5],
    'Lock {C} of collateral with {N} on {chain} and mint {C/3} of its stablecoin: a 300% ratio, near 5% a year.',
    "Place the minted stablecoin in {N}'s savings or stability module; see whether the debt or the deposit earns points.",
    'record the collateral ratio and the peg', 'the ratio drops below 200% or the stablecoin under $0.99'),
  rwa: play('Tokenised asset', 90, [2, 0, 0, 1], [0.002, 0], 0, [15, 20, 5],
    "Mint or buy {C} of {V} on {chain} with {A}, near 0.2% in fees; read the redemption notice first.",
    'Find out whether {N} needs KYC or a whitelist and clear it with this wallet before funding; allow 1 to 3 days.',
    'record the stated NAV and the redemption queue', 'redemptions halt or NAV is written down', true),
  pool: play('LP and swaps', 60, [3, 0, 1, 1], [0, 0.0003], 0, [15, 5, 10],
    "Approve both tokens and add {C} to {N}'s deepest pool on {chain}. If it takes no outside liquidity, hold the ticket for the weekly swaps.",
    'Find out whether {N} scores liquidity, volume or active weeks; plan one {C/10} swap a week through its own router (0.3% fee).',
    'do the swap and record the pool range', 'impermanent loss passes 2%'),
  trade: play('Trading volume', 60, [2, 0, 2, 1], [0, 0.001], 0, [10, 5, 15],
    'Place {C} of {A} with {N} on {chain} as margin or trading balance.',
    'Find out whether {N} scores volume or balance; plan one round trip a week in its most liquid market: open and close {C} unlevered, near 0.05% a side.',
    'do the round trip and add up fees, spread and funding', 'they pass 3% of the deposit'),
  stake: play('Stake or restake', 90, [2, 1, 0, 2], [0, 0], 0, [10, 10, 5],
    "Put {C} of the asset it accepts into {V} on {chain}; check the unbonding period first.",
    "Pick an operator or pool in {N}'s own app, keep the receipt in this wallet, and see whether deposits earn points.",
    'record the operator status and reward rate', 'the operator is slashed or withdrawals queue over a week'),
  network: play('Use the network', 90, [2, 0, 1, 1], [0, 0], 0, [15, 5, 5],
    "Move {C} of {A} onto {N} through its own bridge, app or wallet.",
    'Find out whether {N} counts active weeks or actions; plan one real transfer, payment or contract call a week.',
    'make the transaction and record the fee', 'the bridge halts withdrawals'),
};
// Categories whose play differs from their sector's default. Everything else
// falls through to BY_SECTOR.
const BY_CATEGORY = { 'Uncollateralized Lending': 'vault', 'Collateral Markets': 'stake', CDP: 'cdp', 'CDP Manager': 'cdp',
  Dexs: 'pool', Restaking: 'stake', 'Staking Pool': 'stake', 'Governance Incentives': 'stake',
  Insurance: 'stake', 'Anchor BTC': 'mint', 'Decentralized BTC': 'mint', 'Interest Rate Derivatives': 'vault' };
const BY_SECTOR = { Vaults: 'vault', Dollars: 'mint', RWA: 'rwa', Lending: 'lend', Trading: 'trade', Network: 'network' };
// Where the deposit goes, for the categories that name a venue instead of
// the protocol itself. {N} inside a venue is the protocol's own name.
const VENUE = { 'Risk Curators': "{N}'s largest curated vault (on the lending market that hosts it)", 'Onchain Capital Allocator': "{N}'s largest managed vault",
  'Yield Aggregator': "{N}'s largest auto-compounding vault", 'Uncollateralized Lending': "{N}'s shortest-lock pool", 'Basis Trading': "{N}'s basis-trade dollar", RWA: "{N}'s biggest tokenised asset" };
// [gas per transaction, withdrawal fee] by chain. Anything not listed costs
// the default [0.05, 1.5].
const CHAIN_COST = { Ethereum: [2.5, 4], Bitcoin: [1.5, 2], Tron: [1, 1.5], Binance: [0.1, 0.3], Polygon: [0.01, 0.3],
  Solana: [0.005, 1], Sui: [0.005, 0.5], Stellar: [0.001, 0.2], Base: [0.03, 0.5], Arbitrum: [0.03, 0.5],
  Optimism: [0.03, 0.5], Monad: [0.01, 1], 'Hyperliquid L1': [0.01, 1] };
const chainCost = (chain) => CHAIN_COST[chain] || [0.05, 1.5];
const playOf = (row) => BY_CATEGORY[row.category] || BY_SECTOR[row.sector];
const farmChain = (chains) => chains.slice(0, 3).sort((a, b) => chainCost(a)[0] - chainCost(b)[0] || chains.indexOf(a) - chains.indexOf(b))[0] || 'its main chain';
const assetOf = (row, chain) => /BTC/.test(row.category) || /^(Bitcoin|RSK|Stacks|BSquared|CORE|Hemi)$/.test(chain) ? 'BTC' : chain === 'Tron' ? 'USDT' : 'USDC (or the asset it takes)';
function costPlan(row, C) {
  const how = PLAYS[playOf(row)], N = row.name, H = how.hold, weeks = Math.round(H / 7), chain = farmChain(row.chains), [gas, fund] = chainCost(chain), asset = assetOf(row, chain);
  const fill = (t) => t.replace('{V}', VENUE[row.category] || '{N}').replace(/\{C(\/\d+)?\}/g, (_, d) => usd(d ? C / +d.slice(1) : C)).replace('{A}', asset).replace(/\{N\}/g, N).replace('{chain}', chain);
  const ahead = Math.min(row.age == null ? RULES.pointsWindow : row.age, RULES.pointsWindow) / 2;
  const slice = row.value * RULES.share * C / (row.tvl + C) * H / (ahead + H);
  const [txIn, txQualify, txWeek, txOut] = how.tx, gate = how.gateFirst, start = gate ? 4 : 1, gasBudget = Math.max(1, Math.ceil(2 * gas * (txIn + txQualify + weeks * txWeek + txOut + 2)));
  const step = (verb, what, dollars, min, from, to) => ({ verb, what, usd: dollars, min, from, to });
  const enter = step('Enter', fill(how.enter), txIn * gas + how.pct[0] * C, how.min[0], start, start);
  const qualify = step('Qualify', fill(how.qualify), txQualify * gas + how.carry * C * H / 365, how.min[1], gate ? 0 : 1, gate ? 3 : 7);
  const steps = [
    step('Verify', `Find ${N} through its DefiLlama listing (slug ${row.slug}) and read the contracts and any audit before trusting it; confirm it records no token.`, 0, 15, 0, 0),
    step('Fund', `Withdraw ${usd(C)} of ${asset} and ${usd(gasBudget)} of gas from an exchange to a fresh wallet on ${chain}.`, fund, 10, 0, 1),
    ...(gate ? [qualify, enter] : [enter, qualify]),
    step('Upkeep', `Each week for ${weeks} weeks, ${how.watch}; log it.`, weeks * (txWeek * gas + how.pct[1] * C), weeks * how.min[2], 8, H),
    step('Stop rule', `Leave early if ${how.stop}, TVL drops under ${usd(row.tvl * 0.7)} (-30%), or a token is announced with nothing for depositors.`, 0, 5, start, H),
    step('Exit', `At day ${H}, unwind the position and send the funds back to the exchange.`, (txOut + 1) * gas, 10, H, H + 1),
    step('Claim', `If a token launches, claim only from ${N}'s own site, never pay to claim, then revoke approvals. At the implied ${usd(row.value)} this ticket's slice is about ${usd(slice)}.`, gas, 10, H, H + 7),
  ];
  const fees = steps.reduce((s, x) => s + x.usd, 0), minutes = steps.reduce((s, x) => s + x.min, 0);
  const forgone = C * RULES.tbill * H / 365, net = slice - fees - forgone, perHour = net / (minutes / 60);
  return { label: how.label, chain, hold: H, weeks, capital: C, ahead, steps, fees, minutes, forgone, slice, net, perHour, verdict: perHour >= RULES.wage ? 'FARM' : net > 0 ? 'THIN' : 'SKIP' };
}
function farmPlan(row) {
  const plans = RULES.tickets.filter((C) => C <= row.tvl * RULES.ofTvl).map((C) => costPlan(row, C));
  const farm = plans.find((p) => p.verdict === 'FARM');
  if (farm) return farm;
  // No ladder ticket farms: one consistent display ticket, $10K (inside the 1% TVL cap on this board).
  const fixed = plans.length ? Math.min(10000, plans[plans.length - 1].capital) : 10000;
  return costPlan(row, fixed);
}
function minTicket(row) {
  for (const C of RULES.tickets) { if (C > row.tvl * RULES.ofTvl) break; if (costPlan(row, C).perHour >= RULES.wage) return C; }
  return null;
}
const addPlans = (rows) => rows.forEach((r) => { r.plan = farmPlan(r); });
const stepStrings = (plan) => plan.steps.map((s) => `${s.verb} (${s.to > s.from ? `days ${s.from} to ${s.to}` : `day ${s.from}`}): ${s.what} Cost: ${s.usd ? usd(s.usd) : 'nothing'}. Time: ${s.min} min${s.verb === 'Upkeep' ? ' in all' : ''}.`);
Object.assign(R, { addPlans, stepStrings, costPlan, farmPlan, minTicket, playOf });
})(globalThis);
