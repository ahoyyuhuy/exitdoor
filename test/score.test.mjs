import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exitCapacityUsd, priceImpact, scoreToken } from '../lib/score.mjs';

test('exit capacity inverts price impact', () => {
  const reserve = 200_000;
  for (const p of [0.10, 0.25, 0.50]) {
    const cap = exitCapacityUsd(reserve, p);
    assert.ok(Math.abs(priceImpact(reserve, cap) - p) < 1e-9, `p=${p}`);
  }
  assert.equal(exitCapacityUsd(0, 0.1), 0);
  assert.equal(exitCapacityUsd(null, 0.1), 0);
});

test('deep, clean token scores high', () => {
  const s = scoreToken({
    totalReserveUsd: 20_000_000, fdvUsd: 400_000_000, volume24hUsd: 10_000_000,
    top10Share: 0.18, top1Share: 0.04, mintAuthority: null, freezeAuthority: null, poolAgeDays: 700,
  });
  assert.ok(s.score >= 75, `score=${s.score}`);
  assert.equal(s.coverage, 100);
});

test('paper-FDV trap scores low and explains why', () => {
  const s = scoreToken({
    totalReserveUsd: 22_000, fdvUsd: 190_000_000, volume24hUsd: 12_000,
    top10Share: 0.72, top1Share: 0.4, mintAuthority: 'X', freezeAuthority: 'Y', poolAgeDays: 1,
  });
  assert.ok(s.score < 30, `score=${s.score}`);
  assert.ok(s.reasons.some((r) => r.includes('Paper valuation')));
  assert.ok(s.reasons.some((r) => r.includes('Mint authority')));
});

test('missing data is unknown, not zero-scored', () => {
  const s = scoreToken({ totalReserveUsd: 500_000, fdvUsd: 10_000_000 });
  assert.ok(s.unknowns.length >= 3);
  assert.ok(s.coverage < 100);
  assert.ok(s.score != null);
});
