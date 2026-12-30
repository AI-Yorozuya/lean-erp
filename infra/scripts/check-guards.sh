#!/usr/bin/env bash
# 檢查「修錯時不准拆的保護」都還在。infra/ops launch / deploy 每次都會先跑這支。
#
# 為什麼要有這支：AI 修錯時，最快的捷徑常常是把擋路的保護刪掉
# （例如 plan 被 prevent_destroy 擋住 → 刪掉那行）。這些保護是刻意的，被拿掉就停下來。
# 真的要改哪一條，由人決定，連這支檢查一起改。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
AWS="$ROOT/infra/terraform/aws"
ORACLE="$ROOT/infra/terraform/oracle"
HOST_SETUP="$ROOT/infra/host-setup.sh"
fail=0

need() { # need 檔案 固定字串 說明
  if ! grep -qF -- "$2" "$1"; then
    printf '✗ 保護被拿掉了：%s\n    （%s 裡應該要有：%s）\n' "$3" "${1#"$ROOT"/}" "$2" >&2
    fail=1
  fi
}

[ "$(grep -c 'prevent_destroy = true' "$AWS/main.tf")" -ge 2 ] || {
  printf '✗ 保護被拿掉了：資料碟與備份 bucket 的 prevent_destroy（infra/terraform/aws/main.tf 應該有兩處）\n' >&2
  fail=1
}
[ "$(grep -c 'prevent_destroy = true' "$ORACLE/main.tf")" -ge 9 ] || {
  printf '✗ 保護被拿掉了：主機、網路、資料碟、固定 IP 的 prevent_destroy（infra/terraform/oracle/main.tf 應該有九處）\n' >&2
  fail=1
}
need "$AWS/main.tf" 'ignore_changes = [ami]' 'AMI 更新不准觸發重建機器'
need "$HOST_SETUP" 'if ! blkid "$DEV"' '資料碟只有空碟才格式化'
need "$HOST_SETUP" 'RequiresMountsFor=/data' 'docker 要等資料碟掛好才啟動'
need "$ORACLE/variables.tf" 'var.ssh_cidr != "0.0.0.0/0"' 'SSH 不准對全世界開放（Oracle）'
need "$ORACLE/main.tf" 'source   = var.ssh_cidr' 'SSH 只開給 ssh_cidr（Oracle）'
need "$AWS/variables.tf" 'var.ssh_cidr != "0.0.0.0/0"' 'SSH 不准對全世界開放'
need "$ROOT/app/lean-backend/main.go" 'env.Required("JWT_SECRET"' '正式環境缺 JWT_SECRET 就拒絕啟動'
need "$ROOT/app/lean-backend/core/app/app.go" '還是本機開發的預設值' '正式環境拿本機開發的預設值當金鑰就拒絕啟動'
need "$ROOT/infra/docker/docker-compose.prod.yml" 'DEBUG: "0"' '正式環境的 DEBUG 寫死成 0'
need "$ROOT/infra/ops" 'check_guards; need_pushed; release_gate; need_version; target' '上線前先過關卡（測試全過）、上線的是有版本號的那一版'
need "$ROOT/infra/ops" 'run --build --rm -T backend-test' '定版本、上線前後端測試要全過'
need "$ROOT/infra/ops" 'e2e_gate "$proj"' '定版本要在瀏覽器把每一支 E2E 跑一次，不過不定版'
need "$ROOT/.githooks/pre-commit" 'lint/run.sh' 'commit 前跑 lint'

if [ "$fail" != 0 ]; then
  printf '\n這些保護是刻意的（見 AGENTS.md「修錯時不准拆的保護」）。不要用刪保護的方式修錯——改回來，再找真正的原因。\n' >&2
  exit 1
fi
