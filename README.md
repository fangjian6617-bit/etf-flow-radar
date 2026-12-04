# 国家队 ETF 资金雷达 · 公开数据版

用**公开网页数据**估算 20 只宽基 ETF 的日度净申购，并渲染成一张可交互的单文件页面：盘中看资金流向，日度看净申购与成交额。

**不需要任何 API Key、金融终端账号或付费数据源**，只依赖 Node.js ≥ 18 与三个公开网页接口。

> 本项目为数据工程与可视化示例，净申购为**估算口径**，不构成任何投资建议。

**在线预览**：https://fangjian6617-bit.github.io/etf-flow-radar/ （静态快照，图表可交互，「刷新」按钮需本地运行）

---

## 页面包含什么

- **20 只宽基 ETF** 盘中快照：最新价、涨跌幅、成交额、分钟级累计成交额曲线。
- **8 只重要指数**（上证、沪深300、科创50、中证500/1000、深证成指、创业板指、上证50）分钟与日线。
- **日度净申购热力表**：近 20 个交易日、20 只 ETF 的净申购矩阵。
- **日度汇总**：全市场净申购合计、成交额合计、上证指数走势对照。
- 浅色/深色主题、代码搜索、排序、区间筛选，全部在浏览器端完成。

页面由 `scripts/build.js` 把 ECharts、数据与脚本内联进**一个 HTML 文件**，可直接双击打开、也可托管到静态站点。

---

## 快速开始

环境要求：**Node.js ≥ 18**（无 npm 依赖，`npm install` 都不需要）。

```bash
git clone https://github.com/fangjian6617-bit/etf-flow-radar.git
cd etf-flow-radar

npm run refresh   # 抓取 20 只 ETF + 8 只指数的盘中行情，并重建页面
npm run daily     # 补齐日度净申购、成交额与指数日线（T+1）
npm run build     # 仅用本地数据重建 HTML
npm start         # 本地预览 http://127.0.0.1:7100/
```

Windows 用户可以直接双击：

- `首次验证-双击运行.bat` —— 跑一次公开数据刷新（约 1–3 分钟）。
- `启动预览-双击运行.bat` —— 启动本地预览服务。

产物：

- `runtime/国家队ETF资金雷达.html` —— 单文件页面，可直接打开。
- `runtime/data/` —— 当前数据；`runtime/raw/` —— 原始抓取结果，便于复核。
- `seed/` —— 每次成功刷新后同步的种子数据，保证仓库克隆下来就能直接跑。

预览服务的接口：`POST /api/refresh` 触发一轮盘中刷新，`GET /api/status` 查询状态；页面上的「刷新」按钮在浏览器环境下走这两个 HTTP 接口。

---

## 数据来源与计算口径

| 用途 | 来源 | 接口 |
| --- | --- | --- |
| ETF / 指数分钟行情、最新价、前收盘、成交额 | 腾讯公开行情 | `https://web.ifzq.gtimg.cn/appstock/app/day/query` |
| ETF 当日份额增加 / 减少 | 证券之星逐日披露 | `http://news.stockstar.com/tag_list/<代码>.shtml` |
| ETF 当日单位净值 | 资本市场电子化信息披露平台 | `http://eid.csrc.gov.cn/fund/web/list_net.daily_report` |

日度净申购额：

```
净申购额（亿元） = 当日份额变化（亿份） × 当日单位净值（元）
```

这是**申赎估算口径**，反映资金进出，**不是基金资产规模的涨跌**。成交额由腾讯分钟行情聚合得到。

日度数据遵循 **T+1**：只追加严格早于今天、且已收盘（存在 15:00 分钟线）的完整交易日，不会把当天盘中值写进日度序列。份额或净值尚未披露时，脚本保留旧数据并明确报错，绝不用空值覆盖。

---

## 完整性保护

公开接口随时可能改结构或限流，所以每次写入前都做校验，任一不通过就整轮失败、保留旧数据：

- 盘中必须满足 ETF 行情 **20/20**、ETF 分钟 **20/20**、重要指数 **8/8**，且属于同一交易日。
- 日度追加前，用重叠交易日逐只比对净申购（证券之星 × 证监会 vs 已存数据），残差超过 `max(0.15 亿, 8%)` 即拒绝写入。
- 重叠日成交额、指数收盘点位做交叉核对（腾讯 5 日窗口仍覆盖时执行，否则标注 `skipped_market_window`）。
- 每只 ETF 单日成交额必须在 **0–500 亿元**之间。
- 抓取带 4 次重试与指数退避；写入走临时文件 + 原子重命名。

---

## 目录结构

```text
pipeline/public-common.js    # 抓取、校验、快照与日度同步核心
pipeline/refresh-public.js   # 盘中刷新入口（npm run refresh）
pipeline/daily-public.js     # 日度同步入口（npm run daily）
pipeline/refresh-intraday.js # 旧命令兼容入口 → 公开刷新
pipeline/daily-sync.js       # 旧命令兼容入口 → 公开日度同步
pipeline/index-daily.js      # 旧命令兼容入口 → 公开日度同步
app/core/                    # 数据模型、存储、日度序列与派生指标
app/renderer/                # 页面模板、前端脚本、ECharts
scripts/build.js             # 单文件 HTML 构建
scripts/auto-update.sh       # 交易时段自动更新（macOS / Linux）
seed/                        # 种子数据（克隆即可用）
runtime/                     # 运行时产物，已在 .gitignore 中忽略
server.js                    # 本地预览 + 手动刷新服务
```

---

## 可选：交易时段自动更新

`scripts/auto-update.sh` 只在工作日 09:25–11:35、12:55–15:05 真正取数，其余时间直接退出；15:00 后自动补日度数据，日志滚动保留最近 2000 行。

```bash
# 手动验证一次
sh scripts/auto-update.sh --force

# 加入 crontab：每 30 分钟尝试一次（非交易时段会自行跳过）
*/30 9-15 * * 1-5 cd /path/to/etf-flow-radar && /bin/sh scripts/auto-update.sh
```

macOS 也可以用 `launchd` 定时调用同一个脚本。

---

## 可选：在线预览（GitHub Pages）

本仓库已通过 `.github/workflows/pages.yml` 把 `docs/` 发布为静态站点，推送到 `main` 即自动部署：
**https://fangjian6617-bit.github.io/etf-flow-radar/**

Fork 后要启用同样的能力：

1. 本地执行 `npm run refresh && npm run build`；
2. 复制 `runtime/国家队ETF资金雷达.html` 到 `docs/index.html`；
3. 在 **Settings → Pages → Source** 选择 **GitHub Actions**，再推一次 `main`。

线上页面是**静态快照**：图表可交互，但「刷新」按钮不可用（没有本机后台），需要最新数据请本地运行。

---

## 已知限制

- 依赖第三方公开网页接口，页面结构变化或限流时抓取会失败；脚本会重试并在失败时保留旧数据。
- 份额与净值均为 **T+1 披露**，当日盘中拿不到最终日度值。
- 净申购为估算值，与基金公司口径可能存在差异。
- 行业板块报价沿用原始快照，公开版未新增行业数据源。
- 纯手动/定时更新，不提供实时推送。

---

## 免责声明

本项目仅用于数据抓取与可视化的技术演示，所有数据来自公开网页，可能存在延迟、缺失或错误。**不构成任何投资建议**，据此操作风险自负。请遵守数据来源网站的使用条款，控制请求频率，勿用于商业再分发。

## License

[MIT](LICENSE)
