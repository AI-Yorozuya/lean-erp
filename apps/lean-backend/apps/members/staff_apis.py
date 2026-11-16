"""會員帳號的 API（後台用）：會員帳號列表、幫會員重設密碼。掛在 /api/v1/members（core/api.py），員工登入才打得到。

- GET  /members                  會員帳號列表（搜尋名字或 Email、分頁；系統架構・功能 feature_member_account_query）
- POST /members/{id}/password    重設密碼（系統架構・功能 feature_member_account_reset）：會員忘記密碼，老闆設一個新的告訴他
兩支都只有老闆（系統架構・規則 rule_member_roles）。不回、不收會員原本的密碼；重設後會員原本的登入失效。
"""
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
    created_at: str   # 註冊時間，台北時間（2026-11-16T15:20:00+08:00）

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
    qs = MemberAccount.objects.all()   # 排序照 model 的 Meta.ordering：新註冊的在前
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
    # 密碼換了，登入時記下的指紋就對不上：會員原本的登入失效，要用新密碼重登（系統架構・規則 rule_member_reset_logout）
    account.set_password(data.password)
    account.save(update_fields=['password', 'updated_at'])
    return {'ok': True, 'name': account.name}
