// Solana mainnet JSON-RPC (read-only): mint/freeze authority + holder concentration.
const RPC = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';

async function rpc(method, params, attempt = 0) {
  const res = await fetch(RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
  const body = await res.json();
  if (body.error) {
    // Public RPC rate-limits getTokenLargestAccounts hard; one backoff retry.
    if (body.error.code === 429 && attempt < 2) {
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      return rpc(method, params, attempt + 1);
    }
    throw new Error(`RPC ${method}: ${body.error.message}`);
  }
  return body.result;
}

export async function mintFacts(mint) {
  const [info, largest, supply] = await Promise.allSettled([
    rpc('getAccountInfo', [mint, { encoding: 'jsonParsed' }]),
    rpc('getTokenLargestAccounts', [mint]),
    rpc('getTokenSupply', [mint]),
  ]);
  const out = {};
  if (info.status === 'fulfilled' && info.value?.value?.data?.parsed?.info) {
    const i = info.value.value.data.parsed.info;
    out.mintAuthority = i.mintAuthority ?? null;
    out.freezeAuthority = i.freezeAuthority ?? null;
    out.decimals = i.decimals;
    out.supplyRaw = i.supply;
  }
  if (largest.status === 'fulfilled' && supply.status === 'fulfilled') {
    const total = Number(supply.value?.value?.uiAmount);
    const accounts = largest.value?.value ?? [];
    if (total > 0 && accounts.length) {
      const shares = accounts.map((a) => Number(a.uiAmount) / total);
      out.top1Share = shares[0] ?? null;
      out.top10Share = shares.slice(0, 10).reduce((s, x) => s + x, 0);
      out.largestAccounts = accounts.slice(0, 10).map((a, i) => ({
        address: a.address, uiAmount: a.uiAmount, share: shares[i],
      }));
    }
  }
  return out;
}

export const rpcSlot = async () => {
  try { return await rpc('getSlot', []); } catch { return null; }
};
