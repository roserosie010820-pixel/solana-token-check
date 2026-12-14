// 检查逻辑 7 项 + verdict 规则（判断结论 §3，写死）。
// 阈值来源：recipe 的 megafilter 门槛（reserve $50k、volume $100k）与常规风控分界。
// 改阈值须写清理由。verdict 由本项目自算，非 CoinGecko 字段。

export const THRESHOLDS = {
  liquidityFlagUsd: 10_000,
  liquidityWatchUsd: 50_000,
  poolAgeFlagDays: 1,
  poolAgeWatchDays: 7,
  holderFlagPct: 50,
  holderWatchPct: 30,
  dropWatchPct: 20,
} as const;

export type Level = "pass" | "watch" | "flag" | "unknown";
export type Verdict = "SAFE" | "CAUTION" | "AVOID";

export interface CheckResult {
  id: string;
  label: string;
  plain: string;
  level: Level;
  value: string;
  source: string;
}

/** 本项目自算 verdict，非 CoinGecko 字段。UI 与 README 都标清。 */
export const VERDICT_DISCLAIMER =
  "结论由本项目自算，非 CoinGecko 字段";

/** 端点链取回的数据（任一字段取不到时为 null，检查项标 unknown，不编数）。 */
export interface TokenData {
  address: string;
  name: string;
  symbol: string;
  topPoolReserveUsd: number | null;
  poolCreatedAt: string | null;
  mintAuthority: string | null; // null = 已撤销 / 无此权限
  mintAuthorityMissing: boolean; // true = 端点没给这个字段（待 ② 核实）
  freezeAuthority: string | null; // null = 不存在
  freezeAuthorityMissing: boolean;
  top10HolderPct: number | null;
  change24hPct: number | null;
  topTradersNetSell: boolean | null;
  goodGtScore: boolean | null;
}

function daysBetween(iso: string, now: Date): number {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return Number.NaN;
  return (now.getTime() - t) / 86_400_000;
}

function unknown(id: string, label: string, plain: string, source: string): CheckResult {
  return { id, label, plain, level: "unknown", value: "没取到", source };
}

export function runChecks(d: TokenData, now: Date = new Date()): CheckResult[] {
  const out: CheckResult[] = [];

  // 1 流动性：top 池子 reserve
  if (d.topPoolReserveUsd === null) {
    out.push(unknown("liquidity", "池子里的钱够不够", "顶上池子的钱数这次没取到，先当要注意看", "tokens / top_pools"));
  } else if (d.topPoolReserveUsd < THRESHOLDS.liquidityFlagUsd) {
    out.push({ id: "liquidity", label: "池子里的钱够不够", plain: "顶上池子里的钱太少，换大额可能滑点很大、甚至换不出去", level: "flag", value: `$${d.topPoolReserveUsd.toLocaleString(undefined,{maximumFractionDigits:0})}`, source: "tokens / top_pools" });
  } else if (d.topPoolReserveUsd < THRESHOLDS.liquidityWatchUsd) {
    out.push({ id: "liquidity", label: "池子里的钱够不够", plain: "顶上池子里的钱不算多，换大额要小心滑点", level: "watch", value: `$${d.topPoolReserveUsd.toLocaleString(undefined,{maximumFractionDigits:0})}`, source: "tokens / top_pools" });
  } else {
    out.push({ id: "liquidity", label: "池子里的钱够不够", plain: "顶上池子里的钱够用", level: "pass", value: `$${d.topPoolReserveUsd.toLocaleString(undefined,{maximumFractionDigits:0})}`, source: "tokens / top_pools" });
  }

  // 2 池龄：池子创建时间
  if (d.poolCreatedAt === null) {
    out.push(unknown("pool_age", "这个池子开了多久", "池子创建时间这次没取到，先当要注意看", "pools"));
  } else {
    const days = daysBetween(d.poolCreatedAt, now);
    if (Number.isNaN(days)) {
      out.push(unknown("pool_age", "这个池子开了多久", "池子创建时间看不懂，先当要注意看", "pools"));
    } else if (days < THRESHOLDS.poolAgeFlagDays) {
      out.push({ id: "pool_age", label: "这个池子开了多久", plain: "池子不到 1 天，是新池，风险高", level: "flag", value: `${days.toFixed(2)} 天`, source: "pools" });
    } else if (days < THRESHOLDS.poolAgeWatchDays) {
      out.push({ id: "pool_age", label: "这个池子开了多久", plain: "池子不到 7 天，还很新", level: "watch", value: `${days.toFixed(1)} 天`, source: "pools" });
    } else {
      out.push({ id: "pool_age", label: "这个池子开了多久", plain: "池子开了有一阵了", level: "pass", value: `${days.toFixed(0)} 天`, source: "pools" });
    }
  }

  // 3 mint 权限
  if (d.mintAuthorityMissing) {
    out.push(unknown("mint", "发行方能不能增发", "增发权限这个数据端点没给，待核实（实现 ②）", "token info"));
  } else if (d.mintAuthority !== null) {
    out.push({ id: "mint", label: "发行方能不能增发", plain: "发行方还能增发新币，你手里的币可能被稀释", level: "flag", value: "未撤销", source: "token info" });
  } else {
    out.push({ id: "mint", label: "发行方能不能增发", plain: "发行方不能再增发了", level: "pass", value: "已撤销", source: "token info" });
  }

  // 4 freeze 权限
  if (d.freezeAuthorityMissing) {
    out.push(unknown("freeze", "发行方能不能冻结你的币", "冻结权限这个数据端点没给，待核实（实现 ②）", "token info"));
  } else if (d.freezeAuthority !== null) {
    out.push({ id: "freeze", label: "发行方能不能冻结你的币", plain: "发行方能冻结你的币", level: "flag", value: "存在", source: "token info" });
  } else {
    out.push({ id: "freeze", label: "发行方能不能冻结你的币", plain: "发行方冻不了你的币", level: "pass", value: "不存在", source: "token info" });
  }

  // 5 持有人集中度：top 10 占比
  if (d.top10HolderPct === null) {
    out.push(unknown("holders", "前 10 个持有人占了多少", "前 10 持有人占比这次没取到，先当要注意看", "top holders"));
  } else if (d.top10HolderPct > THRESHOLDS.holderFlagPct) {
    out.push({ id: "holders", label: "前 10 个持有人占了多少", plain: "前 10 个人占了一半以上，他们一卖价格就可能大跌", level: "flag", value: `${d.top10HolderPct.toFixed(1)}%`, source: "top holders" });
  } else if (d.top10HolderPct > THRESHOLDS.holderWatchPct) {
    out.push({ id: "holders", label: "前 10 个持有人占了多少", plain: "前 10 个人占得不少，要留意他们卖不卖", level: "watch", value: `${d.top10HolderPct.toFixed(1)}%`, source: "top holders" });
  } else {
    out.push({ id: "holders", label: "前 10 个持有人占了多少", plain: "前 10 个人占得不多，比较分散", level: "pass", value: `${d.top10HolderPct.toFixed(1)}%`, source: "top holders" });
  }

  // 6 近期卖压：24h 涨跌 + top traders 方向
  if (d.change24hPct === null) {
    out.push(unknown("sell_pressure", "最近大家是在买还是在卖", "24 小时涨跌这次没取到，先当要注意看", "OHLCV"));
  } else if (d.change24hPct <= -THRESHOLDS.dropWatchPct) {
    out.push({ id: "sell_pressure", label: "最近大家是在买还是在卖", plain: "24 小时跌了两成以上，最近卖的人多", level: "watch", value: `${d.change24hPct.toFixed(1)}% / 24h`, source: "OHLCV" });
  } else {
    out.push({ id: "sell_pressure", label: "最近大家是在买还是在卖", plain: "24 小时价格还算稳", level: "pass", value: `${d.change24hPct.toFixed(1)}% / 24h`, source: "OHLCV" });
  }

  // 7 池子质量：megafilter good_gt_score
  if (d.goodGtScore === null) {
    out.push(unknown("pool_quality", "池子质量过不过关", "GT 质量评分这次没取到，先当要注意看", "megafilter"));
  } else if (!d.goodGtScore) {
    out.push({ id: "pool_quality", label: "池子质量过不过关", plain: "这个池子没通过质量筛查", level: "flag", value: "未通过", source: "GT score" });
  } else {
    out.push({ id: "pool_quality", label: "池子质量过不过关", plain: "池子通过了质量筛查", level: "pass", value: "通过", source: "GT score" });
  }

  return out;
}

export function computeVerdict(results: CheckResult[]): Verdict {
  const byId = new Map(results.map((r) => [r.id, r]));
  const mintFlag = byId.get("mint")?.level === "flag";
  const holdersFlag = byId.get("holders")?.level === "flag";
  const ageFlag = byId.get("pool_age")?.level === "flag";
  const liqFlag = byId.get("liquidity")?.level === "flag";
  const qualityFlag = byId.get("pool_quality")?.level === "flag";

  // AVOID：任一硬旗组合
  if ((mintFlag && holdersFlag) || (ageFlag && liqFlag) || qualityFlag) {
    return "AVOID";
  }
  const flags = results.filter((r) => r.level === "flag").length;
  const issues = results.filter(
    (r) => r.level === "watch" || r.level === "flag",
  ).length;
  const unknowns = results.filter((r) => r.level === "unknown").length;
  // 数据缺失不算通过：缺失项也计入要注意的数量。
  // AVOID 需要硬旗组合（上）或 3 项以上 flag；单项 flag（如 USDC 的
  // mint/freeze 权限本就存在）只到 CAUTION，不一票否决老牌 token。
  if (flags >= 3) return "AVOID";
  if (issues + unknowns === 0) return "SAFE";
  return "CAUTION";
}
