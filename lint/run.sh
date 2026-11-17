#!/usr/bin/env sh
# 程式的 lint：前端 ESLint（含不准寫註解、不准寫死顏色、不准用原生控制項）、CSS 註解、後端 Ruff、後端註解。
# 不給參數查全部；給檔名（pre-commit 給這次改到的）只查那些。缺工具就停下來，說怎麼裝，不略過。
ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT" || exit 1
FILES="$*"
pick() { if [ -z "$FILES" ]; then echo ALL; else printf '%s\n' $FILES | grep -E "$1"; fi; }
FE="$(pick '^(apps/lean-(admin|web)/|e2e/|lint/|eslint\.config\.js$).*\.(js|vue)$|^eslint\.config\.js$')"
CSS="$(pick '^apps/lean-(admin|web)/src/.*\.(css|vue)$')"
PY="$(pick '^apps/lean-backend/.*\.py$')"
rc=0

if [ -n "$FE" ] || [ -n "$CSS" ]; then
  command -v node >/dev/null 2>&1 || { echo "✗ 沒有 node：前端的 lint 跑不了。先裝 node（https://nodejs.org 下載 LTS），再 commit。" >&2; exit 1; }
  [ -x node_modules/.bin/eslint ] || { echo "✗ 還沒裝 lint 的套件：在專案最上層跑 npm install，再 commit。" >&2; exit 1; }
fi
if [ -n "$FE" ]; then
  if [ "$FE" = ALL ]; then node_modules/.bin/eslint apps/lean-admin apps/lean-web e2e eslint.config.js lint || rc=1
  else node_modules/.bin/eslint $FE || rc=1; fi
fi
if [ -n "$CSS" ]; then
  if [ "$CSS" = ALL ]; then node lint/css-comments.js || rc=1
  else node lint/css-comments.js $CSS || rc=1; fi
fi
if [ -n "$PY" ]; then
  command -v uv >/dev/null 2>&1 || { echo "✗ 沒有 uv：後端的 lint 跑不了。先裝 uv（brew install uv，或 https://docs.astral.sh/uv/ 照著裝），再 commit。" >&2; exit 1; }
  if [ "$PY" = ALL ]; then
    (cd apps/lean-backend && uv run --quiet ruff check --ignore-noqa .) || rc=1
    uv run --quiet --project apps/lean-backend python lint/comments.py || rc=1
  else
    REL="$(printf '%s\n' $PY | sed 's#^apps/lean-backend/##')"
    (cd apps/lean-backend && uv run --quiet ruff check --ignore-noqa $REL) || rc=1
    uv run --quiet --project apps/lean-backend python lint/comments.py $PY || rc=1
  fi
fi
[ "$rc" = 0 ] || echo "✗ lint 沒過：照上面每一條的說明改。照規矩做不到的，停下來問人，不要繞過去。" >&2
exit $rc
