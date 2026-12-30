#!/bin/bash
# 把一台剛開好的 Ubuntu 24.04 準備好：swap、掛資料碟、開防火牆、裝 docker（volume 放資料碟）。應用程式由 infra/ops 部署，不在這裡。
# infra/ops launch 看到主機還沒準備好時，用 root 跑這支（ssh 主機 'sudo bash -s' < 這支）。
# 主機重建（新的主機、舊的資料碟）會再跑一次，所以每一步都要能面對「資料碟上已經有東西」。
set -euxo pipefail
exec > >(tee -a /var/log/lean-host-setup.log) 2>&1

# ── 1. swap 2GB：build image 時記憶體不夠才不會被系統砍掉 ───────────────────
if [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
swapon -a

# ── 2. 等資料碟接上（terraform 剛接上時系統要一下子才看得到）────────────────
# 資料碟是「開機碟以外的那一顆碟」：這台主機只接一顆資料碟。
root_disk() { lsblk -no PKNAME "$(findmnt -no SOURCE /)" | head -1; }
data_disk() { lsblk -dno NAME,TYPE | awk -v root="$(root_disk)" '$2 == "disk" && $1 != root { print "/dev/" $1 }' | head -1; }
DEV=""
for _ in $(seq 1 120); do
  DEV="$(data_disk)"
  [ -n "$DEV" ] && break
  sleep 5
done
[ -n "$DEV" ] || { echo "資料碟 10 分鐘內沒接上，停止。"; exit 1; }

# ── 3. 只有空的碟才格式化 ───────────────────────────────────────────────
# 整支最危險的一行：主機重建後接回來的是有資料的舊碟，不能格式化。blkid 讀得到檔案系統就跳過。
if ! blkid "$DEV" >/dev/null 2>&1; then
  mkfs.ext4 -L lean-data "$DEV"
fi

UUID="$(blkid -s UUID -o value "$DEV")"
mkdir -p /data
if ! grep -q "$UUID" /etc/fstab; then
  # _netdev：這顆碟是從網路接上來的，要等網路好了才掛。nofail：碟沒接上也能開機，才 SSH 得進來修。
  echo "UUID=$UUID /data ext4 defaults,_netdev,nofail 0 2" >> /etc/fstab
fi
mount -a
mountpoint -q /data || { echo "/data 沒掛起來，停止。"; exit 1; }

# /data/app 是程式碼（infra/ops deploy 每次換掉）；/data/secrets 放 .env.prod，只有 ubuntu 讀得到。
mkdir -p /data/docker /data/app /data/secrets
chown ubuntu:ubuntu /data /data/app /data/secrets
chmod 700 /data/secrets

# ── 4. 主機自己的防火牆開 80、443 ────────────────────────────────────────
# 外部限制：Oracle 的 Ubuntu image 內建 iptables 規則，只放行 22，其他都拒絕；雲端的 security list 開了也進不來（https://blogs.oracle.com/developers/post/enabling-network-traffic-to-ubuntu-images-in-oracle-cloud-infrastructure）
# 規則插在第一條 REJECT 前面，寫回 /etc/iptables/rules.v4 讓重開機還在。
for port in 80 443; do
  if ! iptables -C INPUT -p tcp --dport "$port" -m state --state NEW -j ACCEPT 2>/dev/null; then
    line="$(iptables -L INPUT --line-numbers -n | awk '$2 == "REJECT" { print $1; exit }')"
    iptables -I INPUT "${line:-1}" -p tcp --dport "$port" -m state --state NEW -j ACCEPT
  fi
done
if command -v netfilter-persistent >/dev/null 2>&1; then
  netfilter-persistent save
fi

# ── 5. docker：volume 放資料碟，/data 沒掛起來不准起 ─────────────────────────
# data-root 設在 /data/docker：volume（資料庫、Caddy 的憑證）都在資料碟上。
# image 和 build 快取不在這裡：Docker 29 起新裝的主機由 containerd 存，放在開機碟的 /var/lib/containerd，data-root 管不到。
# 那些可以丟（deploy 會重新 build），infra/ops 每次部署完清掉舊的。
# 外部限制：https://docs.docker.com/engine/storage/containerd/
# RequiresMountsFor：資料碟沒接上時 Postgres 會在開機碟上開一個空的新資料庫，看起來像資料全不見了。
mkdir -p /etc/docker /etc/systemd/system/docker.service.d
cat > /etc/docker/daemon.json <<'JSON'
{
  "data-root": "/data/docker",
  "log-driver": "json-file",
  "log-opts": { "max-size": "20m", "max-file": "5" }
}
JSON
cat > /etc/systemd/system/docker.service.d/require-data.conf <<'UNIT'
[Unit]
RequiresMountsFor=/data
UNIT

# 剛開好的主機，系統自己的更新常常佔著 apt；等它，不要直接失敗。
APT="apt-get -o DPkg::Lock::Timeout=600"
$APT update
$APT install -y ca-certificates curl
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  > /etc/apt/sources.list.d/docker.list
$APT update
$APT install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
usermod -aG docker ubuntu
systemctl daemon-reload
systemctl enable --now docker

# infra/ops launch 看到這個檔就知道主機準備好了，不再跑這支。
touch /var/lib/lean-host-setup.done
