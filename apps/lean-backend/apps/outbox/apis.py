"""寄件匣的 API：只在 OUTBOX_ONLY（本機、測試環境）掛上去（core/api.py），正式環境沒有這支。

- GET /outbox?to=&system= → 最新的 50 則（老闆、管理員）。E2E 用它看「那一則有沒有送出去」。
"""
from ninja import Router, Schema
from ninja.security import django_auth
from datetime import datetime

from apps.outbox.models import OutboxMessage
from apps.staff.models import Employee
from apps.staff.permissions import require_role

router = Router(tags=['outbox'], auth=django_auth)


class OutboxOut(Schema):
    id: int
    system: str
    to: str
    subject: str
    body: str
    sent: bool
    created_at: datetime


@router.get('', response=list[OutboxOut])
def list_outbox(request, to: str = '', system: str = ''):
    require_role(request, Employee.Role.BOSS)
    qs = OutboxMessage.objects.all()
    if to:
        qs = qs.filter(to=to)
    if system:
        qs = qs.filter(system=system)
    return list(qs[:50])
