# ExitDoor — Superteam × CoinGecko Long Tail submission draft

**Track:** Analytics, Data & Media
**One-liner:** Long-tail Solana tokens quote a price. ExitDoor measures whether
you can actually leave at it.

## Problem

CoinGecko's long tail is where the interesting Solana tokens live — and where
quoted prices lie. A token can show a $100M FDV while its pools hold $20K of
reserve: the first real seller *is* the crash. Existing dashboards rank by
price, FDV and volume, none of which answer the only question that matters
before entering a thin token: **how much can exit, and at what cost?**

## What we built

A live radar + per-mint checker that turns CoinGecko market/DEX data and
Solana on-chain facts into an explainable **Exit Score (0–100, A–F)**:

1. **Exit capacity** at 10/25/50% price impact, derived from total pool reserve.
2. **Paper-valuation ratio** — exit capacity as a share of FDV.
3. **Holder concentration** — top-10 share of supply from Solana RPC.
4. **Mint/freeze authority** — read directly from the mint account.
5. **Wash-trading check** — 24h volume as a multiple of reserve.
6. **Pool age** — oldest pool creation time.

Every score ships with plain-English reasons ("Paper valuation: FDV is $190M
but under 0.1% of it can exit within 10% impact") and a data-coverage figure;
missing inputs are labelled *unknown* and excluded, never zero-scored.

The radar streams trending + newly created Solana pools ranked by reserve with
a quick score; clicking any row (or pasting any mint) runs the full check.

## CoinGecko API endpoints used

- `GET /coins/markets?vs_currency=usd&category=solana-ecosystem`
- `GET /search/trending`
- `GET /onchain/networks/solana/trending_pools`
- `GET /onchain/networks/solana/new_pools`
- `GET /onchain/networks/solana/tokens/{mint}?include=top_pools`
- `GET /onchain/networks/solana/tokens/{mint}/info`
- `GET /onchain/networks/solana/tokens/{mint}/pools`
- `GET /onchain/simple/networks/solana/token_price/{mint}`

Pro/Analyst key via `COINGECKO_PRO_API_KEY` (server-side only); demo and
public tiers also supported so judges can run it with zero setup. Attribution:
"Powered by CoinGecko API" in UI footer and README.

## Solana integration

Read-only mainnet JSON-RPC: `getAccountInfo` (mint/freeze authority),
`getTokenLargestAccounts` + `getTokenSupply` (concentration), `getSlot`.
No wallet connect, no signing, no trading — analytics only.

## Run it

```bash
node server.mjs     # http://localhost:4173 — no dependencies, no build
node --test test/score.test.mjs   # scoring-model unit tests
```

## Honest limitations

Exit capacity uses a constant-product approximation over aggregated reserve;
concentrated-liquidity pools differ in detail. Holder share counts token
accounts, so pool/LP accounts can inflate concentration for some tokens —
the UI shows the raw share so users can judge. Not financial advice.
