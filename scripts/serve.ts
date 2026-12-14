// Token Check server: static page + /api/check.
// The CoinGecko key stays server-side (.env); the browser sends only the
// token address and receives the verdict + 7 checks. No wallet, no signup.
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { getTokenInfo, getPoolInfo, getTopHolders } from "../src/coingecko.ts";
import { runChecks, computeVerdict, type TokenData } from "../src/checks.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = join(ROOT, "public");
const PORT = Number(process.argv[2] ?? 5175);

function apiKey(): string {
  const envPath = join(ROOT, ".env");
  if (existsSync(envPath)) {
    const m = readFileSync(envPath, "utf8").match(/COINGECKO_API_KEY\s*=\s*(.+)/);
    if (m) return m[1].trim();
  }
  if (process.env.COINGECKO_API_KEY) return process.env.COINGECKO_API_KEY;
  throw new Error("COINGECKO_API_KEY not set in .env");
}

async function cg(path: string): Promise<any> {
  const res = await fetch(`https://pro-api.coingecko.com/api/v3${path}`, {
    headers: { "x-cg-pro-api-key": apiKey(), accept: "application/json" },
  });
  if (!res.ok) throw new Error(`CoinGecko ${path} -> HTTP ${res.status}`);
  return res.json();
}

async function checkToken(address: string) {
  const key = apiKey();
  const [info, rich] = await Promise.all([
    getTokenInfo(address, key) as Promise<any>,
    cg(`/onchain/networks/solana/tokens/${address}/info`).catch(() => null),
  ]);
  const a = info?.data?.attributes ?? {};
  // Top pools: liquidity/change from the deepest pool, age from the oldest
  // top pool (a brand-new deepest pool must not make an old token look new).
  const topPoolIds: string[] = (info?.data?.relationships?.top_pools?.data ?? [])
    .slice(0, 3)
    .map((x: any) => { const id = String(x.id ?? ""); return id.includes("_") ? id.slice(id.indexOf("_") + 1) : id; })
    .filter(Boolean);
  let reserve: number | null = null, created: string | null = null, change24h: number | null = null;
  const poolAttrs = await Promise.all(topPoolIds.map(async (addr) => {
    const pool = (await getPoolInfo(addr, key).catch(() => null)) as any;
    return pool?.data?.attributes ?? null;
  }));
  for (const pa of poolAttrs) {
    if (!pa) continue;
    const r = pa.reserve_in_usd != null ? Number(pa.reserve_in_usd) : null;
    if (r != null && (reserve == null || r > reserve)) {
      reserve = r;
      change24h = pa.price_change_percentage?.h24 != null ? Number(pa.price_change_percentage.h24) : null;
    }
    if (pa.pool_created_at && (created == null || pa.pool_created_at < created)) created = pa.pool_created_at;
  }
  let top10: number | null = null;
  const holders = (await getTopHolders(address, key).catch(() => null)) as any;
  const list = holders?.data?.attributes?.holders;
  if (Array.isArray(list) && list.length) {
    top10 = list.slice(0, 10).reduce((s: number, h: any) => s + Number(h.percentage ?? 0), 0);
  }
  const ra = rich?.data?.attributes;
  const data: TokenData = {
    address,
    name: a.name ?? ra?.name ?? "Unknown token",
    symbol: a.symbol ?? ra?.symbol ?? "?",
    topPoolReserveUsd: reserve,
    poolCreatedAt: created,
    mintAuthority: ra ? (ra.mint_authority ?? null) : null,
    mintAuthorityMissing: !ra || !("mint_authority" in ra),
    freezeAuthority: ra ? (ra.freeze_authority ?? null) : null,
    freezeAuthorityMissing: !ra || !("freeze_authority" in ra),
    top10HolderPct: top10,
    change24hPct: change24h,
    topTradersNetSell: null,
    goodGtScore: ra?.gt_score != null ? Number(ra.gt_score) >= 50 : null,
  };
  const checks = runChecks(data);
  return {
    address, name: data.name, symbol: data.symbol,
    priceUsd: a.price_usd != null ? Number(a.price_usd) : null,
    fdvUsd: a.fdv_usd != null ? Number(a.fdv_usd) : null,
    volume24hUsd: a.volume_usd?.h24 != null ? Number(a.volume_usd.h24) : null,
    verdict: computeVerdict(checks), checks,
    checkedAt: new Date().toISOString(),
  };
}

const MIME: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css" };

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  try {
    if (url.pathname === "/api/check") {
      const address = (url.searchParams.get("address") ?? "").trim();
      if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "That does not look like a Solana token address (32–44 base58 chars)." }));
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(await checkToken(address)));
      return;
    }
    const rel = url.pathname === "/" ? "index.html" : url.pathname.replace(/^\//, "");
    const file = join(PUBLIC, rel);
    if (!file.startsWith(PUBLIC) || !existsSync(file)) { res.writeHead(404); res.end("404"); return; }
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file));
  } catch (err) {
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
  }
}).listen(PORT, "127.0.0.1", () => console.log(`Token Check http://127.0.0.1:${PORT}/`));
