# Metrics dashboard

Static page + one Vercel function (`api/lb.js`) that proxies the public QuantCo leaderboard API (no CORS upstream, no keys).
Deploy: Vercel project with root directory `web/`. Default team `alpha`; switch via the dropdown or `?team=`.

## Why we won or lost each game (`why.js`)
Per game and line, built **only from our own transactions** (the proxy forces `team=alpha` on `/transactions`; fair-play rule in CONTEXT.md) plus our `GAME_LOG.md` (item names, our a/b/median, read from the public team repo).
- A 1.5× payment proves a bill was fair (a ≤ t); a 0 rejection proves it was above t. That gives own-data bounds on t per line.
- Verdicts: OVERSHOT (our bill above t), UNDERSHOT (fair but below a proven t, lower bound on money left), MISSED (we billed 0 on a covered line), penalties (fair bills we rejected, 0.5× extra), provably inflated bills we accepted.
- Each game's computed net is checked against the leaderboard matrix (warning shown on mismatch).
