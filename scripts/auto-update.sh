#!/bin/sh
# 国家队 ETF 资金雷达 · 交易时段自动更新（macOS / Linux）
#
# 设计给 cron / launchd 每 30 分钟调用一次：只在 A 股交易时段真正执行，
# 其余时间立即退出，避免无意义的请求。
#
# 手动强制跑一次：sh scripts/auto-update.sh --force
set -u

ROOT=$(cd "$(dirname "$0")/.." && pwd)
LOG_DIR="$ROOT/runtime/logs"
LOG="$LOG_DIR/auto-update.log"
mkdir -p "$LOG_DIR"

FORCE=0
[ "${1:-}" = "--force" ] && FORCE=1

STAMP=$(TZ=Asia/Shanghai date '+%Y-%m-%d %H:%M:%S')
DOW=$(TZ=Asia/Shanghai date '+%u')
HH=$(TZ=Asia/Shanghai date '+%H')
MM=$(TZ=Asia/Shanghai date '+%M')
MIN=$((10#$HH * 60 + 10#$MM))

log() { printf '%s  %s\n' "$STAMP" "$1" >> "$LOG"; }

# 09:25-11:35 与 12:55-15:05，且只在周一至周五
in_session() {
  [ "$DOW" -ge 6 ] && return 1
  if [ "$MIN" -ge 565 ] && [ "$MIN" -le 695 ]; then return 0; fi
  if [ "$MIN" -ge 775 ] && [ "$MIN" -le 905 ]; then return 0; fi
  return 1
}

if [ "$FORCE" -eq 0 ] && ! in_session; then
  log "skip   非交易时段（周${DOW} ${HH}:${MM}）"
  exit 0
fi

cd "$ROOT" || { log "fail   无法进入项目目录 $ROOT"; exit 1; }

# cron / launchd 环境的 PATH 很窄，显式找 node
NODE=$(command -v node 2>/dev/null || true)
if [ -z "$NODE" ]; then
  for c in /usr/local/bin/node /opt/homebrew/bin/node /usr/bin/node; do
    if [ -x "$c" ]; then NODE="$c"; break; fi
  done
fi
if [ -z "$NODE" ]; then log "fail   找不到 node 可执行文件（需要 Node.js >= 18）"; exit 1; fi

OUT=$(TZ=Asia/Shanghai "$NODE" pipeline/refresh-public.js 2>&1 | tail -n 1)
case "$OUT" in
  *'"ok":true'*) log "refresh ok   $OUT" ;;
  *)             log "refresh fail $OUT" ;;
esac

# 15:00 之后（或强制）补齐日度净申购；份额/净值尚未披露属正常
if [ "$MIN" -ge 900 ] || [ "$FORCE" -eq 1 ]; then
  DOUT=$(TZ=Asia/Shanghai "$NODE" pipeline/daily-public.js 2>&1 | tail -n 1)
  case "$DOUT" in
    *'"ok":true'*)   log "daily   ok   $DOUT" ;;
    *)               log "daily   note $DOUT" ;;
  esac
fi

# 日志滚动：只保留最近 2000 行
if [ -f "$LOG" ]; then
  tail -n 2000 "$LOG" > "$LOG.tmp" 2>/dev/null && mv "$LOG.tmp" "$LOG"
fi

exit 0
