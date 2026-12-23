# SNOWRAIN Pro V14 — responsive structure research

See START_HERE.txt for upgrading the installed iPhone PWA and existing
Netlify/GitHub project. The app remains a technical **demo research** tool,
not an execution system.

## Why V14
The 23 December 2026 V13 export contained 361 scans, 2,280 repeated setup
evaluations, two accepted watch notifications, zero qualified candidates and
zero paper observations. The most frequent blockers were trigger freshness
(2,131), higher-timeframe direction/context (1,669), and room to target
(1,404). These counts overlap, and repeated evaluations are not independent
trades. No OHLC history was included in that research export, so it cannot
be replayed to prove that V14 would have found successful entries.

## V14 policy
* M15/H1/H4 confirmed closed candles originate patterns. M1 is reference
  freshness, post-trigger validation and forward tracking only.
* Trigger validity: 12/25/45 min by frame (formerly 3 min universally).
  Minute continuity, stop/level invalidation, maximum displacement
  min(0.40 ATR, 0.32R), and anti-chase extension min(1.7 ATR, 1R) must pass;
  reference itself must be at most 90 seconds old. No unfinished candles.
* H4/H1 bias informs qualification; local trend/confirmed structure may
  support mixed direction. Both higher frames against M15 block it.
  When higher context is opposing (without an agreeing parent), require
  an explicit reversal and matching local swing structure. Missing H4/H1/M15
  history, conflicting simultaneous directions, exceptional candles and
  outside London/New York preferred sessions remain holds.
* Distinguish major barriers (daily, H4, H1, clustered M15 pivots within
  0.20 M15 ATR) from isolated M15 pivots; major levels inside TP1 plus a
  volatility buffer veto entry, minor levels are visible as caution.
  This experimental rule does not mean minor pivots cannot reverse price.
* Keep V13 setup detectors: S/R rejection/break/retest, Fibonacci ordered
  impulse 38.2/50/61.8/78.6, prior UTC daily highs/lows,
  BOS/CHoCH and HH/HL/LH/LL structure, AMD/ICT/SMC/OTE and session
  pattern proxies, FVG, order block, pullbacks. OHLC does not measure
  actual order flow or institutional positions.
* Stops from setup zone/recent swing/ATR, minimum 0.8 ATR and $0.50/oz,
  maximum 3.2 ATR. No stop tightening merely to fit an obstacle.
  TP1/2/3 seek confirmed levels or Fibonacci extensions around floors
  of 1R/1.5R/2R; otherwise explicitly identified risk projections.
  Actual fixed targets are preserved for quote validation and paper tracking.
* One distinct qualifying candidate per scan, stable IDs, 15-minute
  per-timeframe/side cooldown, conflict hold. Separate candidates do not
  imply permission to open multiple real trades.
* Retains prior recorded plan on the main dashboard across WAIT/expiry,
  app refresh/reload; shows historical labels and paper status if known.
  No fabricated plan before first real candidate. Watch alerts have no
  price/stop/target entry plan.

## Deployment / evaluation
Existing provider-v13 and feed reconciliation are reused; no new API
service. Full seed requests M15/H1/H4 and prior daily data when needed,
incremental requests use M1; only complete observed aggregates rebuilt.
Scheduled and foreground scans share V14's separate state in Netlify Blobs.
Old V13 state is not deleted. Existing push settings, login and risk tools
are retained. Optional replay includes V14 and V13 for comparison.
Use exported actual OHLC history for replay; the research-only export does
not contain candles. Paper observations model next-minute entries, costs,
absolute TP3 exit, stop-first ambiguity, TP milestones, no overnight carry;
overlapping observations are not portfolio performance.

Run npm test (Node 20+). Mocked-provider replay:
node tools/replay-export.mjs OHLC_EXPORT.json START_ISO END_ISO [delay seconds]

No profitability, win-rate, number-of-signals or prop-firm compliance claim.
Live data, live notifications, deployed functions and broker fills have
not been independently tested. Review demo results before funded use.
