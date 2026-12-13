# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/ireoluwaadejumobi13-beep/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/ireoluwaadejumobi13-beep/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

**758 protocols accounted for. 198 ranked. Expected value = launch value x token odds.**

Every protocol in the sealed snapshot is accounted for: 198 pre-token
ranked + 416 already has a token + 144 set aside
(wrapped/staked/bridge/CEX/versioned products) = 758. Watchlist
40/40 covered. Tests are on the cover, computed
from the snapshot by `main.ts`, not asserted.

## Model

- **Launch value** — Huber size curve: `log10(mcap) = 2.81 + 0.55 x log10(TVL)`,
  fit on 128 protocols whose token trades, plus a shrunk
  per-category residual offset. Robust fitting so outliers cannot drag it.
- **Token odds** — ridge logistic regression on the peer record
  (444 peers, has-token vs records-no-token) from size, age,
  chains, momentum and category record.
- **Expected value** = launch value x token odds. Board ranks by expected value.

## Evidence (computed, held-out)

- Walk-forward value test (train on earlier listings, predict later,
  4 expanding folds, n=57): median error **x3.04**,
  35% within 2x. Leave-one-out median error x4.07.
- Odds 10-fold cross-validation: **Brier 0.186** (base rate 0.247),
  **AUC 0.786**.
- Placebos: shuffled-label odds AUC 0.544 (chance 0.500);
  shuffled-TVL walk-forward median error x2.85 vs real
  x3.04, reported either way on the cover.
- Bootstrap: 100 refits of both models; every row carries a
  P25-P75 value range and P10-P90 rank range.
- Farm verdicts: 16 FARM / 67 MARGINAL /
  115 SKIP, assuming 10% of launch value allocated pro-rata
  to depositors against a 4%/yr carry hurdle plus gas. Assumptions printed
  wherever a verdict appears; change them and verdicts scale.

## Dashboard

Static, no network, evidence-first dark cover: accounting, walk-forward and
held-out odds tests, placebo results and integrity checks above the board.
Board columns: launch value, odds, expected value with bootstrap range and
rank range, farm verdict. Detail view per protocol: odds drivers, catalysts,
risks, comparable traded peers, costed farm plan with pro-rata economics and
exit rule. Calibration section plots every traded protocol.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
# then open out/dashboard/index.html in a browser
```

Node 22.18 or later, standard library only. Same snapshot in, same bytes out.

Author: Juice (juicewey.ai). MIT licence.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
