# V11 verification
Local Node test run: 101 tests, 101 passed, 0 failed.
Includes the retained V10/V9 and older regression tests; V11 synthetic BUY
and SELL candidates; stale close and old M1/M5 trigger rejection; anti-chase
distance bounds; unchanged closed candle and stop/target logic; developing
BOS watch with no entry; independent reference timestamp, mismatch, stale
and movement behavior; shared scan deduplication; V11 replay mode;
mock frontend reference / display behavior and existing push/auth/risk tests.

No real broker or Netlify deployment, live API key, real-time data rate/
price correlation measurement, physical iPhone or out-of-sample profitability
test. Synthetic rule conformance is not verified trading accuracy.
