"use strict";

/**
 * server.js —— 本地预览与手动刷新服务（Node.js 通用版，Windows / macOS / Linux）
 *
 * - GET  /            返回构建好的雷达页面（自动注入浏览器端 etfClient 桥接）
 * - POST /api/refresh 触发一轮公开数据盘中刷新（pipeline/refresh-public.js），完成后返回最新快照与日度数据
 * - GET  /api/status  查询是否正在刷新
 *
 * 页面「刷新」按钮在 Electron 客户端走 window.etfClient（IPC）；
 * 在本服务注入的桥接下走 HTTP，实现「点击刷新按钮更新一次」。
 * 直接用浏览器打开生成的 HTML 时没有桥接，按钮会提示改用本地预览。
 *
 * 用法：npm run dev [-- --port 7100 --host 127.0.0.1]
 */

const http = require("http");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { DataStore } = require("./app/core/store");

const ROOT = __dirname;
const args = process.argv.slice(2);
function argValue(name, fallback) {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}
const PORT = Number(argValue("port", process.env.PORT || 7100));
const HOST = argValue("host", process.env.HOST || "127.0.0.1");

function store() { return new DataStore({ seedDir: path.join(ROOT, "seed"), runtimeDir: path.join(ROOT, "runtime") }).init(); }
function htmlFile() { return store().files.html; }

/** 浏览器端桥接：模拟 Electron 预加载脚本提供的 window.etfClient */
const SHIM = `<script>
window.etfClient = {
  _cb: null,
  onEvent(cb) { this._cb = cb; },
  async getStatus() { try { const r = await fetch("/api/status"); return await r.json(); } catch (e) { return { ok: false, error: { message: String(e && e.message || e) } }; } },
  async syncIntraday() {
    try {
      const r = await fetch("/api/refresh", { method: "POST" });
      const res = await r.json();
      if (res.ok && this._cb) {
        if (res.snapshot) this._cb({ type: "live", snapshot: res.snapshot });
        if (res.daily) this._cb({ type: "daily", data: res.daily });
        this._cb({ type: "status", status: { intraday: { running: false } } });
      }
      return res;
    } catch (e) { return { ok: false, error: { message: String(e && e.message || e), code: "WEB_REFRESH" } }; }
  }
};
</script>`;

let running = false;

function readPage() {
  const file = htmlFile();
  if (!fs.existsSync(file)) return null;
  const html = fs.readFileSync(file, "utf8");
  return html.includes("<!--WEB_CLIENT_SHIM-->") ? html.replace("<!--WEB_CLIENT_SHIM-->", SHIM) : SHIM + html;
}

function nowShanghai() { return new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Shanghai" })); }
function isWeekday(d) { const day = d.getDay(); return day >= 1 && day <= 5; }

function runScript(script) {
  return new Promise(resolve => {
    const child = spawn("node", [path.join(ROOT, "pipeline", script)], { cwd: ROOT });
    let out = "", err = "";
    child.stdout.on("data", c => { out += c; });
    child.stderr.on("data", c => { err += c; });
    child.on("error", error => resolve({ ok: false, error: { message: String(error.message || error), code: "SPAWN" } }));
    child.on("close", code => {
      const line = (out.trim().split(/\r?\n/).pop() || "").trim();
      let parsed = null;
      try { parsed = JSON.parse(line); } catch { /* fall through */ }
      if (parsed && parsed.ok) { resolve({ ok: true, result: parsed }); return; }
      // 失败时 stderr 也是一行 JSON，提取其中的 message 给页面显示
      let failParsed = null;
      const errLine = (err.trim().split(/\r?\n/).pop() || "").trim();
      try { failParsed = JSON.parse(errLine); } catch { /* fall through */ }
      const message = (failParsed && failParsed.message) || (parsed && (parsed.message || parsed.status)) || err.slice(0, 300) || "执行失败";
      const errCode = (failParsed && failParsed.code) || (parsed && (parsed.code || parsed.status)) || "SCRIPT_FAILED";
      resolve({ ok: false, exit: code, error: { message, code: errCode } });
    });
  });
}

function runRefresh() {
  return (async () => {
    const refresh = await runScript("refresh-public.js");
    if (!refresh.ok) return refresh;
    const s = store();
    return { ok: true, result: { quoteTime: refresh.result.quoteTime, dailySync: refresh.result.dailySync || null }, snapshot: s.snapshot(), daily: s.data() };
  })();
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
    const page = readPage();
    if (!page) { res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8" }); res.end("尚未生成页面，请先运行：node pipeline/refresh-public.js"); return; }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    res.end(page);
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/status") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ ok: true, result: { intraday: { running }, mode: "web-preview" } }));
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/refresh") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    if (running) { res.end(JSON.stringify({ ok: false, error: { message: "上一轮刷新仍在进行，请稍候", code: "RUNNING" } })); return; }
    running = true;
    try { res.end(JSON.stringify(await runRefresh())); }
    finally { running = false; }
    return;
  }
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not Found");
});

server.listen(PORT, HOST, () => {
  console.log(`国家队ETF资金雷达预览：http://${HOST}:${PORT}/`);
});
