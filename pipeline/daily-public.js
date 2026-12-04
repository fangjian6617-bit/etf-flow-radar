"use strict";
const { syncDaily, makeStore } = require("./public-common");
syncDaily().then(result => console.log(JSON.stringify(result))).catch(error => {
  const failure = { ok: false, code: error.code || "PUBLIC_DAILY", message: error.message, stack: error.stack, at: new Date().toISOString() };
  try { makeStore().log("daily-failure", failure); } catch { /* 保留原错误 */ }
  console.error(JSON.stringify(failure)); process.exit(1);
});
