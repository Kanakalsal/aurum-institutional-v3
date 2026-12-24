# Offline validation
- Node automated suite: 131 tests passed; 0 failed.
- New synthetic tests qualify both BUY and SELL at 04:00 and 20:00 UTC
  where V14 returned WAIT due to its session rule.
- Confirmed all six selected-frame synthetic BUY/SELL paths still pass.
- Tests cover DST-aware daily/weekly holds, wider valid-trigger age with
  unchanged continuity/stop/drift/staleness gates, mapped targets and quote
  checks, V14 history retention, cross-version dedup, manual pause, mock
  push, schedule and frontend/backend consistency.
- No live market connection, real broker quotes, remote deployment or iPhone
  push receipt tested; no empirical win rate or profitability claim.
