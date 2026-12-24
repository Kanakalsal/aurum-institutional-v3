# SNOWRAIN Pro V15 — expanded-session research

See START_HERE.txt for upgrade instructions. V15 is a technical demo
research tool with no execution or live broker synchronisation.

## Changes from V14
V14 used the London/New York windows as a hard entry veto, a foreground
polling gate and a restricted background cron. V15 removes that preference
as a veto at all three layers and in the new replay mode. Session labels
remain visible. The research clock models Sunday 18:00–Friday 17:00 New
York time, with a daily 17:00–18:00 rollover hold, using DST-aware local
time. It cannot determine actual broker holiday closures or spreads.

Confirmed trigger validity expands from 12/25/45 minutes to 14/40/60 minutes
for M15/H1/H4. Continuity, maximum drift, invalidation, extension, and price
freshness are still mandatory. The 90-second reference age limit is unchanged.
M1 only supplies fresh reference prices, held-trigger verification, and
forward observation. M5 is not an entry strategy. Candle size and market
window/time-to-enter are separate checks. No plan if insufficient time
remains for a next-minute paper entry before rollover/closure.

All V14 strategy detectors remain: support/resistance, prior daily
high/low, Fibonacci 38.2/50/61.8/78.6, market structure/BOS/CHoCH, liquidity
sweeps, AMD/ICT/SMC, session/OTE, FVG and order-block OHLC proxies. Mixed
context requires compatible local structure; opposing parents, missing
history, abnormal candles, conflicting candidates and stale data are holds.
No claims of real order-book depth or institutional flow.

SL remains based on structural invalidation and ATR (0.8–3.2 ATR, absolute
floor $0.50/oz). Major structure before TP1 blocks entry. Targets map to
levels or extensions above 1R/1.5R/2R floors, otherwise identified as risk
projections. The original absolute targets are preserved in paper tracking
and manual quote validation. No tightening of SL solely to fit a target.

## Operation
The existing Netlify Blobs state key is retained intentionally so V14
history survives. V15 invalidates old cached same-minute evaluations and
deduplicates V14/V15 setup IDs across the upgrade; new records carry mode
and session. One plan per scan, 15-minute same-side/timeframe cooldown.
Paper records may overlap; combined historical statistics are not a
portfolio return or a demonstration that V15 improves performance.
Optional replay includes V15 and all previous comparison modes.

Provider v13 and existing data reconciliation, login, saved settings,
push registration, quota protection and manual news/risk tools remain.
Background scheduling includes UTC Sunday–Friday, but no provider requests
during modeled closure/rollover. More active hours increase costs and the
cron invocation count; existing SNOWRAIN_BACKGROUND_MINUTES=5 can reduce
requests, at the cost of lower temporal coverage. Verify quotas/settings.

Run npm test (Node 20+). Mocked-provider OHLC replay:
node tools/replay-export.mjs OHLC_EXPORT.json START_ISO END_ISO [delay seconds]

Real-time execution, live feed quality and iPhone push delivery are not
verified by offline tests. Demo evaluation is essential. Calendar is not a
broker holiday schedule. No win rate, guaranteed signals, returns, or
prop-firm compliance claims.
