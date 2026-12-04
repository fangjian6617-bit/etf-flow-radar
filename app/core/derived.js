"use strict";

const broadCategories = ["沪深300", "上证50", "科创50", "创业板", "创业板50", "中证500", "中证1000", "A500", "其他宽基"];
function broadCategory(name) {
  if (/A500|摩根/.test(name)) return "A500";
  if (/沪深300|华泰柏瑞/.test(name)) return "沪深300";
  if (/科创50/.test(name)) return "科创50";
  if (/创业板50/.test(name)) return "创业板50";
  if (/创业板/.test(name)) return "创业板";
  if (/中证500|南方/.test(name)) return "中证500";
  if (/中证1000/.test(name)) return "中证1000";
  if (/上证50/.test(name)) return "上证50";
  return "其他宽基";
}
function refreshDerived(data) {
  const dates = Array.isArray(data.post && data.post.dates) ? data.post.dates : [];
  const funds = Array.isArray(data.post && data.post.funds) ? data.post.funds : [];
  const series = Object.fromEntries(broadCategories.map(cat => [cat, []]));
  const total = dates.map((_, i) => funds.reduce((sum, fund) => {
    const value = Number(data.post.series && data.post.series[fund.code] && data.post.series[fund.code][i]);
    return sum + (Number.isFinite(value) ? value : 0);
  }, 0));
  for (const cat of broadCategories) {
    series[cat] = dates.map((_, i) => funds.reduce((sum, fund) => {
      if (broadCategory(fund.name) !== cat) return sum;
      const value = Number(data.post.series && data.post.series[fund.code] && data.post.series[fund.code][i]);
      return sum + (Number.isFinite(value) ? value : 0);
    }, 0));
  }
  let cumulative = 0;
  data.originalBroad = { dates, cats: broadCategories.slice(), series, total, totalCum: total.map(value => cumulative += value) };
  const latest = dates.length - 1;
  data.broad = { date: dates[latest] || null, rows: broadCategories.map(cat => ({ cat, value: latest >= 0 ? series[cat][latest] : null })) };
  const dailyDates = data.daily && data.daily.dates || [];
  data.cmp = data.cmp || {};
  data.cmp.recent = dailyDates.slice(-2).map((date, offset) => {
    const i = dailyDates.length - Math.min(2, dailyDates.length) + offset;
    return { date, amount: data.daily.amount[i], netflow: data.daily.netflow[i], amountPct: null, netflowPct: null };
  });
  data.cmp.latest = data.cmp.recent[data.cmp.recent.length - 1] || null;
  data.originalCharts = Object.assign({}, data.originalCharts, { broadThrough: dates[latest] || null, dailySupportThrough: dailyDates[dailyDates.length - 1] || null });
  data.meta = Object.assign({}, data.meta, { dailyThrough: dailyDates[dailyDates.length - 1] || null, dailyRows: dailyDates.length });
  return data;
}
module.exports = { broadCategory, refreshDerived, broadCategories };
