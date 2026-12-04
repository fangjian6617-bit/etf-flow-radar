"use strict";

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

function atomicJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(temp, JSON.stringify(value));
  fs.renameSync(temp, file);
}
function readJson(file, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); }
  catch (error) { if (fallback !== null) return fallback; throw error; }
}
function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}
function stamp() {
  return new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

class DataStore {
  constructor({ seedDir, runtimeDir }) {
    this.seedDir = seedDir;
    this.runtimeDir = runtimeDir;
    this.dataDir = path.join(runtimeDir, "data");
    this.rawDir = path.join(runtimeDir, "raw");
    this.logDir = path.join(runtimeDir, "logs");
    this.backupDir = path.join(runtimeDir, "backup");
    this.files = {
      data: path.join(this.dataDir, "data-subset.json"),
      index: path.join(this.dataDir, "index-universe.json"),
      snapshot: path.join(this.dataDir, "latest-snapshot.json"),
      config: path.join(this.dataDir, "settings.json"),
      html: path.join(runtimeDir, "国家队ETF资金雷达.html"),
    };
  }
  init() {
    for (const dir of [this.runtimeDir, this.dataDir, this.rawDir, this.logDir, this.backupDir]) fs.mkdirSync(dir, { recursive: true });
    for (const key of ["data", "index", "snapshot"]) {
      if (!fs.existsSync(this.files[key])) fs.copyFileSync(path.join(this.seedDir, path.basename(this.files[key])), this.files[key]);
    }
    if (!fs.existsSync(this.files.config)) atomicJson(this.files.config, { intradayEnabled: false, dailyEnabled: true });
    return this;
  }
  config() { return Object.assign({ intradayEnabled: false, dailyEnabled: true }, readJson(this.files.config, {})); }
  saveConfig(patch) { const next = Object.assign(this.config(), patch); atomicJson(this.files.config, next); return next; }
  data() { const data = readJson(this.files.data); data.indexUniverse = this.index(); return data; }
  rawData() { return readJson(this.files.data); }
  index() { return readJson(this.files.index); }
  snapshot() { return readJson(this.files.snapshot, null); }
  backup(file) {
    if (!fs.existsSync(file)) return null;
    const target = path.join(this.backupDir, `${path.basename(file)}.${stamp()}`);
    fs.copyFileSync(file, target);
    return target;
  }
  saveData(data) {
    const copy = JSON.parse(JSON.stringify(data));
    delete copy.indexUniverse;
    this.backup(this.files.data);
    atomicJson(this.files.data, copy);
    return sha256(this.files.data);
  }
  saveIndex(index) { this.backup(this.files.index); atomicJson(this.files.index, index); return sha256(this.files.index); }
  saveSnapshot(snapshot) { atomicJson(this.files.snapshot, snapshot); return sha256(this.files.snapshot); }
  saveRaw(name, raw) {
    const safeName = name.replace(/[^A-Za-z0-9_.-]/g, "-");
    const file = path.join(this.rawDir, safeName);
    if (fs.existsSync(file)) throw new Error(`原始文件已存在，拒绝覆盖：${safeName}`);
    atomicJson(file, raw);
    return file;
  }
  saveTextRaw(name, text) {
    const safeName = name.replace(/[^A-Za-z0-9_.-]/g, "-");
    const file = path.join(this.rawDir, safeName);
    if (fs.existsSync(file)) throw new Error(`原始文件已存在，拒绝覆盖：${safeName}`);
    fs.writeFileSync(file, text, { flag: "wx" });
    return file;
  }
  log(name, value) { atomicJson(path.join(this.logDir, `${name}.json`), value); }
}

module.exports = { DataStore, atomicJson, readJson, sha256 };
