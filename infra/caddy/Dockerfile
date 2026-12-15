# Caddy image 自帶後台的 build 產物：伺服器上不需要裝 node。
# build context 是 apps/（見 docker-compose.prod.yml）。
# 網址怎麼分（Caddyfile）：後台 /srv/admin 在 /admin/（後台 build 時 vite 的 base 就是 /admin/）。

# 1) 在 node 容器裡 build 後台
FROM node:22-alpine AS admin
WORKDIR /build/lean-admin
COPY lean-admin/package.json lean-admin/package-lock.json ./
RUN npm ci
COPY lean-admin/ ./
RUN npm run build

# 2) 只把 dist/ 帶進 Caddy；Caddyfile 由 compose 唯讀掛進來
FROM caddy:2-alpine
COPY --from=admin /build/lean-admin/dist /srv/admin
