from datetime import datetime

from ninja import Router, Schema
from ninja.security import django_auth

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
