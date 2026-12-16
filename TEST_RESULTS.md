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
