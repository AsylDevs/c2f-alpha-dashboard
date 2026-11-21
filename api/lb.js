// Read-only proxy to the public QuantCo leaderboard API (it sends no CORS headers).
// Only whitelisted endpoints and params are forwarded; no keys are involved.
const UPSTREAM = "https://c2f.public.quantco.cloud/leaderboard/api/";
// Fair-play rule (CONTEXT.md): transactions are only ever fetched for our own team, never another team's rows.
const OWN_TEAM = process.env.OWN_TEAM || "alpha";
// Our own decision log (item names, our a/b/median per line) from the live pipeline branch of the public team repo.
const GAMELOG_URLS = (process.env.GAMELOG_URL ||
  "https://raw.githubusercontent.com/Larsters/Start-MCN-2026-QuantCo/navneet-pipeline/GAME_LOG.md," +
  "https://raw.githubusercontent.com/Larsters/Start-MCN-2026-QuantCo/main/GAME_LOG.md").split(",");
const ALLOWED = {
  standings: [],
  matrix: ["page", "game_limit"],
  games: ["page", "page_size", "completed_only"],
  performance: ["team"],
  matchup: ["team"],
  transactions: ["game_id", "page"], // team is forced to OWN_TEAM below
};

export default async function handler(req, res) {
  const ep = String(req.query.ep || "");
  if (ep === "gamelog") {
    for (const url of GAMELOG_URLS) {
      try {
        const r = await fetch(url.trim());
        if (!r.ok) continue;
        res.setHeader("Content-Type", "text/markdown; charset=utf-8");
        res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=300");
        return res.status(200).send(await r.text());
      } catch (e) { /* try the next URL */ }
    }
    return res.status(502).send("");
  }
  if (!(ep in ALLOWED)) return res.status(400).json({ error: "unknown endpoint" });
  const qs = new URLSearchParams();
  for (const k of ALLOWED[ep]) if (req.query[k] != null) qs.set(k, String(req.query[k]));
  if (ep === "transactions") qs.set("team", OWN_TEAM);
  try {
    const r = await fetch(UPSTREAM + ep + (qs.toString() ? "?" + qs : ""));
    const body = await r.text();
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", ep === "transactions" ? "s-maxage=600, stale-while-revalidate=3600" : "s-maxage=20, stale-while-revalidate=60");
    res.status(r.status).send(body);
  } catch (e) {
    res.status(502).json({ error: "upstream unreachable" });
  }
}
