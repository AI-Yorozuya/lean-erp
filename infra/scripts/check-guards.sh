#!/usr/bin/env bash
# 檢查「修錯時不准拆的保護」都還在。./ops apply / launch / deploy 每次都會先跑這支。
#
# 為什麼要有這支：AI 修錯時，最快的捷徑常常是把擋路的保護刪掉
# （例如 plan 被 prevent_destroy 擋住 → 刪掉那行）。這些保護是刻意的，被拿掉就停下來。
# 真的要改哪一條，由人決定，連這支檢查一起改。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TF="$ROOT/infra/terraform"
fail=0

need() { # need 檔案 固定字串 說明
  if ! grep -qF -- "$2" "$1"; then
    printf '✗ 保護被拿掉了：%s\n    （%s 裡應該要有：%s）\n' "$3" "${1#"$ROOT"/}" "$2" >&2
    fail=1
  fi
}

[ "$(grep -c 'prevent_destroy = true' "$TF/main.tf")" -ge 2 ] || {
  printf '✗ 保護被拿掉了：資料碟與備份 bucket 的 prevent_destroy（infra/terraform/main.tf 應該有兩處）\n' >&2
  fail=1
}
need "$TF/main.tf" 'ignore_changes = [ami]' 'AMI 更新不准觸發重建機器'
need "$TF/user_data.sh.tftpl" 'if ! blkid "$DEV"' '資料碟只有空碟才格式化'
need "$TF/user_data.sh.tftpl" 'RequiresMountsFor=/data' 'docker 要等資料碟掛好才啟動'
need "$TF/variables.tf" 'var.ssh_cidr != "0.0.0.0/0"' 'SSH 不准對全世界開放'
need "$ROOT/apps/lean-backend/core/settings.py" "DEBUG=False 但 DJANGO_SECRET_KEY 沒設" '正式環境缺 SECRET_KEY 就拒絕啟動'
need "$ROOT/apps/lean-backend/core/settings.py" "DEBUG=False 但 ALLOWED_HOSTS 是空的" '正式環境缺 ALLOWED_HOSTS 就拒絕啟動'
need "$ROOT/ops" 'check_guards; need_pushed; release_gate; need_version; target' '上線前先過關卡（E2E 都看過、測試全過）、上線的是定過版本的那一版'
need "$ROOT/ops" '"$OVERVIEW" "$INTENTS" --gate' '上線關卡要問系統架構產生器每支 E2E 寫了沒、人看過沒'
need "$ROOT/ops" 'e2e_gate "$proj"' '定版本要在瀏覽器把每一支 E2E 跑一次，不過不定版'
need "$ROOT/.githooks/pre-commit" '--gate' 'commit 前檢查系統架構和程式對得上'

if [ "$fail" != 0 ]; then
  printf '\n這些保護是刻意的（見 AGENTS.md「修錯時不准拆的保護」）。不要用刪保護的方式修錯——改回來，再找真正的原因。\n' >&2
  exit 1
fi
