// ExitDoor static demo (GitHub Pages): same scoring model as server.mjs,
// calling CoinGecko public endpoints + CoinGecko's public onchain API
// (GeckoTerminal) and a public Solana RPC directly from the browser.
// No API key is embedded or needed. The full server version uses the
// hackathon Analyst key server-side via COINGECKO_PRO_API_KEY.
import { scoreToken, exitCapacityUsd } from './score.mjs';
import { sampleRadar, sampleToken } from './sample.mjs';

const GT = 'https://api.geckoterminal.com/api/v2';
const CG = 'https://api.coingecko.com/api/v3';
const RPC = 'https://solana-rpc.publicnode.com';
const $ = (s) => document.querySelector(s);
const num = (v) => (v == null || v === '' ? null : Number(v));
const fmt = (n) => n == null || Number.isNaN(n) ? '—'
  : Math.abs(n) >= 1e9 ? '$' + (n / 1e9).toFixed(2) + 'B'
  : Math.abs(n) >= 1e6 ? '$' + (n / 1e6).toFixed(2) + 'M'
  : Math.abs(n) >= 1e3 ? '$' + (n / 1e3).toFixed(1) + 'K'
  : '$' + n.toFixed(2);
const price = (n) => n == null ? '—' : '$' + (n < 0.01 ? n.toPrecision(3) : n.toFixed(4));
const pct = (n) => n == null ? '—' : `<span class="${n >= 0 ? 'pos' : 'neg'}">${n >= 0 ? '+' : ''}${n.toFixed(1)}%</span>`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function getJson(url) {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
async function rpc(method, params) {
  const res = await fetch(RPC, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
  const body = await res.json();
  if (body.error) throw new Error(body.error.message);
  return body.result;
}

function setMode(mode, note) {
  const el = $('#mode');
  if (mode === 'sample') {
    el.className = 'mode sample';
    el.textContent = '⚠ SAMPLE DATA — ' + (note || 'live data unavailable');
  } else {
    el.className = 'mode';
    el.textContent = `● Live · CoinGecko public tier · ${new Date().toLocaleTimeString()}`;
  }
}

function poolRow(p, included) {
  const a = p.attributes ?? {};
  const baseId = p.relationships?.base_token?.data?.id ?? '';
  const mint = baseId.replace(/^solana_/, '');
  const base = included?.find((i) => i.id === baseId)?.attributes ?? {};
  const reserve = num(a.reserve_in_usd);
  return {
    mint, symbol: base.symbol ?? a.name?.split(' / ')[0] ?? '?',
    name: base.name ?? a.name ?? '', poolName: a.name,
    dex: p.relationships?.dex?.data?.id ?? '',
    priceUsd: num(a.base_token_price_usd), fdvUsd: num(a.fdv_usd),
    reserveUsd: reserve, volume24hUsd: num(a.volume_usd?.h24),
    change24h: num(a.price_change_percentage?.h24),
    poolAgeDays: a.pool_created_at ? (Date.now() - Date.parse(a.pool_created_at)) / 86400000 : null,
    exit10Usd: reserve ? exitCapacityUsd(reserve, 0.10) : null,
  };
}

async function loadRadar() {
  let pools;
  try {
    const [trend, fresh] = await Promise.allSettled([
      getJson(`${GT}/networks/solana/trending_pools?include=base_token,dex&page=1`),
      getJson(`${GT}/networks/solana/new_pools?include=base_token,dex&page=1`),
      getJson(`${CG}/coins/markets?vs_currency=usd&category=solana-ecosystem&order=market_cap_desc&per_page=30&page=1`),
    ]);
    const rows = new Map();
    for (const r of [trend, fresh]) {
      if (r.status !== 'fulfilled') continue;
      for (const p of r.value.data ?? []) {
        const row = poolRow(p, r.value.included);
        if (!row.mint || rows.has(row.mint)) continue;
        const s = scoreToken({ totalReserveUsd: row.reserveUsd, fdvUsd: row.fdvUsd, volume24hUsd: row.volume24hUsd, poolAgeDays: row.poolAgeDays });
        rows.set(row.mint, { ...row, quickScore: s.score, grade: s.grade });
      }
    }
    if (!rows.size) throw new Error('no live pool data');
    pools = [...rows.values()].sort((a, b) => (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0));
    setMode('live');
  } catch (e) {
    setMode('sample', `Live CoinGecko data unavailable (${e.message}). Showing labelled SAMPLE data.`);
    pools = sampleRadar.map((r) => {
      const s = scoreToken({ totalReserveUsd: r.reserveUsd, fdvUsd: r.fdvUsd, volume24hUsd: r.volume24hUsd, poolAgeDays: r.poolAgeDays });
      return { ...r, exit10Usd: exitCapacityUsd(r.reserveUsd, 0.10), quickScore: s.score, grade: s.grade };
    });
  }
  $('#radar tbody').innerHTML = pools.map((p) => `
    <tr data-mint="${esc(p.mint)}">
      <td><b>${esc(p.symbol)}</b> <span class="sub">${esc(p.name)}</span></td>
      <td>${esc(p.dex)}</td><td>${price(p.priceUsd)}</td><td>${fmt(p.fdvUsd)}</td>
      <td>${fmt(p.reserveUsd)}</td><td><b>${fmt(p.exit10Usd)}</b></td>
      <td>${fmt(p.volume24hUsd)}</td><td>${pct(p.change24h)}</td>
      <td>${p.poolAgeDays == null ? '—' : Math.round(p.poolAgeDays) + 'd'}</td>
      <td><span class="grade g${esc(p.grade)}">${esc(p.grade)} ${p.quickScore ?? '—'}</span></td>
    </tr>`).join('') || '<tr><td colspan="10">No pools returned.</td></tr>';
  document.querySelectorAll('#radar tbody tr[data-mint]').forEach((tr) =>
    tr.addEventListener('click', () => lookup(tr.dataset.mint)));
}

async function mintFacts(mint) {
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
  }
  if (largest.status === 'fulfilled' && supply.status === 'fulfilled') {
    const total = Number(supply.value?.value?.uiAmount);
    const accounts = largest.value?.value ?? [];
    if (total > 0 && accounts.length) {
      const shares = accounts.map((a) => Number(a.uiAmount) / total);
      out.top1Share = shares[0] ?? null;
      out.top10Share = shares.slice(0, 10).reduce((s, x) => s + x, 0);
    }
  }
  return out;
}

async function lookup(mint) {
  $('#mint').value = mint;
  const box = $('#detail');
  box.innerHTML = '<p class="sub">Measuring exit, holders and authorities…</p>';
  let token, score;
  try {
    const [onchain, info, poolsRes, facts] = await Promise.allSettled([
      getJson(`${GT}/networks/solana/tokens/${mint}?include=top_pools`),
      getJson(`${GT}/networks/solana/tokens/${mint}/info`),
      getJson(`${GT}/networks/solana/tokens/${mint}/pools?include=dex&page=1`),
      mintFacts(mint),
    ]);
    if (onchain.status !== 'fulfilled' && facts.status !== 'fulfilled') throw new Error('token not found');
    const a = onchain.status === 'fulfilled' ? onchain.value.data?.attributes ?? {} : {};
    const inf = info.status === 'fulfilled' ? info.value.data?.attributes ?? {} : {};
    const pools = poolsRes.status === 'fulfilled' ? (poolsRes.value.data ?? []).map((p) => poolRow(p, poolsRes.value.included)) : [];
    const f = facts.status === 'fulfilled' ? facts.value : {};
    const totalReserve = num(a.total_reserve_in_usd) ?? pools.reduce((s, p) => s + (p.reserveUsd ?? 0), 0);
    token = {
      mint, symbol: a.symbol ?? inf.symbol ?? '?', name: a.name ?? inf.name ?? '',
      priceUsd: num(a.price_usd), fdvUsd: num(a.fdv_usd),
      totalReserveUsd: totalReserve || null,
      volume24hUsd: num(a.volume_usd?.h24) ?? (pools.reduce((s, p) => s + (p.volume24hUsd ?? 0), 0) || null),
      poolAgeDays: pools.reduce((m, p) => Math.max(m, p.poolAgeDays ?? 0), 0) || null,
      top10Share: f.top10Share ?? null, top1Share: f.top1Share ?? null,
      mintAuthority: f.mintAuthority ?? null, freezeAuthority: f.freezeAuthority ?? null,
      authorityKnown: f.mintAuthority !== undefined,
      pools: pools.slice(0, 8),
    };
    if (!token.priceUsd && !token.totalReserveUsd && token.symbol === '?') throw new Error('upstream rate-limited or token unknown');
    score = scoreToken(token.authorityKnown ? token : { ...token, mintAuthority: undefined, freezeAuthority: undefined });
    setMode('live');
  } catch (e) {
    setMode('sample', `Live lookup failed (${e.message}). Showing labelled SAMPLE token.`);
    token = sampleToken; score = scoreToken(sampleToken);
  }
  const t = token, s = score;
  box.innerHTML = `
  <div class="detail">
    <div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap">
      <div class="scorebig"><span class="grade g${esc(s.grade)}" style="font-size:30px;padding:6px 14px">${esc(s.grade)}</span> ${s.score ?? '—'}<span class="sub">/100 exit score</span></div>
      <div><b style="font-size:20px">${esc(t.symbol)}</b> ${esc(t.name)}<br>
      <span class="sub">${esc(t.mint)}</span><br>
      <span class="sub">data coverage ${s.coverage}/100${s.unknowns.length ? ' · unknown: ' + esc(s.unknowns.join(', ')) : ''}</span></div>
    </div>
    <div class="grid">
      <div class="stat"><b>${price(t.priceUsd)}</b><span>price</span></div>
      <div class="stat"><b>${fmt(t.fdvUsd)}</b><span>FDV</span></div>
      <div class="stat"><b>${fmt(t.totalReserveUsd)}</b><span>total pool reserve</span></div>
      <div class="stat"><b>${fmt(s.exit.at10)}</b><span>can exit ≤10% impact</span></div>
      <div class="stat"><b>${fmt(s.exit.at25)}</b><span>can exit ≤25% impact</span></div>
      <div class="stat"><b>${fmt(s.exit.at50)}</b><span>can exit ≤50% impact</span></div>
      <div class="stat"><b>${t.top10Share == null ? '—' : (t.top10Share * 100).toFixed(1) + '%'}</b><span>top-10 holder share</span></div>
      <div class="stat"><b>${!t.authorityKnown ? 'unknown' : (t.mintAuthority ? 'ACTIVE' : 'revoked') + ' / ' + (t.freezeAuthority ? 'ACTIVE' : 'revoked')}</b><span>mint / freeze authority</span></div>
    </div>
    ${s.components.map((c) => `
      <div class="comp">${esc(c.label)} — <b>${c.value}</b> <span class="note">${esc(c.note)}</span>
      <div class="bar"><i style="width:${c.value}%"></i></div></div>`).join('')}
    <ul class="reasons">${s.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
    ${t.pools?.length ? `<p class="sub">Top pools: ${t.pools.map((p) => `${esc(p.poolName)} (${esc(p.dex)}, reserve ${fmt(p.reserveUsd)})`).join(' · ')}</p>` : ''}
  </div>`;
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

$('#lookup-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const mint = $('#mint').value.trim();
  if (mint) lookup(mint);
});
document.querySelectorAll('.chips button').forEach((b) =>
  b.addEventListener('click', () => lookup(b.dataset.mint)));

loadRadar().catch((e) => { $('#radar tbody').innerHTML = `<tr><td colspan="10" class="err">${esc(e.message)}</td></tr>`; });
