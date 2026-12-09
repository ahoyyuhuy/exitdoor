// ExitDoor — Solana long-tail exit-liquidity radar.
// Zero-dependency Node server: static UI + JSON API proxying CoinGecko
// (market + onchain DEX data) and Solana RPC (authority + holders).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cg from './lib/coingecko.mjs';
import { mintFacts, rpcSlot } from './lib/solana.mjs';
import { scoreToken, exitCapacityUsd } from './lib/score.mjs';
import { sampleRadar, sampleToken } from './lib/sample.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const PORT = Number(process.env.PORT || 4173);
const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const num = (v) => (v == null || v === '' ? null : Number(v));

function poolRow(p, included) {
  const a = p.attributes ?? {};
  const baseId = p.relationships?.base_token?.data?.id ?? '';
  const mint = baseId.replace(/^solana_/, '');
  const base = included?.find((i) => i.id === baseId)?.attributes ?? {};
  const dexId = p.relationships?.dex?.data?.id ?? '';
  const reserve = num(a.reserve_in_usd);
  return {
    mint, symbol: base.symbol ?? a.name?.split(' / ')[0] ?? '?',
    name: base.name ?? a.name ?? '',
    pool: a.address, poolName: a.name, dex: dexId,
    priceUsd: num(a.base_token_price_usd),
    fdvUsd: num(a.fdv_usd), marketCapUsd: num(a.market_cap_usd),
    reserveUsd: reserve,
    volume24hUsd: num(a.volume_usd?.h24),
    change24h: num(a.price_change_percentage?.h24),
    txns24h: a.transactions?.h24 ?? null,
    poolAgeDays: a.pool_created_at
      ? (Date.now() - Date.parse(a.pool_created_at)) / 86_400_000 : null,
    exit10Usd: reserve ? exitCapacityUsd(reserve, 0.10) : null,
  };
}

async function radar() {
  const [trend, fresh, markets] = await Promise.allSettled([
    cg.trendingPools(), cg.newPools(), cg.solanaMarkets(30),
  ]);
  const rows = new Map();
  for (const r of [trend, fresh]) {
    if (r.status !== 'fulfilled') continue;
    for (const p of r.value.data ?? []) {
      const row = poolRow(p, r.value.included);
      if (!row.mint || rows.has(row.mint)) continue;
      // quick score from pool facts only (no RPC per row — keeps radar fast)
      const s = scoreToken({
        totalReserveUsd: row.reserveUsd, fdvUsd: row.fdvUsd,
        volume24hUsd: row.volume24hUsd, poolAgeDays: row.poolAgeDays,
      });
      rows.set(row.mint, { ...row, quickScore: s.score, grade: s.grade });
    }
  }
  if (!rows.size) throw new Error('no live pool data');
  return {
    mode: 'live', tier: cg.cgTier, at: new Date().toISOString(),
    pools: [...rows.values()].sort((a, b) => (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0)),
    markets: markets.status === 'fulfilled'
      ? markets.value.map((m) => ({
          id: m.id, symbol: m.symbol, name: m.name, priceUsd: m.current_price,
          marketCapUsd: m.market_cap, fdvUsd: m.fully_diluted_valuation,
          volume24hUsd: m.total_volume, change24h: m.price_change_percentage_24h,
          rank: m.market_cap_rank,
        }))
      : [],
  };
}

async function tokenDetail(mint) {
  const [onchain, info, poolsRes, price, facts] = await Promise.allSettled([
    cg.tokenOnchain(mint), cg.tokenInfo(mint), cg.tokenPools(mint),
    cg.tokenPrice(mint), mintFacts(mint),
  ]);
  if (onchain.status !== 'fulfilled' && facts.status !== 'fulfilled') {
    throw new Error('token not found in CoinGecko onchain or Solana RPC');
  }
  const a = onchain.status === 'fulfilled' ? onchain.value.data?.attributes ?? {} : {};
  const inf = info.status === 'fulfilled' ? info.value.data?.attributes ?? {} : {};
  const pools = poolsRes.status === 'fulfilled'
    ? (poolsRes.value.data ?? []).map((p) => poolRow(p, poolsRes.value.included))
    : [];
  const f = facts.status === 'fulfilled' ? facts.value : {};
  const totalReserve = num(a.total_reserve_in_usd)
    ?? pools.reduce((s, p) => s + (p.reserveUsd ?? 0), 0) ?? null;
  const volume24h = pools.reduce((s, p) => s + (p.volume24hUsd ?? 0), 0) || null;
  const oldest = pools.reduce((m, p) => Math.max(m, p.poolAgeDays ?? 0), 0) || null;
  // CoinGecko info reports authority as "no" when revoked (per API docs).
  const cgMintAuth = inf.mint_authority === 'no' ? null : inf.mint_authority;
  const cgFreezeAuth = inf.freeze_authority === 'no' ? null : inf.freeze_authority;

  const token = {
    mint,
    symbol: a.symbol ?? inf.symbol ?? '?',
    name: a.name ?? inf.name ?? '',
    imageUrl: a.image_url ?? inf.image_url ?? null,
    priceUsd: num(a.price_usd),
    fdvUsd: num(a.fdv_usd),
    marketCapUsd: num(a.market_cap_usd),
    totalReserveUsd: totalReserve || null,
    volume24hUsd: num(a.volume_usd?.h24) ?? volume24h,
    change24h: num(a.price_change_percentage?.h24),
    poolAgeDays: oldest,
    top10Share: f.top10Share ?? null,
    top1Share: f.top1Share ?? null,
    mintAuthority: (f.mintAuthority !== undefined ? f.mintAuthority : cgMintAuth) ?? null,
    freezeAuthority: (f.freezeAuthority !== undefined ? f.freezeAuthority : cgFreezeAuth) ?? null,
    authorityKnown: f.mintAuthority !== undefined || cgMintAuth !== undefined,
    decimals: f.decimals ?? a.decimals ?? null,
    pools: pools.slice(0, 8),
    largestAccounts: f.largestAccounts ?? [],
    gtScore: inf.gt_score ?? null,
  };
  if (!token.priceUsd && !token.totalReserveUsd && token.symbol === '?') {
    throw new Error('upstream rate-limited or token unknown');
  }
  const scored = token.authorityKnown ? token
    : { ...token, mintAuthority: undefined, freezeAuthority: undefined };
  return { mode: 'live', tier: cg.cgTier, at: new Date().toISOString(), token, score: scoreToken(scored) };
}

const json = (res, code, body) => {
  res.writeHead(code, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/api/health') {
      return json(res, 200, { ok: true, tier: cg.cgTier, solanaSlot: await rpcSlot(), endpoints: cg.endpointsUsed });
    }
    if (url.pathname === '/api/radar') {
      try { return json(res, 200, await radar()); }
      catch (e) {
        return json(res, 200, {
          mode: 'sample', tier: cg.cgTier, at: new Date().toISOString(),
          note: `Live CoinGecko data unavailable (${e.message}). Showing labelled SAMPLE data.`,
          pools: sampleRadar.map((r) => {
            const s = scoreToken({ totalReserveUsd: r.reserveUsd, fdvUsd: r.fdvUsd, volume24hUsd: r.volume24hUsd, poolAgeDays: r.poolAgeDays });
            return { ...r, exit10Usd: exitCapacityUsd(r.reserveUsd, 0.10), quickScore: s.score, grade: s.grade };
          }),
          markets: [],
        });
      }
    }
    const m = url.pathname.match(/^\/api\/token\/([^/]+)$/);
    if (m) {
      const mint = decodeURIComponent(m[1]);
      if (!MINT_RE.test(mint)) return json(res, 400, { error: 'Not a valid Solana mint address.' });
      try { return json(res, 200, await tokenDetail(mint)); }
      catch (e) {
        return json(res, 200, {
          mode: 'sample', tier: cg.cgTier, at: new Date().toISOString(),
          note: `Live lookup failed (${e.message}). Showing labelled SAMPLE token.`,
          token: sampleToken, score: scoreToken(sampleToken),
        });
      }
    }
    // static files
    const path = normalize(join(ROOT, url.pathname === '/' ? 'index.html' : url.pathname));
    if (!path.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
    const body = await readFile(path);
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
  }
});

server.listen(PORT, () => console.log(`ExitDoor on http://localhost:${PORT} (CoinGecko tier: ${cg.cgTier})`));
