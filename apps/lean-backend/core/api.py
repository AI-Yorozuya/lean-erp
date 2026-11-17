from django.conf import settings
from ninja import NinjaAPI

from apps.accounts.apis import router as auth_router
from apps.health.apis import router as health_router
from apps.members.apis import router as member_router
from apps.members.staff_apis import router as members_router
from apps.outbox.apis import router as outbox_router
from apps.progress.apis import router as progress_router
from apps.staff.apis import router as staff_router

api = NinjaAPI(title='lean-stack API', version='1.0.0')

api.add_router('/health', health_router)
api.add_router('/auth', auth_router)
api.add_router('/progress', progress_router)
api.add_router('/employees', staff_router)
api.add_router('/member', member_router)
api.add_router('/members', members_router)
if settings.OUTBOX_ONLY:
    api.add_router('/outbox', outbox_router)
