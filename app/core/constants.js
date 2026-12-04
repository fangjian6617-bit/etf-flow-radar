"use strict";

const ETF_BATCHES = [
  "510310.SH,588000.SH,159915.SZ,510300.SH,563360.SH,159352.SZ,512100.SH,159338.SZ,510500.SH,159949.SZ",
  "588080.SH,510050.SH,510210.SH,159845.SZ,159952.SZ,159361.SZ,512050.SH,159633.SZ,560010.SH,159919.SZ",
];
const ETFS = ETF_BATCHES.flatMap(batch => batch.split(","));
const INDUSTRY_BATCHES = [
  [
    ["H30184.CSI", "半导体"], ["H30182.CSI", "计算机"], ["801766.SL", "影视院线"],
    ["852226.SL", "IT服务Ⅲ"], ["801103.SL", "IT服务Ⅱ"], ["881157.TI", "证券"],
    ["932094.CSI", "软件开发"], ["931160.CSI", "通信设备"], ["801737.SL", "电池"], ["801735.SL", "光伏设备"],
  ],
  [
    ["881276.TI", "军工电子"], ["980030.SZ", "消费电子"], ["931230.CSI", "汽车零部件"],
    ["801095.SL", "乘用车"], ["881156.TI", "保险"], ["801192.SL", "银行"],
    ["851231.SL", "白酒"], ["931775.CSI", "房地产"], ["000808.CSI", "医药生物"], ["H30217.CSI", "医疗器械"],
  ],
];
const INDEX_CODES = "000001.SH,000300.SH,000688.SH,000852.SH,399001.SZ,399006.SZ,000016.SH,000905.SH";
const NAMES = {
  "510310.SH": "沪深300ETF易方达", "588000.SH": "科创50ETF华夏", "159915.SZ": "创业板ETF易方达",
  "510300.SH": "沪深300ETF华泰柏瑞", "563360.SH": "A500ETF华泰柏瑞", "159352.SZ": "A500ETF南方",
  "512100.SH": "中证1000ETF南方", "159338.SZ": "中证A500ETF国泰", "510500.SH": "中证500ETF南方",
  "159949.SZ": "创业板50ETF华安", "588080.SH": "科创50ETF易方达", "510050.SH": "上证50ETF华夏",
  "510210.SH": "上证指数ETF富国", "159845.SZ": "中证1000ETF华夏", "159952.SZ": "创业板ETF广发",
  "159361.SZ": "A500ETF易方达", "512050.SH": "A500ETF华夏", "159633.SZ": "中证1000ETF易方达",
  "560010.SH": "中证1000ETF广发", "159919.SZ": "沪深300ETF嘉实",
  "000001.SH": "上证指数", "000300.SH": "沪深300", "000688.SH": "科创50", "000852.SH": "中证1000",
  "399001.SZ": "深证成指", "399006.SZ": "创业板指", "000016.SH": "上证50", "000905.SH": "中证500",
};
for (const batch of INDUSTRY_BATCHES) for (const [code, name] of batch) NAMES[code] = name;

const DAILY_INDICATORS = {
  share: "ths_fund_share_fund",
  nav: "ths_unit_nv_fund",
};

/**
 * Kimi Wind 插件取数时的行业指数查询代码映射（仅改查询代码，展示仍用原代码与名称）：
 * - 801192.SL/851231.SL 是申万旧版指数，Wind 侧 2021-12 起停更，映射到申万 2021 版在更代码；
 * - 881157.TI/881276.TI/881156.TI 为同花顺自有行业指数，Wind 与同花顺插件均无数据，自动跳过。
 */
const WIND_INDUSTRY_QUERY = {
  "801192.SL": "801780.SI",
  "851231.SL": "801125.SI",
};

module.exports = { ETF_BATCHES, ETFS, INDUSTRY_BATCHES, INDEX_CODES, NAMES, DAILY_INDICATORS, WIND_INDUSTRY_QUERY };
