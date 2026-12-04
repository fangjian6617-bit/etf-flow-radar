"use strict";

const { ETFS } = require("./constants");
const EXPECTED = ETFS.map(code => code.slice(0, 6));
function fail(message, code = "VALIDATION") { const error = new Error(message); error.code = code; throw error; }
function tableRows(response) {
  if (!response || response.code !== 1 || !response.data || !Array.isArray(response.data.tables) || !response.data.tables.length) return [];
  const tables = response.data.tables, head = tables[0];
  if (!Array.isArray(head)) return [];
  return tables.slice(1).filter(Array.isArray).map(row => Object.fromEntries(head.map((key, i) => [key, row[i]])));
}
function finite(value) { return value !== null && value !== "" && Number.isFinite(Number(value)); }
function maxTime(rows) { return rows.map(r => r.time).filter(Boolean).sort().pop() || null; }
function normalizeQuotes(responses) {
  const byCode = new Map();
  responses.flatMap(tableRows).forEach(r => {
    const full = String(r["证券代码"] || ""), code = full.slice(0, 6), time = String(r.time || "");
    if (!EXPECTED.includes(code) || !time || !finite(r["最新价"]) || !finite(r["涨跌幅"]) || !finite(r["成交额"])) return;
    byCode.set(code, { code, fullCode: full, name: String(r["证券简称"] || code), price: Number(r["最新价"]), pct: Number(r["涨跌幅"]), amount: Number(r["成交额"]), volume: finite(r["成交量"]) ? Number(r["成交量"]) : null, time });
  });
  return EXPECTED.map(code => byCode.get(code)).filter(Boolean);
}
function normalizeMinutes(responses) {
  const byCode = new Map(), slots = new Map(), closeMap = new Map();
  responses.flatMap(tableRows).forEach(r => {
    const full = String(r["证券代码"] || ""), code = full.slice(0, 6), time = String(r.time || "");
    if (!EXPECTED.includes(code) || !time || !finite(r["成交额"])) return;
    byCode.set(code, (byCode.get(code) || 0) + 1);
    if (!slots.has(time)) slots.set(time, { time, amount: 0, count: 0 });
    const slot = slots.get(time); slot.amount += Number(r["成交额"]) / 1e8; slot.count++;
    if (finite(r["收盘价"])) {
      if (!closeMap.has(code)) closeMap.set(code, []);
      closeMap.get(code).push({ time, close: Math.round(Number(r["收盘价"]) * 1000) / 1000 });
    }
  });
  const closes = {};
  closeMap.forEach((arr, code) => { arr.sort((a, b) => a.time.localeCompare(b.time)); closes[code] = arr.map(x => x.close); });
  const rows = Array.from(slots.values()).sort((a, b) => a.time.localeCompare(b.time));
  return { kind: "live", labels: rows.map(r => r.time.slice(11, 16)), times: rows.map(r => r.time), values: rows.map(r => r.amount), counts: rows.map(r => r.count), coverage: byCode.size, latest: rows.length ? rows[rows.length - 1].time : null, bars: rows.length, closes: Object.keys(closes).length ? closes : null };
}
function normalizeIndustries(responses, tradingDate) {
  const byCode = new Map();
  responses.flatMap(tableRows).forEach(r => {
    const full = String(r["证券代码"] || r.thscode || ""), time = String(r.time || "");
    if (!full || !time || (tradingDate && !time.startsWith(tradingDate)) || !finite(r["最新价"]) || !finite(r["涨跌幅"]) || !finite(r["成交额"])) return;
    byCode.set(full, { code: full, name: String(r["证券简称"] || full), price: Number(r["最新价"]), pct: Number(r["涨跌幅"]), amount: Number(r["成交额"]), volume: finite(r["成交量"]) ? Number(r["成交量"]) : null, time });
  });
  return Array.from(byCode.values());
}
function normalizeIndexUniverse(responses, tradingDate, base) {
  const defs = base.indices || [], known = new Map(defs.map(d => [d.code, d])), byCode = new Map();
  responses.flatMap(tableRows).forEach(r => {
    const code = String(r["证券代码"] || r.thscode || ""), time = String(r.time || "");
    if (!known.has(code) || !time || (tradingDate && !time.startsWith(tradingDate)) || !finite(r["收盘价"])) return;
    if (!byCode.has(code)) byCode.set(code, []);
    byCode.get(code).push({ time, close: Number(r["收盘价"]), pct: finite(r["涨跌幅"]) ? Number(r["涨跌幅"]) : null });
  });
  const out = {};
  defs.forEach(def => {
    const rows = (byCode.get(def.code) || []).sort((a, b) => a.time.localeCompare(b.time));
    if (!rows.length) return;
    let preClose = null;
    if (def.daily && Array.isArray(def.daily.dates)) {
      for (let i = def.daily.dates.length - 1; i >= 0; i--) if (def.daily.dates[i] < tradingDate) { preClose = def.daily.closes[i]; break; }
    }
    out[def.code] = { date: tradingDate, code: def.code, name: def.name, labels: rows.map(r => r.time.slice(11, 16)), closes: rows.map(r => r.close), pcts: rows.map(r => r.pct), preClose, latest: rows[rows.length - 1].time };
  });
  return out;
}
function buildSnapshot(bundle, indexBase) {
  const updatedAt = new Date().toISOString();
  const quotes = normalizeQuotes(bundle.quoteResponses || []);
  const minute = normalizeMinutes(bundle.minuteResponses || []);
  const quoteTime = maxTime(quotes), tradingDate = quoteTime ? quoteTime.slice(0, 10) : null;
  const industries = normalizeIndustries(bundle.industryResponses || [], tradingDate), industryTime = maxTime(industries);
  const indexUniverse = normalizeIndexUniverse(bundle.indexUniverseResponses || [], tradingDate, indexBase);
  if (quotes.length !== 20) fail(`ETF 行情完整性 ${quotes.length}/20，未发布`);
  if (minute.coverage !== 20 || !minute.bars) fail(`ETF 分钟完整性 ${minute.coverage}/20，未发布`);
  if (!quoteTime || !minute.latest || !minute.latest.startsWith(tradingDate)) fail("ETF 行情与分钟日期不一致，未发布");
  if (!industries.length || !industryTime) fail("没有当日有效行业行情，未发布");
  if (Object.keys(indexUniverse).length !== 8) fail(`重要指数完整性 ${Object.keys(indexUniverse).length}/8，未发布`);
  return {
    meta: { provider: "同花顺 iFinD", capturedAt: bundle.capturedAt || updatedAt, updatedAt, quoteTime, quoteCoverage: 20, minuteCoverage: 20, industryTime, industryCoverage: industries.length, requestedIndustries: 20, mode: "ifind", schedule: "本机后台交易时段每分钟；网页接收推送" },
    quotes, minute, industries, indexMinute: indexUniverse["000001.SH"], indexUniverse,
  };
}
function archiveIndexDaily(indexBase, universe, tradingDate) {
  if (!universe || Object.keys(universe).length !== 8) return { index: indexBase, archivedIndexDay: null };
  const rows = Object.values(universe);
  if (!rows.every(r => r.date === tradingDate && r.closes.length >= 240 && String(r.latest || "").slice(11, 16) === "15:00" && Number.isFinite(r.closes[r.closes.length - 1]))) return { index: indexBase, archivedIndexDay: null };
  const next = JSON.parse(JSON.stringify(indexBase));
  let changed = false;
  next.indices.forEach(def => {
    const row = universe[def.code], close = row.closes[row.closes.length - 1], dates = def.daily.dates, closes = def.daily.closes, at = dates.indexOf(tradingDate);
    if (at >= 0) { if (closes[at] !== close) { closes[at] = close; changed = true; } }
    else { dates.push(tradingDate); closes.push(close); changed = true; }
    const order = dates.map((d, i) => i).sort((a, b) => dates[a].localeCompare(dates[b]));
    def.daily.dates = order.map(i => dates[i]); def.daily.closes = order.map(i => closes[i]);
  });
  if (!changed) return { index: indexBase, archivedIndexDay: null };
  next.meta.dailyEnd = tradingDate;
  next.meta.dailyAppendedAt = new Date().toISOString();
  next.meta.dailyAppendProvider = "同花顺 iFinD 15:00 收盘分钟";
  return { index: next, archivedIndexDay: tradingDate };
}
function archiveCumulativeDay(data, snapshot) {
  const day = snapshot.meta.quoteTime.slice(0, 10), minute = snapshot.minute;
  if (minute.bars < 240 || String(minute.latest || "").slice(11, 16) !== "15:00" || (data.cumDays && data.cumDays[day])) return null;
  let sum = 0;
  const values = minute.values.map(value => { sum += Number(value) || 0; return Math.round(sum); });
  data.cumDays = data.cumDays || {};
  data.cumDays[day] = values;
  return day;
}

module.exports = { tableRows, buildSnapshot, archiveIndexDaily, archiveCumulativeDay };
