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

- **518-peer universe** — bridge/CEX/liquid-staking categories and
  wrapped/staked products set aside; versioned protocols stay as peers.
- **Launch value** — median (L1) size curve: `log10(mcap) = 4.39 + 0.34 x log10(TVL)`,
  fit on 93 traded peers, plus a shrunk per-category residual offset (k=100).
  Curator/allocator rows are valued on 35% effective TVL: their TVL is
  deposits already counted at underlying protocols (double-count haircut,
  labelled on every such row).
- **Token odds** — ridge logistic regression (Newton fit) on the 518-peer
  record (has-token vs records-no-token) from size, age, chains, momentum,
  category one-hots, chain flags (snapshot chain names: Binance,
  Hyperliquid L1, Monad, ...), TVL percentiles and chain/momentum/age
  interactions (category x size interactions were tested and rejected:
  they worsened held-out Brier).
- **Expected value** = launch value x token odds. Board ranks by expected value.

## Evidence (computed, held-out)

- Walk-forward value test (train on earlier listings, predict later,
  4 expanding folds, n=42): median error **x2.00**,
  50% within 2x. Leave-one-out median error x3.69.
- Odds repeated 5x10-fold cross-validation (mean, no lucky split):
  **Brier 0.166** (base rate 0.241), **AUC 0.824**. Held-out calibration
  quintiles: predicted 19/43/65/81/92% vs observed 20/41/65/80/93%.
- Placebos both fail as they should: shuffled-label odds AUC 0.504
  (chance 0.500); shuffled-TVL walk-forward median error x2.73 vs real
  x2.00. All seven integrity checks pass on the cover.
- Bootstrap: 100 refits of both models; every row carries a
  P25-P75 value range and P10-P90 rank range.
- Farm verdicts: 23 FARM / 52 MARGINAL /
  123 SKIP, assuming 10% of launch value allocated pro-rata
  to depositors against a 4%/yr carry hurdle plus gas. Assumptions printed
  wherever a verdict appears; change them and verdicts scale.

## Dashboard

Static, no network, evidence-first dark cover: accounting, walk-forward and
held-out odds tests, placebo results and integrity checks above the board.
Board columns: launch value, odds, expected value with bootstrap range and
rank range, farm verdict. Detail view per protocol: odds drivers, catalysts,
risks, comparable traded peers, costed farm plan with pro-rata economics, break-even
allocation sensitivity and exit rule. Calibration section plots every traded protocol.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
# then open out/dashboard/index.html in a browser
```

Node 22.18 or later, standard library only. Same snapshot in, same bytes out.

Author: Juice (juicewey.ai). MIT licence.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
