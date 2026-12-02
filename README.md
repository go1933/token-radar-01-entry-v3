# token-radar-01-entry-v3

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/go1933/token-radar-01-entry-v3/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/go1933/token-radar-01-entry-v3/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: 192 pre-token protocols ranked by implied value, each with a concrete 8-step farm plan. The value model and the token odds are fitted on the snapshot itself — OLS on [size, chain count] over the 85 tokens that already trade (LOO ×2.84, walk-forward ×2.03), ridge logistic regression on 376 dated peers (Brier 0.2082) — and every candidate term is kept only if it improves both a leave-one-out and a walk-forward held-out test. Implied value = launch value (TVL × fitted multiple) × token odds (the peers' record). The dashboard refits both models in the browser and recomputes the whole board, so the page's code and the board's data are visibly the same arithmetic. Each row carries a P25–P75 range, a net-per-hour farm verdict (FARM / THIN / SKIP, T-bill cost counted), a ticket, and a "Farm now" strip names the 6 FARM rows with their $/h.

v3 vs v2: the model is unchanged — every alternative failed an offline re-test (n=128, growth-rank, Theil-Sen/ensemble, fold-internal category effects, Watch option B). What changed is the presentation: the value + odds ladders now sit on the cover as a proof strip, the 758-protocol ledger and four lanes are on the cover, the detail view shows "How the figure is made" + a net waterfall + a sensitivity matrix + benchmarks, and a minimal farm planner schedules the FARM rows. A "What changed vs v2" panel lists every improvement.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=0x6281&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
