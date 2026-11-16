"""整個專案唯一的 NinjaAPI 物件，與「新功能 router 註冊處」。

教學重點（擴充模式）：
- 只建「一個」NinjaAPI（掛在 core/urls.py 的 /api/v1/）。
- 每個 feature app 在自己的 apis.py 裡建一個 ninja `Router`，
  然後在「下面這個區塊」用 api.add_router(...) 掛上來。
- 想加新功能 → 寫 apps/<feature>/apis.py 的 router → 來這裡加一行。
  這就是這個骨架的標準擴充點。
"""
from django.conf import settings
from ninja import NinjaAPI

from apps.accounts.apis import router as auth_router
from apps.health.apis import router as health_router
from apps.members.apis import router as member_router
from apps.members.staff_apis import router as members_router
from apps.outbox.apis import router as outbox_router
from apps.progress.apis import router as progress_router
from apps.staff.apis import router as staff_router

# title / version 會顯示在自動產生的 API 文件（/api/v1/docs）。
api = NinjaAPI(title='lean-stack API', version='1.0.0')

# ──────────────────────────────────────────────────────────────
# 新功能 router 註冊在這
#   範例：api.add_router('/customers', customers_router)
# ──────────────────────────────────────────────────────────────
api.add_router('/health', health_router)      # 公開：存活檢查
api.add_router('/auth', auth_router)          # 登入／登出／我是誰
api.add_router('/progress', progress_router)  # 背景任務（要登入）
api.add_router('/employees', staff_router)    # 員工（只有老闆）
api.add_router('/member', member_router)      # 前台的會員：註冊、登入、我的資料（會員登入，跟員工分開）
api.add_router('/members', members_router)    # 後台的會員名單、重設密碼（只有老闆）
if settings.OUTBOX_ONLY:
    api.add_router('/outbox', outbox_router)  # 寄件匣（老闆、管理員）：只在本機、測試環境，E2E 看往外送的那一則
