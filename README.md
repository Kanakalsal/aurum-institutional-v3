# SNOWRAIN Pro V10 — Structure & timing

iPhone-first XAU/USD research PWA for demo signal monitoring. A complete update
to the V9 package, retaining the same production origin, existing authentication,
push subscription, local journal and provider configuration where still valid.

## What's changed

- M15 supplies direction and M5 supplies structure and the primary setup.
  M1 is an entry-timing engine, not an independent scalping engine. A closed
  M1 pattern requires directional M5 and non-opposing M15. M5 setups require
  at least one supportive direction and no opposing M5/M15 direction.
  Both timeframes must have at least 24 continuous closed bars. This can
  temporarily reduce entry availability after market reopening or feed gaps.
- M5 candidates take priority over similar M1 candidates. Preserves momentum,
  pullback, engulf, AMD-style sweep/displacement, liquidity sweep, BOS/CHoCH,
  FVG and order-block rules; optional legacy ICT/SMC/OTE/session patterns are
  subjected to the same V10 gates. These are OHLC-based research approximations.
- Stop beyond the trigger and extremes of the most recent three closed M5 bars,
  with a volatility buffer. Minimum distance max(0.60 × ATR5, 0.30 × ATR15,
  $0.50/oz); maximum min(3.2 × ATR5, 2 × ATR15). Overwide stops, abnormal candles,
  stale entries and nearby unbroken M5/M15 swing levels inside TP1 block new
  candidates. These thresholds are unvalidated design parameters, not an edge.
- TP1 = 1R; TP2 = 1.5R; TP3 = 2R. R is the price distance from entry to stop.
  Targets and costs are displayed separately. Example only: entry 3650, stop
  3646, targets 3654, 3656, 3658. Short entries reverse the arithmetic.
  Wider structure-based risk may lengthen individual target distances compared
  with V9; there is no fixed dollar target and no promise of a better outcome.
- Entry quote comparison, manual risk sizing and alerts use the same 3 ratios.
  Quote drift is limited to min(0.28 × ATR5, 0.25 × stop distance).
  Verify current MT5 executable price, costs and news independently.
- One pending/active simulated candidate remains at a time. Unlike V9, a skipped
  simulated fill releases the candidate for the next distinct setup. While a
  candidate is tracked, new possible setups can appear as WATCH, including
  push alerts. Repeat candidate family/side is filtered for five minutes,
  exact IDs are deduplicated; watch notifications use a ten-minute family filter.
  A WATCH never creates an entry plan. More alerts do not guarantee more
  eligible trades: V10's context/structure checks may reject trades V9 allowed.
- Forward ledger counts 1R/1.5R/2R price milestones separately. For comparison
  the illustrative full-position outcome is still stop, 2R or 120-minute
  timeout, with assumed $0.30/oz cost. No implied partial closes, broker fill,
  automatic break-even or live position management. Stop-first on ambiguous
  candles, no credit for later target hits on a stop-first candle.
- Fixes the incremental-fetch count and avoids provider fetches during the
  weekly closure. A fresh V10 state key avoids mixing rule versions.
- Maintains the HH/HL/LH/LL chart, liquidity levels, zones, candle-pressure
  proxy, analysis and history, replay, manual news hold, risk calculator and
  push tests. Actual volume, spreads, order-book, news and prop-firm account
  limits are not connected.

## Installation

See START_HERE.txt. Replace ALL files in the existing GitHub repository,
preserve folders, and commit. Keep the same Netlify production origin with
existing AURUM_PUSH_TOKEN, optional AURUM_ACCESS_TOKEN and TWELVE_DATA_API_KEY.
Do not enter private tokens into GitHub, or share them in chat. The production
site needs HTTPS, Netlify Blobs, the package dependencies and scheduled functions.
The browser version check is 10.0; the service worker cache is versioned.

No extra paid service or subscription is added by this package. One-minute
foreground and background checks can use provider and Netlify credits. The
existing optional SNOWRAIN_BACKGROUND_MINUTES=5 changes closed-app checks to
minute 2, 7, 12, etc.; the cron still invokes every minute. To also reduce
invocations, an administrator may change cron to '2-57/5 7-19 * * 1-5' and
redeploy. Faster timing opportunities may be missed in economy mode.
Check actual usage and plan limits independently.

## How to read the simplified dashboard

- BUY/SELL: a fresh technical **demo** candidate, with entry, structural stop,
  and three projected price targets. Not an execution instruction.
- BUY WATCH/SELL WATCH: possible setup; no entry, stop, or target.
- TRACKING: one candidate is already pending/open in the paper ledger; a
  watch can still appear. No second entry is generated.
- DATA HOLD: insufficient validated primary or M5/M15 context.
- WAIT: no qualifying setup or repeated/conflicting pattern.
- SESSION CLOSED: weekend or outside preferred London/New York windows.
- EXPIRED or SCAN DELAY: historical observation, not a current entry.
- PAUSED: manual news/safety hold. No new notifications during the hold.

A score of 100/100 means all technical checks passed, not 100% win probability.
A sample engine pass does not validate provider data, real MT5 fills or profits.
Paper research on V10 starts fresh. Export V9 separately before the update.
The existing V9 and older historical replay modes are retained for comparison,
but they do not change the live engine. V10 replay uses sequential closed
observations, the same engine and paper tracker; no real bid/ask or arrival
history is available. Collect demo evidence across diverse days and regimes.

## Verification

Run npm test (Node >=20). See TEST_RESULTS.md. This package has local synthetic
and mock tests only. It has not been deployed, connected to the real data
provider, tested on a physical iPhone, or validated on out-of-sample actual
market prices. The V9 research export provided candidate outcomes, not full
OHLC history, so it cannot demonstrate that V10 outperforms V9.
