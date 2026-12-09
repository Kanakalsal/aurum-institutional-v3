# AURUM V4 — Institutional Research Edition

Upgrade of the supplied V3 Netlify project, not a new hosting account. This is experimental rule-based research software, not a validated institutional signal service or execution system.

## Deploy on the existing site
1. Unzip the archive. Back up the current GitHub repository (or create a branch). Replace its existing files with the contents of this archive, keeping `public/`, `netlify/functions/` and `netlify.toml` at the repository root. Commit the changes. Do not upload the ZIP itself as a repository file.
2. Keep the existing Netlify project connected to that repository. Build settings: publish `public`, functions `netlify/functions`, no build command required. Keep the existing `TWELVE_DATA_API_KEY` environment variable (Functions scope). Never place the API key in the public files or commit it.
3. Redeploy. Open the existing Netlify URL in Safari. Refresh; if the installed app still shows V3, close it and reopen or remove and re-add it from Safari. Existing site URL and API route are preserved.
4. Tap Refresh market. Five timeframes are requested from Twelve Data. The provider's XAU/USD entitlement, delay, data quota and rate limits depend on the account; these were not live-tested. Each uncached request uses five time-series calls. Scanner is opt-in and runs every five minutes while the app is active; background iOS scanning is not guaranteed. Disable if nearing your quota. Warm-function caching is best effort, not a durable quota lock.
5. For a public site, protect access (e.g. Netlify site access controls, if available); optionally configure `AURUM_ACCESS_TOKEN` as a strong random environment value, redeploy, and enter it in the app before refresh. It protects the market route, not the static page. Do not share token or credentials. No personal FTMO credentials needed.

## What is implemented
- Real-provider closed OHLC data, 1m/5m/15m/1h/4h; stale/missing/invalid data blocks candidates; visual 15m candlestick chart. Scores are weighted checklist scores, not calibrated probabilities.
- 15m sweep/reclaim and range-compression AMD proxy, 5m displacement/structure break and FVG, EMA20/50 direction, London/New York time windows using local time zones. This is not a complete ICT/SMC model; no validated order blocks, exchange order flow, macro feed, volume profile or automated news calendar.
- Research candidates with entry/SL/1R/2R/3R; manual sizing with conservative 0.5% max trade risk and 1% personal daily cap, manual FTMO daily/overall headroom, costs and other risk. Verify broker lot minimum/step, price and account rules. The 100 oz contract and $10 cost estimate are defaults, not broker-specific guarantees. Stop orders may slip. Current equity/headroom must be manually entered each time. No automated orders or account sync.
- Foreground alert and local notification test; iOS Home Screen installation and permission required. Push reception handler included, but remote subscription/scheduler/sender infrastructure is NOT implemented or configured. No alerts promised when closed.
- Historical replay uses only candles closed at each decision, next 5m open, stop-first ambiguous bars, 2R target and 24-bar time exit. Only short overlapping provider history, gross returns before costs, no optimization or independent validation. Journal is device-local with JSON export.
- No live deployment or authenticated provider test performed. Run `node --test tests/engine.test.mjs` locally to check the included logic tests.
