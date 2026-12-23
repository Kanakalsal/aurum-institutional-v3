# V14 validation

Node v24.24.0 offline regression suite: **125 passed, 0 failed**.
118 retained regression tests plus seven V14-specific tests.

- Six synthetic mirrored BUY/SELL paths across the selected frames.
- Mirrored six-minute held M15 breakouts: V13 waits, V14 qualifies;
  missing parent history, stale reference and missing post-trigger minute
  remain holds.
- Trigger helper rejects drift, expiry, stale prices, gaps and
  post-confirmation invalidation of either level or stop.
- Mixed context with local support qualifies; both M15 parent frames
  opposing and unsupported countertrend remain blocked.
- Isolated M15 pivots are minor; clusters and H1 pivots remain major vetoes.
  Manual quote checking respects this classification.
- Absolute TP prices maintained in paper records; TP milestone tracking and
  stop first on ambiguity preserved. Shared V14 scanner records a single
  candidate and a single mocked push on repeat calls.
- Legacy strategies, replay, provider aggregation, risk, login,
  push status, UI historical retention and scanner regression tests pass.

These are synthetic and mock integration checks, not a market backtest.
The research export contained scan decisions but no underlying OHLC.
No actual Netlify deployment, live provider, live push, broker fills,
signal frequency, accuracy, profitability, or funded-account performance
has been verified.
