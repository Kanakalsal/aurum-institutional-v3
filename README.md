# SNOWRAIN Pro V9 — XAU/USD

**iPhone PWA + private Netlify backend. Signals and market analysis for demo research, not automatic orders.**

This is a complete replacement for SNOWRAIN LITE V8.5. Keep the previous package as a backup. V9 uses a new scan-state key and a fresh V9 paper ledger; existing push subscription, VAPID keys, access-token cookies and local journal remain on the same production site where valid.

## 1. What changed

- Independent 1m, 5m and 15m closed-candle setup scanners, with 1h/4h context when available. The main screen displays directional bias, structure, setup side/level and blockers for all three.
- BUY/SELL **technical demo candidate** requires a closed pattern, compatible context, non-chasing price, valid structural stop and preferred session. Scores are rule-check completion, not probability. A WATCH means a possible setup, never a trade.
- Momentum breakout/breakdown, trend pullback/engulf, liquidity sweep/reclaim, BOS/CHoCH retest, AMD-style sweep and displacement, three-candle FVG, order-block proxy and nearby zones. The earlier strategy library (strict AMD, ICT/SMC-style patterns, inverse FVG/breaker proxy, OTE, support/resistance and session setups) is supplementary: its qualified 5m candidates are considered when its stricter history requirements are met. It cannot veto independent V9 engines. Not every trading strategy is implemented.
- Chart shows confirmed HH/HL/LH/LL and equal highs/lows, structure events, FVG remaining zones, order-block zones, observed day/session ranges and candle-pressure proxy. Labels need two later bars, and are not predictions. Order blocks require displacement through a confirmed swing and are removed following close invalidation. Candle pressure is OHLC, not measured order flow.
- Entry, stop, 1R/2R/3R illustrative targets, manual MT5 quote comparison, risk calculator (default 0.25%, maximum 0.5% per candidate; personal 1% daily cap), manual news hold, research journal and paper ledger.
- Actual V9 replay with artificial feed delay and costs; older modes remain for comparison. Replay uses a bounded 600-minute sample for V9; it is not a long-term validation or executable broker history.
- No fake prices or automatic trading; missing primary data blocks entries. Complete M1 bars build M5/M15; optional 1h/4h historical seed failures do not veto M1. Report differing OHLC rather than imposing a universal 2-cent veto on all strategies. The browser keeps a clearly marked historical chart when an analysis expires.
- Foreground checks once per minute **within the preferred signal session**. On the production site the background schedule is once per minute during a UTC envelope, with a DST-aware eligibility check. By default only London 08:00–16:00 UK and New York 08:00–12:00 NY overlap/extended windows generate new setups on trading weekdays. Manual refresh outside those windows may still show observations. Weekly broker holidays/daily maintenance are not guaranteed by this calendar.
- Sample engine test: Health → Test signal engine (sample). It executes the actual V9 algorithm on artificial BUY and SELL scenarios, without changing live prices, signaling to MT5, sending alerts, or creating paper trades. A pass does not validate your real provider or trading edge.

## 2. Update existing GitHub and Netlify deployment

1. Download and extract the ZIP in Files on iPhone (or use a computer). Back up your previous package and export the V8.5 signal history if wanted.
2. Open your existing SNOWRAIN GitHub repository. Replace the application files and directories with the **contents of this package**, preserving the directory tree. The root should contain `package.json`, `netlify.toml`, `provider-v9.mjs`, `shared-scan-v9.mjs`, `public/`, `netlify/functions/`, and the other files supplied. Do not upload the ZIP as a single repository file, and do not place its contents inside an extra project directory. Use a computer or Git client if GitHub mobile cannot upload directories. Commit the changes. All new backend modules are required, not only the front-end files.
3. Open the same Netlify production site connected to that repository and confirm a successful production deploy. If needed, trigger a deploy with clear cache. Netlify should publish `public` and use `netlify/functions` as specified in `netlify.toml`.
4. Keep private existing Netlify environment variables (do not paste them into GitHub or this chat): `TWELVE_DATA_API_KEY`, `AURUM_PUSH_TOKEN` (24+ characters) and optional `AURUM_ACCESS_TOKEN` (24+ characters). Redeploy if variables change. Netlify Blobs and HTTPS production URL are required for shared scanner and background alerts.
5. Open your existing SNOWRAIN URL in Safari. Refresh until the header says **PRO • V9.0**. Open the same Home Screen PWA afterwards. If still showing old version, close the app and reopen; refresh Safari and confirm deployment. Only reinstall if necessary. Keep the same origin so your valid saved login and subscription can be reused.
6. Connect with your private existing access or push password. Enable Remember this device, then refresh. Leave Scanner ON while actively using the app.
7. Go to Alerts → enter the push password → Check status. If your iPhone does not match, enable or reset its registration. Send a server test and a queued closed-app test. The latter needs a scheduled production invocation during the 07:00–19:59 UTC weekday envelope. Push service accepted does not prove delivery.
8. Open Health → Test signal engine (sample); check both expected sides pass. During a preferred session check the real data timestamp, latest server scan and the 1m/5m/15m statuses for real feed validation.

No production URL, provider key, GitHub account or real MT5 account was accessed as part of creating this package. Successful local tests are not a deployment verification.

## 3. Understanding the screen

| Status | Meaning |
|---|---|
| BUY / SELL | Shared technical demo candidate; check the actual MT5 ask/bid, spread, news and risk before considering any action. |
| BUY WATCH / SELL WATCH | Possible movement or setup; **no entry plan**. |
| QUALIFIED BUY/SELL in a timeframe card | That timeframe passed its technical checks; another timeframe may conflict or a shared candidate lock may be active. Only the main candidate panel exposes an entry plan. |
| WAIT | No qualifying pattern or a conflicting setup. |
| TRACKING | Existing candidate is tracked, not a new entry. Lock expires on observed stop/2R or after 30m (M1), 90m (M5), 120m (M15), while the paper trade may continue. |
| DATA HOLD | Missing primary minute data, gap in last 24 minutes, or stale feed. Never force a signal. |
| SCAN ERROR | API/authorization/provider/Netlify failure. Check Health. Provider quota and auth failures back off for 15 minutes. |
| PAUSED | Manual safety/news hold. |
| SESSION CLOSED | Outside selected research windows. |
| EXPIRED / SCAN DELAY | Previous analysis is historical; wait for current validated data. |

The app can produce multiple timeframe observations in a day but no specific daily count is guaranteed. A new candidate is a simulated signal, not a verified executable order. If there are no candidates while market moves, open the three cards and Health: exact missing confirmation, context, structural stop, freshness, session or feed problem should be visible.

## 4. Provider / hosting costs and limits

The live provider is Twelve Data, using its XAU/USD closed minute OHLC endpoint. The app typically makes one minute request per shared scan plus two optional seed requests on an hourly full fetch. First uses a larger 1m historical window; later requests incrementally merge recent minutes. Multiple clients share the scan and provider request in the same server minute. A 15-minute retry backoff avoids repeated quota/auth errors; manual refresh outside preferred windows can still consume credits.

Twelve Data's published Basic offering describes 800 daily requests, but symbol, interval, actual entitlement, delays, credit weight and plan rules must be checked in your own dashboard. One-minute scans, retries and after-session paper tracking can consume many requests; the Netlify plan separately meters function and blob usage. **No guarantee of free operation.** This zip does not add a paid service or automatically change a subscription.
- Optional setting `SNOWRAIN_BACKGROUND_MINUTES=5` makes the closed-app scanner only fetch at minute 2, 7, 12 …; foreground can still scan each minute. The scheduled function is still invoked once per minute, so use the separate cron option below if you also wish to reduce invocation count.
- To make all scheduled invocations five-minute cadence, change the `config.schedule` in `netlify/functions/scan.mjs` to `'2-57/5 7-19 * * 1-5'`, keep the environment option at 5 and redeploy. One-minute scalp candidates may be missed while the app is closed. If the actual provider plan or Netlify credits cannot support scan frequency, choose this economy setting; do not buy a plan without looking at usage.
- Do not share the API key or tokens. Only server-side code uses the key.
- Documentation: https://twelvedata.com/market-data ; https://twelvedata.com/markets/300755/commodity/xau-usd ; https://docs.netlify.com/build/functions/scheduled-functions/

## 5. Beginner-safe way to use

Use the sample test first. Then watch real market data and collect a meaningful number of forward demo outcomes across different sessions and volatility conditions. Check spread, actual MT5 quote, economic calendar and prop-firm/broker restrictions independently. Start with demo before considering money; neither this nor a commercial bot can ensure profit. Avoid copying every watch. Avoid increasing risk to recover losses.

This app has no verified volume/order book, futures delta, macro-news feed, broker quote stream, live FTMO dashboard access or automated execution. Session ranges and pressure are proxies. MT5 bid/ask can differ from the provider OHLC. Targets are R-multiples; nearby confirmed levels are context, not automatic profit promises. Paper fills are illustrative; cost estimates, slippage and broker execution differ.

## 6. Testing / maintenance

Run `npm test` with Node 20+ (tests use Node built-in test runner; production packages are listed in package.json). This package includes legacy tests for preserved features and new V9 integration tests. See TEST_RESULTS.md. All synthetic or mocked; no live provider, hosted Netlify, or physical iPhone verification has been performed. A headless browser could not start in the build environment; frontend test is a simulated DOM test, not a rendered iPhone screenshot.
