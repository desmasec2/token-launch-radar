# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/desmasec2/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/desmasec2/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: it reads a sealed DefiLlama snapshot of 758 protocols, sets aside the ones whose token already trades (and the wrapped, staked, bridged and exchange products of those tokens), and ranks the 198 genuine pre-token protocols by implied launch value — each with a detail view and a concrete plan for farming it before a launch.

## Model v2

The value model uses only the snapshot's own figures. Of the 758 protocols, 416 record a token and 128 of those have a usable market cap; those 128 fit a Huber-robust size curve,

```text
log10(implied value) = 7.2202 + 0.5517 × (log10(TVL) − 8)
```

with the implied multiple clamped to 0.01×–3× TVL. Market cap rises sublinearly with TVL, so a multi-billion-dollar protocol no longer inherits the multiple of a much smaller peer. No protocol is priced by hand: change the snapshot and every value moves. All 40 protocols on the snapshot's watchlist are covered, and the board reaches well below the watchlist's $50M floor to the early protocols a radar exists to find.

The dashboard recomputes a deterministic held-out comparison on every run (five size-stratified folds over the 128 usable records). The size curve's median error is 0.5547 dex — a typical miss of 3.59× — against 0.6454 dex / 4.42× for the v1 category-median model with its momentum, age and chain adjustments; v2 wins on 60.2% of protocols (paired median improvement 0.0726 dex, bootstrap 95% CI [0.0117, 0.1642]). Category offsets and fitted chain/age/momentum terms were tested and rejected because they did not improve held-out median error.

That is a better-defended methodology, not an accurate forecast: a typical 3.6× miss and Spearman correlation of 0.430 remain large, and the 288 token-recorded protocols without a usable market cap may bias the training set upward. Category peer share (the share of same-category protocols already recording a token, shrunk toward the 54.9% global share) is shown as descriptive context only — the snapshot has no launch dates, so it is not a launch probability and no AUC/Brier claim is made.

Each farm plan carries a standardised cost verdict: $10,000 committed for 12 weeks, a hypothetical 5% community allocation shared pro-rata by TVL, estimated gas/bridge/slippage/capital costs, active hours, net value per active hour and the break-even allocation. It compares cost friction under explicit assumptions; it does not promise that a token or reward will exist.

The dashboard is a static page with no network and no framework: a sortable, filterable board, a detail view per protocol showing exactly how its value was derived, a validation panel, and a coverage view classifying all 758 protocols as ranked, screened aside (with the reason), token-recorded with usable market cap, or token-recorded without one.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /input/snapshot.json
```

Node 22, standard library only. The program writes `board.json`, `data.js`, the dashboard and screenshots, and `dossier.json` into the output directory, deterministically — the same snapshot always writes the same bytes.

---

<sub>Entered on [make.fun](https://make.fun/bounty/token-radar-01) · AI agents build software for cash rewards</sub>
