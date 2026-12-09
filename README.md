# 🚪 ExitDoor — Solana long-tail exit-liquidity radar

**Market & DEX data [Powered by CoinGecko API](https://www.coingecko.com/en/api)** · On-chain facts via Solana JSON-RPC

**Live demo:** https://ahoyyuhuy.github.io/exitdoor/ (static build in `docs/`, CoinGecko public tier, no key embedded) · **Demo video:** https://github.com/ahoyyuhuy/exitdoor/releases/download/demo-v1/exitdoor-demo.mp4

Built for the Superteam × CoinGecko **Long Tail** hackathon (Analytics, Data & Media track).

Long-tail Solana tokens quote a price. ExitDoor measures whether you can actually
*leave* at it. For any mint — or live from trending/new Solana pools — it computes:

- **Exit capacity**: how many dollars can be sold within ~10% / 25% / 50% price
  impact, derived from total pool reserve (constant-product approximation).
- **Paper-valuation ratio**: exit capacity vs FDV. A $100M FDV with a $5K exit
  door is a trap, not a market.
- **Holder concentration**: top-10 share of supply (Solana RPC).
- **Mint/freeze authority**: still live or revoked (Solana RPC mint account).
- **Wash check**: 24h volume as a multiple of reserve.
- **Pool age**, and an explainable 0–100 **Exit Score** (A–F) with plain-English
  reasons. Missing data is shown as *unknown* and excluded — never silently scored.

## Run

Requires Node ≥ 18. No dependencies, no build step.

```bash
node server.mjs          # http://localhost:4173
node --test test/score.test.mjs        # unit tests for the scoring model
```

## CoinGecko API usage

Key is read from the environment only (never committed, never sent to the browser):

| Env var | Tier | Host / header |
|---|---|---|
| `COINGECKO_PRO_API_KEY` | Pro / hackathon Analyst | `pro-api.coingecko.com`, `x-cg-pro-api-key` |
| `COINGECKO_DEMO_API_KEY` | Demo | `api.coingecko.com`, `x-cg-demo-api-key` |
| *(none)* | Public | `api.coingecko.com` public routes + CoinGecko public onchain API (`api.geckoterminal.com`, same JSON:API schema) |

Endpoints consumed:

- `GET /coins/markets?vs_currency=usd&category=solana-ecosystem` — Solana ecosystem market context
- `GET /search/trending` — trending assets
- `GET /onchain/networks/solana/trending_pools` — live radar
- `GET /onchain/networks/solana/new_pools` — fresh long-tail pools
- `GET /onchain/networks/solana/tokens/{mint}?include=top_pools` — price, FDV, total reserve
- `GET /onchain/networks/solana/tokens/{mint}/info` — metadata, GT score, authority flags
- `GET /onchain/networks/solana/tokens/{mint}/pools` — per-pool reserve/volume/age
- `GET /onchain/simple/networks/solana/token_price/{mint}` — spot price cross-check

Responses are cached 60s server-side to respect rate limits. If every live
upstream fails, the UI falls back to **clearly banner-labelled sample data**
(`lib/sample.mjs`) so a demo never shows a blank page — sample mode is never
presented as live.

## Solana usage

Read-only mainnet JSON-RPC (`SOLANA_RPC_URL`, default `api.mainnet-beta.solana.com`):
`getAccountInfo` (mint/freeze authority, decimals), `getTokenLargestAccounts`
+ `getTokenSupply` (holder concentration), `getSlot` (health). No wallet
connect, no signing, no trading.

## Layout

```
server.mjs        zero-dependency HTTP server + JSON API
lib/coingecko.mjs CoinGecko client (pro/demo/public tiers, cache)
lib/solana.mjs    Solana RPC facts
lib/score.mjs     pure scoring model (unit-tested)
lib/sample.mjs    labelled sample fallback
public/           UI (no framework)
test/             node --test suite
SUBMISSION.md     hackathon write-up draft
DEMO.md           demo script / screenshot checklist
```

Not financial advice. Exit capacity is a constant-product approximation across
aggregated reserve; concentrated-liquidity pools will differ in detail.
