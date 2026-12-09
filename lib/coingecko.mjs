// CoinGecko API client — three tiers, key read from environment only.
//   COINGECKO_PRO_API_KEY  -> pro-api.coingecko.com, header x-cg-pro-api-key
//                             (this is the hackathon Analyst plan tier)
//   COINGECKO_DEMO_API_KEY -> api.coingecko.com, header x-cg-demo-api-key
//   (no key)               -> api.coingecko.com public endpoints, and
//                             CoinGecko's public onchain API (GeckoTerminal)
//                             for DEX pool data with the same JSON:API schema.
const PRO_KEY = process.env.COINGECKO_PRO_API_KEY || '';
const DEMO_KEY = process.env.COINGECKO_DEMO_API_KEY || process.env.COINGECKO_API_KEY || '';

export const cgTier = PRO_KEY ? 'pro' : DEMO_KEY ? 'demo' : 'public';
const CG_BASE = PRO_KEY ? 'https://pro-api.coingecko.com/api/v3' : 'https://api.coingecko.com/api/v3';
const CG_HEADERS = PRO_KEY
  ? { 'x-cg-pro-api-key': PRO_KEY }
  : DEMO_KEY ? { 'x-cg-demo-api-key': DEMO_KEY } : {};
// Onchain (DEX) routes live under /onchain on CoinGecko hosts; the public
// no-key equivalent is api.geckoterminal.com/api/v2 with identical schema.
const ONCHAIN_BASE = (PRO_KEY || DEMO_KEY)
  ? `${CG_BASE}/onchain`
  : 'https://api.geckoterminal.com/api/v2';

const cache = new Map(); // url -> {at, data}
const TTL_MS = 60_000;

async function getJson(url, headers = {}) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.data;
  const res = await fetch(url, {
    headers: { accept: 'application/json', ...headers },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${new URL(url).pathname}`);
  const data = await res.json();
  cache.set(url, { at: Date.now(), data });
  return data;
}

const cg = (path) => getJson(`${CG_BASE}${path}`, CG_HEADERS);
const onchain = (path) => getJson(`${ONCHAIN_BASE}${path}`, CG_HEADERS);

// --- CoinGecko endpoints used (also listed in README/SUBMISSION) ---
export const endpointsUsed = [
  'GET /coins/markets?vs_currency=usd&category=solana-ecosystem (CoinGecko)',
  'GET /search/trending (CoinGecko)',
  'GET /onchain/networks/solana/trending_pools (CoinGecko Onchain)',
  'GET /onchain/networks/solana/new_pools (CoinGecko Onchain)',
  'GET /onchain/networks/solana/tokens/{mint}?include=top_pools (CoinGecko Onchain)',
  'GET /onchain/networks/solana/tokens/{mint}/info (CoinGecko Onchain)',
  'GET /onchain/networks/solana/tokens/{mint}/pools (CoinGecko Onchain)',
  'GET /onchain/simple/networks/solana/token_price/{mint} (CoinGecko Onchain)',
];

export const solanaMarkets = (perPage = 50) =>
  cg(`/coins/markets?vs_currency=usd&category=solana-ecosystem&order=market_cap_desc&per_page=${perPage}&page=1&price_change_percentage=24h,7d`);

export const trending = () => cg('/search/trending');

export const trendingPools = () =>
  onchain('/networks/solana/trending_pools?include=base_token,dex&page=1');

export const newPools = () =>
  onchain('/networks/solana/new_pools?include=base_token,dex&page=1');

export const tokenOnchain = (mint) =>
  onchain(`/networks/solana/tokens/${mint}?include=top_pools`);

export const tokenInfo = (mint) =>
  onchain(`/networks/solana/tokens/${mint}/info`);

export const tokenPools = (mint) =>
  onchain(`/networks/solana/tokens/${mint}/pools?include=dex&page=1`);

export const tokenPrice = (mint) =>
  onchain(`/simple/networks/solana/token_price/${mint}?include_24hr_vol=true&include_total_reserve_in_usd=true`);
