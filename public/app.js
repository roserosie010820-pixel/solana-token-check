// Token Check frontend: address -> /api/check -> verdict + 7 checks.
// The API key never reaches the browser; the server does the CoinGecko calls.
const form = document.getElementById("check-form");
const input = document.getElementById("token-input");
const result = document.getElementById("result");
const go = document.getElementById("go");

const VERDICT_TEXT = { SAFE: "可以换 · OK to swap", CAUTION: "小心点再换 · Swap with care", AVOID: "别换 · Do not swap" };
const LEVEL_TEXT = { pass: "没问题 OK", watch: "要注意 Watch", flag: "有风险 Risk", unknown: "没取到 N/A" };
const fmtBig = n => n == null ? "—" : "$" + (n >= 1e9 ? (n/1e9).toFixed(2)+"B" : n >= 1e6 ? (n/1e6).toFixed(2)+"M" : n >= 1e3 ? (n/1e3).toFixed(1)+"K" : n.toFixed(2));

function isValidAddress(addr) {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr);
}

function render(d) {
  const rows = d.checks.map(c => `
    <div class="check">
      <span class="pill ${c.level}">${LEVEL_TEXT[c.level]}</span>
      <div class="body"><span class="label">${c.label}</span><br><span class="plain">${c.plain} · 来源 ${c.source}</span></div>
      <span class="val">${c.value}</span>
    </div>`).join("");
  result.innerHTML = `
    <div class="verdict-card">
      <div class="token-line"><b>${d.name} (${d.symbol})</b> · ${d.address.slice(0,6)}…${d.address.slice(-4)} · checked ${new Date(d.checkedAt).toLocaleTimeString()}</div>
      <div class="verdict ${d.verdict}">${d.verdict}</div>
      <div class="verdict-zh">${VERDICT_TEXT[d.verdict]}</div>
      <div class="stats">
        <div class="stat"><div class="k">Price</div><div class="v">${d.priceUsd==null?"—":"$"+d.priceUsd.toLocaleString(undefined,{maximumFractionDigits:6})}</div></div>
        <div class="stat"><div class="k">FDV</div><div class="v">${fmtBig(d.fdvUsd)}</div></div>
        <div class="stat"><div class="k">Volume 24h</div><div class="v">${fmtBig(d.volume24hUsd)}</div></div>
      </div>
      ${rows}
    </div>`;
}

async function checkToken(address) {
  const r = await fetch(`/api/check?address=${encodeURIComponent(address)}`);
  const d = await r.json();
  if (d.error) throw new Error(d.error);
  return d;
}

async function run(address) {
  if (!isValidAddress(address)) {
    result.innerHTML = `<div class="err">这个地址看起来不对：Solana token 地址是 32–44 位 base58 字符，请重新贴一个。</div>`;
    return;
  }
  go.disabled = true;
  result.innerHTML = `<div class="loading">正在查 7 项… checking liquidity, authorities, holders…</div>`;
  try {
    render(await checkToken(address));
  } catch (err) {
    result.innerHTML = `<div class="err">现在查不了：${err.message}</div>`;
  } finally {
    go.disabled = false;
  }
}

form.addEventListener("submit", e => { e.preventDefault(); run(input.value.trim()); });
for (const chip of document.querySelectorAll(".chip")) {
  chip.addEventListener("click", () => { input.value = chip.dataset.addr; run(chip.dataset.addr); });
}
