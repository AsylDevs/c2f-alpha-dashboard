// why.js: "why did we win or lose each game?", built ONLY from our own leaderboard transactions.
// Fair-play rule (CONTEXT.md, 21 Nov): never use other teams' rows of the Transactions tab.
// Every row used here involves us: our bill (issuer = us) or a bill we reviewed (reviewer = us).
// Payoffs: accepted -> reviewer pays min(a, c); rejected and a <= t -> pays 1.5a; rejected and a > t -> 0.
// So from our own rows: a 1.5x payment proves a bill was fair (a <= t), a 0 rejection proves it was above t.
(function (root) {
  const fmt = n => (n == null || !isFinite(n) ? "–" : Math.round(n).toLocaleString("en-US"));
  const short = s => (s.length > 42 ? s.slice(0, 40) + "…" : s);

  // GAME_LOG.md -> {game: {line: {item, a, b, median}}}, last "submitted" entry per game
  // (skips PHASE-1 fast submits and dry runs, which never reached the platform as final).
  function parseGameLog(md) {
    const out = {};
    for (const blk of String(md || "").split(/\n(?=## Game )/)) {
      const h = blk.match(/^## Game (\d+) - /);
      if (!h || !/status: \*\*submitted/.test(blk)) continue;
      const rows = {};
      for (const l of blk.split("\n")) {
        const m = l.match(/^\|\s*(\d+)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|\s*[\d.]+\s*\|\s*([^|]*)\|/);
        if (m) rows[+m[1]] = { a: +m[2], b: +m[3], median: +m[4], item: m[5].trim() };
      }
      if (Object.keys(rows).length) out[+h[1]] = rows;
    }
    return out;
  }

  function analyseGame(game, tx, team, log) {
    log = log || {};
    const ids = [...new Set(tx.map(t => t.line_item_index))].sort((p, q) => p - q);
    const G = { game, team, lines: [], inc: 0, cost: 0, net: 0, reasons: [] };
    for (const L of ids) {
      const lt = tx.filter(t => t.line_item_index === L), lg = log[L] || {};
      const mine = lt.filter(t => t.issuer === team);
      const got = lt.filter(t => t.reviewer === team && t.issuer !== team);
      const x = { L, item: lg.item || "", median: lg.median ?? null, logA: lg.a ?? null, logB: lg.b ?? null,
        n: mine.length, paid: 0, paid15: 0, rej0: 0, inc: 0,
        accN: 0, acc: 0, penN: 0, pen: 0, rejN: 0,
        inflN: 0, infl: 0, fairN: 0, fair: 0, unkN: 0, unk: 0,
        lo: 0, hi: Infinity, bLo: 0, bHi: Infinity, a: null, verdict: "", notes: [] };

      // Our bill on this line, as seen by each of the other teams.
      let aExact = null, aAcc = null, zero = false;
      for (const t of mine) {
        if (t.accepted) { if (t.amount > 0) { x.paid++; aAcc = Math.max(aAcc ?? 0, t.amount); } else zero = true; }
        else if (t.amount > 0) { x.paid15++; aExact = t.amount / 1.5; }
        else x.rej0++;
        x.inc += t.amount;
      }
      x.a = aExact ?? aAcc ?? (x.logA != null ? x.logA : zero ? 0 : null);

      // Bills other teams sent us on this line.
      for (const t of got) {
        if (t.accepted) { if (t.amount > 0) { x.accN++; x.acc += t.amount; x.bLo = Math.max(x.bLo, t.amount); } }
        else if (t.amount > 0) { x.penN++; x.pen += t.amount; x.bHi = Math.min(x.bHi, t.amount / 1.5); x.lo = Math.max(x.lo, t.amount / 1.5); }
        else x.rejN++;
      }
      // Bounds on t from our own rows only.
      if (x.paid15 && x.a) x.lo = Math.max(x.lo, x.a);   // someone paid 1.5x for our bill: a <= t
      if (x.rej0 && x.a) x.hi = Math.min(x.hi, x.a);     // someone paid 0 for our bill: a > t
      // Bills we accepted: provably above t if >= our own rejected price, provably fair if <= a proven-fair price.
      for (const t of got) if (t.accepted && t.amount > 0) {
        if (t.amount >= x.hi) { x.inflN++; x.infl += t.amount; }
        else if (t.amount <= x.lo) { x.fairN++; x.fair += t.amount; }
        else { x.unkN++; x.unk += t.amount; }
      }
      x.cost = x.acc + x.pen;
      x.net = x.inc - x.cost;
      judge(x, G);
      G.lines.push(x); G.inc += x.inc; G.cost += x.cost;
    }
    G.net = G.inc - G.cost;
    G.reasons.sort((p, q) => Math.abs(q.eur) - Math.abs(p.eur));
    return G;
  }

  // Verdict per line plus euro-weighted reasons. Negative eur = money lost or left on the table (lower bounds).
  function judge(x, G) {
    const nm = `L${x.L}${x.item ? " " + short(x.item) : ""}`;
    const add = (eur, kind, text, prov = true) => { const r = { eur, kind, line: x.L, text, label: nm, prov }; G.reasons.push(r); x.notes.push(r); };
    if (x.a === 0) {
      if (x.lo > 0) { x.verdict = "MISSED"; add(-x.n * x.lo, "missed", `we billed 0 but the line was covered (a ${fmt(x.lo)} bill was fair), so we missed ≥ ${fmt(x.n * x.lo)}`); }
      else if (x.rejN && !x.accN && !x.penN) x.verdict = "ZERO OK";  // every positive bill we saw was above t
      else x.verdict = "ZERO";
    } else if (x.a == null) {
      x.verdict = "?";
    } else if (x.rej0) {
      x.verdict = "OVERSHOT";
      const miss = x.lo > 0 ? x.rej0 * x.lo : null;
      add(miss != null ? -miss : -0.5 * x.rej0 * x.a, "overshoot",
        `billed ${fmt(x.a)}${x.median ? ` (median ${fmt(x.median)})` : ""}, above t: ${x.rej0} of ${x.n} paid nothing` +
        (miss != null ? `; a fair bill (t ≥ ${fmt(x.lo)}) would have earned ≥ ${fmt(miss)} from them` : ""), miss != null);
      if (x.paid) add(x.inc, "windfall", `${x.paid} lax insurer${x.paid > 1 ? "s" : ""} still paid our inflated bill (+${fmt(x.inc)})`);
    } else {
      if (x.lo > x.a * 1.03) {
        x.verdict = "UNDERSHOT";
        const left = (x.lo - x.a) * (x.paid + 1.5 * x.paid15);
        add(-left, "undershoot", `billed ${fmt(x.a)} but t ≥ ${fmt(x.lo)}, so we left ≥ ${fmt(left)} on the table`);
      } else x.verdict = x.paid15 ? "FAIR" : "PAID";
      if (x.inc > 0) add(x.inc, "income", `earned ${fmt(x.inc)}: ${x.paid} paid, ${x.paid15} rejected our fair bill and paid 1.5×`);
    }
    if (x.pen > 0) add(-x.pen / 3, "penalty", `we rejected ${x.penN} fair bill${x.penN > 1 ? "s" : ""} (b too low, t ≥ ${fmt(x.lo)}): paid ${fmt(x.pen)} at 1.5×, ${fmt(x.pen / 3)} of it pure penalty`);
    if (x.infl > 0) add(-x.infl, "inflated", `we accepted ${x.inflN} bill${x.inflN > 1 ? "s" : ""} above t (≥ our own rejected ${fmt(x.hi)}): paid ${fmt(x.infl)} for nothing`);
  }

  // Totals per leak type across games.
  function leaks(games) {
    const s = { overshoot: [0, 0], undershoot: [0, 0], missed: [0, 0], penalty: [0, 0], inflated: [0, 0], windfall: [0, 0], unk: [0, 0] };
    for (const G of games) {
      for (const r of G.reasons) if (s[r.kind]) { s[r.kind][0]++; if (r.prov) s[r.kind][1] += r.eur; }
      for (const x of G.lines) { s.unk[0] += x.unkN; s.unk[1] += x.unk; }
    }
    return s;
  }

  // Insurer side of a game in one sentence: what we paid and how much of it our own rows can classify.
  function insurerSummary(G) {
    let n = 0, fair = 0, infl = 0, unk = 0, pen = 0, penN = 0;
    for (const x of G.lines) { n += x.accN; fair += x.fair; infl += x.infl; unk += x.unk; pen += x.pen; penN += x.penN; }
    if (!G.cost) return null;
    const parts = [];
    if (fair) parts.push(`${fmt(fair)} provably fair`);
    if (infl) parts.push(`${fmt(infl)} provably above t`);
    if (unk) parts.push(`${fmt(unk)} not provable either way from our own rows`);
    return `as insurer we paid ${fmt(G.cost)}: ${n} accepted bill${n === 1 ? "" : "s"}` +
      (penN ? ` plus ${penN} penalt${penN === 1 ? "y" : "ies"} (${fmt(pen)})` : "") + (parts.length ? ` (${parts.join(", ")})` : "");
  }

  // Headline per game: for a loss, the biggest leaks plus the insurer bill; for a win, the biggest earner plus the biggest leak.
  function headline(G) {
    const neg = G.reasons.filter(r => r.eur < 0).sort((p, q) => p.eur - q.eur);
    const pos = G.reasons.filter(r => r.eur > 0).sort((p, q) => q.eur - p.eur);
    const out = (G.net < 0 ? neg.slice(0, 2) : [...pos.slice(0, 1), ...neg.slice(0, 1)]).map(r => `${r.label}: ${r.text}`);
    const ins = insurerSummary(G);
    if (G.net < 0 && ins && G.cost > G.inc) out.push(ins);
    return out;
  }

  root.C2FWhy = { parseGameLog, analyseGame, leaks, headline, insurerSummary, fmt };
})(typeof window !== "undefined" ? window : globalThis);
