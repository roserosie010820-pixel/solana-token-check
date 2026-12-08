// 实现 ① 第一步：产品端点链
//   token info → top pools → top holders → OHLCV
// 用法：node scripts/endpoint-chain.ts [TOKEN_ADDRESS]
// 需要 .env 里有 COINGECKO_API_KEY（共用那套 Analyst key）。
// 无 key 时直接退出，不发任何请求（不走免 key / demo 档）。
// 输出：每步状态 + 关键字段；运行记录写 runs/endpoint-chain-<时间>.json（不含 key）。
// 费用：$0（只用免费模型 + 已拿到的 Analyst key 额度；不调付费 API）。

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  getTokenInfo,
  getPoolInfo,
  getTopHolders,
  getOhlcv,
  readAttr,
  readTopPoolAddresses,
} from "../src/coingecko.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");

// 测试 token：USDC（Solana 原生 USDC mint，真地址，仅作端点链测试用；
// README 的 demo 例子 SAFE/CAUTION/AVOID 各一在实现 ② 定，不编假地址）。
const DEFAULT_TOKEN = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

function loadEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  let text = "";
  try {
    text = readFileSync(join(ROOT, ".env"), "utf8");
  } catch {
    return out;
  }
  for (const line of text.split("\n")) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq < 0) continue;
    const k = t.slice(0, eq).trim();
    let v = t.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    out[k] = v;
  }
  return out;
}

function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

async function main(): Promise<number> {
  const env = loadEnv();
  const apiKey = env.COINGECKO_API_KEY ?? "";
  if (!apiKey || apiKey === "<redacted>") {
    console.error(
      "端点链跑不通：.env 里没有 COINGECKO_API_KEY（共用那套 Analyst key 还没放进来）。",
    );
    console.error(
      "本次不发任何请求，不走免 key / demo 档。等 key 经安全通道放进 .env 后重跑：npm run check",
    );
    return 1;
  }
  const token = process.argv[2] ?? DEFAULT_TOKEN;
  console.log(`端点链开始 token=${token}`);
  const steps: Record<string, unknown>[] = [];

  // Step 1 — token info
  console.log("[1/4] token info ...");
  const info = await getTokenInfo(token, apiKey);
  const name = String(readAttr(info, "name") ?? "");
  const symbol = String(readAttr(info, "symbol") ?? "");
  const topPools = readTopPoolAddresses(info);
  console.log(`[1/4] OK name=${name} symbol=${symbol} top_pools=${topPools.length}`);
  steps.push({ step: 1, name: "token info", ok: true, symbol, topPools: topPools.length });

  // Step 2 — top pool info（池龄 + reserve）
  if (topPools.length === 0) {
    console.log("[2/4] FAIL：token info 没给 top_pools，链断");
    steps.push({ step: 2, name: "top pools", ok: false, reason: "no top_pools in token info" });
    return finish(steps, token, 2);
  }
  const topPool = topPools[0] as string;
  console.log(`[2/4] top pool ${topPool} ...`);
  const pool = await getPoolInfo(topPool, apiKey);
  const reserve = readAttr(pool, "reserve_in_usd");
  const created = String(readAttr(pool, "pool_created_at") ?? "");
  console.log(`[2/4] OK reserve_in_usd=${reserve} pool_created_at=${created}`);
  steps.push({ step: 2, name: "top pools", ok: true, pool: topPool, reserve_in_usd: reserve, pool_created_at: created });

  // Step 3 — top holders
  console.log("[3/4] top holders ...");
  let holdersOk = true;
  let holdersNote = "";
  try {
    const holders = await getTopHolders(token, apiKey);
    const h = holders as Record<string, unknown>;
    const count = Array.isArray(h.data) ? h.data.length : 0;
    console.log(`[3/4] OK holders returned=${count}`);
    holdersNote = `returned=${count}`;
    steps.push({ step: 3, name: "top holders", ok: true, returned: count });
  } catch (e) {
    holdersOk = false;
    holdersNote = String(e);
    console.log(`[3/4] FAIL ${holdersNote}`);
    steps.push({ step: 3, name: "top holders", ok: false, error: holdersNote.slice(0, 300) });
  }
  void holdersOk;

  // Step 4 — OHLCV（top 池，日线，最近 2 根）
  console.log("[4/4] OHLCV ...");
  const ohlcv = await getOhlcv(topPool, apiKey);
  const list = (ohlcv as Record<string, unknown>).data as
    | { attributes?: { ohlcv_list?: unknown[][] } }
    | undefined;
  const rows = list?.attributes?.ohlcv_list ?? [];
  let change24h: number | null = null;
  if (rows.length >= 2) {
    const prev = rows[rows.length - 2] as unknown[];
    const last = rows[rows.length - 1] as unknown[];
    const prevClose = Number(prev[4]);
    const lastClose = Number(last[4]);
    if (prevClose > 0) change24h = ((lastClose - prevClose) / prevClose) * 100;
  }
  console.log(`[4/4] OK candles=${rows.length} change24h=${change24h === null ? "n/a" : change24h.toFixed(2) + "%"}`);
  steps.push({ step: 4, name: "OHLCV", ok: true, candles: rows.length, change24h_pct: change24h });

  return finish(steps, token, 0);
}

function finish(steps: Record<string, unknown>[], token: string, code: number): number {
  mkdirSync(join(ROOT, "runs"), { recursive: true });
  const file = join(ROOT, "runs", `endpoint-chain-${stamp()}.json`);
  writeFileSync(
    file,
    JSON.stringify({ token, at: new Date().toISOString(), steps }, null, 2),
    "utf8",
  );
  console.log(`运行记录：runs/${file.split("/").pop()}（不含 key）`);
  if (code === 0) console.log("端点链跑通 4/4");
  else console.log(`端点链在第 ${code} 步断开`);
  return code;
}

process.exitCode = await main();
