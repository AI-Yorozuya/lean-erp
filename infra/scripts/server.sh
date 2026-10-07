#!/usr/bin/env bash
# 伺服器端的維運動作。不要直接跑——由本機的 ./ops 透過 ssh 送上來執行，
# 所以伺服器上跑的永遠是本機這一版。
#
# 本機測試（不碰 AWS）：
#   APP_DIR=<repo> BACKUP_DIR=<暫存目錄> OPS_S3_DIR=<模擬 S3 的目錄> bash infra/scripts/server.sh <動作>
set -euo pipefail

APP_DIR="${APP_DIR:-/data/app}"
ENV_FILE="$APP_DIR/infra/.env.prod"
BACKUP_DIR="${BACKUP_DIR:-/data/backups}"
DEPLOY_KEY=/data/.ssh/deploy_key

say() { printf '==> %s\n' "$*"; }
warn() { printf '⚠ %s\n' "$*"; }
die() { printf '✗ %s\n' "$*" >&2; exit 1; }

compose() { docker compose -f "$APP_DIR/infra/docker-compose.prod.yml" --env-file "$ENV_FILE" "$@"; }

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

# ── S3：用 aws-cli 容器 + 機器的 instance role，主機上不裝 aws、不放 key ──
# OPS_S3_DIR 有設時改用本機目錄模擬（只給測試用）。
s3_put() { # s3_put 檔案 key
  if [ -n "${OPS_S3_DIR:-}" ]; then mkdir -p "$OPS_S3_DIR/$(dirname "$2")"; cp "$1" "$OPS_S3_DIR/$2"; return; fi
  docker run --rm -v "$(cd "$(dirname "$1")" && pwd)":/w:ro -e AWS_DEFAULT_REGION="$(envget OPS_AWS_REGION)" \
    amazon/aws-cli s3 cp "/w/$(basename "$1")" "s3://$(envget OPS_BACKUP_BUCKET)/$2" --only-show-errors
}
s3_get() { # s3_get key 檔案
  if [ -n "${OPS_S3_DIR:-}" ]; then cp "$OPS_S3_DIR/$1" "$2"; return; fi
  docker run --rm -v "$(cd "$(dirname "$2")" && pwd)":/w -e AWS_DEFAULT_REGION="$(envget OPS_AWS_REGION)" \
    amazon/aws-cli s3 cp "s3://$(envget OPS_BACKUP_BUCKET)/$1" "/w/$(basename "$2")" --only-show-errors
}
s3_ls() { # s3_ls 前綴/ → 一行一個檔名，舊到新
  if [ -n "${OPS_S3_DIR:-}" ]; then ls "$OPS_S3_DIR/$1" 2>/dev/null | sort; return; fi
  docker run --rm -e AWS_DEFAULT_REGION="$(envget OPS_AWS_REGION)" \
    amazon/aws-cli s3 ls "s3://$(envget OPS_BACKUP_BUCKET)/$1" | awk '{print $4}' | sort
}

# 健康檢查：綁了網域就走 https（--resolve 打本機，順便驗證憑證已經拿到），沒綁就用 IP。
health() { # health [次數]
  local tries="${1:-30}" site host i
  site="$(envget SITE_ADDRESS)"
  host="$(envget ALLOWED_HOSTS | cut -d, -f1)"
  for i in $(seq 1 "$tries"); do
    if [ -n "$site" ]; then
      curl -fsS --max-time 5 --resolve "$site:443:127.0.0.1" "https://$site/api/v1/health" >/dev/null 2>&1 && return 0
    else
      curl -fsS --max-time 5 -H "Host: $host" http://127.0.0.1/api/v1/health >/dev/null 2>&1 && return 0
    fi
    [ "$i" -lt "$tries" ] && sleep 3
  done
  return 1
}

# ── 動作 ─────────────────────────────────────────────────────────────

cmd_wait_ready() {
  local i
  for i in $(seq 1 54); do
    [ -f /var/lib/lean-user-data.done ] && break
    sleep 10
  done
  [ -f /var/lib/lean-user-data.done ] || die "機器還沒準備好（開機腳本沒跑完）。等一下再跑 ./ops launch；卡太久就看 /var/log/lean-user-data.log"
  mountpoint -q /data || die "/data 沒掛上——資料碟沒接好。看 /var/log/lean-user-data.log，不要在沒有資料碟的狀態下部署。"
  say "機器準備好了，資料碟已掛在 /data"
}

cmd_clone() { # clone <https 網址> <ssh 網址>
  local https="$1" sshurl="$2"
  if [ -d "$APP_DIR/.git" ]; then say "程式碼已經在 $APP_DIR"; return 0; fi
  # 公開 repo：直接 https clone，不需要任何 key。
  if GIT_TERMINAL_PROMPT=0 git ls-remote "$https" >/dev/null 2>&1; then
    git clone -q "$https" "$APP_DIR"
    say "已 clone（public repo）"
    return 0
  fi
  # private repo：在伺服器上產生「只能讀這個 repo」的 deploy key，放資料碟上（換機器不用重貼）。
  ensure_dir /data/.ssh
  chmod 700 /data/.ssh
  [ -f "$DEPLOY_KEY" ] || ssh-keygen -q -t ed25519 -N "" -C "lean-deploy" -f "$DEPLOY_KEY"
  export GIT_SSH_COMMAND="ssh -i $DEPLOY_KEY -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"
  if git ls-remote "$sshurl" >/dev/null 2>&1; then
    git clone -q "$sshurl" "$APP_DIR"
    git -C "$APP_DIR" config core.sshCommand "$GIT_SSH_COMMAND"
    say "已 clone（private repo，用 deploy key）"
    return 0
  fi
  echo "DEPLOY_KEY_NEEDED $(cat "$DEPLOY_KEY.pub")"
  exit 3
}

cmd_env_init() { # env-init <ip> <備份 bucket> <region>
  local ip="$1" bucket="$2" region="$3"
  if [ -f "$ENV_FILE" ]; then
    say ".env.prod 已存在，不覆蓋（機密以伺服器上這份為準）"
  else
    cp "$APP_DIR/infra/.env.prod.example" "$ENV_FILE"
    chmod 600 "$ENV_FILE"
    # 機密在這裡產生、只存在這台機器（與每日加密備份）；不經過本機、不經過 AI。
    envset POSTGRES_PASSWORD "$(openssl rand -hex 24)"
    envset DJANGO_SECRET_KEY "$(openssl rand -hex 32)"
    envset DEBUG False
    envset ALLOWED_HOSTS "$ip"
    envset CORS_ALLOWED_ORIGINS ""
    envset SITE_ADDRESS ""
    say "已在伺服器上產生 .env.prod（機密是隨機產生的，不會顯示）"
  fi
  # ops 自己要用的非機密設定，每次都對齊 terraform 的輸出。
  envset OPS_BACKUP_BUCKET "$bucket"
  envset OPS_AWS_REGION "$region"
}

cmd_deploy() {
  [ -f "$ENV_FILE" ] || die "找不到 $ENV_FILE——先跑 ./ops launch"
  cd "$APP_DIR"
  local before after
  before="$(git rev-parse --short HEAD)"
  git pull -q --ff-only || die "git pull 失敗：伺服器上的程式碼跟 GitHub 分岔了。不要在伺服器上改 code。"
  after="$(git rev-parse --short HEAD)"
  say "部署 $before → $after"

  say "build image（第一次約 3–5 分鐘）"
  compose build -q

  # 先 migrate 再換新容器：migrate 失敗時，正在跑的舊版完全沒被動到。
  say "migrate"
  if ! compose run --rm -T backend uv run python manage.py migrate --noinput; then
    # 程式碼與 image 退回舊版：不退的話，機器一重開就會用壞掉的新版起來。
    git reset -q --hard "$before"
    compose build -q
    die "migrate 失敗，已退回 $before（正在跑的服務沒被動到）。修好 migration、push，再 ./ops deploy。"
  fi

  say "換上新版"
  compose up -d --remove-orphans
  if ! health; then
    compose logs --tail 30 backend caddy || true
    die "健康檢查沒過（上面是最後的 log）。上一版是 $before；若要退回，先確認這版有沒有 migration——有的話退回舊 code 可能更糟，先修再部署。"
  fi
  docker image prune -f >/dev/null
  say "部署完成，健康檢查 ok（$after）"
}

cmd_backup() {
  ensure_dir "$BACKUP_DIR"
  local ts user db f
  ts="$(date -u +%Y%m%dT%H%M%SZ)"
  user="$(envget POSTGRES_USER)"
  db="$(envget POSTGRES_DB)"
  f="$BACKUP_DIR/$ts.dump"
  compose exec -T postgres pg_dump -U "$user" -d "$db" -Fc > "$f" || { rm -f "$f"; die "pg_dump 失敗"; }
  # 讀得回來才算備份成功（防止上傳一個半截的檔）。
  compose exec -T postgres pg_restore --list < "$f" > /dev/null || { rm -f "$f"; die "備份檔讀不回來，沒有上傳"; }
  s3_put "$f" "db/$ts.dump"
  s3_put "$ENV_FILE" "env/$ts.env"
  rm -f "$f"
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
  s3_get "db/$ts.dump" "$f" || die "找不到備份 $ts（./ops restore 不帶參數可以列出有哪些）"
  say "還原前先備份現況（萬一還原錯了還回得來）"
  cmd_backup
  user="$(envget POSTGRES_USER)"
  db="$(envget POSTGRES_DB)"
  say "停掉 backend / worker / 排程，還原 $ts"
  compose stop backend celery-worker celery-beat
  if ! compose exec -T postgres pg_restore -U "$user" -d "$db" --clean --if-exists --no-owner < "$f"; then
    compose start backend celery-worker celery-beat || true
    die "還原失敗（DB 可能只還原了一部分）。上一步的備份就是還原前的狀態。"
  fi
  rm -f "$f"
  compose start backend celery-worker celery-beat
  health || die "還原完成但健康檢查沒過"
  say "還原完成：$ts"
}

cmd_install_timer() {
  sudo tee /etc/systemd/system/lean-backup.service > /dev/null <<UNIT
[Unit]
Description=lean-stack daily backup
RequiresMountsFor=/data

[Service]
Type=oneshot
User=$(id -un)
Environment=APP_DIR=$APP_DIR
ExecStart=/bin/bash $APP_DIR/infra/scripts/server.sh backup
UNIT
  sudo tee /etc/systemd/system/lean-backup.timer > /dev/null <<'UNIT'
[Unit]
Description=lean-stack daily backup (03:00 Asia/Taipei)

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
  envset ALLOWED_HOSTS "$d"
  envset CORS_ALLOWED_ORIGINS "https://$d"
  say "寫入網域設定，重建容器（Caddy 會去申請 HTTPS 憑證）"
  compose up -d
  if ! health 40; then
    compose logs --tail 30 caddy || true
    die "https://$d 還打不開（上面是 Caddy 的 log）。常見原因：Cloudflare 還是橘雲、DNS 還沒指到這台。修好再跑一次 ./ops domain $d"
  fi
  say "HTTPS 已生效"
}

cmd_status() {
  cd "$APP_DIR"
  say "版本：$(git log -1 --format='%h %s（%cr）')"
  compose ps --format 'table {{.Service}}\t{{.Status}}'
  if health 1; then say "健康檢查 ok"; else warn "健康檢查失敗"; fi
  # 狀態報告：任何一項查不到都不中斷，繼續報下一項。
  df -h /data 2>/dev/null | awk 'NR==2 {print "==> 資料碟：用了 "$3" / "$2"（"$5"）"}' || warn "查不到資料碟 /data"
  if [ -f "$BACKUP_DIR/last-ok" ]; then
    say "最近一次備份成功：$(cat "$BACKUP_DIR/last-ok")"
    [ -n "$(find "$BACKUP_DIR/last-ok" -mmin +1560 2>/dev/null)" ] && warn "超過 26 小時沒有成功備份了，跑 ./ops backup 看錯誤"
  else
    warn "從來沒有成功備份過，跑 ./ops backup"
  fi
  systemctl is-active --quiet lean-backup.timer 2>/dev/null || warn "每日備份排程沒開（重跑 ./ops launch 會補上）"
  local errs
  errs="$(compose logs --since 1h --no-color backend celery-worker celery-beat 2>/dev/null | grep -E 'ERROR|Traceback|Exception' | tail -10 || true)"
  if [ -n "$errs" ]; then say "最近 1 小時的錯誤："; echo "$errs"; else say "最近 1 小時沒有錯誤 log"; fi
}

main() {
  local cmd="${1:-}"
  shift || true
  case "$cmd" in
    wait-ready)    cmd_wait_ready ;;
    clone)         cmd_clone "$@" ;;
    env-init)      cmd_env_init "$@" ;;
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
