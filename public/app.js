const $ = (s) => document.querySelector(s);
const fmt = (n) => n == null || Number.isNaN(n) ? '—'
  : Math.abs(n) >= 1e9 ? '$' + (n / 1e9).toFixed(2) + 'B'
  : Math.abs(n) >= 1e6 ? '$' + (n / 1e6).toFixed(2) + 'M'
  : Math.abs(n) >= 1e3 ? '$' + (n / 1e3).toFixed(1) + 'K'
  : '$' + n.toFixed(2);
const price = (n) => n == null ? '—' : '$' + (n < 0.01 ? n.toPrecision(3) : n.toFixed(4));
const pct = (n) => n == null ? '—' : `<span class="${n >= 0 ? 'pos' : 'neg'}">${n >= 0 ? '+' : ''}${n.toFixed(1)}%</span>`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function setMode(data) {
  const el = $('#mode');
  if (data.mode === 'sample') {
    el.className = 'mode sample';
    el.textContent = '⚠ SAMPLE DATA — ' + (data.note || 'live data unavailable');
  } else {
    el.className = 'mode';
    el.textContent = `● Live · CoinGecko tier: ${data.tier} · ${new Date(data.at).toLocaleTimeString()}`;
  }
}

async function loadRadar() {
  const data = await (await fetch('/api/radar')).json();
  setMode(data);
  $('#radar tbody').innerHTML = data.pools.map((p) => `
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

async function lookup(mint) {
  $('#mint').value = mint;
  const box = $('#detail');
  box.innerHTML = '<p class="sub">Measuring exit, holders and authorities…</p>';
  let data;
  try {
    const res = await fetch('/api/token/' + encodeURIComponent(mint));
    data = await res.json();
    if (!res.ok) throw new Error(data.error || res.status);
  } catch (e) {
    box.innerHTML = `<p class="err">${esc(e.message)}</p>`;
    return;
  }
  setMode(data);
  const t = data.token, s = data.score;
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
