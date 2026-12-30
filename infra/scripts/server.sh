#!/usr/bin/env bash
# 伺服器端的維運動作。不要直接跑——由本機的 infra/ops 透過 ssh 送上來執行，
# 所以伺服器上跑的永遠是本機這一版。
#
# 本機測試（不碰雲端）：
#   APP_DIR=<repo> ENV_FILE=<檔> BACKUP_DIR=<暫存目錄> bash infra/scripts/server.sh <動作>
set -euo pipefail

APP_DIR="${APP_DIR:-/data/app}"
ENV_FILE="${ENV_FILE:-/data/secrets/.env.prod}"
BACKUP_DIR="${BACKUP_DIR:-/data/backups}"

say() { printf '==> %s\n' "$*"; }
warn() { printf '⚠ %s\n' "$*"; }
die() { printf '✗ %s\n' "$*" >&2; exit 1; }

# 在 $APP_DIR 裡跑：docker build 不肯讀目前資料夾以外的檔。
compose() { (cd "$APP_DIR" && LEAN_ENV_FILE="$ENV_FILE" docker compose -f "$APP_DIR/infra/docker/docker-compose.prod.yml" --env-file "$ENV_FILE" "$@"); }

# .env.prod 讀寫：只用 KEY=VALUE 一行一筆，不用 source（值裡有逗號、不該被 shell 解讀）。
envget() { grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- || true; }
envset() {
  local tmp
  tmp="$(mktemp)"
  awk -v k="$1" -v v="$2" '
    $0 ~ "^"k"=" { if (!done) print k"="v; done=1; next }
    { print }
    END { if (!done) print k"="v }' "$ENV_FILE" > "$tmp"
  cat "$tmp" > "$ENV_FILE"   # 用 cat 不用 mv：保留原檔的 600 權限
  rm -f "$tmp"
}

ensure_dir() { mkdir -p "$1" 2>/dev/null || sudo install -d -o "$(id -un)" -g "$(id -gn)" "$1"; }

# ── 備份放哪：有設 OPS_BACKUP_BUCKET 就放 S3，用 aws-cli 容器 + 機器的 instance role，主機上不裝 aws、不放 key ──
# 沒設就放在這台主機的資料碟（$BACKUP_DIR/local，留 14 天）：擋得住誤刪資料，擋不住資料碟壞掉。
local_store() { [ -z "$(envget OPS_BACKUP_BUCKET)" ]; }
LOCAL_DIR="$BACKUP_DIR/local"
s3_put() { # s3_put 檔案 key
  if local_store; then mkdir -p "$LOCAL_DIR/$(dirname "$2")"; cp "$1" "$LOCAL_DIR/$2"; return; fi
  docker run --rm -v "$(cd "$(dirname "$1")" && pwd)":/w:ro -e AWS_DEFAULT_REGION="$(envget OPS_AWS_REGION)" \
    amazon/aws-cli s3 cp "/w/$(basename "$1")" "s3://$(envget OPS_BACKUP_BUCKET)/$2" --only-show-errors
}
s3_get() { # s3_get key 檔案
  if local_store; then cp "$LOCAL_DIR/$1" "$2"; return; fi
  docker run --rm -v "$(cd "$(dirname "$2")" && pwd)":/w -e AWS_DEFAULT_REGION="$(envget OPS_AWS_REGION)" \
    amazon/aws-cli s3 cp "s3://$(envget OPS_BACKUP_BUCKET)/$1" "/w/$(basename "$2")" --only-show-errors
}
s3_ls() { # s3_ls 前綴/ → 一行一個檔名，舊到新
  if local_store; then ls "$LOCAL_DIR/$1" 2>/dev/null | sort || true; return; fi
  docker run --rm -e AWS_DEFAULT_REGION="$(envget OPS_AWS_REGION)" \
    amazon/aws-cli s3 ls "s3://$(envget OPS_BACKUP_BUCKET)/$1" | awk '{print $4}' | sort
}

# 健康檢查：綁了網域就走 https（--resolve 打本機，順便驗證憑證已經拿到），沒綁就用 IP。
health() { # health [次數]
  local tries="${1:-30}" site i
  site="$(envget SITE_ADDRESS)"
  for i in $(seq 1 "$tries"); do
    if [ -n "$site" ]; then
      curl -fsS --max-time 5 --resolve "$site:443:127.0.0.1" "https://$site/api/v1/health/ready" >/dev/null 2>&1 && return 0
    else
      curl -fsS --max-time 5 http://127.0.0.1/api/v1/health/ready >/dev/null 2>&1 && return 0
    fi
    [ "$i" -lt "$tries" ] && sleep 3
  done
  return 1
}

# ── 動作 ─────────────────────────────────────────────────────────────

cmd_env_init() { # env-init [備份 bucket] [region]
  if [ -f "$ENV_FILE" ]; then
    say ".env.prod 已存在，機密不動（以伺服器上這份為準）"
  else
    # 機密在這裡產生、只存在這台機器和它的備份；不經過本機、不經過 AI。
    (umask 077; cp "$APP_DIR.new/infra/.env.prod.example" "$ENV_FILE")
    chmod 600 "$ENV_FILE"
    envset POSTGRES_PASSWORD "$(openssl rand -hex 24)"
    envset JWT_SECRET "$(openssl rand -hex 32)"
    envset SITE_ADDRESS ""
    say "已在伺服器上產生 .env.prod（機密是隨機產生的，不會顯示）"
  fi
  envset OPS_BACKUP_BUCKET "${1:-}"
  envset OPS_AWS_REGION "${2:-}"
}

cmd_set_env() { # set-env 名稱 值
  case "$1" in
    POSTGRES_*|JWT_SECRET) die "$1 不能從這裡改（見 infra/DEPLOY.md「少見的操作」）" ;;
    SITE_ADDRESS) die "網域用 infra/ops domain 設" ;;
  esac
  grep -qE "^(# )?$1=" "$APP_DIR/infra/.env.prod.example" || die "infra/.env.prod.example 沒有 $1：名稱打錯了"
  envset "$1" "$2"
  say "$1 設好了，infra/ops deploy 之後才生效"
}

# 新版放在 $APP_DIR.new（infra/ops 送上來的）。換上去之後 build 或 migrate 失敗，就把舊的換回來。
put_back() { # put_back 原因
  if [ ! -d "$APP_DIR.old" ]; then die "$1。這是第一次部署，沒有舊版可以退；修好再跑一次"; fi
  rm -rf "$APP_DIR"
  mv "$APP_DIR.old" "$APP_DIR"
  compose build -q || true
  die "$1，已退回 $(cat "$APP_DIR/REVISION")（正在跑的服務沒被動到）。修好、push，再 infra/ops deploy"
}
cmd_deploy() {
  [ -f "$ENV_FILE" ] || die "找不到 $ENV_FILE——先跑 infra/ops launch"
  [ -d "$APP_DIR.new" ] || die "沒有要部署的新版：從 infra/ops 跑"
  local before="（第一次部署）"
  rm -rf "$APP_DIR.old"
  if [ -f "$APP_DIR/REVISION" ]; then before="$(cat "$APP_DIR/REVISION")"; mv "$APP_DIR" "$APP_DIR.old"; else rm -rf "$APP_DIR"; fi
  mv "$APP_DIR.new" "$APP_DIR"
  say "部署 $(cat "$APP_DIR/REVISION")"

  say "build image（第一次約 3–5 分鐘）"
  compose build -q || put_back "build 失敗"

  # 先 migrate 再換新容器：migrate 失敗時，正在跑的舊版完全沒被動到。
  say "migrate"
  compose run --rm -T backend lean-backend migrate || put_back "migrate 失敗"

  say "換上新版"
  compose up -d --remove-orphans
  if ! health; then
    compose logs --tail 30 backend caddy || true
    die "健康檢查沒過（上面是最後的 log）。上一版是 $before；若要退回，先確認這版有沒有 migration——有的話退回舊 code 可能更糟，先修再部署。"
  fi
  docker image prune -f >/dev/null
  docker builder prune -f --filter until=168h >/dev/null
  say "部署完成，健康檢查 ok"
}

cmd_backup() {
  ensure_dir "$BACKUP_DIR"
  local ts user db f
  ts="$(date -u +%Y%m%dT%H%M%SZ)"
  user="$(envget POSTGRES_USER)"
  db="$(envget POSTGRES_DB)"
  f="$BACKUP_DIR/$ts.dump"
  umask 077
  compose exec -T postgres pg_dump -U "$user" -d "$db" -Fc > "$f" || { rm -f "$f"; die "pg_dump 失敗"; }
  # 讀得回來才算備份成功（防止上傳一個半截的檔）。
  compose exec -T postgres pg_restore --list < "$f" > /dev/null || { rm -f "$f"; die "備份檔讀不回來，沒有上傳"; }
  s3_put "$f" "db/$ts.dump"
  s3_put "$ENV_FILE" "env/$ts.env"
  rm -f "$f"
  if local_store; then find "$LOCAL_DIR" -type f -mtime +14 -delete; fi
  date -u +%Y-%m-%dT%H:%M:%SZ > "$BACKUP_DIR/last-ok"
  say "備份完成：$ts（DB + .env.prod）"
}

cmd_restore() { # restore [時間點]：沒給時間點就列出可還原的備份
  local ts="${1:-}" user db f
  if [ -z "$ts" ]; then
    say "可還原的備份（最新在最後）："
    s3_ls db/ | sed 's/\.dump$//' | tail -20
    return 0
  fi
  ensure_dir "$BACKUP_DIR"
  f="$BACKUP_DIR/restore-$ts.dump"
  s3_get "db/$ts.dump" "$f" || die "找不到備份 $ts（infra/ops restore 不帶參數可以列出有哪些）"
  say "還原前先備份現況（萬一還原錯了還回得來）"
  cmd_backup
  user="$(envget POSTGRES_USER)"
  db="$(envget POSTGRES_DB)"
  # 還原到另一個新的資料庫，成功了才換上去：失敗時正式的資料沒被動到。
  # 不用 pg_restore --clean：異動紀錄的表按月分區，它刪不掉分區上的主鍵，會停在一半。
  say "還原 $ts 到新的資料庫"
  sql() { compose exec -T postgres psql -q -v ON_ERROR_STOP=1 -U "$user" -d postgres -c "$1"; }
  sql "DROP DATABASE IF EXISTS ${db}_restore" 2>/dev/null
  sql "CREATE DATABASE ${db}_restore"
  if ! compose exec -T postgres pg_restore -U "$user" -d "${db}_restore" --exit-on-error --no-owner < "$f"; then
    sql "DROP DATABASE IF EXISTS ${db}_restore"
    die "還原失敗，正式資料庫沒被動到"
  fi
  say "停掉 backend，換上還原好的資料庫"
  compose stop backend
  if ! { sql "DROP DATABASE IF EXISTS ${db}_before WITH (FORCE)" 2>/dev/null \
    && sql "ALTER DATABASE ${db} RENAME TO ${db}_before" \
    && sql "ALTER DATABASE ${db}_restore RENAME TO ${db}"; }; then
    sql "ALTER DATABASE ${db}_before RENAME TO ${db}" 2>/dev/null || true
    compose start backend || true
    die "換資料庫失敗，已換回原本的"
  fi
  rm -f "$f"
  compose start backend
  health || die "還原完成但健康檢查沒過"
  say "還原完成：$ts（還原前的資料庫留在 ${db}_before，下次還原才會清掉）"
}

cmd_install_timer() {
  sudo tee /etc/systemd/system/lean-backup.service > /dev/null <<UNIT
[Unit]
Description=lean-erp daily backup
RequiresMountsFor=/data

[Service]
Type=oneshot
User=$(id -un)
Environment=APP_DIR=$APP_DIR
ExecStart=/bin/bash $APP_DIR/infra/scripts/server.sh backup
UNIT
  sudo tee /etc/systemd/system/lean-backup.timer > /dev/null <<'UNIT'
[Unit]
Description=lean-erp daily backup (03:00 Asia/Taipei)

[Timer]
OnCalendar=*-*-* 19:00:00 UTC
RandomizedDelaySec=10m
Persistent=true

[Install]
WantedBy=timers.target
UNIT
  sudo systemctl daemon-reload
  sudo systemctl enable --now lean-backup.timer > /dev/null
  say "每日備份排程已開（台北時間 03:00）"
}

cmd_domain_apply() { # domain-apply <網域>
  local d="$1"
  envset SITE_ADDRESS "$d"
  say "寫入網域設定，重建容器（Caddy 會去申請 HTTPS 憑證）"
  compose up -d
  if ! health 40; then
    compose logs --tail 30 caddy || true
    die "https://$d 還打不開（上面是 Caddy 的 log）。常見原因：Cloudflare 還是橘雲、DNS 還沒指到這台。修好再跑一次 infra/ops domain $d"
  fi
  say "HTTPS 已生效"
}

cmd_status() {
  cd "$APP_DIR"
  say "版本：$(cat REVISION)"
  compose ps --format 'table {{.Service}}\t{{.Status}}'
  if health 1; then say "健康檢查 ok"; else warn "健康檢查失敗"; fi
  # 狀態報告：任何一項查不到都不中斷，繼續報下一項。
  df -h /data 2>/dev/null | awk 'NR==2 {print "==> 資料碟：用了 "$3" / "$2"（"$5"）"}' || warn "查不到資料碟 /data"
  if [ -f "$BACKUP_DIR/last-ok" ]; then
    say "最近一次備份成功：$(cat "$BACKUP_DIR/last-ok")"
    [ -n "$(find "$BACKUP_DIR/last-ok" -mmin +1560 2>/dev/null)" ] && warn "超過 26 小時沒有成功備份了，跑 infra/ops backup 看錯誤"
  else
    warn "從來沒有成功備份過，跑 infra/ops backup"
  fi
  if local_store; then warn "備份只在這台主機上：資料碟壞了就救不回來"; fi
  systemctl is-active --quiet lean-backup.timer 2>/dev/null || warn "每日備份排程沒開（重跑 infra/ops launch 會補上）"
  local errs
  errs="$(compose logs --since 1h --no-color backend 2>/dev/null | grep -E 'ERROR|panic' | tail -10 || true)"
  if [ -n "$errs" ]; then say "最近 1 小時的錯誤："; echo "$errs"; else say "最近 1 小時沒有錯誤 log"; fi
}

main() {
  local cmd="${1:-}"
  shift || true
  case "$cmd" in
    env-init)      cmd_env_init "$@" ;;
    set-env)       cmd_set_env "$@" ;;
    deploy)        cmd_deploy ;;
    backup)        cmd_backup ;;
    restore)       cmd_restore "$@" ;;
    install-timer) cmd_install_timer ;;
    domain-apply)  cmd_domain_apply "$@" ;;
    status)        cmd_status ;;
    *) die "不認得的動作：$cmd" ;;
  esac
}

main "$@"
