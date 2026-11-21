# Metrics dashboard

Static page + one Vercel function (`api/lb.js`) that proxies the public QuantCo leaderboard API (no CORS upstream, no keys).
Deploy: Vercel project with root directory `web/`. Default team `alpha`; switch via the dropdown or `?team=`.
