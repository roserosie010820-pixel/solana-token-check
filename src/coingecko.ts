// CoinGecko Onchain API (GeckoTerminal) client.
// Node built-in fetch only, zero third-party deps. Runs on Node >= 22
// (type stripping: this file is erasable TypeScript only — no enums,
// no namespaces, no parameter properties).
// Auth: x-cg-pro-api-key header, key read from .env (COINGECKO_API_KEY).
// Pro/Analyst key: use pro-api.coingecko.com (the public api.coingecko.com
// domain hangs for this key in this environment — verified 2026-12-09).
// The key is NEVER logged, NEVER written to any output file.

export const COINGECKO_BASE = "https://pro-api.coingecko.com/api/v3";
export const NETWORK = "solana";

// Analyst plan: 500k calls / month, 500 RPM. This product calls the API
// on demand only (one check = a handful of calls). No polling, no loops.
export const MAX_CALLS_PER_CHECK = 6;

export interface CgError {
  status: number;
  body: string;
}

async function cgGet(path: string, apiKey: string): Promise<unknown> {
  const res = await fetch(`${COINGECKO_BASE}${path}`, {
    headers: {
      accept: "application/json",
      "x-cg-pro-api-key": apiKey,
    },
  });
  if (!res.ok) {
    const body = await res.text();
    const err: CgError = { status: res.status, body: body.slice(0, 500) };
    throw new Error(`CoinGecko ${path} -> HTTP ${err.status}: ${err.body}`);
  }
  return (await res.json()) as unknown;
}

/** Step 1 — token info. Response carries attributes + top_pools. */
export function getTokenInfo(
  address: string,
  apiKey: string,
): Promise<unknown> {
  return cgGet(`/onchain/networks/${NETWORK}/tokens/${address}`, apiKey);
}

/** Step 2 — pool info (top pool). Carries pool_created_at, reserve_usd. */
export function getPoolInfo(
  poolAddress: string,
  apiKey: string,
): Promise<unknown> {
  return cgGet(`/onchain/networks/${NETWORK}/pools/${poolAddress}`, apiKey);
}

/** Step 3 — top holders of the token. */
export function getTopHolders(
  address: string,
  apiKey: string,
): Promise<unknown> {
  return cgGet(
    `/onchain/networks/${NETWORK}/tokens/${address}/top_holders`,
    apiKey,
  );
}

/** Step 4 — OHLCV of the top pool (daily candles, last 2 = 24h change). */
export function getOhlcv(
  poolAddress: string,
  apiKey: string,
  timeframe: string = "day",
  aggregate: number = 1,
  limit: number = 2,
): Promise<unknown> {
  return cgGet(
    `/onchain/networks/${NETWORK}/pools/${poolAddress}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}&currency=usd`,
    apiKey,
  );
}

// ---- small typed readers over the raw JSON (no invented fields) ----

export function readAttr(
  payload: unknown,
  key: string,
): unknown {
  if (typeof payload !== "object" || payload === null) return undefined;
  const data = (payload as Record<string, unknown>).data;
  if (typeof data !== "object" || data === null) return undefined;
  const attrs = (data as Record<string, unknown>).attributes;
  if (typeof attrs !== "object" || attrs === null) return undefined;
  return (attrs as Record<string, unknown>)[key];
}

export function readTopPoolAddresses(payload: unknown): string[] {
  if (typeof payload !== "object" || payload === null) return [];
  const data = (payload as Record<string, unknown>).data;
  if (typeof data !== "object" || data === null) return [];
  const rel = (data as Record<string, unknown>).relationships;
  if (typeof rel !== "object" || rel === null) return [];
  const top = (rel as Record<string, unknown>).top_pools;
  if (typeof top !== "object" || top === null) return [];
  const arr = (top as Record<string, unknown>).data;
  if (!Array.isArray(arr)) return [];
  return arr
    .map((p) => {
      if (typeof p !== "object" || p === null) return "";
      const id = String((p as Record<string, unknown>).id ?? "");
      // top_pools ids are "{network}_{pool_address}" (e.g. solana_GCiM...);
      // pool endpoints take the bare address, so strip the network prefix.
      const cut = id.indexOf("_");
      return cut >= 0 ? id.slice(cut + 1) : id;
    })
    .filter((id) => id.length > 0);
}
