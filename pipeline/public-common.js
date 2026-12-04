"use strict";

const fs = require("fs");
const path = require("path");
const { ETFS, NAMES } = require("../app/core/constants");
const { DataStore, atomicJson } = require("../app/core/store");
const { appendDailyNet } = require("../app/core/daily");
const { archiveIndexDaily, archiveCumulativeDay } = require("../app/core/snapshot");
const { buildRadar } = require("../scripts/build");

const ROOT = path.resolve(__dirname, "..");
const SOURCES = {
  market: "https://web.ifzq.gtimg.cn/appstock/app/day/query",
  shares: "http://news.stockstar.com/",
  nav: "http://eid.csrc.gov.cn/fund/web/list_net.daily_report",
};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const round = (value, digits = 6) => Number(Number(value).toFixed(digits));
const code6 = code => code.slice(0, 6);
const tcode = code => `${code.endsWith(".SH") ? "sh" : "sz"}${code6(code)}`;
function assert(condition, message, code = "PUBLIC_DATA") { if (!condition) { const error = new Error(message); error.code = code; throw error; } }
function shanghaiDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
function shanghaiHour() { return Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Shanghai", hour: "2-digit", hourCycle: "h23" }).format(new Date())); }
function dateLabel(date) { return `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日`; }
function fullTime(date, hhmm) { return `${date} ${hhmm.slice(0, 2)}:${hhmm.slice(2, 4)}`; }
function plain(html) { return html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/\s+/g, " "); }

async function fetchRetry(url, type = "text", encoding = "utf-8") {
  let last;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(20000) });
      assert(response.ok, `HTTP ${response.status} ${url}`, "PUBLIC_HTTP");
      if (type === "json") return await response.json();
      return new TextDecoder(encoding).decode(await response.arrayBuffer());
    } catch (error) {
      last = error;
      if (attempt < 4) await sleep(350 * attempt);
    }
  }
  throw last;
}
async function fetchOneMarket(code) {
  const tc = tcode(code), url = `${SOURCES.market}?code=${tc}`;
  const payload = await fetchRetry(url, "json");
  const block = payload && payload.data && payload.data[tc];
  assert(block && Array.isArray(block.data) && block.qt && block.qt[tc], `${code} 腾讯行情返回结构不完整`);
  const qt = block.qt[tc], preClose = Number(qt[4]);
  assert(Number.isFinite(preClose) && preClose > 0, `${code} 前收盘价无效`);
  const days = block.data.map(day => ({
    date: `${day.date.slice(0, 4)}-${day.date.slice(4, 6)}-${day.date.slice(6, 8)}`,
    bars: day.data.map(line => {
      const a = line.trim().split(/\s+/);
      return { time: a[0], close: Number(a[1]), cumVolume: Number(a[2]), cumAmount: Number(a[3]) };
    }).filter(x => /^\d{4}$/.test(x.time) && Number.isFinite(x.close) && Number.isFinite(x.cumAmount)),
  }));
  assert(days.length && days.every(x => x.bars.length), `${code} 分钟序列为空`);
  return { code, tcode: tc, url, name: qt[1] || NAMES[code] || code, preClose, quoteTime: String(qt[30] || ""), days };
}
async function fetchMarket(codes) {
  const out = {};
  for (const code of codes) { out[code] = await fetchOneMarket(code); await sleep(70); }
  return out;
}
function day(x, date) { return x.days.find(d => d.date === date); }
function barAt(x, date, time = "1500") {
  const d = day(x, date), bar = d && d.bars.find(b => b.time === time);
  assert(bar, `${x.code} 缺少 ${date} ${time} 行情`);
  return bar;
}
function currentBars(x, date) {
  const d = day(x, date);
  assert(d && d.bars.length, `${x.code} 缺少 ${date} 当日分钟行情`);
  const bars = d.bars.filter(b => b.time <= "1500");
  assert(bars.length, `${x.code} ${date} 无连续竞价分钟行情`);
  return bars;
}
function amountYi(x, date) { return barAt(x, date).cumAmount / 1e8; }

function makeSnapshot(market, indexBase, oldSnapshot, today) {
  const quotes = ETFS.map(code => {
    const x = market[code], bars = currentBars(x, today), last = bars[bars.length - 1];
    return { code: code6(code), fullCode: code, name: NAMES[code] || x.name, price: last.close, pct: round((last.close / x.preClose - 1) * 100, 4), amount: last.cumAmount, volume: last.cumVolume, time: fullTime(today, last.time) };
  });
  const slots = new Map(), closes = {};
  ETFS.forEach(code => {
    const bars = currentBars(market[code], today);
    closes[code6(code)] = bars.map(x => x.close);
    let previous = 0;
    bars.forEach(x => {
      const time = fullTime(today, x.time);
      if (!slots.has(time)) slots.set(time, { time, amount: 0, count: 0 });
      const slot = slots.get(time); slot.amount += Math.max(0, x.cumAmount - previous) / 1e8; slot.count++; previous = x.cumAmount;
    });
  });
  const minuteRows = [...slots.values()].sort((a, b) => a.time.localeCompare(b.time));
  const indexUniverse = {};
  indexBase.indices.forEach(def => {
    const x = market[def.code], bars = currentBars(x, today);
    indexUniverse[def.code] = { date: today, code: def.code, name: def.name, labels: bars.map(b => `${b.time.slice(0, 2)}:${b.time.slice(2, 4)}`), closes: bars.map(b => b.close), pcts: bars.map(b => round((b.close / x.preClose - 1) * 100, 4)), preClose: x.preClose, latest: fullTime(today, bars[bars.length - 1].time) };
  });
  assert(quotes.length === 20 && Object.keys(closes).length === 20, `ETF 行情完整性不足 ${quotes.length}/20`);
  assert(Object.keys(indexUniverse).length === 8, `重要指数完整性不足 ${Object.keys(indexUniverse).length}/8`);
  const industries = oldSnapshot && Array.isArray(oldSnapshot.industries) ? oldSnapshot.industries : [];
  const industryTime = (oldSnapshot && oldSnapshot.meta && oldSnapshot.meta.industryTime) || industries.map(x => x.time).filter(Boolean).sort().pop() || null;
  const now = new Date().toISOString();
  return {
    meta: { provider: "腾讯公开行情（day/query 分钟聚合）", capturedAt: now, updatedAt: now, quoteTime: quotes.map(x => x.time).sort().pop(), quoteCoverage: 20, minuteCoverage: 20, industryTime, industryCoverage: industries.length, requestedIndustries: industries.length, mode: "public-manual", schedule: "纯手动更新", note: industries.length ? "ETF与重要指数为最新公开行情；行业报价保留原快照时间" : "ETF与重要指数为最新公开行情；原项目无行业快照，本次未新增" },
    quotes,
    minute: { kind: "live", labels: minuteRows.map(x => x.time.slice(11, 16)), times: minuteRows.map(x => x.time), values: minuteRows.map(x => round(x.amount)), counts: minuteRows.map(x => x.count), coverage: 20, latest: minuteRows[minuteRows.length - 1].time, bars: minuteRows.length, closes },
    industries, indexMinute: indexUniverse["000001.SH"], indexUniverse,
  };
}

function makeStore() { return new DataStore({ seedDir: path.join(ROOT, "seed"), runtimeDir: path.join(ROOT, "runtime") }).init(); }
function saveSeed(name, value) { const copy = JSON.parse(JSON.stringify(value)); if (name === "data-subset.json") delete copy.indexUniverse; atomicJson(path.join(ROOT, "seed", name), copy); }
function rebuild(store) { return buildRadar({ rendererDir: path.join(ROOT, "app", "renderer"), data: store.data(), snapshot: store.snapshot(), output: store.files.html }); }
function saveMarketRaw(store, market) { atomicJson(path.join(store.rawDir, "public-market-latest.json"), { fetchedAt: new Date().toISOString(), provider: SOURCES.market, market }); }

async function shareChanges(code, wantedDates) {
  const c = code6(code), tagUrl = `http://news.stockstar.com/tag_list/${c}.shtml`;
  const html = await fetchRetry(tagUrl, "text", "gb18030");
  const titles = [...html.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)].map(m => plain(m[1]));
  const out = {};
  for (const date of wantedDates) {
    const title = titles.find(x => x.includes(dateLabel(date)) && /份额(增加|减少)/.test(x));
    assert(title, `${code} 证券之星尚未披露 ${date} 份额变化`, "DAILY_NOT_PUBLISHED");
    const match = title.match(/份额(增加|减少)([\d.]+)(亿份|万份|份)/);
    assert(match, `${code} ${date} 份额标题无法解析：${title}`);
    const factor = match[3] === "亿份" ? 1 : match[3] === "万份" ? 1e-4 : 1e-8;
    out[date] = Number(match[2]) * factor * (match[1] === "减少" ? -1 : 1);
  }
  return { changes: out, url: tagUrl };
}
async function navHistory(code, wantedDates) {
  const url = `${SOURCES.nav}?reportType=FB040&fundCode=${code6(code)}`;
  const html = await fetchRetry(url), out = {};
  for (const match of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...match[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(x => plain(x[1]).trim());
    const at = cells.findIndex(x => /^\d{4}-\d{2}-\d{2}$/.test(x));
    if (at > 0 && wantedDates.includes(cells[at]) && Number.isFinite(Number(cells[3]))) out[cells[at]] = Number(cells[3]);
  }
  wantedDates.forEach(date => assert(Number.isFinite(out[date]), `${code} 证监会披露平台尚未发布 ${date} 单位净值`, "DAILY_NOT_PUBLISHED"));
  return { navs: out, url };
}

async function syncDaily({ market = null, log = console } = {}) {
  const store = makeStore(), data = store.data(), indexBase = store.index();
  const today = shanghaiDate(), latestExisting = data.daily.dates[data.daily.dates.length - 1];
  const indexCodes = indexBase.indices.map(x => x.code);
  if (!market) {
    log.error?.("[公开日度] 获取 ETF 与指数近五日行情…");
    market = await fetchMarket([...ETFS, ...indexCodes]);
  }
  const available = new Set(ETFS.flatMap(code => market[code].days.filter(d => d.bars.some(b => b.time === "1500")).map(d => d.date)));
  const candidates = [...available].filter(date => date > latestExisting && date < today).sort();
  if (!candidates.length) return { ok: true, status: "up_to_date", dailyThrough: latestExisting, addedDates: [] };
  candidates.forEach(date => ETFS.forEach(code => barAt(market[code], date)));
  const wantedDates = [latestExisting, ...candidates];
  log.error?.(`[公开日度] 获取 ${wantedDates.join("、")} 的份额与净值…`);
  const dailySource = {};
  for (const code of ETFS) {
    const shares = await shareChanges(code, wantedDates); await sleep(50);
    const nav = await navHistory(code, wantedDates); await sleep(50);
    dailySource[code] = { shares: shares.changes, nav: nav.navs, shareUrl: shares.url, navUrl: nav.url };
  }

  // 重叠日校验：净申购逐只比对（证券之星×证监会 vs 已存，不依赖 market）；成交额与指数收盘只做 market 侧残差检查。
  const postAt = data.post.dates.indexOf(latestExisting);
  assert(postAt >= 0, `最近20日热力表缺少重叠日 ${latestExisting}`);
  const overlapChecks = [];
  ETFS.forEach((code, i) => {
    const fund = data.post.funds[i], calculated = dailySource[code].shares[latestExisting] * dailySource[code].nav[latestExisting], existing = data.post.series[fund.code][postAt];
    assert(Math.abs(calculated - existing) <= Math.max(0.15, Math.abs(existing) * 0.08), `${code} 重叠日净申购差异过大：${calculated} / ${existing}`);
    overlapChecks.push({ code, calculated: round(calculated), existing, residual: round(calculated - existing) });
  });
  // market 侧重叠校验：仅当腾讯 5 日窗口仍覆盖 latestExisting 时执行，否则跳过并标注。
  const overlapMarketOk = ETFS.every(code => { const d = day(market[code], latestExisting); return d && d.bars.some(b => b.time === "1500"); });
  let overlapAmountCheck = "skipped_market_window", publicAmount = null;
  const oldAmount = data.daily.amount[data.daily.amount.length - 1];
  if (overlapMarketOk) {
    publicAmount = ETFS.reduce((sum, code) => sum + amountYi(market[code], latestExisting), 0);
    assert(Math.abs(publicAmount - oldAmount) <= Math.max(0.5, Math.abs(oldAmount) * 0.05), `重叠日成交额单位或来源差异过大：${publicAmount} / ${oldAmount}`);
    overlapAmountCheck = "passed";
    indexBase.indices.forEach(def => {
      const at = def.daily.dates.indexOf(latestExisting);
      if (at >= 0) assert(Math.abs(barAt(market[def.code], latestExisting).close - def.daily.closes[at]) <= 0.02, `${def.code} 重叠日指数收盘不一致`);
    });
  }

  const nets = new Map(), amounts = new Map(), shIndex = new Map();
  candidates.forEach(date => {
    shIndex.set(date, barAt(market["000001.SH"], date).close);
    ETFS.forEach(code => {
      const amount = round(amountYi(market[code], date));
      assert(amount >= 0 && amount <= 500, `${code} ${date} 成交额超合理范围：${amount}`);
      nets.set(`${code}|${date}`, round(dailySource[code].shares[date] * dailySource[code].nav[date]));
      amounts.set(`${code}|${date}`, amount);
    });
  });
  const appended = appendDailyNet(data, { nets, amounts, index: shIndex, latestExisting, beforeDate: today });
  assert(appended.status === "updated", `日度更新未就绪：${appended.pending && appended.pending.join("；") || appended.status}`);
  const nextData = appended.data, nextIndex = JSON.parse(JSON.stringify(indexBase));
  nextData.meta.dailySource = "证券之星逐日份额变化 × 资本市场电子化信息披露平台单位净值（净申购）；腾讯公开分钟行情（成交额与指数收盘）";
  nextData.meta.dailyMethod = "净申购额（亿元）= 当日份额变化（亿份）× 当日单位净值（元）；T+1，非资产规模涨跌";
  nextData.meta.dailySyncedAt = new Date().toISOString();
  nextIndex.indices.forEach(def => {
    candidates.forEach(date => {
      const close = barAt(market[def.code], date).close, at = def.daily.dates.indexOf(date);
      if (at >= 0) def.daily.closes[at] = close; else { def.daily.dates.push(date); def.daily.closes.push(close); }
      const order = def.daily.dates.map((d, i) => i).sort((a, b) => def.daily.dates[a].localeCompare(def.daily.dates[b]));
      const dates = order.map(i => def.daily.dates[i]), closes = order.map(i => def.daily.closes[i]); def.daily.dates = dates; def.daily.closes = closes;
    });
    nextIndex.meta.coverage[def.code].daily = def.daily.dates.length;
  });
  nextIndex.meta.dailyEnd = nextIndex.indices.map(x => x.daily.dates[x.daily.dates.length - 1]).sort().pop();
  nextIndex.meta.dailyAppendedAt = new Date().toISOString();
  nextIndex.meta.dailyAppendProvider = "腾讯公开分钟行情（15:00收盘）";
  nextData.indexUniverse = nextIndex;

  store.saveData(nextData); store.saveIndex(nextIndex); saveSeed("data-subset.json", nextData); saveSeed("index-universe.json", nextIndex);
  atomicJson(path.join(store.rawDir, "public-daily-latest.json"), { fetchedAt: new Date().toISOString(), wantedDates, dailySource });
  saveMarketRaw(store, market);
  const result = { ok: true, status: "updated", addedDates: candidates, dailyThrough: candidates[candidates.length - 1], dailyTotals: candidates.map(date => ({ date, netYi: round(nextData.daily.netflow[nextData.daily.dates.indexOf(date)], 4), amountYi: round(nextData.daily.amount[nextData.daily.dates.indexOf(date)], 4) })), overlap: { date: latestExisting, amountPublic: publicAmount == null ? null : round(publicAmount), amountExisting: oldAmount, amountCheck: overlapAmountCheck, checks: overlapChecks }, sources: SOURCES };
  result.build = rebuild(store); store.log("daily-success", result);
  return result;
}

async function refreshIntraday({ withDaily = true, log = console } = {}) {
  const store = makeStore(), data = store.data(), indexBase = store.index(), oldSnapshot = store.snapshot();
  const today = shanghaiDate(), codes = [...ETFS, ...indexBase.indices.map(x => x.code)];
  log.error?.("[公开盘中] 获取 20 只 ETF 与 8 只指数分钟行情…");
  const market = await fetchMarket(codes);
  const snapshot = makeSnapshot(market, indexBase, oldSnapshot, today);
  const archived = archiveIndexDaily(indexBase, snapshot.indexUniverse, today);
  const nextIndex = archived.index, nextData = JSON.parse(JSON.stringify(data));
  const archivedCumDay = archiveCumulativeDay(nextData, snapshot);
  nextIndex.indices.forEach(def => {
    const live = snapshot.indexUniverse[def.code];
    def.minute = { date: today, labels: live.labels, closes: live.closes, pcts: live.pcts };
    nextIndex.meta.coverage[def.code].minute = live.closes.length;
    nextIndex.meta.coverage[def.code].daily = def.daily.dates.length;
  });
  nextIndex.meta.minuteDate = today; nextIndex.meta.minuteBars = snapshot.indexUniverse["000001.SH"].closes.length;
  nextIndex.meta.minuteProvider = "腾讯公开行情（day/query 分钟聚合）";
  nextIndex.meta.generatedAt = new Date().toISOString(); nextIndex.meta.dailyEnd = nextIndex.indices.map(x => x.daily.dates[x.daily.dates.length - 1]).sort().pop();
  if (archived.archivedIndexDay) { nextIndex.meta.dailyAppendedAt = new Date().toISOString(); nextIndex.meta.dailyAppendProvider = "腾讯公开分钟行情（15:00收盘）"; }
  nextData.indexUniverse = nextIndex; nextData.meta.snapshotSource = "腾讯公开行情（day/query 分钟聚合）";
  nextData.indexMinute = snapshot.indexMinute;

  store.saveData(nextData); store.saveIndex(nextIndex); store.saveSnapshot(snapshot);
  saveSeed("data-subset.json", nextData); saveSeed("index-universe.json", nextIndex); saveSeed("latest-snapshot.json", snapshot); saveMarketRaw(store, market);
  const result = { ok: true, status: "updated", quoteTime: snapshot.meta.quoteTime, quotes: 20, minute: 20, indices: 8, minuteBars: snapshot.minute.bars, archivedIndexDay: archived.archivedIndexDay, archivedCumDay, provider: snapshot.meta.provider };
  result.build = rebuild(store); store.log("refresh-success", result);
  if (withDaily && shanghaiHour() >= 15) {
    try { result.dailySync = await syncDaily({ market, log }); }
    catch (error) { result.dailySync = { ok: false, status: "skipped", message: error.message }; store.log("daily-failure", { message: error.message, stack: error.stack, at: new Date().toISOString() }); }
  }
  return result;
}

module.exports = { ROOT, SOURCES, ETFS, shanghaiDate, fetchMarket, syncDaily, refreshIntraday, makeStore };
