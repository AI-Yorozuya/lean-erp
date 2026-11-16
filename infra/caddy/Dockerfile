# Caddy image 自帶前台、後台的 build 產物：伺服器上不需要裝 node。
# build context 是 apps/（見 docker-compose.prod.yml）：前台、後台都 import 共用的 apps/shared/theme.css，要一起帶進來。
# 網址怎麼分（Caddyfile）：前台 /srv/web 在 /，後台 /srv/admin 在 /admin/（後台 build 時 vite 的 base 就是 /admin/）。

# 1) 在 node 容器裡 build 後台
FROM node:22-alpine AS admin
WORKDIR /build/lean-admin
COPY lean-admin/package.json lean-admin/package-lock.json ./
RUN npm ci
COPY shared/ /build/shared/
COPY lean-admin/ ./
RUN npm run build

# 2) build 前台
FROM node:22-alpine AS web
WORKDIR /build/lean-web
COPY lean-web/package.json lean-web/package-lock.json ./
RUN npm ci
COPY shared/ /build/shared/
COPY lean-web/ ./
RUN npm run build

# 3) 只把兩個 dist/ 帶進 Caddy；Caddyfile 由 compose 唯讀掛進來
FROM caddy:2-alpine
COPY --from=web /build/lean-web/dist /srv/web
COPY --from=admin /build/lean-admin/dist /srv/admin
