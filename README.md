# SNOWRAIN Pro V11 — Independent spot reference and tighter signal timing

A complete upgrade of the existing V10 application, not a new trading strategy.
Read START_HERE.txt for installation.

## V11 changes
- Existing Twelve Data closed OHLC remains the strategy source. No change to
  the underlying AMD, ICT/SMC, liquidity sweep, momentum, BOS/CHoCH, FVG,
  OB, pullback, engulfing or legacy supplementary rules.
- Independent Gold API spot-price reference: checks at most every 30 seconds
  while the app is visible and scanner is on; validates XAU/USD source
  timestamps, hides after 90 seconds, displays observed movement and a
  difference versus the last scanned candle. Optional switch; no new key.
  Gold API explicitly permits app use: https://gold-api.com/terms .
  Its price endpoint is documented at https://gold-api.com/assets/gold .
  It does not replace Twelve Data candles or feed the signal engine, cannot
  confirm executable MT5 prices, and does not provide tick-accurate movements.
- The server's confirmation checks reject new candidates when the latest
  closed M1 bar is older than 90s, the underlying M1 trigger older than 90s,
  or an M5 trigger older than 150s. Entry stretch from the breakout/reclaim
  level must be no more than both 1.5 x M5 ATR and 0.70 x structural risk.
  These are deliberately conservative, unvalidated thresholds; potentially
  fewer candidates. Existing context, stop, target-room and session gates
  are retained. Technical score is not a probability.
- Developing watch notifications require a real existing unconfirmed strategy,
  supportive context, a fresh timestamp and nearby trigger. Conflicting
  directions are suppressed. A watch cannot produce entry/SL/TP. The server
  continues to track only one pending/open paper candidate.
- V11 candidates and watches expire after 90 seconds from the scanned close.
  Reference price gaps are advisory, with the existing manual MT5 quote
  validation and risk calculator still required.
- Optional SNOWRAIN_FAST_RETRY=1: if no plan/watch and the expected M1 candle
  has not arrived, an open app may try once more later in the same minute.
  This uses more provider/hosting credits. Default OFF. Background scanning
  still runs on the existing minute cadence, subject to Netlify scheduling
  and the configured push/economy mode.
- Separate V11 research ledger, unchanged V10 and legacy replay comparisons,
  V11 replay with the same closed-candle rules. The live spot reference is not
  simulated because historical arrival data is unavailable.

## Verification limits
No actual market accuracy improvement or win-rate uplift has been established.
The tests are deterministic synthetic/fixture and mock tests. This update has
not been deployed to Netlify, connected to your actual MT5 broker, verified
against your data credentials, or tested on a physical iPhone. Compare actual
timestamps and prices and validate with demo outcomes before use.

# Inherited V10 strategy and architecture (retained for reference)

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

## Deployment and remaining limits

Follow START_HERE.txt, replacing the complete repository contents at the existing
origin. Retain TWELVE_DATA_API_KEY, AURUM_ACCESS_TOKEN/AURUM_PUSH_TOKEN and the
existing registered iPhone. The site needs HTTPS, Netlify Blobs, scheduled
functions and package dependencies. Interface/backend version must both be 11.0.

The existing optional SNOWRAIN_BACKGROUND_MINUTES=5 reduces closed-app checks
to five-minute cadence; faster opportunities may be missed. For minute scans
leave unset or remove it, subject to actual quota and costs. The new independent
reference uses no Twelve Data credits. It is not an independent candle source.
See TEST_RESULTS.md. Run npm test with Node >=20.

BUY/SELL are technical demo candidates, WATCH is a possible setup, WAIT means
no eligible entry, and DATA HOLD means the candle data cannot support a new
candidate. A score is a rule checklist, not a win probability. No automated
execution, actual MT5 bid/ask, verified volume, news, or prop-firm limits sync.
