# SNOWRAIN V8 local validation — 16 December 2026

Input: the user-supplied 2,124 candle OHLC export (1m, 5m, 15m, 1h, 4h), not bundled. This is one short observed period, not evidence of a durable trading edge.

## Full shared scanner integration replay

An offline mock Twelve Data provider supplied only candles assumed available two minutes after close. The real V8 provider adapter, incremental aggregation, shared state machine, strategies, candidate lock, mocked push claim and forward paper tracker were tested every five minutes from 08:02:05 to 18:57:05 UK time. Data arrival was simulated; the real provider and push service were not called.

| Measure | Result |
|---|---:|
| Scan windows | 132 |
| V7-style 5 calls per window comparison | 660 |
| V8 mock market API calls | 176 |
| Full verification snapshots | 11 |
| Incremental snapshots | 121 |
| Reduction in market requests in this experiment | 73.3% |
| Data holds / scan errors | 0 / 0 |
| Mock push claims / demo candidates | 5 |
| Paper fills skipped (entry drift/structure) | 3 |
| Closed paper results | 2 |
| Wins / losses | 0 / 2 |
| Net paper result (after estimated cost) | -2.10R |

All five historical candidates were SELL; the paper tracker correctly declined three illustrative fills. The remaining two lost under the model. These results reinforce why the app is a demo research and learning tool, not a funded-account signal service. No strategy thresholds were relaxed or chosen to improve returns on this small sample.

## Automated regression suite

35 checks passed, covering: valid closed candles, provider merge/revision checks, one-request incremental scanning, periodic verification, missing/reconstructed bars, mismatch and freshness holds, durable lock/claim, concurrency, bounded retry, no retry on quota error, manual shared pause, no duplicate alert, forward paper outcome accounting and gaps, quote drift, confirmed HH/HL/LH/LL, neutral break/BOS/CHoCH and liquidity sweep, DST-aware session levels, frontend DOM rendering/charts/quiz, scanner preference, and risk sizing. Tests use mocks. A real iPhone or browser visual render was not available; installed-app and production deployment validation remain pending.

## V8.1 reliability update — 17 December 2026

All 43 local automated tests passed on Node 24.24.0. The V8 historical results above are retained for transparency; no new trading-performance claim is made.

New regression coverage includes:
- five-minute scan countdown, unchanged 150-second candidate expiry, between-scan and overdue states, bounded foreground polling;
- scheduled vs app scan source and same-window deduplication;
- three-bar bullish/bearish FVG and partial/full fills; reset across a missing bar;
- normalized buying/selling candle pressure (OHLC only);
- signed, random, seven-day secure market session, tamper/expiry/secret rotation checks and cookie flags;
- mock UI with FVG/pressure rendering, removed Academy, expired BUY blocked, token-free remembered refresh, and data hold.
 
This is local automated/mocked validation. Real Netlify, live data entitlement, actual iOS PWA cookies, background scheduling, push delivery and real trading performance have not been validated here. After deploy, verify the new V8.1 header, tick Remember this device and refresh twice; close/reopen the installed PWA and test again. Check recent scan history in a preferred signal session for SERVER entries while the app was closed. Do not use demo candidates as live trading instructions.

A local Chromium smoke-test attempt could not launch because the browser executable was unavailable. HTML nesting and unique IDs were checked, and the mock DOM regression passed.


## V8.2 adaptive research update — 17 December 2026

User scan screenshots showed reliable server scans every five minutes, with a 70/100 alignment-only rejection at 15:02. The exact OHLC for that live rejection is not available, so it was not retrospectively classified as a trade. An engineered transition fixture reproduced the same rejection in the original Conservative engine; Adaptive passed all mandatory technical gates for both a mirrored BUY and SELL fixture. When 1h opposed the direction, the full candidate remained blocked and only a clearly labeled watch was produced. These fixtures test control logic, not win probability.

The original provider, API cadence, saved session, expiry, entry drift, risk budgets, closed retest and shared lock are retained. V8.2 adds separate early-watch state and notification throttling. All 55 automated tests passed on Node 24.24.0. These include the retained 43 checks plus new adaptive context, mirrored BUY/SELL, stale/continuous-data and entry-drift blocking, sweep and momentum precursor, separate watch ledger, throttling, expired watch, shared pause and mock UI behavior.

### Offline full shared-scanner replay (final V8.2)

The private OHLC files from 14 and 16 December were replayed using the same provider adapter, mock push, shared state machine, forward paper ledger and a simulated 120-second feed delay. No real API or orders. The 14 December file covers only a short London session. The 16 December file is the same sample used above, so neither is an independent validation set. No thresholds were optimized for their paper performance.

| Measure | 14 Dec 08:02–09:07 | 16 Dec 08:02–18:57 |
|---|---:|---:|
| Five-minute scan windows | 14 | 132 |
| Mock provider requests | 22 | 176 |
| Data holds / errors | 0 / 0 | 0 / 0 |
| Distinct watch claims | 1 | 7 |
| Confirmed demo candidates | 1 | 5 |
| Paper fills skipped | 1 | 3 |
| Completed paper outcomes | 0 | 2 |
| Wins / losses | 0 / 0 | 0 / 2 |
| Net R after estimated costs | 0 | -2.10 |

The extra watches did not create extra paper trades. On 16 Dec the confirmed-candidate count matched the original sample count, not an increase. The two completed trades lost; V8.2 has not established a reliable trading edge. Treat all candidates as demo research. Actual provider timestamps, executable bid/ask, iOS background delivery, Netlify deployment and funded-account outcomes remain unverified. No private OHLC exports are included in the package.
