# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/ireoluwaadejumobi13-beep/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/ireoluwaadejumobi13-beep/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: protocols that record no token on DefiLlama, ranked by
implied launch value, each with a concrete, costed farm plan.

**Model.** Implied value = TVL × category multiple × momentum × seasoning ×
breadth. The category multiple is observed, not invented: protocols whose
token already trades carry both a market cap and a TVL, so each category has
a market-cap-to-TVL ratio; category medians are shrunk toward the global
median by sample size and clamped to 0.02–2.5×. Momentum is the 7-day TVL
change (clamped, half weight), seasoning rewards survival without a token,
breadth is a small log-scaled chain premium. Protocols whose token already
trades are shown separately as the calibration set, never ranked. The
40-protocol watchlist is covered in full; the board adds the strongest
pre-token protocols below the $50M floor, because early is where farming pays.

Every row also carries an uncertainty range: the interquartile spread of
traded peers in its category, shrunk the same way, so the point estimate is
never pretending to a precision the calibration set does not have. The model
backtests itself leave-one-out on the traded set (rank correlation, share
within 2x, median level error) and prints the report card on the page:
levels are orders of magnitude, ranks are the signal.

**Dashboard.** Static, no network: a hero strip of the five biggest implied
launches with ranges and headline totals, ranked board with search, category,
chain, tier, watchlist and rising-TVL filters, sortable columns, and a
detail view per protocol showing the range bar, why this multiple, launch
catalysts, risks, comparable traded peers nearest by TVL, exactly how its
value is built, and a seven-step farm plan with capital at risk, share of
TVL, second-chain activity and minimum hold. The calibration section plots
every traded protocol (TVL against mcap/TVL, log-log) against the global
median line.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
# then open out/dashboard/index.html in a browser
```

Node 22.18 or later, standard library only. `main.ts` reads the sealed
snapshot, writes `board.json`, the dashboard data, copies `dashboard/` and
`screenshots/`, and writes `dossier.json` with the vendored make.fun library.
Same snapshot in, same bytes out.

Author: Juice (juicewey.ai). MIT licence.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
