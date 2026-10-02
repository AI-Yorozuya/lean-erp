# Caddy image 自帶 admin 前端的 build 產物：伺服器上不需要裝 node。
# build context 是 apps/lean-admin（見 docker-compose.prod.yml）。

# 1) 在 node 容器裡 build 前端
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# 2) 只把 dist/ 帶進 Caddy；Caddyfile 由 compose 唯讀掛進來
FROM caddy:2-alpine
COPY --from=build /app/dist /srv/admin
