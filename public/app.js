// 换币前 token 检查 — 前端骨架（实现 ①）。
// 已有：地址格式校验、结论渲染（7 项检查 + verdict 大字）。
// 待实现 ②：checkToken() 接通端点链（token info → top pools → top holders → OHLCV），
// 现在提交只会显示“未接通”状态，不编假结论、不编假数字。

const form = document.getElementById("check-form");
const input = document.getElementById("token-input");
const result = document.getElementById("result");

const VERDICT_TEXT = {
  SAFE: "可以换",
  CAUTION: "小心点再换",
  AVOID: "别换",
};

const LEVEL_TEXT = { pass: "没问题", watch: "要注意", flag: "有风险", unknown: "没取到" };

function isValidAddress(addr) {
  // Solana 地址：base58，32–44 位
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr);
}

function renderVerdict(verdict, checks) {
  const rows = checks
    .map(
      (c) =>
        `<div class="check"><span class="v">${c.value} · ${LEVEL_TEXT[c.level]}</span><strong>${c.label}</strong><br>${c.plain}<br><span class="note">来源：${c.source}</span></div>`,
    )
    .join("");
  result.innerHTML =
    `<div class="verdict ${verdict}">${verdict} · ${VERDICT_TEXT[verdict]}</div>` +
    `<p class="note">结论由本项目自算，非 CoinGecko 字段。</p>` +
    rows;
}

async function checkToken(address) {
  // 实现 ② 接通：先跑 scripts/endpoint-chain.ts 验过的端点链，
  // 再把 7 项检查 + verdict 渲染到这里。
  throw new Error("端点链未接通（实现 ②）");
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const address = input.value.trim();
  if (!isValidAddress(address)) {
    result.innerHTML = `<p class="status">这个地址看起来不对：Solana token 地址是 32–44 位字母数字，请重新贴一个。</p>`;
    return;
  }
  result.innerHTML = `<p class="status">正在查……</p>`;
  try {
    const { verdict, checks } = await checkToken(address);
    renderVerdict(verdict, checks);
  } catch (err) {
    result.innerHTML = `<p class="status">现在查不了：${err.message}</p>`;
  }
});
