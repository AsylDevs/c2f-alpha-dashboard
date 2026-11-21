// Read-only proxy to the public QuantCo leaderboard API (it sends no CORS headers).
// Only whitelisted endpoints and params are forwarded; no keys are involved.
const UPSTREAM = "https://c2f.public.quantco.cloud/leaderboard/api/";
const ALLOWED = {
  standings: [],
  matrix: ["page", "game_limit"],
  games: ["page", "page_size", "completed_only"],
  performance: ["team"],
  matchup: ["team"],
  transactions: ["game_id", "team", "line_item"],
};

export default async function handler(req, res) {
  const ep = String(req.query.ep || "");
  if (!(ep in ALLOWED)) return res.status(400).json({ error: "unknown endpoint" });
  const qs = new URLSearchParams();
  for (const k of ALLOWED[ep]) if (req.query[k] != null) qs.set(k, String(req.query[k]));
  try {
    const r = await fetch(UPSTREAM + ep + (qs.toString() ? "?" + qs : ""));
    const body = await r.text();
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "s-maxage=20, stale-while-revalidate=60");
    res.status(r.status).send(body);
  } catch (e) {
    res.status(502).json({ error: "upstream unreachable" });
  }
}
