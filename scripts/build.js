"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

function safe(code) { return code.replace(/<\/script/gi, "<\\/script"); }
function buildRadar({ rendererDir, data, snapshot = null, output }) {
  const dailyIndex = data.daily.dates.length - 1;
  const latestFlow = data.daily.netflow[dailyIndex];
  const signed = value => (value > 0 ? "+" : "") + Number(value).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const tokens = {
    __DAILY_THROUGH__: data.daily.dates[dailyIndex],
    __DAILY_ROWS__: String(data.daily.dates.length),
    __LATEST_DAILY_FLOW__: signed(latestFlow),
    __BROAD_DATE__: data.originalBroad.dates[data.originalBroad.dates.length - 1],
    __POST_RANGE__: `${data.post.dates[0]} 至 ${data.post.dates[data.post.dates.length - 1]}`,
    __INDEX_DAILY_START__: data.indexUniverse.meta.dailyStart,
    __INDEX_DAILY_END__: data.indexUniverse.meta.dailyEnd,
    __INDEX_MINUTE_DATE__: data.indexUniverse.meta.minuteDate,
  };
  let html = fs.readFileSync(path.join(rendererDir, "template.html"), "utf8");
  for (const [token, value] of Object.entries(tokens)) html = html.split(token).join(String(value));
  html = html.replace("/*__ECHARTS__*/", () => safe(fs.readFileSync(path.join(rendererDir, "echarts.min.js"), "utf8")));
  html = html.replace("/*__DATA__*/", () => safe(JSON.stringify(data)));
  html = html.replace(/\/\*__IFIND_LIVE_START__\*\/[\s\S]*?\/\*__IFIND_LIVE_END__\*\//, () => "/*__IFIND_LIVE_START__*/window.IFIND_LIVE=" + safe(JSON.stringify(snapshot)) + ";/*__IFIND_LIVE_END__*/");
  html = html.replace("/*__APP__*/", () => safe(fs.readFileSync(path.join(rendererDir, "app.js"), "utf8")));
  if (/__(?:DAILY|LATEST|BROAD|POST|INDEX)_[A-Z_]+__/.test(html)) throw new Error("仍有未替换的数据文案标记");
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const temp = `${output}.tmp-${process.pid}`;
  fs.writeFileSync(temp, html);
  fs.renameSync(temp, output);
  return { output, bytes: Buffer.byteLength(html), sha256: crypto.createHash("sha256").update(fs.readFileSync(output)).digest("hex"), dailyPoints: data.daily.dates.length, dailyThrough: data.daily.dates[dailyIndex], postDays: data.post.dates.length };
}
module.exports = { buildRadar };
if (require.main === module) {
  const root = path.resolve(__dirname, "..");
  const store = new (require("../app/core/store").DataStore)({ seedDir: path.join(root, "seed"), runtimeDir: path.join(root, "runtime") }).init();
  const result = buildRadar({ rendererDir: path.join(root, "app", "renderer"), data: store.data(), snapshot: store.snapshot(), output: store.files.html });
  console.log(JSON.stringify(result, null, 2));
}
