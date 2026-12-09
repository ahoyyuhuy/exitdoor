// ExitDoor scoring — pure functions, no I/O. Unit-tested in test/score.test.mjs.
//
// Core idea: a long-tail token's quoted price is only real for as much size as
// its pools can absorb. For a constant-product pool with total reserve R
// (quote side ≈ R/2), selling S USD worth at spot moves the price by roughly
// S / (R/2 + S). Inverting that gives the "exit capacity" at a slippage budget.

export function exitCapacityUsd(reserveUsd, slippage) {
  if (!reserveUsd || reserveUsd <= 0 || slippage <= 0 || slippage >= 1) return 0;
  const quoteSide = reserveUsd / 2;
  return (slippage * quoteSide) / (1 - slippage);
}

export function priceImpact(reserveUsd, sellUsd) {
  if (!reserveUsd || reserveUsd <= 0 || sellUsd <= 0) return 1;
  const quoteSide = reserveUsd / 2;
  return sellUsd / (quoteSide + sellUsd);
}

const clamp = (x, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, x));
// log-scale helper: value at `floor` -> 0, at `ceil` -> 100
const logScore = (v, floor, ceil) => {
  if (!v || v <= 0) return 0;
  return clamp(((Math.log10(v) - Math.log10(floor)) / (Math.log10(ceil) - Math.log10(floor))) * 100);
};

/**
 * @param {object} t normalized token facts; missing fields score as unknown
 *   (excluded from the weighted average, listed in `unknowns`).
 * Returns { score 0-100 (higher = safer exit), grade, components, exit, reasons, unknowns }
 */
export function scoreToken(t) {
  const components = [];
  const reasons = [];
  const unknowns = [];
  const add = (key, label, weight, value, note) => {
    if (value == null || Number.isNaN(value)) { unknowns.push(label); return; }
    components.push({ key, label, weight, value: Math.round(clamp(value)), note });
  };

  const reserve = t.totalReserveUsd ?? null;
  const exit10 = reserve ? exitCapacityUsd(reserve, 0.10) : null;
  const exit25 = reserve ? exitCapacityUsd(reserve, 0.25) : null;
  const exit50 = reserve ? exitCapacityUsd(reserve, 0.50) : null;

  // 1. Absolute exit depth: can a normal holder actually leave?
  add('exitDepth', 'Exit depth (10% slippage)', 30,
    exit10 == null ? null : logScore(exit10, 100, 1_000_000),
    exit10 == null ? '' : `$${fmt(exit10)} can exit within ~10% price impact`);
  if (exit10 != null && exit10 < 1000) reasons.push(`Exit door is tiny: only ~$${fmt(exit10)} can be sold within 10% impact.`);
  if (exit10 != null && exit10 >= 100_000) reasons.push(`Deep exit: ~$${fmt(exit10)} can be sold within 10% impact.`);

  // 2. Exit capacity relative to FDV — the long-tail trap ratio.
  const fdv = t.fdvUsd ?? null;
  const exitRatio = exit10 != null && fdv ? exit10 / fdv : null;
  add('exitRatio', 'Exit capacity vs FDV', 20,
    exitRatio == null ? null : logScore(exitRatio, 0.0001, 0.05),
    exitRatio == null ? '' : `${(exitRatio * 100).toFixed(3)}% of FDV can exit within 10%`);
  if (exitRatio != null && exitRatio < 0.001) reasons.push(`Paper valuation: FDV is $${fmt(fdv)} but under 0.1% of it can exit within 10% impact.`);

  // 3. Holder concentration (top-10 share of supply, from Solana RPC).
  add('holders', 'Holder concentration (top 10)', 20,
    t.top10Share == null ? null : clamp(100 - Math.max(0, t.top10Share - 0.10) * 160),
    t.top10Share == null ? '' : `top 10 hold ${(t.top10Share * 100).toFixed(1)}% of supply`);
  if (t.top10Share != null && t.top10Share > 0.5) reasons.push(`Top 10 wallets hold ${(t.top10Share * 100).toFixed(0)}% of supply — one seller can close the exit.`);
  if (t.top1Share != null && t.top1Share > 0.25) reasons.push(`Largest wallet alone holds ${(t.top1Share * 100).toFixed(0)}% of supply.`);

  // 4. Mint / freeze authority still live.
  let auth = null;
  if (t.mintAuthority !== undefined || t.freezeAuthority !== undefined) {
    auth = 100;
    if (t.mintAuthority) { auth -= 55; reasons.push('Mint authority is still active — supply can be inflated.'); }
    if (t.freezeAuthority) { auth -= 45; reasons.push('Freeze authority is still active — balances can be frozen.'); }
    if (!t.mintAuthority && !t.freezeAuthority) reasons.push('Mint and freeze authorities are revoked.');
  }
  add('authority', 'Mint/freeze authority revoked', 15, auth, '');

  // 5. Volume authenticity: 24h volume vs reserve. Extreme churn = wash risk.
  const churn = t.volume24hUsd != null && reserve ? t.volume24hUsd / reserve : null;
  add('churn', 'Volume vs liquidity (wash check)', 10,
    churn == null ? null : churn <= 2 ? 90 : churn <= 5 ? 65 : churn <= 15 ? 40 : 15,
    churn == null ? '' : `24h volume is ${churn.toFixed(1)}× total reserve`);
  if (churn != null && churn > 15) reasons.push(`24h volume is ${churn.toFixed(0)}× the reserve — churn pattern consistent with wash trading.`);

  // 6. Pool age.
  add('age', 'Oldest pool age', 5,
    t.poolAgeDays == null ? null : logScore(t.poolAgeDays + 1, 1, 365),
    t.poolAgeDays == null ? '' : `oldest pool ~${Math.round(t.poolAgeDays)} days old`);
  if (t.poolAgeDays != null && t.poolAgeDays < 2) reasons.push('Oldest pool is under 2 days old — no track record.');

  const totalWeight = components.reduce((s, c) => s + c.weight, 0);
  const score = totalWeight
    ? Math.round(components.reduce((s, c) => s + c.value * c.weight, 0) / totalWeight)
    : null;
  const grade = score == null ? '?' : score >= 75 ? 'A' : score >= 60 ? 'B' : score >= 45 ? 'C' : score >= 30 ? 'D' : 'F';

  return {
    score, grade, components, reasons, unknowns,
    exit: { at10: exit10, at25: exit25, at50: exit50, reserveUsd: reserve, exitRatioOfFdv: exitRatio },
    coverage: totalWeight, // out of 100 — how much of the model had data
  };
}

export function fmt(n) {
  if (n == null || Number.isNaN(n)) return '—';
  if (Math.abs(n) >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (Math.abs(n) >= 1e3) return (n / 1e3).toFixed(1) + 'K';
  return n.toFixed(n < 10 ? 2 : 0);
}
