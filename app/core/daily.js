"use strict";

// 日度追加逻辑（与数据源无关）。
// Wind 版：净流入额直接取自 Wind 已发布口径（ETF 份额变动×净值，T+1 早发布），
// 不再需要份额/净值基线，任意稀疏使用、全新安装都能正确补齐缺口日。
const { ETFS, NAMES } = require("./constants");
const { broadCategory, refreshDerived } = require("./derived");

function publicError(message, code) { const error = new Error(message); error.code = code; return error; }

/**
 * appendDailyNet(data, query)
 * query = {
 *   nets:     Map<`${fullCode}|${date}`, number>,   // 单只 ETF 当日净流入额（亿元）
 *   amounts:  Map<`${fullCode}|${date}`, number>,   // 单只 ETF 当日成交额（亿元）
 *   index:    Map<date, number>,                    // 上证指数收盘价（缺者可 null）
 *   latestExisting: string,                         // data.daily.dates 最后一天
 *   beforeDate: string,                             // 今天（Asia/Shanghai），不含今天
 * }
 */
function appendDailyNet(dataInput, query) {
  const data = JSON.parse(JSON.stringify(dataInput));
  delete data.indexUniverse;
  const { nets, amounts, index, latestExisting, beforeDate } = query;

  const candSet = new Set();
  for (const key of nets.keys()) {
    const date = key.slice(key.lastIndexOf("|") + 1);
    if (date > latestExisting && date < beforeDate) candSet.add(date);
  }
  const candidates = [...candSet].sort();
  if (!candidates.length) return { status: "up_to_date", data: dataInput, addedDates: [], pending: [] };

  const added = [], pending = [];
  for (const date of candidates) {
    const rows = [];
    for (const code of ETFS) {
      const net = nets.get(`${code}|${date}`);
      const amount = amounts.get(`${code}|${date}`);
      if (!Number.isFinite(net) || !Number.isFinite(amount)) break;
      rows.push({ code, net, amount });
    }
    if (rows.length !== ETFS.length) { pending.push(`${date} 净流入额或成交额未完整发布（${rows.length}/${ETFS.length}），跳过`); continue; }
    added.push({ date, rows });
  }
  if (!added.length) return { status: "not_ready", data: dataInput, addedDates: [], pending };

  const fundByCode = new Map(data.post.funds.map(fund => [fund.code, fund]));
  const originalPostByDate = new Map(data.post.dates.map((date, i) => [date, data.post.funds.map(fund => data.post.series[fund.code][i])]));
  const perDate = new Map();
  for (const item of added) {
    const values = item.rows.map(({ code, net, amount }) => {
      const code6 = code.slice(0, 6), fund = fundByCode.get(code6);
      if (!fund) throw publicError(`找不到 ${code} 的名称和指数分类`, "DAILY_MAPPING");
      return { code: code6, fullCode: code, name: fund.name, indexCategory: broadCategory(fund.name), amount, net };
    });
    perDate.set(item.date, values);
    data.daily.dates.push(item.date);
    data.daily.amount.push(values.reduce((sum, row) => sum + row.amount, 0));
    data.daily.netflow.push(values.reduce((sum, row) => sum + row.net, 0));
    data.daily.idx.push(index.has(item.date) ? index.get(item.date) : null);
  }
  const windowDates = data.daily.dates.slice(-20);
  data.post.dates = windowDates;
  data.post.series = Object.fromEntries(data.post.funds.map((fund, fundIndex) => [fund.code, windowDates.map(date => {
    if (perDate.has(date)) return perDate.get(date)[fundIndex].net;
    if (originalPostByDate.has(date)) return originalPostByDate.get(date)[fundIndex];
    throw publicError(`最近 20 日热力表缺少 ${date} ${fund.code}`, "DAILY_MAPPING");
  })]));
  refreshDerived(data);
  const latest = added[added.length - 1].date;
  data.meta.dailySource = "Wind 万得（Kimi 数据插件）：ETF 净流入额、成交额与上证指数收盘价";
  data.meta.dailySyncedAt = new Date().toISOString();
  return { status: "updated", data, addedDates: added.map(item => item.date), pending, latest, latestEtf: perDate.get(latest) };
}

module.exports = { appendDailyNet };
