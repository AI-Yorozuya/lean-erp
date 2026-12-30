# 兩段式：第一段編譯（跑後端測試也用這一段，見 infra/docker/docker-compose.yml 的 backend-test），
# 第二段只放編好的執行檔（migration 的 SQL 檔已經編在裡面）。
FROM golang:1.27-alpine AS build
WORKDIR /src

# 先只複製依賴宣告：依賴沒變就不用重新下載。
COPY go.mod go.sum ./
RUN go mod download

COPY . .
# 編譯快取放在共用的一份，不留在每次的 image 層裡：不然每編一次多佔約 300MB，磁碟會滿。
RUN --mount=type=cache,id=lean-backend-go-build,target=/root/.cache/go-build CGO_ENABLED=0 go build -o /lean-backend .

FROM alpine:3.22
# 不用 root 跑：程式只聽埠、連資料庫，不用寫檔。
RUN adduser -D -u 10001 lean
COPY --from=build /lean-backend /usr/local/bin/lean-backend
USER lean
# 啟動：先 migrate；本機開發（DEBUG=1）建種子資料，重跑不會重複建；再起伺服器。
CMD ["sh", "-c", "lean-backend migrate && { [ \"$DEBUG\" != 1 ] || lean-backend seed; } && exec lean-backend serve"]
