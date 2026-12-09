// Clearly-labelled SAMPLE data — used only when every live upstream fails,
// so the demo never shows a blank page. The UI banners this mode loudly.
export const sampleRadar = [
  { mint: 'SAMPLE1111111111111111111111111111111111111', symbol: 'SMP1', name: 'Sample Deep Token', priceUsd: 0.42, fdvUsd: 42_000_000, reserveUsd: 3_800_000, volume24hUsd: 1_900_000, change24h: 4.2, poolAgeDays: 400, dex: 'raydium' },
  { mint: 'SAMPLE2222222222222222222222222222222222222', symbol: 'SMP2', name: 'Sample Thin Token', priceUsd: 0.0031, fdvUsd: 8_500_000, reserveUsd: 61_000, volume24hUsd: 940_000, change24h: -38.5, poolAgeDays: 3, dex: 'pumpswap' },
  { mint: 'SAMPLE3333333333333333333333333333333333333', symbol: 'SMP3', name: 'Sample Trap Token', priceUsd: 1.87, fdvUsd: 190_000_000, reserveUsd: 22_000, volume24hUsd: 12_000, change24h: 120.0, poolAgeDays: 1, dex: 'meteora' },
];

export const sampleToken = {
  mint: 'SAMPLE2222222222222222222222222222222222222',
  symbol: 'SMP2', name: 'Sample Thin Token',
  priceUsd: 0.0031, fdvUsd: 8_500_000, marketCapUsd: 5_100_000,
  totalReserveUsd: 61_000, volume24hUsd: 940_000, change24h: -38.5,
  poolAgeDays: 3, top10Share: 0.58, top1Share: 0.31,
  mintAuthority: 'SAMPLEauthority111111111111111111111111111', freezeAuthority: null,
  pools: [{ address: 'SAMPLEpool111111111111111111111111111111111', name: 'SMP2 / SOL', dex: 'pumpswap', reserveUsd: 61_000, volume24hUsd: 940_000, change24h: -38.5 }],
  largestAccounts: [],
};
