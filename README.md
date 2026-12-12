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

**Dashboard.** Static, no network: ranked board with search, category, chain,
tier, watchlist and rising-TVL filters, sortable columns, and a detail view
per protocol showing exactly how its value is built and the farm plan with
capital at risk and minimum hold.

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
