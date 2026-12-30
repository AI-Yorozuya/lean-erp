#!/usr/bin/env sh
# 程式的 lint：前端 ESLint（含不准寫註解、不准寫死顏色、不准用原生控制項）、CSS 註解、後端 golangci-lint、後端註解。
# 不給參數查全部；給檔名（pre-commit 給這次改到的）只查那些（golangci-lint 要看整個後端才判斷得出來，所以後端有改到就整個查）。缺工具就停下來，說怎麼裝，不略過。
ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT" || exit 1
FILES="$*"
pick() { if [ -z "$FILES" ]; then echo ALL; else printf '%s\n' $FILES | grep -E "$1"; fi; }
FE="$(pick '^(app/lean-admin/|e2e/|lint/).*\.(js|vue)$')"
CSS="$(pick '^app/lean-admin/src/.*\.(css|vue)$')"
GO="$(pick '^app/lean-backend/.*\.go$|^app/lean-backend/\.golangci\.yml$|^lint/comments\.go$')"
rc=0

if [ -n "$FE" ] || [ -n "$CSS" ]; then
  command -v node >/dev/null 2>&1 || { echo "✗ 沒有 node：前端的 lint 跑不了。先裝 node（https://nodejs.org 下載 LTS），再 commit。" >&2; exit 1; }
  [ -x lint/node_modules/.bin/eslint ] || { echo "✗ 還沒裝 lint 的套件：跑 cd lint && npm install，再 commit。" >&2; exit 1; }
fi
if [ -n "$FE" ]; then
  if [ "$FE" = ALL ]; then lint/node_modules/.bin/eslint -c lint/eslint.config.js app/lean-admin e2e lint || rc=1
  else lint/node_modules/.bin/eslint -c lint/eslint.config.js $FE || rc=1; fi
fi
if [ -n "$CSS" ]; then
  if [ "$CSS" = ALL ]; then node lint/css-comments.js || rc=1
  else node lint/css-comments.js $CSS || rc=1; fi
fi
if [ -n "$GO" ]; then
  command -v go >/dev/null 2>&1 || { echo "✗ 沒有 go：後端的 lint 跑不了。先裝 go（brew install go，或 https://go.dev/dl/），再 commit。" >&2; exit 1; }
  command -v golangci-lint >/dev/null 2>&1 || { echo "✗ 沒有 golangci-lint：後端的 lint 跑不了。先裝起來（brew install golangci-lint，或 https://golangci-lint.run/docs/welcome/install/ 照著裝，要 2.x），再 commit。" >&2; exit 1; }
  (cd app/lean-backend && golangci-lint run ./...) || rc=1
  if [ "$GO" = ALL ]; then go run lint/comments.go || rc=1
  else go run lint/comments.go -- $GO || rc=1; fi
fi
[ "$rc" = 0 ] || echo "✗ lint 沒過：照上面每一條的說明改。照規矩做不到的，停下來問人，不要繞過去。" >&2
exit $rc
