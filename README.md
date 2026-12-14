# 换币前 token 检查

贴一个 Solana token 地址，30 秒拿到大白话结论：**SAFE（可以换）/ CAUTION（小心点再换）/ AVOID（别换）**，每条理由配数字，不用行话。不用接钱包，不用注册，不用装东西。

> 结论由本项目自算，非 CoinGecko 字段。

## 状态

- 实现 ①（2026-12-08）：仓库 + 骨架 + 端点链脚本已就绪；端点链**还没跑通**——`.env` 里还没有共用那套 Analyst key，等 key 经安全通道放进来后重跑 `npm run check`。
- demo 例子（SAFE / CAUTION / AVOID 各一，真实 token 地址）与新手测试在实现 ② 定，不编假地址。

## Setup

```bash
# 1. 拿一份 key（共用那套 Analyst key，4 个项目共用一套，别多申请）
cp .env.example .env
# 把 COINGECKO_API_KEY= 后面填上 key（只进 .env，不进仓库、不进聊天）

# 2. 跑端点链（token info → top pools → top holders → OHLCV）
npm run check

# 3. 本地预览
npm run serve
# 打开 http://127.0.0.1:5173/
```

要求：Node >= 22。零第三方依赖（只用 Node 内置 fetch/http），不用 `npm install`。

## How Coingecko API is used

数据全部来自 CoinGecko Onchain API（GeckoTerminal），`https://api.coingecko.com/api/v3`，key 走 `x-cg-api-key` 请求头。每个检查项都有端点依据：

| 检查项 | 端点 | 用来算什么 |
|---|---|---|
| 流动性 | `GET /onchain/networks/solana/tokens/{address}`（top_pools） | top 池子 reserve，< $10k 旗、$10k–$50k 注意 |
| 池龄 | `GET /onchain/networks/solana/pools/{pool_address}`（pool_created_at） | 池龄 < 1 天旗、1–7 天注意 |
| mint / freeze 权限 | token info（mint_authority / freeze_authority） | mint 未撤销旗；freeze 存在旗 |
| 持有人集中度 | `GET /onchain/networks/solana/tokens/{address}/top_holders` | top 10 占比 > 50% 旗、30–50% 注意 |
| 近期卖压 | `GET /onchain/networks/solana/pools/{pool_address}/ohlcv/day` | 24h 跌 > 20% 注意 |
| 池子质量 | megafilter（good_gt_score） | 未通过旗 |

verdict 规则（写死，`src/checks.ts`）：AVOID = 任一硬旗（mint 未撤销 + 集中度 > 50%，或池龄 < 1 天 + 流动性 < $10k，或 megafilter 未通过）；CAUTION = 1–2 个注意/旗；SAFE = 全通过。verdict 由本项目自算，非 CoinGecko 字段。

调用量：一次检查约 6 次调用，按需调用，不轮询。Analyst plan：500k calls/月、500 RPM，不超限、不绕限。

注意：`no_honeypot` 不支持 Solana，改用 good_gt_score；top traders 只覆盖 2023-09-01 后建的 token。

## How Solana is used

- 输入就是 Solana 链上 token 地址；检查的每一项都是链上事实（流动性、池龄、mint/freeze 权限、持有人集中度、价格走势）。
- 不接钱包、不发交易、不动链上状态，只读数据。
- 参考：samui-wallet（钱包类最接近的参考，仅参考，不复用代码）。

## Attribution

页面与 README 都标：**Powered by CoinGecko**（不小于 10 号）+ **Data by Coingecko API**。本项目与 CoinGecko 无背书/赞助/关联关系。

## 截图

（待实现 ③：2–4 张真实运行截图/GIF。实现 ① 只有骨架，无真实运行画面，不放假图。）

## 新手测试（方法写死，实现 ② 做）

- 找 2–3 个没用过加密工具的人（不找团队、不找币圈人）；只给链接，不给任何说明；任务：“查一下这个 token 换币安不安全”（给一个 token 地址）。
- 记录：① 有没有不问人就走完 ② 用了多久 ③ 哪句话看不懂 ④ 有没有得出正确结论。
- 通过线：至少 2 人不问人走完、2 分钟内、3 人都得出正确结论。测不过改界面重测，不改测试者。

### 测试记录

（待实现 ② 落盘：谁、什么时候、发生了什么、改了什么。无记录即审核打回，不编记录。）

## 提交信息

- 赛道：Long Tail: Consumer Apps（CoinGecko API × Superteam Solana 黑客松）
- 提交截止：2026-12-15 23:59 UTC（= 12-16 07:59 CST，推算；提交前在提交页再核一次）；内部线 12-15 20:00 CST 前
- 仓库：本仓库（2026-12-08 新建）；远端 GitHub 待建（见实现交回）

## Run it (implementation ②, 2026-12-14)

```bash
cp .env.example .env   # shared Analyst key, never committed
npm run serve          # http://127.0.0.1:5175/
```

Paste a Solana token address (or tap USDC / BONK / JUP) and get
SAFE / CAUTION / AVOID from 7 live checks: top-pool liquidity, pool age
(oldest top pool), mint authority, freeze authority, top-10 holder share,
24h sell pressure, GT quality score. Missing data counts against the
verdict, never silently passes. Key stays server-side.
