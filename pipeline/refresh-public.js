"use strict";
const { refreshIntraday, makeStore } = require("./public-common");
refreshIntraday().then(result => {
  makeStore().log("refresh-success", result);
  console.log(JSON.stringify(result));
}).catch(error => {
  const failure = { ok: false, code: error.code || "PUBLIC_REFRESH", message: error.message, stack: error.stack, at: new Date().toISOString() };
  try { makeStore().log("refresh-failure", failure); } catch { /* 保留原错误 */ }
  console.error(JSON.stringify(failure)); process.exit(1);
});
