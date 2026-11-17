from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from ninja import Router, Schema
from ninja.errors import HttpError
from ninja.security import django_auth

from apps.members.models import MemberAccount
from apps.staff.models import Employee
from apps.staff.permissions import require_role
from core.pagination import paginate

router = Router(tags=['members'], auth=django_auth)


class MemberRow(Schema):
    id: int
    name: str
    email: str
    created_at: str

    @staticmethod
    def resolve_created_at(obj):
        return timezone.localtime(obj.created_at).isoformat(timespec='seconds')


class MemberPage(Schema):
    items: list[MemberRow]
    count: int


# 系統架構・功能 feature_member_account_query
@router.get('', response=MemberPage)
def list_members(request, q: str = '', page: int = 1, page_size: int = 20):
    require_role(request, Employee.Role.BOSS)
    qs = MemberAccount.objects.all()
    q = q.strip()
    if q:
        qs = qs.filter(Q(name__icontains=q) | Q(email__icontains=q))
    return paginate(qs, page, page_size)


# 系統架構・功能 feature_member_account_reset
class MemberPasswordIn(Schema):
    password: str


@router.post('/{int:member_id}/password')
def reset_member_password(request, member_id: int, data: MemberPasswordIn):
    require_role(request, Employee.Role.BOSS)
    account = get_object_or_404(MemberAccount, pk=member_id)
    try:
        validate_password(data.password, account)
    except ValidationError as e:
        raise HttpError(422, ' '.join(e.messages))
    account.set_password(data.password)
    account.save(update_fields=['password', 'updated_at'])
    return {'ok': True, 'name': account.name}
